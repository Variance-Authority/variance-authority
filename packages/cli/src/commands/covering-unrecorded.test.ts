import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';

async function ask(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => (out += text), err: (text) => (err += text) });
  return { code, out, err };
}

describe('a project nothing was recorded in', () => {
  it('is refused as `unrecorded` on the stream a program parses with its Record gap, and in a sentence on stderr', async () => {
    const root = await mkdtemp(join(tmpdir(), 'variance-unrecorded-'));
    const answer = await ask(['covering', '--file', 'src/total.ts', '--root', root, '--format', 'json']);

    expect(answer.code).toBe(2);
    expect(JSON.parse(answer.out)).toEqual({
      refused: 'unrecorded',
      gap: { question: 'which tests ran it', scope: 'src/total.ts', known: 'no run is recorded', reason: 'absent', remedy: 'record', run: {}, next: [] },
    });
    expect(answer.err).toMatch(/^nothing is recorded in .*\nGap \(absent\) on src\/total\.ts: which tests ran it\. Known: no run is recorded\.\nNext, Record, at a cost no record counts:\n {2}Wire the suite's producer and record one run of it: that first run is the record\.\n/u);
  });

  it('names the function and the first recording needed in an unrecorded refusal', async () => {
    const root = await mkdtemp(join(tmpdir(), 'variance-unrecorded-'));
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'src/total.ts'), 'export function total() { return 0; }\n');
    const scope = ['covering', '--file', 'src/total.ts', '--function', 'total', '--root', root];
    const structured = await ask([...scope, '--format', 'json']);
    const human = await ask(scope);

    expect(structured.code).toBe(2);
    expect(JSON.parse(structured.out)).toEqual({
      refused: 'unrecorded',
      gap: {
        question: 'which tests ran it', scope: 'function total of src/total.ts', known: 'no run is recorded',
        reason: 'absent', remedy: 'record', run: {}, next: [],
      },
    });
    expect(human.code).toBe(2);
    expect(human.out).toBe('');
    expect(human.err).toContain('Gap (absent) on function total of src/total.ts: which tests ran it.');
    expect(human.err).toContain("Wire the suite's producer and record one run of it");
  });

  it('prints nothing on stdout when a person asked', async () => {
    const root = await mkdtemp(join(tmpdir(), 'variance-unrecorded-'));
    const answer = await ask(['covering', '--file', 'src/total.ts', '--root', root]);

    expect(answer.code).toBe(2);
    expect(answer.out).toBe('');
  });
});
