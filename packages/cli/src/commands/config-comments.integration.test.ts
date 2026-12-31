import { spawnSync } from 'node:child_process';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';
import { checkout, vitest } from './covering-overwritten.fixture.js';

/**
 * A root config with comments and trailing commas, through every command that
 * finds the index or the recording by it: `cacheRoot` is where both lie, so a
 * command that reads the file differently answers from somewhere else.
 */

const executable = fileURLToPath(new URL('../../dist/variance', import.meta.url));

const PLAIN = '{ "cacheRoot": ".variance" }\n';
const COMMENTED = `// The settings of this repository.
{
  /* Where the index and the recordings lie,
     beside the code. */
  "cacheRoot": ".variance", // "not/here"
}
`;
const BROKEN = '{\n  // One comma is missing.\n  "cacheRoot": ".variance"\n  "typescript": {}\n}\n';

const SOURCE = 'export function near(value: number): number {\n  return value * 2;\n}\n';
const TEST = "import { expect, it } from 'vitest';\nimport { near } from './a.js';\n\nit('near answers', () => expect(near(2)).toBe(4));\n";

const COMMANDS: readonly (readonly string[])[] = [
  ['index'],
  ['ask', 'symbol', '--name', 'near'],
  ['ask', 'uses', '--name', 'near'],
  ['ask', 'search', '--query', 'near'],
  ['ask', 'grep', '--query', 'near', '--from', 'src'],
  ['covering', '--file', 'src/a.ts'],
  ['select'],
  ['doctor'],
];

interface Said { readonly code: number | null; readonly out: string; readonly err: string }

async function inProcess(root: string, argv: readonly string[]): Promise<Said> {
  process.chdir(root);
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

function started(root: string, argv: readonly string[]): Said {
  const { status, stdout, stderr } = spawnSync(executable, argv, { cwd: root, encoding: 'utf8' });
  return { code: status, out: stdout, err: stderr };
}

/** An answer without what differs between two checkouts of the same files: where each lies, its commit, the time, which of the steps `index` runs side by side ended first, and whether the ones it left running had ended when the command asked. */
const alike = (said: Said, root: string): Said => {
  const plain = (text: string) => text.replaceAll(root, '<root>').replace(/\d{4}-\d\d-\d\dT[\d:.]+Z/gu, '<time>').replace(/process \d+/gu, 'process <id>').replace(/\b[0-9a-f]{7,64}\b/gu, '<digest>').replace(/\b\d+(?:\.\d+)? ?(?:ms|s)\b/gu, '<time>');
  return { ...said, out: plain(said.out), err: plain(said.err).split('\n').filter((line) => !line.startsWith('waiting for process ')).sort().join('\n') };
};

describe('a root config with comments and trailing commas', () => {
  const cwd = process.cwd();
  let plain: string;
  let commented: string;

  const recorded = async (config: string): Promise<string> => {
    const root = await checkout({ 'variance.config.json': config, '.gitignore': '.variance/\nnode_modules\n', 'src/a.ts': SOURCE, 'src/a.test.ts': TEST });
    await vitest(root);
    return root;
  };

  beforeAll(async () => {
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', '');
    [plain, commented] = await Promise.all([recorded(PLAIN), recorded(COMMENTED)]);
    for (const root of [plain, commented]) await inProcess(root, ['index']);
  }, 120_000);

  afterAll(() => {
    process.chdir(cwd);
    vi.unstubAllEnvs();
  });

  it('keeps the recording where the config says', () => {
    expect(testCoverageFile(commented)).toContain(join(commented, '.variance'));
  });

  it.each(COMMANDS.map((argv) => [argv.join(' '), argv] as const))('answers `%s` as the same config without them does', async (_, argv) => {
    const answered = alike(await inProcess(commented, argv), commented);
    expect(answered).toEqual(alike(await inProcess(plain, argv), plain));
    expect(answered.code).toBe(EXIT_CLEAN);

    const printed = alike(started(commented, argv), commented);
    expect(printed).toEqual(alike(started(plain, argv), plain));
    expect(printed.code).toBe(EXIT_CLEAN);
  });

  it('is refused by its path, line and column where it does not parse, by every one of them', async () => {
    await writeFile(join(commented, 'variance.config.json'), BROKEN);
    for (const argv of COMMANDS) {
      // A process of its own: this one holds the config it read before.
      const said = started(commented, argv);
      expect(said.err, argv.join(' ')).toMatch(/variance\.config\.json:4:3 is not valid JSON/u);
      expect(said.err).not.toContain('a defect in the tool');
      expect(said.code).toBe(EXIT_OPERATOR);
    }
  });
});
