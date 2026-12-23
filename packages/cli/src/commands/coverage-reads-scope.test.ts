import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, realpath, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { decodeExecutionIndex, encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import '../bin.fixture.js';
import { main } from '../bin.js';

// Stood in for to count the whole decodes a count asks for; every answer is the real one.
vi.mock('@variance-authority/sense/execution', async (original) => {
  const actual = await original<typeof import('@variance-authority/sense/execution')>();
  return { ...actual, decodeExecutionIndex: vi.fn(actual.decodeExecutionIndex) };
});

type Index = Parameters<typeof encodeAsSetExecutionIndex>[0];

const PAY_BASE = 'export function charge() {\n  return 1;\n}\n\nexport function refund() {\n  return 2;\n}\n';
const PAY_NOW = 'export function charge() {\n  return 1;\n}\n\nexport function refund() {\n  return 3;\n}\n';
const FILES: Record<string, string> = {
  'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } }, entrypoints: { 'apps/main': ['src/main.ts'] } }),
  'apps/main/src/main.ts': "import { charge } from './pay';\ncharge();\n",
  'apps/main/src/pay.ts': PAY_BASE,
  'apps/main/src/main.test.ts': "import './main';\n",
  'libs/far/far.ts': 'export function far() {\n  return 1;\n}\n',
  'libs/far/far.test.ts': "import './far';\n",
};

function region(name: string, startLine: number, endLine: number, tests: readonly number[]) {
  return { kind: 'function', name, path: name, startLine, endLine, source: true, crossings: tests.map((test) => ({ test, distance: 0 })) };
}

const CASES = [
  { id: 'm1', file: 'apps/main/src/main.test.ts', name: 'charges', stopped: false, duration: 12 },
  { id: 'm2', file: 'apps/main/src/main.test.ts', name: 'refunds', stopped: false, duration: 30 },
  { id: 'f', file: 'libs/far/far.test.ts', name: 'far', stopped: false, duration: 7 },
];

// Out of scope, `libs/far/far.ts` holds the crossings `--from apps/main` never counts.
const FAR = { file: 'libs/far/far.ts', blocks: [region('far', 1, 3, [2])] };

const BASE: Index = {
  tests: CASES,
  modules: [
    { file: 'apps/main/src/main.ts', blocks: [region('main', 1, 2, [0, 1])] },
    { file: 'apps/main/src/pay.ts', blocks: [region('charge', 1, 3, [0]), region('refund', 5, 7, [1])] },
    FAR,
  ],
};

// `refund` lost the case that ran it, and `far` gained one no scope counts.
const NOW: Index = {
  tests: CASES,
  modules: [
    { file: 'apps/main/src/main.ts', blocks: [region('main', 1, 2, [0, 1])] },
    { file: 'apps/main/src/pay.ts', blocks: [region('charge', 1, 3, [0, 1]), region('refund', 5, 7, [])] },
    { ...FAR, blocks: [region('far', 1, 3, [0, 2])] },
  ],
};

let cache: string;
let previous: string | undefined;
let repo: string;
let base: string;

const git = (...args: string[]) =>
  execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@t', ...args], { cwd: repo, encoding: 'utf8' }).trim();

/** `index` in the set spelling a recorder writes, kept in the record at `at`. */
async function record(at: string, index: Index, last?: { readonly commit: string; readonly files: readonly string[] }): Promise<void> {
  await mkdir(dirname(at), { recursive: true });
  const cases = { index: encodeAsSetExecutionIndex(index), ...(last === undefined ? {} : { last: Buffer.from(JSON.stringify(last)) }) };
  await writeTestCoverage(at, { version: 3, instrumentation: 'fixture-instrumentation', tests: [], modules: [] }, cases);
}

async function ask(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => (out += text), err: (text) => (err += text) });
  return { code, out, err };
}

beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), 'variance-coverage-scope-cache-'));
  previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  repo = await realpath(await mkdtemp(join(tmpdir(), 'variance-coverage-scope-')));
  execFileSync('git', ['init', '--quiet', repo]);
  for (const [file, text] of Object.entries(FILES)) {
    await mkdir(dirname(join(repo, file)), { recursive: true });
    await writeFile(join(repo, file), text);
  }
  git('add', '.');
  git('commit', '--quiet', '-m', 'base');
  base = join(await mkdtemp(join(tmpdir(), 'variance-coverage-scope-base-')), 'unit.bin');
  await record(base, BASE, { commit: git('rev-parse', 'HEAD'), files: [] });
  await writeFile(join(repo, 'apps/main/src/pay.ts'), PAY_NOW);
  const cwd = process.cwd();
  process.chdir(repo);
  try {
    const indexed = await ask(['index']);
    if (indexed.code !== 0) throw new Error(`variance index failed in ${repo}: ${indexed.out}\n${indexed.err}`);
  } finally {
    process.chdir(cwd);
  }
  await record(testCoverageFile(repo, { suite: 'unit' }), NOW);
});

afterAll(async () => {
  if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
  await rm(cache, { recursive: true, force: true });
  await rm(repo, { recursive: true, force: true });
  await rm(dirname(base), { recursive: true, force: true });
});

afterEach(() => {
  vi.clearAllMocks();
});

