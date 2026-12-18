import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { digestOfSha256 } from '@variance-authority/core/format';
import { describe, expect, it } from 'vitest';
import { native } from '../addon.js';
import { encodeTestCoverage } from '../test-selection/format.js';
import type { CoverageBlock } from '../test-selection/index.js';

/** Read from `dist/`: the story format `require`s its neighbours by the names the build gives them. */
const { decodeStory, encodeStory, EVALUATING } = (await import('../../dist/story/format.cjs')).default as typeof import('./format.cjs');
const { CALLBACK, functionAround, regionsOfStory } = (await import('../../dist/story/story-regions.js')) as typeof import('./story-regions.js');

const HEX = 'ab'.repeat(32);

const block = (ordinal: number, kind: CoverageBlock['kind'], name: string, path: string, owner?: number): CoverageBlock => ({
  ordinal, kind, digest: `b${ordinal}`, name, path, source: true, startLine: ordinal + 1, endLine: ordinal + 1, testFiles: [], ...(owner === undefined ? {} : { owner }),
});

/**
 * A story of `src/list.js` beside a record of it, written by the TypeScript writers: the module, `fill` with a loop,
 * a callback written inside the loop with a body of its own, and `size` written at the top; then a module the record
 * does not hold. Its visits go everywhere, one made while the module evaluated.
 */
function written(): string {
  const directory = join(mkdtempSync(join(tmpdir(), 'va-amplifiers-parity-')), 'coverage.stories');
  mkdirSync(directory);
  writeFileSync(join(directory, '..', 'coverage.bin'), encodeTestCoverage({
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: [],
    modules: [{
      file: 'src/list.js',
      sourceDigest: digestOfSha256(HEX),
      instrumented: true,
      blocks: [
        block(0, 'module', '', 'module'),
        block(1, 'function', 'fill', 'entry', 0),
        block(2, 'loop', 'fill', 'for#0/body', 1),
        block(3, 'function', 'fill/map.arg0', 'entry', 2),
        block(4, 'branch', 'fill/map.arg0', 'if#0/then', 3),
        block(5, 'function', 'size', 'entry', 0),
      ],
    }],
  }));
  const key = 'src/list.test.js\u0000fills\u00001';
  const visits = [0 | EVALUATING, 1, 2, 3, 4, 3, 2, 3, 4, 5, 6, 7, 1, 5, 2, 0];
  const bytes = encodeStory(
    {
      tape: Int32Array.from(visits), taped: visits.length, visits: visits.length, at: [0], keys: [key], notes: [], lines: [], unnoted: 0, held: new Map(),
      rows: { ids: [`src/list.js@${HEX}`, `src/gone.js@${'cd'.repeat(32)}`], counts: [6, 2], bases: [0, 6] },
    },
    key,
  );
  const path = join(directory, 'fills.story');
  writeFileSync(path, bytes);
  return path;
}

/** FNV-1a over 64 bits, as `story_functions` in `native/src/story_amplifiers_napi.rs` spells it. */
function fnv(text: string): string {
  let hash = 0xcbf29ce484222325n;
  for (const byte of Buffer.from(text, 'utf8')) hash = ((hash ^ BigInt(byte)) * 0x100000001b3n) & 0xffffffffffffffffn;
  return hash.toString(16).padStart(16, '0');
}

/** Each visit's function as TypeScript reads a story: its row, the function's entry, whether it is that entry, written in a call, inside which, and the region it is written in. */
function placedInTypeScript(path: string): { visits: number; digest: string } {
  const story = decodeStory(readFileSync(path));
  const { regions } = regionsOfStory(path, story);
  const lines: string[] = [];
  story.rows.forEach(([, count], row) => {
    const held = regions[row];
    for (let ordinal = 0; ordinal < count; ordinal += 1) {
      if (held === undefined) {
        lines.push(`${row}\t-\n`);
        continue;
      }
      const around = functionAround(held, ordinal);
      const owner = held[around]!.owner;
      const outer = owner === undefined ? '-' : String(functionAround(held, owner));
      lines.push(`${row}\t${around}\t${around === ordinal ? 1 : 0}\t${CALLBACK.test(held[around]!.name) ? 1 : 0}\t${outer}\t${held[ordinal]!.owner ?? '-'}\n`);
    }
  });
  return { visits: story.visits.length, digest: fnv(Array.from(story.visits, (visit) => lines[visit & ~EVALUATING] ?? '?\n').join('')) };
}

describe('a story read by the addon for --amplifiers', () => {
  it('places every visit in the function TypeScript places it in, and counts the same visits', () => {
    const path = written();
    const read = native()?.storyFunctions;
    expect(read, 'the addon reads a story for --amplifiers').toBeDefined();
    expect(read!(path)).toEqual(placedInTypeScript(path));
  });
});
