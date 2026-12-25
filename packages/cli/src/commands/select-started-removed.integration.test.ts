/// <depends path="../../test/fixtures/recorded/vitest.config.mjs" />
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { appendFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { afterAll, afterEach, beforeAll, expect, it } from 'vitest';
import { committedCheckout, repository, runVitest } from './committed-checkout.fixture.js';
import { indexOutput } from './index-command.js';
import { selectOutput } from './select-command.js';

/**
 * A file the change takes away was loaded by every program that reached it
 * before the change, so their tests run. The graph after the change holds
 * neither the file nor an edge to it.
 */

const testOf = (program: string, declaration = ''): string => `${declaration}import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';

test('runs the program', () => expect(spawnSync(process.execPath, [fileURLToPath(new URL('../${program}', import.meta.url))]).status).toBe(0));
`;

const previous = process.env['VARIANCE_AUTHORITY_CACHE'];
let root: string;
const git = (...args: string[]) => execFileSync('git', args, { cwd: root });

beforeAll(async () => {
  root = await committedCheckout('variance-started-removed-', {
    'package.json': '{"name":"removed","private":true,"type":"module"}\n',
    '.gitignore': 'node_modules\n.recording\n',
    'README.md': 'A few programs.\n',
    'vitest.config.ts': readFileSync(join(repository, 'packages/cli/test/fixtures/recorded/vitest.config.mjs'), 'utf8'),
    'src/shared.mjs': 'export const shared = 1;\n',
    'src/mid.mjs': "export { shared } from './shared.mjs';\n",
    'src/plain.mjs': "import { shared } from './mid.mjs';\nconsole.log(shared);\n",
    'src/broken.mjs': "await import('./never-there.mjs').catch(() => undefined);\n",
    // A file with no extension is not read, so only the declaration connects its test.
    'bin/tool': "#!/usr/bin/env node\nimport '../src/mid.mjs';\n",
    // A record holds coverage only when some module ran inside the test process.
    'src/inside.ts': 'export const inside = (): number => 1;\n',
    'test/inside.test.ts': "import { expect, test } from 'vitest';\nimport { inside } from '../src/inside.js';\ntest('runs inside', () => expect(inside()).toBe(1));\n",
    'test/plain.test.ts': testOf('src/plain.mjs'),
    'test/declared.test.ts': testOf('bin/tool', '/// <depends path="../src/mid.mjs" />\n'),
    'test/broken.test.ts': testOf('src/broken.mjs', '/// <depends path="../src/never-there-either.mjs" />\n'),
  });
  process.env['VARIANCE_AUTHORITY_CACHE'] = join(root, '.recording');
  await indexOutput({ cwd: root });
  await runVitest(root);
}, 120_000);

afterEach(() => git('reset', '--quiet', '--hard'));

afterAll(async () => {
  if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
  await rm(root, { recursive: true, force: true });
});

const skipped = async (): Promise<string[]> => JSON.parse((await selectOutput({ cwd: root, format: 'json' })).out).skip;

it.each([
  { name: 'the file the program imports is deleted', change: () => git('rm', '--quiet', 'src/mid.mjs') },
  { name: 'it is renamed and the program still names it', change: () => git('mv', 'src/mid.mjs', 'src/moved.mjs') },
  { name: 'a file two imports deep is deleted', change: () => git('rm', '--quiet', 'src/shared.mjs') },
  { name: 'both are deleted', change: () => git('rm', '--quiet', 'src/mid.mjs', 'src/shared.mjs') },
])('runs the tests of a program that loaded a file, and of a `/// <depends>` that names it, when $name', async ({ change }) => {
  change();

  expect(await skipped()).toEqual(['test/broken.test.ts', 'test/inside.test.ts']);
});

it('runs nothing for an import that was already broken', async () => {
  await appendFile(join(root, 'README.md'), 'More about them.\n');

  expect(await skipped()).toEqual(['test/broken.test.ts', 'test/declared.test.ts', 'test/inside.test.ts', 'test/plain.test.ts']);
});
