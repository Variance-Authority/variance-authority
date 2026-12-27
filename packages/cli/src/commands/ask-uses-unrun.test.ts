import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';
import { kept, record, recordingOf, region, reindexed, SOURCES, used } from './ask-uses-unrun.fixture.js';

/**
 * `variance ask uses`, beside the recording: a line that uses the name and that
 * no case ran is named on its row, as `variance covering --line` answers for it.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-uses-unrun-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

const rowOf = (out: string, file: string): string | undefined => out.split('\n').find((line) => line.startsWith(`${file}:`));

describe('variance ask uses beside a recording', () => {
  it('names the use line no case ran, in a file whose functions cases did run, as covering does', async () => {
    await record(await used());

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(rowOf(answered.out, 'src/page.ts')).toBe('src/page.ts:1; used on lines 3, 7; no case ran line 7');
    const covering = await run(['covering', '--file', 'src/page.ts', '--line', '7']);
    expect(covering.out).toContain('No named test covered line 7');
  });

  it('calls a line a stopped case could have reached a hole, as covering does', async () => {
    await record(await used());

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/menu.ts')).toBe('src/menu.ts:1; used on line 3; line 3 is a hole: a case that could have reached it stopped first');
    const covering = await run(['covering', '--file', 'src/menu.ts', '--line', '3']);
    expect(covering.out).toContain('a hole');
  });

  it('says only that no case ran the line where the recording keeps no end for its cases, as covering does', async () => {
    await record(await used(), { ends: false });

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/menu.ts')).toBe('src/menu.ts:1; used on line 3; no case ran line 3');
    const covering = await run(['covering', '--file', 'src/menu.ts', '--line', '3']);
    expect(covering.out).toContain('No named test covered line 3');
    expect(covering.out).not.toContain('stopped');
    expect(covering.out).not.toContain('unwalked');
  });

  it('marks a line that reads the name through a namespace, alone and under --consumer', async () => {
    const through = SOURCES['src/menu.ts']?.replace("{ format }", '* as text').replace('format(', 'text.format(') ?? '';
    await record(await used({ more: { 'src/menu.ts': through } }));

    const answered = await run(['ask', 'uses', '--name', 'format']);
    const consumer = await run(['ask', 'uses', '--name', 'format', '--consumer', 'src/menu.ts']);

    expect(rowOf(answered.out, 'src/menu.ts')).toBe('src/menu.ts:3 (namespace, line 1); line 3 is a hole: a case that could have reached it stopped first');
    expect(consumer.out).toContain('Line 3 is a hole: a case that could have reached it stopped first.');
  });

  it('marks the line of an `import()` that takes the name', async () => {
    const taken = "\nexport async function menu(): Promise<unknown> {\n  return (await import('./format')).format('menu');\n}\n";
    await record(await used({ more: { 'src/menu.ts': taken } }));

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/menu.ts')).toContain('line 3 is a hole: a case that could have reached it stopped first');
  });

  it('marks a line that uses a member and that no case ran, and not one that ran, as covering does', async () => {
    await record(await used());

    const answered = await run(['ask', 'uses', '--name', 'Port.send']);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(answered.out.split('\n').filter((line) => line.startsWith('src/member.ts:'))).toEqual([
      'src/member.ts:3 — resonance, read',
      'src/member.ts:6 — resonance, read; no case ran line 6',
    ]);
    const covering = await run(['covering', '--file', 'src/member.ts', '--line', '6']);
    expect(covering.out).toContain('No named test covered line 6');
  });

  it('marks a line of JavaScript that uses a Rust export and that no case ran', async () => {
    await record(await used());

    const answered = await run(['ask', 'uses', '--name', 'region_guards']);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(rowOf(answered.out, 'src/member.ts')).toBe('src/member.ts:9 — read; no case ran line 9');
  });

  it('closes with nothing of a Rust use line, which no recording counts', async () => {
    await record(await used());

    const answered = await run(['ask', 'uses', '--name', 'region_guards']);

    expect(answered.out).toContain('src/walk.rs:1');
    expect(answered.out).not.toContain('Not every use line was looked up');
  });

  it('names the line below the ones --consumer prints', async () => {
    await record(await used());

    const consumer = await run(['ask', 'uses', '--name', 'format', '--consumer', 'src/page.ts']);

    expect(consumer.out).toMatch(/7: return format\('open'\);\n\s*no case ran line 7/iu);
  });

  it('leaves unmarked a line that uses the name only as a type, alone and under --consumer', async () => {
    await record(await used());

    const answered = await run(['ask', 'uses', '--name', 'format']);
    const consumer = await run(['ask', 'uses', '--name', 'format', '--consumer', 'src/shape.ts']);

    expect(rowOf(answered.out, 'src/shape.ts')).toMatch(/used on line 3$/u);
    expect(rowOf(answered.out, 'src/page.ts')).toContain('no case ran line 7');
    expect(consumer.out).toContain('3: const kept: typeof format');
    expect(consumer.out).not.toContain('no case ran');
    const covering = await run(['covering', '--file', 'src/shape.ts', '--line', '3']);
    expect(covering.out).toContain('No named test covered line 3');
  });

  it('leaves unmarked a line that ran while its file loaded, though a callback starting on it never ran', async () => {
    await record(await used());

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/checks.ts')).toBe('src/checks.ts:1; used on line 2');
    expect(rowOf(answered.out, 'src/page.ts')).toContain('no case ran line 7');
  });

  it('marks a line whose only load was a mock in its place, as covering does', async () => {
    await record(await used());

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/mocked.ts')).toBe('src/mocked.ts:1; used on line 2; no case ran line 2');
    const covering = await run(['covering', '--file', 'src/mocked.ts', '--line', '2']);
    expect(covering.out).toContain('No named test covered line 2');
  });

  it.each([
    ['src/checks.ts', 'loaded', ''],
    ['src/mocked.ts', 'never ran', '; no case ran line 3'],
  ])('answers a line a comment disables in %s from the module around it, which %s, as covering does', async (file, _, mark) => {
    const disabled = "import { format } from './format';\n// variance-disable\nexport const made = () => format('made');\n// variance-enable\n";
    await record(await used({ more: { [file]: disabled } }), { blocks: { [file]: [region('module', '', 1, 4, [], true)] } });

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, file)).toBe(`${file}:1; used on line 3${mark}`);
    const covering = await run(['covering', '--file', file, '--line', '3']);
    expect(covering.out.includes('No named test covered line 3')).toBe(mark !== '');
    expect(covering.out).not.toContain('left out');
  });

  it('leaves unmarked a line of a file no recording holds, and closes with that file', async () => {
    await record(await used());

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/idle.ts')).toBe('src/idle.ts:1; used on line 3');
    expect(rowOf(answered.out, 'src/page.ts')).toContain('no case ran line 7');
    expect(answered.out).toContain('\nNot every use line was looked up: no recording holds src/idle.ts.');
  });

  it('places a line by the text the cases ran over, though that text was never committed', async () => {
    const above = `// Three\n// lines\n// above.\n${SOURCES['src/page.ts']}`;
    await record(await used({ more: { 'src/page.ts': above }, edited: { 'src/page.ts': SOURCES['src/page.ts'] ?? '' } }));

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/page.ts')).toBe('src/page.ts:1; used on lines 3, 7; no case ran line 7');
  });

  it('places a line by the commit where the file changed since, and marks no line of a text neither holds', async () => {
    const root = await used();
    await record(root);
    writeFileSync(join(root, 'src/page.ts'), `// One line above every use.\n${SOURCES['src/page.ts']}`);
    await reindexed();

    const moved = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(moved.out, 'src/page.ts')).toBe('src/page.ts:2; used on lines 4, 8; no case ran line 8');

    await record(root);
    writeFileSync(join(root, 'src/page.ts'), SOURCES['src/page.ts'] ?? '');
    await reindexed();

    const stale = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(stale.out, 'src/page.ts')).toBe('src/page.ts:1; used on lines 3, 7');
    expect(stale.out).toContain('src/page.ts');
    expect(stale.out).toMatch(/\nNot every use line was looked up: .*the text of src\/page\.ts/u);
  });

  it('places a line by the text a landing kept, where the file changed again and no commit holds what the cases ran over', async () => {
    const above = (lines: number): string => `${'// One line above every use.\n'.repeat(lines)}${SOURCES['src/page.ts']}`;
    const root = await used({ edited: { 'src/page.ts': above(1) } });
    await record(root);
    await kept(root, 'src/page.ts');
    writeFileSync(join(root, 'src/page.ts'), above(3));
    await reindexed();

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/page.ts')).toBe('src/page.ts:4; used on lines 6, 10; no case ran line 10');
    expect(answered.out).toContain('\nNot every use line was looked up: no recording holds src/idle.ts.');
    const covering = await run(['covering', '--file', 'src/page.ts', '--line', '10']);
    expect(covering.out).toContain('No named test covered line 10');
  });

  it('places a line of a file `.gitattributes` calls binary, by the commit and by a kept text', async () => {
    const above = (lines: number): string => `${'// One line above every use.\n'.repeat(lines)}${SOURCES['src/page.ts']}`;
    const binary = { '.gitattributes': '*.ts binary\n' };
    const committed = await used({ more: binary });
    await record(committed);
    writeFileSync(join(committed, 'src/page.ts'), above(3));
    await reindexed();
    expect(rowOf((await run(['ask', 'uses', '--name', 'format'])).out, 'src/page.ts')).toBe('src/page.ts:4; used on lines 6, 10; no case ran line 10');

    const covering = await run(['covering', '--file', 'src/page.ts', '--line', '10']);
    expect(covering.out).toContain('No named test covered line 10');

    const landed = await used({ more: binary, edited: { 'src/page.ts': above(1) } });
    await record(landed);
    await kept(landed, 'src/page.ts');
    writeFileSync(join(landed, 'src/page.ts'), above(3));
    await reindexed();
    expect(rowOf((await run(['ask', 'uses', '--name', 'format'])).out, 'src/page.ts')).toBe('src/page.ts:4; used on lines 6, 10; no case ran line 10');
  });

  it.each([
    { was: 'one no case ran', file: 'src/menu.ts', from: 'function menu(', to: 'function dish(' },
    { was: 'one a case ran', file: 'src/page.ts', from: 'function page(', to: 'function sheet(' },
  ])('says it does not know whether a case ran a line whose function was renamed, $was, as covering does', async ({ file, from, to }) => {
    const root = await used();
    await record(root);
    writeFileSync(join(root, file), readFileSync(join(root, file), 'utf8').replace(from, to));
    await reindexed();

    const answered = await run(['ask', 'uses', '--name', 'format']);

    const why = `the record does not say which code of ${file} as it is now is the recorded one`;
    expect(rowOf(answered.out, file)).not.toMatch(/line 3 is a hole|no case ran line 3/);
    expect(answered.out).toContain(why);
    const covering = await run(['covering', '--file', file, '--line', '3']);
    expect(covering.out).toContain(why);
  });

  it('marks a line of an edited function no case ran, below lines written in it, as covering does', async () => {
    const root = await used();
    await record(root, { blocks: { 'src/menu.ts': [{ ...region('function', 'menu', 2, 4, []), path: 'entry' }] } });
    writeFileSync(join(root, 'src/menu.ts'), SOURCES['src/menu.ts']!.replace("  return format('menu');", "  void 0;\n  return format('menu');"));
    await reindexed();

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/menu.ts')).toBe('src/menu.ts:1; used on line 4; line 4 is a hole: a case that could have reached it stopped first');
    const covering = await run(['covering', '--file', 'src/menu.ts', '--line', '4']);
    expect(covering.out).toContain('a hole');
  });

  it('calls a line a hole where the stopped case that reached its file entered only a function an edit removed, as covering does', async () => {
    const root = await used();
    await record(root, { blocks: { 'src/member.ts': [region('function', 'first', 2, 4, [2]), region('function', 'second', 5, 7, [])] } });
    writeFileSync(join(root, 'src/member.ts'), SOURCES['src/member.ts']!.split('\n').filter((_, at) => at < 1 || at > 3).join('\n'));
    await reindexed();

    const answered = await run(['ask', 'uses', '--name', 'Port.send']);

    expect(rowOf(answered.out, 'src/member.ts')).toContain('line 3 is a hole: a case that could have reached it stopped first');
    const line = await run(['covering', '--file', 'src/member.ts', '--line', '3']);
    expect(line.out).toContain('a hole');
    const file = JSON.parse((await run(['covering', '--file', 'src/member.ts', '--format', 'json'])).out);
    expect(JSON.stringify(file)).toContain('"state":"hole"');
  });

  it('names a use line written since its file was recorded, and marks the lines the recording holds', async () => {
    const root = await used();
    await record(root);
    writeFileSync(join(root, 'src/page.ts'), `${SOURCES['src/page.ts']}\nexport const added = format('added');\n`);
    await reindexed();

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/page.ts')).toMatch(/^src\/page\.ts:1; used on lines 3, 7, \d+; no case ran line 7$/u);
    expect(answered.out).toMatch(/\nNot every use line was looked up: no recording holds src\/idle\.ts; src\/page\.ts:\d+ was written since the file was recorded\./u);
  });

  it('marks no line of a file edited since the index was built', async () => {
    const root = await used();
    await record(root);
    writeFileSync(join(root, 'src/page.ts'), `// One line above every use.\n${SOURCES['src/page.ts']}`);

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/page.ts')).toBe('src/page.ts:1; used on lines 3, 7');
    expect(answered.out).toMatch(/\nNot every use line was looked up: .*src\/page\.ts/u);
  });

  describe('over two suites', () => {
    const more = { 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' }, stories: { kind: 'unit' } } }) };

    it('leaves unmarked a line either suite ran', async () => {
      const root = await used({ more });
      await record(root, { suite: 'unit', entered: [] });
      await record(root, { suite: 'stories' });

      const answered = await run(['ask', 'uses', '--name', 'format']);

      expect(rowOf(answered.out, 'src/page.ts')).toBe('src/page.ts:1; used on lines 3, 7; no case ran line 7');
    });

    it('marks no line that a suite recorded at a commit this checkout does not hold may have run', async () => {
      const root = await used({ more });
      await record(root, { suite: 'unit', entered: [] });
      await record(root, { suite: 'stories', commit: 'a'.repeat(40) });
      writeFileSync(join(root, 'src/page.ts'), `// One line above every use.\n${SOURCES['src/page.ts']}`);
      // The questions are published, and the exit code is for the walk over the commit no one can read.
      await reindexed(EXIT_OPERATOR);

      const answered = await run(['ask', 'uses', '--name', 'format']);

      expect(rowOf(answered.out, 'src/page.ts')).toBe('src/page.ts:2; used on lines 4, 8');
      expect(answered.out).toMatch(/\nNot every use line was looked up: .*aaaaaaaaaaaa/u);
    });

    it('names a suite whose recording does not read beside the lines it marks', async () => {
      const root = await used({ more });
      await record(root, { suite: 'unit' });
      await record(root, { suite: 'stories' });
      writeFileSync(recordingOf(root, 'stories'), 'not a recording');

      const corrupt = await run(['ask', 'uses', '--name', 'format']);

      expect(rowOf(corrupt.out, 'src/page.ts')).toBe('src/page.ts:1; used on lines 3, 7; no case ran line 7');
      expect(corrupt.out).toMatch(/\nNot every recording was read: .*suite stories/u);

      rmSync(recordingOf(root, 'stories'));

      const missing = await run(['ask', 'uses', '--name', 'format']);

      expect(missing.out).toMatch(/\nNot every recording was read: .*suite stories/u);
    });

    it('names a suite whose cases do not read beside the lines another marks', async () => {
      const root = await used({ more });
      await record(root, { suite: 'unit' });
      await record(root, { suite: 'stories' });
      const at = recordingOf(root, 'stories');
      const damaged = readFileSync(at);
      const name = damaged.indexOf('runs the mock');
      expect(name).toBeGreaterThan(0);
      damaged[name] = 0xff;
      writeFileSync(at, damaged);

      const answered = await run(['ask', 'uses', '--name', 'format']);

      expect(rowOf(answered.out, 'src/page.ts')).toBe('src/page.ts:1; used on lines 3, 7; no case ran line 7');
      expect(answered.out).toMatch(/\nNot every recording was read: .*suite stories/u);
    });

    it('names a suite whose recording does not read beside a file no other recording holds', async () => {
      const root = await used({ more });
      await record(root, { suite: 'unit' });
      await record(root, { suite: 'stories' });
      writeFileSync(recordingOf(root, 'stories'), 'not a recording');

      const answered = await run(['ask', 'uses', '--name', 'format', '--consumer', 'src/idle.ts']);

      expect(answered.out).not.toContain('no case ran');
      expect(answered.out).toContain('\nNot every use line was looked up: no recording holds src/idle.ts.');
      expect(answered.out).toMatch(/\nNot every recording was read: .*suite stories/u);
    });
  });

  it('marks no line of a file whose recording names no text for it, and closes with that file', async () => {
    const root = await used();
    await record(root, { textless: ['src/page.ts'] });

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/page.ts')).toBe('src/page.ts:1; used on lines 3, 7');
    expect(rowOf(answered.out, 'src/menu.ts')).toContain('line 3 is a hole');
    expect(answered.out).toMatch(/\nNot every use line was looked up: .*names no text for src\/page\.ts/u);
  });

  it('says once that there is no recording, and marks no line', async () => {
    await used();

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(rowOf(answered.out, 'src/page.ts')).toBe('src/page.ts:1; used on lines 3, 7');
    expect(answered.out.split('No recording was read').length).toBe(2);
    expect(answered.out).not.toContain('no case ran');
  });
});
