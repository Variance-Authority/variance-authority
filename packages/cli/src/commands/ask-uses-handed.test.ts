import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';

/**
 * `variance ask uses` over a name its own file hands on as a value: a
 * registry's reader imports nothing, so the import count alone reads as unused.
 */

const cwd = process.cwd();
const FILE = 'packages/lib/src/story.ts';
const HANDED = /\bhands? `\w+` on as a value\b/;

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-handed-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

const REGISTERS = {
  [FILE]: [
    'export function kindOf(value: unknown): string {', //         1
    '  return typeof value;', //                                   2
    '}', //                                                        3
    'export function called(): string {', //                       4
    '  return kindOf(1);', //                                      5
    '}', //                                                        6
    'export function wanted(): void {}', //                        7
    'export const MOST = 3;', //                                   8
    'const namers = ((globalThis as any).namers ??= []);', //      9
    'if (!namers.includes(kindOf)) namers.push(kindOf);', //       10
    'namers.push(wanted);', //                                     11
    'called();', //                                                12
    'namers.slice(0, MOST);', //                                   13
    '',
  ].join('\n'),
  'packages/lib/src/story.test.ts': "import { called, kindOf, MOST } from './story.js';\nkindOf(MOST);\ncalled();\n",
  'packages/lib/src/reader.ts': "import { wanted } from './story.js';\nwanted();\n",
};

describe('variance ask uses over a name its own file hands on', () => {
  it('names the line that hands on a name only a test imports, and says the calls through it are not counted', async () => {
    checkout(REGISTERS);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'kindOf']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toContain(
      `\nUsed in ${FILE} — @acme/lib, which declares it:\n\n  5\n  10\n\nLine 10 hands \`kindOf\` on as a value; calls made through that value are not counted.\n`,
    );
  });

  it('says nothing of a name its file only calls', async () => {
    checkout(REGISTERS);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { out } = await run(['ask', 'uses', '--name', 'called']);
    expect(out).toContain(`\nUsed in ${FILE} — @acme/lib, which declares it:\n\n  12\n`);
    expect(out).not.toMatch(HANDED);
  });

  it('says nothing of a name a source file imports, though its file hands it on', async () => {
    checkout(REGISTERS);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { out } = await run(['ask', 'uses', '--name', 'wanted']);
    expect(out).toContain('packages/lib/src/reader.ts:1; used on line 2');
    expect(out).toContain(`\nUsed in ${FILE} — @acme/lib, which declares it:\n\n  11\n`);
    expect(out).not.toMatch(HANDED);
  });

  it('says nothing of a constant no call can go through', async () => {
    checkout(REGISTERS);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { out } = await run(['ask', 'uses', '--name', 'MOST']);
    expect(out).toContain(`\nUsed in ${FILE} — @acme/lib, which declares it:\n\n  13\n`);
    expect(out).not.toMatch(HANDED);
  });

  it('names the lines of a published name nothing imports, and of one of two declarations asked by its file', async () => {
    checkout({
      ...REGISTERS,
      'packages/lib/src/index.ts': "export { kindOf } from './story.js';\n",
      'packages/lib/src/story.test.ts': '',
      'packages/kit/src/kind.ts': 'export function kindOf(): void {}\nexport const table = { kindOf };\nexport const again = [kindOf];\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const published = await run(['ask', 'uses', '--name', 'kindOf']);
    expect(published.out).toContain('\n\nLine 10 hands `kindOf` on as a value; calls made through that value are not counted.\n');
    const other = await run(['ask', 'uses', '--name', 'kindOf', '--file', 'packages/kit/src/kind.ts']);
    expect(other.out).toContain('\n\nLines 2, 3 hand `kindOf` on as a value; calls made through that value are not counted.');
  });

  it('names the line of a default export and of one exported under another name', async () => {
    checkout({
      'packages/lib/src/plugin.ts': 'export default function plugin(): void {}\n(globalThis as any).plugins.push(plugin);\n',
      'packages/lib/src/theme.ts': 'const theme = (): void => {};\nexport { theme as skin };\nplugin.use(theme);\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    for (const [name, file, line] of [['plugin', 'plugin.ts', 2], ['skin', 'theme.ts', 3]] as const) {
      const { out } = await run(['ask', 'uses', '--name', name]);
      expect(out).toContain(`\nUsed in packages/lib/src/${file} — @acme/lib, which declares it:\n\n  ${line}\n\nLine ${line} hands \`${name}\` on as a value;`);
    }
  });

  it('names the line of the declaration a file exports under the name, not of another it declares by that name', async () => {
    checkout({ 'packages/lib/src/chip.ts': 'interface Chip { size: number }\nconst ChipImpl = (): void => {};\nexport { ChipImpl as Chip };\nregistry.push(ChipImpl);\nconst shown = (props: Chip): number => props.size;\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { out } = await run(['ask', 'uses', '--name', 'Chip']);
    expect(out).toContain('which declares it:\n\n  4\n\nLine 4 hands `Chip` on as a value;');
    expect(out).toMatch(/`Chip` \[interface\] is declared, not exported,[^]*which declares it:\n\n  5\n/);
  });

  it('asks for the index again, and names no line, where the file changed since it', async () => {
    const root = checkout(REGISTERS);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    writeFileSync(join(root, FILE), `// moved\n${REGISTERS[FILE]}`);

    const { out } = await run(['ask', 'uses', '--name', 'kindOf']);
    expect(out).toContain(`The current text of ${FILE} could not be matched to the source index. Run \`variance index\``);
    expect(out).not.toMatch(HANDED);
  });
});
