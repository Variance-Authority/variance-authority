/// <depends path="../../test/fixtures/recorded/vitest.config.mjs" />
import { readFileSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { committedCheckout, repository, runVitest } from './committed-checkout.fixture.js';
import { indexOutput } from './index-command.js';
import { selectOutput } from './select-command.js';

/**
 * A command-line tool as TheUiTeam/lib-builder lays one out: `bin/tool` has no
 * extension and loads `dist`, which is built from `src` under a `tsconfig.json`
 * that sets no `rootDir`. Selection cannot tell that `bin/tool` runs `src`.
 */

const helper = (declaration: string): string => `${declaration}import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const run = () => spawnSync(process.execPath, [fileURLToPath(new URL('../bin/tool', import.meta.url))]).status;
`;
const testOf = (name: string): string => `import { expect, test } from 'vitest';
import { run } from './${name}-helper.js';

test('runs the tool', () => expect(run()).toBe(0));
`;

const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
let root: string;

beforeAll(async () => {
  root = await committedCheckout('variance-started-tool-', {
    'package.json': '{"name":"tool","private":true,"type":"module","bin":{"tool":"bin/tool"}}\n',
    '.gitignore': 'node_modules\ndist\n.recording\n',
    'tsconfig.json': '{ "compilerOptions": { "outDir": "./dist" } }\n',
    'vitest.config.ts': readFileSync(join(repository, 'packages/cli/test/fixtures/recorded/vitest.config.mjs'), 'utf8'),
    'bin/tool': "#!/usr/bin/env node\nimport '../dist/cli.js';\n",
    'src/cli.ts': "import { init } from './commands/init.js';\nprocess.exitCode = init();\n",
    'src/commands/init.ts': 'export function init(): number {\n  return 0;\n}\n',
    'src/other.ts': 'export function other(): number {\n  return 0;\n}\n',
    'test/declared-helper.ts': helper('/// <depends path="../src/cli.ts" />\n'),
    'test/declared.test.ts': testOf('declared'),
    'test/undeclared-helper.ts': helper(''),
    'test/undeclared.test.ts': testOf('undeclared'),
  });
  process.env['VARIANCE_AUTHORITY_CACHE'] = join(root, '.recording');
  const built = {
    'dist/cli.js': "import { init } from './commands/init.js';\nprocess.exitCode = init();\n",
    'dist/commands/init.js': 'export function init() {\n  return 0;\n}\n',
  };
  for (const [path, text] of Object.entries(built)) {
    await mkdir(dirname(join(root, path)), { recursive: true });
    await writeFile(join(root, path), text);
  }
  await indexOutput({ cwd: root });
  await runVitest(root);
}, 120_000);

afterAll(async () => {
  if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
  await rm(root, { recursive: true, force: true });
});

/** What selection says once `file` returns something else, with the file put back. */
async function afterChanging(file: string) {
  const path = join(root, file);
  const before = await readFile(path, 'utf8');
  await writeFile(path, before.replace('return 0;', 'return 1;'));
  try {
    return JSON.parse((await selectOutput({ cwd: root, format: 'json' })).out);
  } finally {
    await writeFile(path, before);
  }
}

const UNDECLARED = 'test/undeclared.test.ts is not run for this change: test/undeclared-helper.ts starts bin/tool, whose imports selection cannot all read; ' +
  'a `/// <depends>` in test/undeclared-helper.ts, naming the source the program loads, makes a change there run it';

it('names the test of a tool selection cannot follow, and runs the one whose helper declares the source', async () => {
  const said = await afterChanging('src/commands/init.ts');

  expect(said).toMatchObject({
    skip: ['test/undeclared.test.ts'],
    selected: [{ test: 'test/declared.test.ts' }],
    reasons: [{ kind: 'importer', trail: ['src/commands/init.ts', 'src/cli.ts', 'test/declared-helper.ts'] }],
  });
  expect(said.unfollowed).toContainEqual({
    test: 'test/undeclared.test.ts', started: [{ caller: 'test/undeclared-helper.ts', program: 'bin/tool' }],
  });
  expect(said.notes).toContainEqual(UNDECLARED);
});

it('asks for no declaration that is already there when what it names did not change', async () => {
  const said = await afterChanging('src/other.ts');

  expect(said.skip).toEqual(['test/declared.test.ts', 'test/undeclared.test.ts']);
  expect(said.unfollowed).toContainEqual({
    test: 'test/declared.test.ts', started: [{ caller: 'test/declared-helper.ts', program: 'bin/tool', declared: true }],
  });
  expect(said.notes.filter((note: string) => note.includes('bin/tool'))).toEqual([
    UNDECLARED,
    'test/declared.test.ts is not run for this change: test/declared-helper.ts starts bin/tool, whose imports selection cannot all read, ' +
      'so only the source a `/// <depends>` already names is followed',
  ]);
});
