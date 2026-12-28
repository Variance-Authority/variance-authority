import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, symlinkSync } from 'node:fs';
import { mkdir, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, test, vi } from 'vitest';
import { begun, did, finished, stopped, type Test } from './select-loop.fixture.js';
import { scratch, written } from './select-tested.fixture.js';

const binary = fileURLToPath(new URL('../../dist/variance', import.meta.url));
const script = fileURLToPath(new URL('../../dist/bin.js', import.meta.url));
const scratched = scratch();
const code = (price: string, spare: string) =>
  `export function price(n: number): number {\n  return n + '${price}'.length;\n}\nexport function spare(n: number): number {\n  return ${spare};\n}\n`;

async function checkout(): Promise<string> {
  const home = await realpath(scratched());
  const root = join(home, 'checkout');
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'cache'));
  await mkdir(root, { recursive: true });
  process.chdir(root);
  await begun(root);
  return root;
}
const edit = (root: string, text: string) => written(root, { 'src/code.ts': text });

/** The tests the native command selects or names incomplete, with no Node to hand over to, held to what the Node selector says. */
function selected(root: string): Test[] {
  const tools = mkdtempSync(join(root, '..', 'tools-'));
  symlinkSync(execFileSync('which', ['git'], { encoding: 'utf8' }).trim(), join(tools, 'git'));
  const asked = (command: string, args: string[], env: Record<string, string> = {}) =>
    spawnSync(command, [...args, 'select', '--suite', 'unit', '--format', 'json'], { cwd: root, env: { ...process.env, ...env }, encoding: 'utf8' });
  const [native, node] = [asked(binary, [], { PATH: tools }), asked(process.execPath, [script])];
  expect(native.stderr).toBe(node.stderr);
  expect(native.stdout).toBe(node.stdout);
  const { selected, incomplete } = JSON.parse(native.stdout) as { selected: { test: string }[]; incomplete: string[] };
  return [...new Set([...selected.map(({ test: file }) => file), ...incomplete])].map((file) => file.replace(/^test\/|\.test\.ts$/g, '') as Test).sort();
}

