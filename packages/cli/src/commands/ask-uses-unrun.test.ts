import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN } from '../exit.js';
import { usedAndRecorded } from './ask-uses-unrun.fixture.js';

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
    await usedAndRecorded();

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(rowOf(answered.out, 'src/page.ts')).toBe('src/page.ts:1; used on lines 3, 7; no case ran line 7');
    const covering = await run(['covering', '--file', 'src/page.ts', '--line', '7']);
    expect(covering.out).toContain('No named test covered line 7');
  });

  it('calls a line a stopped case could have reached a hole, as covering does', async () => {
    await usedAndRecorded();

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/menu.ts')).toBe('src/menu.ts:1; used on line 3; line 3 is a hole: a case that could have reached it stopped first');
    const covering = await run(['covering', '--file', 'src/menu.ts', '--line', '3']);
    expect(covering.out).toContain('a hole');
  });

  it('leaves unmarked a line that ran while its file loaded, though a callback starting on it never ran', async () => {
    await usedAndRecorded();

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/checks.ts')).toBe('src/checks.ts:1; used on line 2');
  });

  it('names once the lines no recording holds, and marks none of them', async () => {
    const root = await usedAndRecorded();
    writeFileSync(join(root, 'src/menu.ts'), readFileSync(join(root, 'src/menu.ts'), 'utf8').replace("format('menu')", "format('menus')"));
    const indexed = await run(['index']);
    expect(indexed.code).toBe(EXIT_CLEAN);

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect(rowOf(answered.out, 'src/idle.ts')).toBe('src/idle.ts:1; used on line 3');
    expect(rowOf(answered.out, 'src/menu.ts')).toBe('src/menu.ts:1; used on line 3');
    expect(answered.out).toContain('\nNot in the recording: src/idle.ts:3, src/menu.ts:3.');
  });

  it('says once that there is no recording, and marks no line', async () => {
    await usedAndRecorded({ recording: false });

    const answered = await run(['ask', 'uses', '--name', 'format']);

    expect([answered.code, answered.err]).toEqual([EXIT_CLEAN, '']);
    expect(rowOf(answered.out, 'src/page.ts')).toBe('src/page.ts:1; used on lines 3, 7');
    expect(answered.out.split('No recording was read').length).toBe(2);
    expect(answered.out).not.toContain('no case ran');
  });
});