/** The answer with the paths and the commit a run of the fixture makes up written as names. */
function named(text: string): string {
  const head = git('rev-parse', 'HEAD');
  return text.replaceAll(cache, '<cache>').replace(/test-selection\/[0-9a-f]{32}\//gu, 'test-selection/<checkout>/').replaceAll(base, '<base>').replaceAll(repo, '<repo>').replaceAll(head, '<head>').replaceAll(head.slice(0, 8), '<head>');
}

describe('coverage of what `--from` reaches, against a base', () => {
  const argv = () => ['coverage', '--root', repo, '--suite', 'unit', '--against', base, '--from', 'apps/main', '--fan-in'];

  it('counts the regions in scope, the change since the base, and each file\'s fan-in with its time', async () => {
    const answer = await ask([...argv(), '--format', 'json']);

    expect(answer.code, answer.err).toBe(0);
    const said = JSON.parse(named(answer.out)) as Record<string, unknown>;
    expect({ count: said['count'], suites: said['suites'], base: said['base'], fanIn: said['fanIn'] }).toMatchInlineSnapshot(`
      {
        "base": {
          "files": 2,
          "load": 0,
          "none": 0,
          "overlap": {
            "alone": {
              "unit": 3,
            },
            "several": 0,
          },
          "regions": 3,
          "run": 3,
          "suites": [
            {
              "kind": "unit",
              "load": 0,
              "name": "unit",
              "regions": 3,
              "run": 3,
            },
          ],
          "unjoined": 0,
        },
        "count": {
          "files": 2,
          "load": 0,
          "none": 1,
          "over": {
            "notKnown": 2,
            "older": 0,
            "this": 0,
            "why": [
              "no runs record lies beside the record, so where its tests ran is not known",
            ],
          },
          "overlap": {
            "alone": {
              "unit": 2,
            },
            "several": 0,
          },
          "regions": 3,
          "run": 2,
          "suites": [
            {
              "kind": "unit",
              "load": 0,
              "name": "unit",
              "over": {
                "notKnown": 2,
                "older": 0,
                "this": 0,
              },
              "regions": 3,
              "run": 2,
            },
          ],
          "unjoined": 0,
        },
        "fanIn": {
          "files": [
            {
              "by": {
                "unit": 1,
              },
              "duration": 0.8571428571428571,
              "entered": 1,
              "file": "apps/main/src/main.ts",
              "median": 1,
              "one": 1,
              "peak": 1,
              "regions": 1,
              "run": 1,
              "share": 0.5,
              "testFiles": 2,
            },
            {
              "by": {
                "unit": 1,
              },
              "duration": 0.8571428571428571,
              "entered": 1,
              "file": "apps/main/src/pay.ts",
              "median": 1,
              "one": 1,
              "peak": 1,
              "regions": 2,
              "run": 1,
              "share": 0.5,
              "testFiles": 2,
            },
          ],
          "kinds": [
            {
              "kind": "unit",
              "max": 1,
              "median": 1,
              "one": 2,
              "p90": 1,
              "regions": 2,
              "testFiles": 2,
            },
          ],
        },
        "suites": [
          {
            "base": {
              "change": {
                "arrived": {
                  "files": [],
                  "regions": 0,
                  "run": 0,
                },
                "deleted": {
                  "regions": 0,
                  "run": 0,
                },
                "departed": {
                  "files": [],
                  "ran": [],
                  "regions": 0,
                  "run": 0,
                },
                "files": [
                  {
                    "file": "apps/main/src/pay.ts",
                    "started": 0,
                    "stopped": 1,
                  },
                ],
                "gained": 0,
                "hidden": 0,
                "lost": 1,
                "testFiles": [
                  {
                    "entered": [],
                    "file": "apps/main/src/main.test.ts",
                    "left": [
                      {
                        "endLine": 7,
                        "file": "apps/main/src/pay.ts",
                        "kind": "function",
                        "name": "refund",
                        "startLine": 5,
                      },
                    ],
                  },
                ],
                "thinned": 0,
                "unknownBefore": 0,
                "unmeasured": 0,
                "unplaced": {
                  "base": {
                    "regions": 0,
                    "run": 0,
                  },
                  "now": {
                    "regions": 0,
                    "run": 0,
                  },
                },
                "written": {
                  "regions": 0,
                  "run": 0,
                },
              },
              "commit": "<head>",
              "from": "<base>",
            },
            "from": "<cache>/test-selection/<checkout>/suites/unit/coverage.bin",
            "kind": "unit",
            "suite": "unit",
          },
        ],
      }
    `);
  });

  it('prints the same count as text', async () => {
    const answer = await ask(argv());

    expect(answer.code, answer.err).toBe(0);
    expect(named(answer.out)).toMatchInlineSnapshot(`
      "coverage at <head> against each suite's base — 3 regions (3 at the base) in 2 files the suites loaded
        any suite        0  0.0%                    over this text; ran in any text 3 → 2 (100.0% → 66.7%): 0 over an older text · 2 not known
          unit     unit  0  0.0%  −1 no longer run  over this text; ran in any text 3 → 2 (100.0% → 66.7%): 0 over an older text · 2 not known
        more than one kind  0
        one kind alone      2  unit 2
        nothing ran         1
      not known: no runs record lies beside the record, so where its tests ran is not known
      source: 2 files reached from the entry points of apps/main
        every one is in a suite's record
      test files that called into each region
              test files  regions ran  one test file          median  p90  max
        unit  2           2            2              100.0%  1       1    1
      most regions only one test file ran
        file                   one test file  of ran
        apps/main/src/main.ts  1              1
        apps/main/src/pay.ts   1              1
      most test files called into the file
        file                   test files  of the suites  of their time  by
        apps/main/src/main.ts  1           50.0%          85.7%          unit 1
        apps/main/src/pay.ts   1           50.0%          85.7%          unit 1
        unit: apps/main/src/main.test.ts no longer runs refund in apps/main/src/pay.ts (1 region) at the base

      unit compared with <base>, recorded at <head>
      "
    `);
  });

  it('decodes no case index whole, since the scope names the modules it counts', async () => {
    await ask([...argv(), '--format', 'json']);

    expect(vi.mocked(decodeExecutionIndex)).not.toHaveBeenCalled();
  });
});
