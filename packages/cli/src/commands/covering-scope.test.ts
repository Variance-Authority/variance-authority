import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { readFlags } from '../args.js';
import { parseCoveringArgs } from '../covering-args.js';
import { OperatorError } from '../exit.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { encodeExecutionIndex, writeTestCoverage } from '@variance-authority/sense/test-selection';
import { covering } from './covering.js';
import { formatCovering } from './covering-text.js';
import { keepCases } from './covering-scope.js';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';

const NOW = Date.parse('2026-10-28T12:00:00.000Z');

const INDEX = {
  tests: [
    { id: 'total.test.ts > discounts', file: 'total.test.ts', name: 'discounts' },
    { id: 'flow.test.tsx > checks out', file: 'flow.test.tsx', name: 'checks out' },
    { id: 'e2e/cart.test.ts > empties', file: 'e2e/cart.test.ts', name: 'empties' },
  ],
  modules: [{
    file: 'src/total.ts',
    blocks: [
      {
        kind: 'function', name: 'applyDiscount', path: 'entry', startLine: 10, endLine: 20,
        source: true, crossings: [{ test: 0, distance: 0 }, { test: 1, distance: 0 }],
      },
      {
        kind: 'function', name: 'round', path: 'entry', startLine: 30, endLine: 34,
        source: true, crossings: [{ test: 1, distance: 0 }],
      },
    ],
  }],
};

/** A record keeping the index as a run leaves it, with the last run named in it when given. */
async function recorded(last?: { readonly cases: readonly string[]; readonly commit?: string } | 'unreadable'): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'variance-covering-scope-'));
  const file = join(dir, 'coverage.bin');
  await writeTestCoverage(file, { version: 3, instrumentation: INSTRUMENTATION_ID, tests: [], modules: [] }, {
    index: encodeExecutionIndex(INDEX),
    ...(last === undefined ? {} : {
      last: Buffer.from(last === 'unreadable' ? '{' : JSON.stringify({ at: '2026-09-25T00:00:00.000Z', files: [], ...last })),
    }),
  });
  return file;
}

function parse(argv: readonly string[]) {
  return parseCoveringArgs(readFlags(argv, 'covering', flagsFor('covering'), synopsisFor('covering')));
}

describe('a test read alone', () => {
  it('answers from the cases of the last run, and says so before anything else', async () => {
    const execution = await recorded({ cases: ['total.test.ts > discounts'], commit: 'abcdef0123456789' });

    const answer = await covering(parse(['--file', 'src/total.ts', '--cases', 'last', '--execution', execution]));

    expect(answer.scope).toEqual({ cases: 'last', tests: ['total.test.ts > discounts'], at: 'abcdef0123456789' });
    expect(answer.ranges?.map((range) => [range.startLine, range.tests.map((test) => test.id)])).toEqual([
      [10, ['total.test.ts > discounts']],
      [30, []],
    ]);
    const text = formatCovering(answer, 'text', Date.now());
    expect(text.split('\n')[0]).toBe('Read from the 1 case of the last run at abcdef012345, not the whole suite.');
    expect(JSON.parse(formatCovering(answer, 'json', Date.now())).scope.tests).toEqual(['total.test.ts > discounts']);
  });

  it('leaves the endpoints a case asked out of the answer, which says what covers the line', async () => {
    const execution = await recorded();
    const answer = await covering(parse(['--file', 'src/total.ts', '--line', '31', '--execution', execution]));

    const asked = { ...answer, tests: answer.tests!.map((test) => ({ ...test, endpoints: [{ method: 'GET', path: '/api/cart' }] })) };
    expect(formatCovering(asked, 'json', NOW)).toBe(formatCovering(answer, 'json', NOW));
  });

  it('answers from every case of one test file', async () => {
    const execution = await recorded();

    const answer = await covering(parse(['--file', 'src/total.ts', '--line', '31', '--cases', 'flow.test.tsx', '--execution', execution]));

    expect(answer.tests?.map((test) => test.id)).toEqual(['flow.test.tsx > checks out']);
    expect(answer.scope).toEqual({ cases: 'flow.test.tsx', tests: ['flow.test.tsx > checks out'] });
  });

  it.each(['app/e2e/cart.test.ts', 'e2e/flow.test.tsx'])(
    'refuses `%s`, a test file the index holds no case of, and names no other path',
    async (cases) => {
      const execution = await recorded();

      const asked = covering(parse(['--file', 'src/total.ts', '--cases', cases, '--execution', execution]));

      await expect(asked).rejects.toThrow(/names no test file the index holds a case of\.$/);
      await expect(asked).rejects.not.toThrow(/`(e2e\/cart|flow)\.test\.tsx?`/);
    },
  );

  it('refuses `last` when no run named itself in the record', async () => {
    const execution = await recorded();

    const asked = covering(parse(['--file', 'src/total.ts', '--cases', 'last', '--execution', execution]));

    await expect(asked).rejects.toThrow(OperatorError);
    await expect(asked).rejects.toThrow(`from the record \`${execution}\`, and it names none, so which of its cases the last run wrote is not recorded. Without \`--cases\`, the answer reads every case the record holds.`);
    await expect(asked).rejects.not.toThrow(/run a test file|ask again/);
  });

  it('refuses `last` when what the record says of the last run does not read, and never calls it unnamed', async () => {
    const execution = await recorded('unreadable');

    const asked = covering(parse(['--file', 'src/total.ts', '--cases', 'last', '--execution', execution]));

    await expect(asked).rejects.toThrow(OperatorError);
    await expect(asked).rejects.toThrow(`from the record \`${execution}\`, and what the record says of that run could not be read.`);
    await expect(asked).rejects.not.toThrow(/names none/);
  });

  it('renumbers the crossings of the cases it keeps', () => {
    const kept = keepCases(INDEX, new Set(['flow.test.tsx > checks out']));

    expect(kept.tests.map((test) => test.id)).toEqual(['flow.test.tsx > checks out']);
    expect(kept.modules[0]!.blocks.map((block) => block.crossings.map((crossing) => crossing.test))).toEqual([[0], [0]]);
  });
});
