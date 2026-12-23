import { variancePrecondition } from './precondition.js';
import { describe, expect, it } from 'vitest';
import {
  decodeExecutionIndex,
  encodeExecutionIndex,
  isEncodedExecutionIndex,
} from './execution-format.js';
import { CrossingSets } from './crossing-sets.js';
import { encodeAsSetExecutionIndex, encodeSetExecutionIndex } from './execution-set-format.js';
import type { ExecutionIndex } from './reverse.js';

describe('the execution index as columns', () => {
  it('returns the index it was handed, field for field', () => {
    const index = representative();
    expect(decodeExecutionIndex(encodeExecutionIndex(index))).toEqual(index);
  });

  it('keeps whether each case finished, stopped, or could not be told', () => {
    const index: ExecutionIndex = {
      tests: [
        { id: 'a.test.ts > one', file: 'a.test.ts', name: 'one', stopped: true },
        { id: 'a.test.ts > two', file: 'a.test.ts', name: 'two', stopped: false },
        { id: 'a.test.ts > three', file: 'a.test.ts', name: 'three' },
      ],
      modules: [],
    };
    expect(decodeExecutionIndex(encodeExecutionIndex(index)).tests).toEqual(index.tests);
  });

  it('keeps the difference between an unsaid loading and a denied one', () => {
    const index: ExecutionIndex = {
      tests: [{ id: 'a.test.ts > one', file: 'a.test.ts', name: 'one' }],
      modules: [
        {
          file: 'src/a.ts',
          blocks: [
            {
              kind: 'module',
              name: 'src/a.ts',
              path: 'src/a.ts',
              startLine: 1,
              endLine: 9,
              source: true,
              crossings: [
                { test: 0, distance: 0 },
                { test: 0, distance: 1, loaded: false },
                { test: 0, distance: 2, loaded: true },
              ],
            },
          ],
        },
      ],
    };

    const back = decodeExecutionIndex(encodeExecutionIndex(index));
    expect(back).toEqual(index);
    expect('loaded' in back.modules[0]!.blocks[0]!.crossings[0]!).toBe(false);
  });

  it('keeps a region flagged as having run while its module evaluated', () => {
    const index: ExecutionIndex = {
      tests: [{ id: 'a.test.ts > one', file: 'a.test.ts', name: 'one' }],
      modules: [{
        file: 'src/a.ts',
        blocks: [
          { kind: 'statement', name: 'RATE', path: 'statement#0', startLine: 1, endLine: 1, source: true, loaded: true, crossings: [] },
          { kind: 'function', name: 'total', path: 'total', startLine: 3, endLine: 5, source: true, crossings: [{ test: 0, distance: 0 }] },
        ],
      }],
    };

    const back = decodeExecutionIndex(encodeExecutionIndex(index));
    expect(back).toEqual(index);
    expect('loaded' in back.modules[0]!.blocks[1]!).toBe(false);
  });

  it('reads rows written before a region carried the flag as flagging nothing', () => {
    variancePrecondition('fixture', { record: 'older' });
    const index: ExecutionIndex = {
      tests: [{ id: 'a.test.ts > one', file: 'a.test.ts', name: 'one' }],
      modules: [{
        file: 'src/a.ts',
        blocks: [{ kind: 'function', name: 'total', path: 'total', startLine: 3, endLine: 5, source: true, crossings: [{ test: 0, distance: 0, loaded: true }] }],
      }],
    };
    const bytes = encodeExecutionIndex(index);
    const headerLength = bytes.readUInt32LE(0);
    const header = JSON.parse(bytes.toString('utf8', 4, 4 + headerLength).replace(/\0+$/u, '')) as { version: number };
    const older = Buffer.from(JSON.stringify({ ...header, version: 1 }).padEnd(headerLength, '\0'), 'utf8');
    expect(older.length).toBe(headerLength);

    expect(decodeExecutionIndex(Buffer.concat([bytes.subarray(0, 4), older, bytes.subarray(4 + headerLength)])))
      .toEqual(index);
  });

  it('holds a module with no regions and a region nothing crossed', () => {
    const index: ExecutionIndex = {
      tests: [],
      modules: [
        { file: 'src/empty.ts', blocks: [] },
        {
          file: 'src/cold.ts',
          blocks: [
            { kind: 'function', name: 'cold', path: 'src/cold.ts', startLine: 2, endLine: 4, source: false, crossings: [] },
          ],
        },
      ],
    };
    expect(decodeExecutionIndex(encodeExecutionIndex(index))).toEqual(index);
  });

  it('costs a fraction of the JSON spelling of the same relation', () => {
    const index = manyCrossings();
    const json = Buffer.byteLength(JSON.stringify(index));
    expect(encodeExecutionIndex(index).byteLength).toBeLessThan(json / 10);
  });

  it('tells its own bytes from a JSON index', () => {
    expect(isEncodedExecutionIndex(encodeExecutionIndex(representative()))).toBe(true);
    expect(isEncodedExecutionIndex(Buffer.from(JSON.stringify(representative()), 'utf8'))).toBe(false);
    expect(isEncodedExecutionIndex(Buffer.from('\n  {"tests":[]}', 'utf8'))).toBe(false);
  });

  it('reads a JSON index that opens on any JSON whitespace or a byte order mark', () => {
    const json = JSON.stringify(representative());
    for (const lead of ['\t', '\r\n', '﻿', '﻿ \t\r\n']) {
      expect(isEncodedExecutionIndex(Buffer.from(lead + json, 'utf8'))).toBe(false);
    }
  });

  it('tells its own bytes by their framing, whatever the low byte of the header length', () => {
    // A header length's low byte can spell `{`, a space or a newline; the frame still says columns.
    const encoded = encodeExecutionIndex(representative());
    for (const low of [0x7b, 0x20, 0x0a]) {
      expect(isEncodedExecutionIndex(reframed(encoded, low))).toBe(true);
    }
    // Only a header length that is a multiple of four leaves the columns word-aligned to decode.
    expect(decodeExecutionIndex(reframed(encoded, 0x20))).toEqual(representative());
  });

  /**
   * `bytes` with the header padded to the next length whose low byte is `low`,
   * the sections after it as they were.
   */
  function reframed(bytes: Buffer, low: number): Buffer {
    const held = bytes.readUInt32LE(0);
    const headerLength = (Math.floor(held / 0x100) + 1) * 0x100 + low;
    const prefix = Buffer.alloc(4);
    prefix.writeUInt32LE(headerLength);
    const padding = Buffer.alloc(headerLength - held);
    return Buffer.concat([prefix, bytes.subarray(4, 4 + held), padding, bytes.subarray(4 + held)]);
  }

  it('refuses a file it did not write', () => {
    expect(() => decodeExecutionIndex(Buffer.from('not an index'))).toThrow();
    const encoded = encodeExecutionIndex(representative());
    expect(() => decodeExecutionIndex(encoded.subarray(0, encoded.length - 32))).toThrow();
  });

  it('refuses a file holding a region that ends above its start', () => {
    const [module] = representative().modules;
    const [region] = module!.blocks;
    const bytes = encodeExecutionIndex({
      ...representative(),
      modules: [{ ...module!, blocks: [{ ...region!, startLine: 5, endLine: 4 }] }],
    });
    expect(() => decodeExecutionIndex(bytes)).toThrow('not a variance-authority execution index');
  });

  function representative(): ExecutionIndex {
    return {
      tests: [
        { id: 'a.test.ts > adds', file: 'a.test.ts', name: 'adds' },
        { id: 'a.test.ts > adds #2', file: 'a.test.ts', name: 'adds #2' },
        { id: 'b.test.ts > renders «ü»', file: 'b.test.ts', name: 'renders «ü»' },
      ],
      modules: [
        {
          file: 'src/add.ts',
          blocks: [
            {
              kind: 'module',
              name: 'src/add.ts',
              path: 'src/add.ts',
              startLine: 1,
              endLine: 12,
              source: true,
              crossings: [
                { test: 0, distance: 0, loaded: true },
                { test: 1, distance: 0, loaded: false },
              ],
            },
            {
              kind: 'function',
              name: 'add',
              path: 'src/add.ts',
              startLine: 3,
              endLine: 5,
              source: true,
              crossings: [{ test: 0, distance: 0 }],
            },
          ],
        },
        {
          file: 'src/render.tsx',
          blocks: [
            {
              kind: 'branch',
              name: 'render > if',
              path: 'src/render.tsx',
              startLine: 40,
              endLine: 44,
              source: false,
              crossings: [{ test: 2, distance: 3 }],
            },
          ],
        },
      ],
    };
  }

  function manyCrossings(): ExecutionIndex {
    const tests = Array.from({ length: 200 }, (_, at) => ({
      id: `suite/file-${at % 20}.test.ts > case ${at}`,
      file: `suite/file-${at % 20}.test.ts`,
      name: `case ${at}`,
    }));
    const modules = Array.from({ length: 50 }, (_, module) => ({
      file: `src/deep/nested/module-${module}.ts`,
      blocks: Array.from({ length: 10 }, (_, block) => ({
        kind: 'function',
        name: `member${block}`,
        path: `src/deep/nested/module-${module}.ts`,
        startLine: block * 7 + 1,
        endLine: block * 7 + 6,
        source: true,
        crossings: tests.map((_, test) => ({ test, distance: 0 })),
      })),
    }));
    return { tests, modules };
  }
});

