import { describe, expect, it } from 'vitest';
const { decodeStory } = (await import('../../dist/story/decode.js')) as typeof import('./decode.js');

/** The format as it ships: built, because it `require`s its neighbours by the names the build gives them. */
const { caseStem, encodeStory, readingOf } = (await import('../../dist/story/format.cjs')).default as typeof import('./format.cjs');

const KEY = 'src/theme.test.ts\u0000shows the theme\u00001';

/** A tape of one case over two modules, after the tape was started again once the file loaded. */
function tape(notes: [number, string, string][], lines: [number, string, number, number, 1?][] = []) {
  return {
    tape: Int32Array.from([0, 1]), taped: 2, visits: 2, at: [0], keys: [KEY], notes, lines, unnoted: 0,
    rows: { ids: ['src/theme.ts', 'src/unvisited.ts'], counts: [2, 1], bases: [0, 2] },
    held: new Map([
      ['src/theme.ts', 'holds Theme=ref1 react.context'],
      ['src/unvisited.ts', 'holds never=ref2 Object'],
    ]),
  };
}

describe('what a story says a module holds', () => {
  it('opens each case with what every module it went through held when it loaded', () => {
    const story = decodeStory(encodeStory(tape([[1, KEY, 'handed theme=ref3 Object']]), KEY));

    expect(story.beforeNotes).toEqual([[0, 'holds Theme=ref1 react.context']]);
    expect(story.notes).toEqual([[1, 'handed theme=ref3 Object']]);
  });

  it('says it once when the module loaded inside the case', () => {
    const story = decodeStory(encodeStory(tape([[0, KEY, 'holds Theme=ref1 react.context']]), KEY));

    expect(story.beforeNotes).toEqual([]);
    expect(story.notes).toEqual([[0, 'holds Theme=ref1 react.context']]);
  });
});

describe('where a story says the case was', () => {
  it('carries the test lines beside the notes, a hook\'s marked, never as something said', () => {
    const lines: [number, string, number, number, 1?][] = [[0, '', 2, 0], [0, KEY, 3, 0], [1, KEY, 4, 0, 1]];
    const story = decodeStory(encodeStory(tape([], lines), KEY));

    expect(story.beforeLines).toEqual([[0, 2, 1]]);
    expect(story.lines).toEqual([[0, 3, 0], [1, 4, 0, 1]]);
    expect(story.notes).toEqual([]);
  });

  it('keeps a note said before a line at the same visit before it, counting the notes of the line\'s own part', () => {
    // The hook said one thing, the case another, then the case moved to line 4 without a visit between.
    const notes: [number, string, string][] = [[0, '', 'hooked'], [1, KEY, 'first'], [1, KEY, 'second']];
    const lines: [number, string, number, number, 1?][] = [[0, '', 2, 1], [1, KEY, 3, 2], [1, KEY, 4, 3]];
    const story = decodeStory(encodeStory(tape(notes, lines), KEY));

    expect(story.notes).toEqual([[1, 'first'], [1, 'second']]);
    expect(story.lines).toEqual([[1, 3, 1], [1, 4, 2]]);
    // What `src/theme.ts` held opens what came before, so the hook's line counts it too.
    expect(story.beforeNotes.map(([, text]) => text)).toEqual(['holds Theme=ref1 react.context', 'hooked']);
    expect(story.beforeLines).toEqual([[0, 2, 2]]);
  });

  it('reads a story written before lines were carried as one with none', () => {
    const story = decodeStory(encodeStory(tape([]), KEY));

    expect(story.lines).toEqual([]);
    expect(story.beforeLines).toEqual([]);
  });
});

describe('when a test\'s case ran', () => {
  it('keeps the ticks its own visits hold and its end, each at its place among them, the later of two at one place, and leaves the reader none to carry', () => {
    // Another case ran the visits at 2 and 3 between two stretches of this one; the tap ticked at 0, 2 and 4, and at 6 when read.
    const told = { ...tape([]), tape: Int32Array.from([0, 1, 0, 1, 0, 1]), taped: 6, visits: 6, at: [0, 2, 4], keys: [KEY, 'other', KEY], ticks: [0, 10, 2, 20.0004, 4, 30, 6, 40] };
    const bytes = encodeStory(told, KEY);
    const header = JSON.parse(new TextDecoder().decode(bytes.subarray(12, 12 + new DataView(bytes.buffer, bytes.byteOffset).getUint32(8, true)))) as { ticks: number[] };

    expect(header.ticks).toEqual([0, 10, 2, 30, 4, 40]);
    expect(decodeStory(bytes)).not.toHaveProperty('ticks');
  });
});

describe('a story whose bytes are damaged', () => {
  const stamped = { ...tape([]), stamps: Float64Array.from([5, 7]) };
  const refused = 'variance-authority: this is not a story this build writes';

  it('is refused where its header says it is longer than the bytes there are', () => {
    const bytes = encodeStory(tape([]), KEY);
    // Cut inside the header: as many bytes as the magic, the length and a little more.
    expect(() => decodeStory(bytes.subarray(0, bytes.indexOf('{') + 8))).toThrow(refused);
  });

  it('is refused where it ends part way through a visit, with or without stamps', () => {
    expect(decodeStory(encodeStory(stamped, KEY)).stamps).toEqual(Float64Array.from([5, 7]));
    for (const told of [tape([]), stamped]) {
      const bytes = encodeStory(told, KEY);
      expect(() => decodeStory(bytes.subarray(0, -1))).toThrow(refused);
    }
    // Four bytes are a whole visit of an unstamped story, and a third of a stamped one's.
    expect(decodeStory(encodeStory(tape([]), KEY).subarray(0, -4)).visits).toHaveLength(1);
    expect(() => decodeStory(encodeStory(stamped, KEY).subarray(0, -4))).toThrow(refused);
  });
});

describe('the case a reading is of', () => {
  it('is its file and name alone where no project ran it, and its project as well where one did', () => {
    expect(caseStem('a.test.ts', 'adds')).toBe(caseStem('a.test.ts', 'adds', undefined));
    expect(caseStem('a.test.ts', 'adds', 'chromium')).not.toBe(caseStem('a.test.ts', 'adds'));
    expect(caseStem('a.test.ts', 'adds', 'chromium')).not.toBe(caseStem('a.test.ts', 'adds', 'firefox'));
  });
});

describe('a reading\'s name', () => {
  const stem = '0123456789abcdef0123456789abcdef';
  it('says the process that wrote it, its cycle included, and how many readings that process wrote before it', () => {
    expect(readingOf(`${stem}.1797721182494-1653-2~1650-a.story`)).toMatchObject({ process: '1653~1650-a', place: 2 });
    expect(readingOf(`${stem}.1797721182494-1653-2.load.story`)).toMatchObject({ process: '1653~', place: 2, label: 'load' });
  });
  it('says no process where the name holds none', () => {
    expect(readingOf(`${stem}.story`)).toEqual({ stem });
    expect(readingOf(`${stem}.1797721182494.story`)).not.toHaveProperty('process');
  });
});