describe.skipIf(process.platform === 'win32')('a change is read in layers, each run the base of the next, with nothing committed', () => {
  test('a second edit is compared with the first run', async () => {
    const root = await checkout();
    expect(selected(root)).toEqual([]);
    await edit(root, code('second', 'n'));
    const first = selected(root);
    expect(first).toEqual(['both', 'coder']);
    await finished(root, first);
    expect(selected(root)).toEqual([]);
    await edit(root, code('second', 'n + 1'));
    const second = selected(root);
    expect(second).toEqual(['spare']);
    await finished(root, second);
    expect(selected(root)).toEqual([]);
  });

  test('a test file git stores in another form than the disk holds does not run again over the text it passed on', async () => {
    const root = await checkout();
    await written(root, {
      '.git/info/attributes': '*.ts ident\n',
      'test/spare.test.ts': "// $Id: abc $\nimport { spare } from '../src/code';\nit('reads', () => spare(2));\n",
    });
    const first = selected(root);
    expect(first).toEqual(['spare']);
    await finished(root, first);
    expect(selected(root)).toEqual([]);
  });

  test('lines added above a function a run already held charge nothing of it', async () => {
    const root = await checkout();
    await edit(root, code('second', 'n'));
    await finished(root, selected(root));
    await edit(root, `// a note\n\n${code('second', 'n')}`);
    expect(selected(root)).toEqual([]);
  });

  test('a file the record has no rows for is read from the run that held it', async () => {
    const root = await checkout();
    await did(root, ['edit', 'data', 'third']);
    const first = selected(root);
    expect(first).toEqual(['both', 'feeder']);
    await finished(root, first);
    selected(root);
    await did(root, ['edit', 'data', 'fourth']);
    expect(selected(root)).toEqual(['both', 'feeder']);
  });

  test('a test file is run again only when it is edited again', async () => {
    const root = await checkout();
    const tested = (text: string) => written(root, { 'test/spare.test.ts': `import { spare } from '../src/code';\nit('reads', () => spare(${text}));\n` });
    await tested('2');
    expect(selected(root)).toEqual(['spare']);
    await finished(root, ['spare']);
    expect(selected(root)).toEqual([]);
    await tested('3');
    expect(selected(root)).toEqual(['spare']);
  });

  test('a file edited after the run of another charges its own tests alone', async () => {
    const root = await checkout();
    await edit(root, code('second', 'n'));
    await finished(root, selected(root));
    await did(root, ['edit', 'data', 'third']);
    expect(selected(root)).toEqual(['both', 'feeder']);
  });

  test('a new file a run held, then a deleted one', async () => {
    const root = await checkout();
    await written(root, { 'src/feed.ts': "import rate from './rate.json';\nimport { more } from './more';\nexport function fed(): string {\n  return rate.rate + more();\n}\n", 'src/more.ts': 'export function more(): string {\n  return "";\n}\n' });
    const first = selected(root);
    expect(first).toEqual(['both', 'feeder']);
    await finished(root, first);
    selected(root);
    await written(root, { 'src/more.ts': 'export function more(): string {\n  return "!";\n}\n' });
    expect(selected(root)).toEqual(['both', 'feeder']);
    await rm(join(root, 'src/code.ts'));
    expect(selected(root)).toEqual(['both', 'coder', 'feeder', 'spare']);
  });

  test('a run in which tests failed is the base of the next edit, and its failures are owed', async () => {
    const root = await checkout();
    await did(root, ['edit', 'code', 'broken']);
    const first = selected(root);
    expect(first).toEqual(['both', 'coder']);
    await finished(root, first);
    expect(selected(root)).toEqual(['both', 'coder']);
    await edit(root, code('second', 'n'));
    expect(selected(root)).toEqual(['both', 'coder']);
    await finished(root, ['both', 'coder']);
    expect(selected(root)).toEqual([]);
  });

  test('a run cut short leaves what it did not finish to the next', async () => {
    const root = await checkout();
    await edit(root, code('second', 'n'));
    await stopped(root, selected(root));
    expect(selected(root)).toEqual(['both']);
    await edit(root, code('second', 'n + 1'));
    expect(selected(root)).toEqual(['both', 'spare']);
  });

  test('a new file only a run cut short held is read as new', async () => {
    const root = await checkout();
    await written(root, { 'src/more.ts': 'export const other = 1;\n' });
    await stopped(root, ['spare']);
    expect(selected(root)).toEqual(['spare']);
  });

  test('a file edited beside a run that failed is read against the text its tests finished over', async () => {
    const root = await checkout();
    const two = (a: string) => written(root, { 'src/two.ts': `export function a(): string {\n  return '${a}';\n}\nexport function b(): string {\n  return '';\n}\n` });
    const reads = (name: string) => `import { ${name} } from '../src/two';\nit('reads', () => ${name}());\n`;
    await two('first');
    await written(root, { 'test/coder.test.ts': reads('a'), 'test/spare.test.ts': reads('b') });
    execFileSync('git', ['add', '-A'], { cwd: root });
    execFileSync('git', ['-c', 'user.name=D', '-c', 'user.email=d@example.test', 'commit', '-qm', 'two'], { cwd: root });
    await finished(root, ['coder', 'spare', 'feeder', 'both']);
    await two('second');
    await did(root, ['edit', 'data', 'broken']);
    await finished(root, ['feeder']);
    expect(selected(root)).toEqual(['both', 'coder', 'feeder', 'spare']);
  });

  test('two test files a run held, one of them untracked, are read in the order Node reads them', async () => {
    const root = await checkout();
    execFileSync('git', ['rm', '-q', '--cached', 'test/both.test.ts'], { cwd: root });
    execFileSync('git', ['-c', 'user.name=D', '-c', 'user.email=d@example.test', 'commit', '-qm', 'untracked'], { cwd: root });
    await finished(root, ['coder', 'spare', 'feeder', 'both']);
    await written(root, { 'test/both.test.ts': "import { price } from '../src/code';\nit('reads', () => price(2));\n", 'test/spare.test.ts': "import { spare } from '../src/code';\nit('reads', () => spare(2));\n" });
    const first = selected(root);
    expect(first).toEqual(['both', 'spare']);
    await finished(root, first);
    expect(selected(root)).toEqual([]);
  });

  test('an edit to a file holding a NUL, which the repository compares as text, is not lost after a run', async () => {
    const root = await checkout();
    await written(root, { '.git/info/attributes': '*.ts diff\n' });
    await edit(root, code('a\0', 'n'));
    await finished(root, selected(root));
    await edit(root, code('a\0', 'n + 1'));
    expect(selected(root)).toContain('spare');
  });

  for (const autocrlf of ['false', 'true']) {
    test(`a test file with CRLF line ends, run after its edit, is answered as Node answers it with core.autocrlf ${autocrlf}`, async () => {
      const root = await checkout();
      execFileSync('git', ['config', 'core.autocrlf', autocrlf], { cwd: root });
      await written(root, { 'test/spare.test.ts': "import { spare } from '../src/code';\r\nit('reads', () => spare(2));\r\n" });
      const first = selected(root);
      expect(first).toEqual(['spare']);
      await finished(root, first);
      expect(selected(root)).toEqual([]);
    });

    test(`a second edit to a source file with CRLF line ends is answered as Node answers it with core.autocrlf ${autocrlf}`, async () => {
      const root = await checkout();
      execFileSync('git', ['config', 'core.autocrlf', autocrlf], { cwd: root });
      const windows = (text: string) => text.replaceAll('\n', '\r\n');
      await edit(root, windows(code('second', 'n')));
      await finished(root, selected(root));
      await edit(root, windows(code('second', 'n + 1')));
      expect(selected(root)).toContain('spare');
    });
  }
});