describe('the duration each case carries', () => {
  const timed: ExecutionIndex = {
    tests: [
      { id: 'a.test.ts > one', file: 'a.test.ts', name: 'one', duration: 12 },
      { id: 'a.test.ts > two', file: 'a.test.ts', name: 'two', duration: 0 },
      { id: 'a.test.ts > three', file: 'a.test.ts', name: 'three' },
    ],
    modules: [],
  };

  it('is kept as the runner reported it, and a case with none stays without one', () => {
    const back = decodeExecutionIndex(encodeExecutionIndex(timed));

    expect(back.tests).toEqual(timed.tests);
    expect('duration' in back.tests[2]!).toBe(false);
  });

  it('is absent from every case of an index written before cases carried one', () => {
    variancePrecondition('fixture', { record: 'older' });
    const bytes = encodeExecutionIndex(timed);
    const headerLength = bytes.readUInt32LE(0);
    const header = JSON.parse(bytes.toString('utf8', 4, 4 + headerLength).replace(/\0+$/u, '')) as {
      version: number;
      sections: { name: string }[];
    };
    const sections = header.sections.filter((section) => section.name !== 'tests.duration');
    expect(sections.length).toBe(header.sections.length - 1);
    const older = Buffer.from(JSON.stringify({ version: 4, sections }).padEnd(headerLength, '\0'), 'utf8');

    const back = decodeExecutionIndex(Buffer.concat([bytes.subarray(0, 4), older, bytes.subarray(4 + headerLength)]));

    expect(back.tests.map((test) => 'duration' in test)).toEqual([false, false, false]);
  });
});

describe('the statement times of a cut case', () => {
  const paced: ExecutionIndex = {
    tests: [
      { id: 'a.test.ts > one', file: 'a.test.ts', name: 'one', duration: 260, times: [{ line: 4, time: 210_000 }, { line: 9, time: 3 }, { line: 5, time: 0 }, { line: 9_000, time: 40_000_000 }] },
      { id: 'a.test.ts > two', file: 'a.test.ts', name: 'two', duration: 3 },
    ],
    modules: [],
  };
  const sectionsOf = (bytes: Buffer): string[] => {
    const header = JSON.parse(bytes.toString('utf8', 4, 4 + bytes.readUInt32LE(0)).replace(/\0+$/u, '')) as { sections: { name: string }[] };
    return header.sections.map((section) => section.name);
  };

  it('is kept in either spelling, line by line in the order reached, and an uncut case stays without them, never at zero', () => {
    for (const bytes of [encodeExecutionIndex(paced), encodeAsSetExecutionIndex(paced)]) {
      const back = decodeExecutionIndex(bytes);
      expect(back.tests).toEqual(paced.tests);
      expect('times' in back.tests[1]!).toBe(false);
    }
  });

  it('keeps beside each statement what surrounded it, each figure absent where it was not read and kept where it held still', () => {
    const around: ExecutionIndex = {
      tests: [
        { id: 'a.test.ts > one', file: 'a.test.ts', name: 'one', times: [
          { line: 4, time: 210_000, load: 16.25, rss: 300, free: 0, added: 30_000 },
          { line: 9, time: 3, load: 16.25, rss: 300, free: 0, added: 0 },
          { line: 5, time: 400_000, load: 4.5, rss: 120, free: 2048, added: 7 },
        ] },
        { id: 'a.test.ts > two', file: 'a.test.ts', name: 'two', times: [{ line: 3, time: 10, rss: 90, free: 12 }] },
        { id: 'a.test.ts > three', file: 'a.test.ts', name: 'three', times: [{ line: 3, time: 10 }] },
      ],
      modules: [],
    };

    for (const bytes of [encodeExecutionIndex(around), encodeAsSetExecutionIndex(around)]) {
      expect(decodeExecutionIndex(bytes).tests).toEqual(around.tests);
    }
  });

  it('adds no section to an index none of whose cases was timed, which is how an older record reads', () => {
    const untimed: ExecutionIndex = { tests: paced.tests.map(({ times: _, ...test }) => test), modules: [] };

    for (const bytes of [encodeExecutionIndex(untimed), encodeAsSetExecutionIndex(untimed)]) {
      expect(sectionsOf(bytes)).not.toContain('times.blob');
      expect(decodeExecutionIndex(bytes).tests.map((test) => 'times' in test)).toEqual([false, false]);
    }
    for (const bytes of [encodeExecutionIndex(paced), encodeAsSetExecutionIndex(paced)]) {
      expect(sectionsOf(bytes)).toEqual(expect.arrayContaining(['times.blob', 'times.off']));
    }
  });
});

describe('the limit each case ran under', () => {
  const limited: ExecutionIndex = {
    tests: [
      { id: 'a.test.ts > one', file: 'a.test.ts', name: 'one', duration: 4900, limit: 5000 },
      { id: 'a.test.ts > two', file: 'a.test.ts', name: 'two', duration: 40000 },
    ],
    modules: [],
  };

  it('is kept beside the duration, and a case with none stays without one', () => {
    const back = decodeExecutionIndex(encodeExecutionIndex(limited));

    expect(back.tests).toEqual(limited.tests);
    expect('limit' in back.tests[1]!).toBe(false);
  });

  it('reads a zero or an endless limit as no limit, which is what a runner means by them', () => {
    const unbound = (limit: number) => decodeExecutionIndex(encodeExecutionIndex({
      tests: [{ id: 'a > b', file: 'a', name: 'b', limit }],
      modules: [],
    })).tests[0]!;

    expect('limit' in unbound(0)).toBe(false);
    expect('limit' in unbound(Number.POSITIVE_INFINITY)).toBe(false);
  });

  it('is absent from every case of an index written before cases carried one', () => {
    variancePrecondition('fixture', { record: 'older' });
    const bytes = encodeExecutionIndex(limited);
    const headerLength = bytes.readUInt32LE(0);
    const header = JSON.parse(bytes.toString('utf8', 4, 4 + headerLength).replace(/\0+$/u, '')) as {
      version: number;
      sections: { name: string }[];
    };
    const sections = header.sections.filter((section) => section.name !== 'tests.limit');
    expect(sections.length).toBe(header.sections.length - 1);
    const older = Buffer.from(JSON.stringify({ version: header.version, sections }).padEnd(headerLength, '\0'), 'utf8');

    const back = decodeExecutionIndex(Buffer.concat([bytes.subarray(0, 4), older, bytes.subarray(4 + headerLength)]));

    expect(back.tests.map((test) => 'limit' in test)).toEqual([false, false]);
    expect(back.tests[0]!.duration).toBe(4900);
  });
});

describe('the preconditions each case named', () => {
  const said: ExecutionIndex = {
    tests: [
      {
        id: 'a.test.ts > one', file: 'a.test.ts', name: 'one',
        said: JSON.stringify({ said: [
          ['fixture:flag', '"ff-on"', 'a.test.ts:4', 65535],
          ['fixture:retries', '3', 'a.test.ts:5', 1],
          ['fixture:seeded', 'true', 'a.test.ts:2', 0],
        ] }),
      },
      { id: 'a.test.ts > two', file: 'a.test.ts', name: 'two', said: '{"said":[]}' },
      { id: 'a.test.ts > three', file: 'a.test.ts', name: 'three' },
    ],
    modules: [],
  };

  it('keeps every name, value and site, a case that named none, and a case nobody listened to', () => {
    const back = decodeExecutionIndex(encodeAsSetExecutionIndex(said));

    expect(back.tests).toEqual(said.tests);
    expect(back.tests[1]!.said).toBe('{"said":[]}');
    expect('said' in back.tests[2]!).toBe(false);
  });

  it('writes no section when no case was listened to, so an older index reads as unmeasured', () => {
    const silent: ExecutionIndex = { tests: said.tests.map(({ said: _, ...test }) => test), modules: [] };
    const bytes = encodeAsSetExecutionIndex(silent);

    expect(bytes.toString('utf8')).not.toContain('tests.said');
    expect(decodeExecutionIndex(bytes).tests.map((test) => 'said' in test)).toEqual([false, false, false]);
  });

  it('crosses the set spelling the record lays its cases in', () => {
    const bytes = encodeSetExecutionIndex({ tests: said.tests, modules: [], sets: new CrossingSets(3).pool() });

    expect(decodeExecutionIndex(bytes).tests).toEqual(said.tests);
  });

  /** The bytes with the header rewritten, the columns where they were. */
  function withHeader(bytes: Buffer, edit: (sections: { name: string; length: number }[]) => void): Buffer {
    const headerLength = bytes.readUInt32LE(0);
    const header = JSON.parse(bytes.toString('utf8', 4, 4 + headerLength).replace(/\0+$/u, '')) as {
      sections: { name: string; length: number }[];
    };
    edit(header.sections);
    const rewritten = Buffer.from(JSON.stringify(header).padEnd(headerLength, '\0'), 'utf8');
    return Buffer.concat([bytes.subarray(0, 4), rewritten, bytes.subarray(4 + headerLength)]);
  }

  it('refuses a section that does not hold one entry per case', () => {
    const short = (sections: { name: string; length: number }[]) => {
      sections.find((section) => section.name === 'tests.said')!.length = 4;
    };
    const set = encodeSetExecutionIndex({ tests: said.tests, modules: [], sets: new CrossingSets(3).pool() });

    expect(() => decodeExecutionIndex(withHeader(set, short))).toThrow(/not a variance-authority execution index/);
  });

  it('refuses a limit column that does not hold one entry per case, in either spelling', () => {
    const short = (sections: { name: string; length: number }[]) => {
      sections.find((section) => section.name === 'tests.limit')!.length = 4;
    };
    const tests = [
      { id: 'a.test.ts > one', file: 'a.test.ts', name: 'one', limit: 5000 },
      { id: 'a.test.ts > two', file: 'a.test.ts', name: 'two', limit: 6000 },
    ];
    const rows = encodeExecutionIndex({ tests, modules: [] });
    const set = encodeSetExecutionIndex({ tests, modules: [], sets: new CrossingSets(3).pool() });

    expect(() => decodeExecutionIndex(withHeader(rows, short))).toThrow(/not a variance-authority execution index/);
    expect(() => decodeExecutionIndex(withHeader(set, short))).toThrow(/not a variance-authority execution index/);
  });

  it('refuses statement times whose offsets do not bound every case, in either spelling', () => {
    const short = (sections: { name: string; length: number }[]) => {
      sections.find((section) => section.name === 'times.off')!.length = 8;
    };
    const tests = [
      { id: 'a.test.ts > one', file: 'a.test.ts', name: 'one', times: [{ line: 4, time: 210 }] },
      { id: 'a.test.ts > two', file: 'a.test.ts', name: 'two' },
    ];
    const rows = encodeExecutionIndex({ tests, modules: [] });
    const set = encodeSetExecutionIndex({ tests, modules: [], sets: new CrossingSets(3).pool() });

    expect(() => decodeExecutionIndex(withHeader(rows, short))).toThrow(/not a variance-authority execution index/);
    expect(() => decodeExecutionIndex(withHeader(set, short))).toThrow(/not a variance-authority execution index/);
  });

  it('is refused by the row spelling, which has no place for a case whose crossing is not known', () => {
    const flagged: ExecutionIndex = {
      tests: [{ id: 'a.test.ts > one', file: 'a.test.ts', name: 'one' }],
      modules: [{ file: 'src/m.ts', blocks: [{ kind: 'function', name: 'f', path: 'f', startLine: 1, endLine: 2, source: true, crossings: [{ test: 0, distance: 0, overwritten: true }] }] }],
    };

    expect(() => encodeExecutionIndex(flagged)).toThrow(/src\/m\.ts .*row spelling cannot hold/);
  });

  it('is refused by the row spelling, which has no pool to lay it in, a case that said nothing included', () => {
    expect(() => encodeExecutionIndex(said)).toThrow(/row spelling cannot hold what a case said/);
    expect(() => encodeExecutionIndex({ tests: [said.tests[1]!], modules: [] })).toThrow(/row spelling cannot hold/);
  });
});
