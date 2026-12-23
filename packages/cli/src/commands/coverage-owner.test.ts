import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { encodeExecutionIndex } from '@variance-authority/sense/execution';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { withCaseSections } from '@variance-authority/sense/cases';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import '../bin.fixture.js';
import { main } from '../bin.js';

type Index = Parameters<typeof encodeExecutionIndex>[0];

const MAIN = { id: 'm', file: 'apps/main/src/main.test.ts', name: 'boots', stopped: false };
const LABEL = { id: 'l', file: 'libs/ui/src/label.test.ts', name: 'labels', stopped: false };
const SPECS = { id: 's', file: 'libs/specs/icon.test.ts', name: 'draws', stopped: false };

const files: Record<string, string> = {
  'package.json': JSON.stringify({ name: 'root', private: true, workspaces: ['apps/*', 'libs/*'] }),
  'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }),
  'apps/main/package.json': JSON.stringify({ name: 'main' }),
  'apps/main/src/main.ts': "import { button } from '../../../libs/ui/src/button/button';\nbutton();\n",
  'apps/main/src/main.test.ts': "import './main';\n",
  'libs/ui/package.json': JSON.stringify({ name: 'ui' }),
  'libs/ui/src/button/button.ts': "import { icon } from './icon';\nexport function button() {\n  return icon();\n}\nexport function press() {\n  return 2;\n}\n",
  'libs/ui/src/button/icon.ts': 'export function icon() {\n  return 1;\n}\n',
  'libs/ui/src/label.ts': 'export function label() {\n  return 1;\n}\n',
  'libs/ui/src/label.test.ts': "import { label } from './label';\nlabel();\n",
  'libs/specs/package.json': JSON.stringify({ name: 'specs' }),
  'libs/specs/icon.test.ts': "import { icon } from '../ui/src/button/icon';\nicon();\n",
};

/** A region the cases at `tests` called into. */
function region(name: string, tests: readonly number[]) {
  return {
    kind: 'function', name, path: 'entry', startLine: 1, endLine: 3, source: true,
    crossings: tests.map((test) => ({ test, distance: 1 })),
  };
}


/** A count over a part of the source, as a number per figure: the files it lists are not the count. */
function figures(source: Record<string, unknown>): Record<string, unknown> {
  const summed = (part: unknown) => {
    if (part === undefined) return undefined;
    const { files, lines, bytes, regions, uncut } = part as Record<string, number>;
    return { files, lines, bytes, regions, uncut };
  };
  const { files, ran, regions, seeds, before, unloaded } = source;
  return { files, ran, regions, seeds, before: summed(before), unloaded: summed(unloaded) };
}

/** Each entry of a JSON answer, its own and its uses counted. */
function entryFigures(out: string): unknown {
  const { entries } = JSON.parse(out) as { entries: readonly Record<string, Record<string, unknown>>[] };
  return entries.map((entry) => ('missed' in entry ? entry : { from: entry['from'], own: figures(entry['own']!), uses: figures(entry['uses']!) }));
}

let cache: string;
let previous: string | undefined;
let repo: string;

async function record(at: string, index: Index): Promise<void> {
  await mkdir(dirname(at), { recursive: true });
  const cases = { index: encodeExecutionIndex(index) };
  const held = await readFile(at).catch(() => undefined);
  if (held === undefined) await writeTestCoverage(at, { version: 3, instrumentation: 'fixture-instrumentation', tests: [], modules: [] }, cases);
  else await writeFile(at, withCaseSections(held, cases));
}

async function ask(argv: readonly string[]) {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => (out += text), err: (text) => (err += text) });
  return { code, out, err };
}

// `apps/main`'s test runs the button and its icon; `libs/ui`'s own test runs
// only the label, and `libs/specs`, a package of nothing but tests, runs the
// icon too. So three of the four `libs/ui` regions that ran are run only
// by a test in another package.
/** A repository of `tree`, indexed, with the `unit` suite's record of `index`. */
async function recorded(tree: Record<string, string>, index: Index): Promise<string> {
  const at = await mkdtemp(join(tmpdir(), 'variance-coverage-owner-'));
  execFileSync('git', ['init', '--quiet', at]);
  for (const [file, text] of Object.entries(tree)) {
    await mkdir(dirname(join(at, file)), { recursive: true });
    await writeFile(join(at, file), text);
  }
  execFileSync('git', ['add', '.'], { cwd: at });
  const cwd = process.cwd();
  process.chdir(at);
  try {
    const indexed = await ask(['index']);
    if (indexed.code !== 0) throw new Error(`variance index failed in ${at}: ${indexed.err}`);
  } finally {
    process.chdir(cwd);
  }
  await record(testCoverageFile(at, { suite: 'unit' }), index);
  return at;
}

beforeAll(async () => {
  cache = await mkdtemp(join(tmpdir(), 'variance-coverage-owner-cache-'));
  previous = process.env['VARIANCE_AUTHORITY_CACHE'];
  process.env['VARIANCE_AUTHORITY_CACHE'] = cache;
  repo = await recorded(files, {
    tests: [MAIN, LABEL, SPECS],
    modules: [
      { file: 'apps/main/src/main.test.ts', blocks: [region('module', [0])] },
      { file: 'apps/main/src/main.ts', blocks: [region('module', [0])] },
      { file: 'libs/ui/src/button/button.ts', blocks: [region('button', [0]), region('press', [0])] },
      { file: 'libs/ui/src/button/icon.ts', blocks: [region('icon', [0, 2])] },
      { file: 'libs/ui/src/label.ts', blocks: [region('label', [0, 1])] },
    ],
  });
});

afterAll(async () => {
  if (previous === undefined) delete process.env['VARIANCE_AUTHORITY_CACHE'];
  else process.env['VARIANCE_AUTHORITY_CACHE'] = previous;
  await rm(cache, { recursive: true, force: true });
  await rm(repo, { recursive: true, force: true });
});

describe("coverage by the package whose tests ran it", () => {
  it('gives each package one row over its own regions: what its own tests ran near and further, what only consumers ran, what nothing ran, and all of them added', async () => {
    const answer = await ask(['coverage', '--root', repo, '--packages']);

    expect(answer.code).toBe(0);
    const lines = answer.out.split('\n');
    const header = lines.findIndex((line) => line.startsWith('coverage of each package'));
    expect(lines[header + 1]!.split(/\s{2,}/u)).toEqual(['', 'regions', 'coverage', 'own ≤1 hop', 'own further', 'consumers only', 'nothing', 'unit', 'by']);
    expect(lines.slice(header + 2, header + 5)).toEqual([
      expect.stringMatching(/^ {2}apps\/main\s+1\s+100\.0%\s+100\.0%\s+0\.0%\s+0\.0%\s+0\.0%\s+100\.0%$/u),
      expect.stringMatching(/^ {2}libs\/ui\s+4\s+100\.0%\s+25\.0%\s+0\.0%\s+75\.0%\s+0\.0%\s+25\.0%\s+apps\/main 3 · libs\/specs 1$/u),
      expect.stringMatching(/^ {2}all\s+5\s+100\.0%\s+40\.0%\s+0\.0%\s+60\.0%\s+0\.0%\s+40\.0%\s+apps\/main 3 · libs\/specs 1$/u),
    ]);
  });

  it('names where in a package only other packages\' tests reach, directory by directory', async () => {
    const answer = await ask(['coverage', '--root', repo, '--packages']);

    const tree = answer.out.slice(answer.out.indexOf("run only by other packages' tests"));
    expect(tree.split('\n').slice(1, 4)).toEqual([
      expect.stringMatching(/^ {2}libs\/ui\/src\/button\/\s+3\s+apps\/main 3 · libs\/specs 1$/u),
      expect.stringMatching(/^ {4}button\.ts\s+2\s+apps\/main 2$/u),
      expect.stringMatching(/^ {4}icon\.ts\s+1\s+apps\/main 1 · libs\/specs 1$/u),
    ]);
    expect(tree).not.toContain('label.ts');
  });

  it('gives a program every file, test files left out', async () => {
    const answer = await ask(['coverage', '--root', repo, '--packages', '--format', 'json']);

    const { ownership } = JSON.parse(answer.out) as { ownership: readonly { file: string; owner: string; others: number }[] };
    expect(ownership.map(({ file, owner, others }) => [file, owner, others])).toEqual([
      ['apps/main/src/main.ts', 'apps/main', 0],
      ['libs/ui/src/button/button.ts', 'libs/ui', 2],
      ['libs/ui/src/button/icon.ts', 'libs/ui', 1],
      ['libs/ui/src/label.ts', 'libs/ui', 0],
    ]);
  });

  it('puts the packages in the pull request comment', async () => {
    const answer = await ask(['coverage', '--root', repo, '--packages', '--format', 'markdown']);

    expect(answer.out).toContain('Coverage of each of 2 packages');
    expect(answer.out).toContain('| `libs/ui` | 4 | 100.0% | 25.0% | 0.0% | 75.0% | 0.0% | 25.0% | `apps/main` 3 · `libs/specs` 1 |');
  });

  // In: main.ts by its own test one hop away, and the label by its own.
  // Out: the button's two regions and the icon, from `apps/main` and
  // `libs/specs`, and the label from `apps/main` as well. Accidental: out and
  // not in, the button's two and the icon.
  it('counts each suite in, from its own package within one hop, and out, from any other test', async () => {
    const answer = await ask(['coverage', '--root', repo, '--packages']);

    expect(answer.out).toMatch(/^ {2}unit\s+5\s+2\s+40\.0%\s+4\s+80\.0%\s+3\s+60\.0%$/mu);
  });

  it('gives a program in and out per suite and joined', async () => {
    const answer = await ask(['coverage', '--root', repo, '--packages', '--format', 'json']);

    const { earned } = JSON.parse(answer.out) as { earned: unknown };
    const unit = { regions: 5, in: 2, out: 4, accidental: 3, unmeasured: 0 };
    expect(earned).toEqual({ suites: [{ name: 'unit', kind: 'unit', ...unit }], total: unit });
  });

  it('counts in and out over every crossing under a band, since out is any other test', async () => {
    const answer = await ask(['coverage', '--root', repo, '--packages', '--at-distance', '2-', '--format', 'json']);

    const { earned } = JSON.parse(answer.out) as { earned: unknown };
    const unit = { regions: 5, in: 2, out: 4, accidental: 3, unmeasured: 0 };
    expect(earned).toEqual({ suites: [{ name: 'unit', kind: 'unit', ...unit }], total: unit });
  });

  it('puts in and out in the pull request comment', async () => {
    const answer = await ask(['coverage', '--root', repo, '--packages', '--format', 'markdown']);

    expect(answer.out).toContain('| `unit` | 5 | 40.0% | 80.0% | 3 (60.0%) |');
  });

  it('counts each package over its own files and over everything they reach', async () => {
    const answer = await ask(['coverage', '--root', repo, '--packages', '--format', 'json']);

    const none = { files: 0, lines: 0, bytes: 0, regions: 0, uncut: 0 };
    // `libs/specs` holds nothing but tests, so it has no own source to count.
    expect(entryFigures(answer.out)).toEqual([
      { from: 'apps/main', own: { files: 1, ran: 1, regions: 1, seeds: 'directory', unloaded: none }, uses: { files: 3, ran: 4, regions: 4, seeds: 'directory', unloaded: none } },
      { from: 'libs/ui', own: { files: 3, ran: 4, regions: 4, seeds: 'directory', unloaded: none }, uses: { files: 3, ran: 4, regions: 4, seeds: 'directory', unloaded: none } },
    ]);
  });

  it('leaves the ownership out without `--packages`', async () => {
    const answer = await ask(['coverage', '--root', repo, '--format', 'json']);

    expect(JSON.parse(answer.out)).not.toHaveProperty('ownership');
    expect(JSON.parse(answer.out)).not.toHaveProperty('earned');
  });
});

describe('coverage counted from the tests near the code they ran', () => {
  // `main.test` reaches the button two imports away and the icon three; the
  // icon's own spec imports it. Within one hop, the button ran under no test.
  it('counts a region as run only when a test within the band of import hops ran it', async () => {
    const answer = await ask(['coverage', '--root', repo, '--packages', '--at-distance', '0-1']);

    expect(answer.code).toBe(0);
    expect(answer.out).toMatch(/^coverage .* counted where the nearest test that ran the code is 0-1 import hops away$/mu);
    // The band is the distance, so the table keeps one own column, never parted by a distance it would only repeat.
    expect(answer.out).toMatch(/^ {2}libs\/ui\s+4\s+50\.0%\s+25\.0%\s+25\.0%\s+50\.0%\s+25\.0%\s+libs\/specs 1$/mu);
    // What ran outside the band is not what nothing ran, so the last part says which it is.
    expect(answer.out).toMatch(/^\s+regions\s+coverage\s+own\s+consumers only\s+not in band\s+unit\s+by$/mu);
    // The button ran only from two hops, so the band names it as the file behind `not in band`.
    expect(answer.out).toMatch(/^what no test in the band ran, by file\n {2}libs\/ui\/\s+2\n {4}src\/button\/button\.ts\s+2$/mu);
  });

  it('gives a program the band beside the counts it narrowed, and no comparison over a base it was not measured on', async () => {
    const answer = await ask(['coverage', '--root', repo, '--at-distance', '2-', '--format', 'json']);

    const json = JSON.parse(answer.out) as { atDistance: unknown; count: { run: number }; suites: readonly { baseMissed?: string }[] };
    expect(json.atDistance).toEqual({ from: 2, unplaced: [], unmeasured: 0 });
    // The icon's nearest test is its own spec, so only the button counts from afar.
    expect(json.count.run).toBe(2);
    expect(json.suites[0]!.baseMissed).toContain('--at-distance');
  });

  it('says the band in the pull request comment', async () => {
    const answer = await ask(['coverage', '--root', repo, '--at-distance', '1', '--format', 'markdown']);

    expect(answer.out).toContain('the recorded suites loaded, counted where the nearest test that ran the code is 1 import hop away.');
  });

  it('refuses a band that is not hop counts', async () => {
    const answer = await ask(['coverage', '--root', repo, '--at-distance', 'near']);

    expect(answer.code).not.toBe(0);
    expect(answer.err).toContain('--at-distance takes hop counts');
  });
});

// `libs/kit` declares `index.ts` its entry point, and `stray.ts` is reached by no
// import from it, so the package's own count holds `index.ts` alone. `apps/main`'s
// entry point imports `stray.ts`, so the run counts it, and its test runs both.
describe('coverage of a package whose entry points reach only part of it', () => {
  let scoped: string;

  beforeAll(async () => {
    scoped = await recorded({
      'package.json': files['package.json']!,
      'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } }, entrypoints: { 'apps/main': ['src/main.ts'], 'libs/kit': ['index.ts'] } }),
      'apps/main/package.json': files['apps/main/package.json']!,
      'apps/main/src/main.ts': "import '../../../libs/kit/stray';\n",
      'apps/main/src/main.test.ts': "import './main';\nimport '../../../libs/kit/index';\n",
      'libs/kit/package.json': JSON.stringify({ name: 'kit' }),
      'libs/kit/index.ts': 'export function kit() {\n  return 1;\n}\n',
      'libs/kit/stray.ts': 'export function stray() {\n  return 1;\n}\n',
    }, {
      tests: [MAIN],
      modules: [
        { file: 'libs/kit/index.ts', blocks: [region('kit', [0])] },
        { file: 'libs/kit/stray.ts', blocks: [region('stray', [0])] },
      ],
    });
  });

  afterAll(async () => {
    await rm(scoped, { recursive: true, force: true });
  });

  it('parts only the files its own count holds, so the parts add up to its coverage', async () => {
    const answer = await ask(['coverage', '--root', scoped, '--packages']);

    expect(answer.code).toBe(0);
    expect(answer.out).toMatch(/^ {2}libs\/kit\s+1\s+100\.0%\s+0\.0%\s+0\.0%\s+100\.0%\s+0\.0%\s+0\.0%\s+apps\/main 1$/mu);
    expect(answer.out).not.toContain('stray.ts');
  });

  it('counts the package over what its entry points reach', async () => {
    const answer = await ask(['coverage', '--root', scoped, '--packages', '--format', 'json']);

    const none = { files: 0, lines: 0, bytes: 0, regions: 0, uncut: 0 };
    // `apps/main`'s own `main.ts` is recorded by no suite; `stray.ts` is in its uses, and out of `libs/kit`'s.
    const main = { files: 1, lines: 1, bytes: 34, regions: 1, uncut: 0 };
    expect(entryFigures(answer.out)).toEqual([
      { from: 'apps/main', own: { files: 1, ran: 0, regions: 1, seeds: 'entrypoints', unloaded: main }, uses: { files: 2, ran: 1, regions: 2, seeds: 'entrypoints', unloaded: main } },
      { from: 'libs/kit', own: { files: 1, ran: 1, regions: 1, seeds: 'entrypoints', unloaded: none }, uses: { files: 1, ran: 1, regions: 1, seeds: 'entrypoints', unloaded: none } },
    ]);
  });
});

describe('coverage of a package whose test files are not named as tests', () => {
  let stories: string;

  beforeAll(async () => {
    stories = await recorded({
      'package.json': files['package.json']!,
      'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }),
      'libs/kit/package.json': JSON.stringify({ name: 'kit' }),
      'libs/kit/index.ts': 'export function kit() {\n  return 1;\n}\n',
      'libs/kit/kit.stories.ts': "import { kit } from './index';\nexport const Default = () => kit();\n",
    }, {
      tests: [{ id: 'k', file: 'libs/kit/kit.stories.ts', name: 'Default', stopped: false }],
      modules: [
        { file: 'libs/kit/index.ts', blocks: [region('kit', [0])] },
        { file: 'libs/kit/kit.stories.ts', blocks: [region('Default', [0])] },
      ],
    });
  });

  afterAll(async () => {
    await rm(stories, { recursive: true, force: true });
  });

  it('counts a file a suite runs as a test as no region of its package, whatever its name', async () => {
    const answer = await ask(['coverage', '--root', stories, '--packages']);

    expect(answer.code).toBe(0);
    expect(answer.out).toMatch(/^ {2}libs\/kit\s+1\s+100\.0%/mu);
  });
});

// A package's reach is the source tree's: it follows the module a test loads
// for real beside its mock, as every other walk over the tree does, so
// `apps/main`'s test reaches `libs/kit/real.ts`, which no import names.
describe('coverage of a package whose test loads a module for real beside its mock', () => {
  let mocked: string;

  beforeAll(async () => {
    mocked = await recorded({
      'package.json': files['package.json']!,
      'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }),
      'apps/main/package.json': files['apps/main/package.json']!,
      'apps/main/src/main.ts': 'export const main = 1;\n',
      'apps/main/src/main.test.ts': "import { vi } from 'vitest';\nimport './main';\nawait vi.importActual('../../../libs/kit/real');\n",
      'libs/kit/package.json': JSON.stringify({ name: 'kit' }),
      'libs/kit/real.ts': 'export function real() {\n  return 1;\n}\n',
    }, { tests: [MAIN], modules: [{ file: 'apps/main/src/main.ts', blocks: [region('module', [0])] }] });
  });

  afterAll(async () => {
    await rm(mocked, { recursive: true, force: true });
  });

  it('counts the module the test loads for real in what the package reaches', async () => {
    const answer = await ask(['coverage', '--root', mocked, '--packages', '--format', 'json']);

    expect(answer.code).toBe(0);
    const main = entryFigures(answer.out).find((entry) => entry.from === 'apps/main');
    expect(main?.uses.files).toBe(2);
    expect(main?.uses.unloaded).toEqual({ files: 1, lines: 3, bytes: 39, regions: 2, uncut: 0 });
  });

  it('counts it in the directory `--from` names too: one walk over one set of imports', async () => {
    const answer = await ask(['coverage', '--root', mocked, '--from', 'apps/main', '--format', 'json']);

    expect(answer.code).toBe(0);
    const { source } = JSON.parse(answer.out) as { source: { files: number; unloaded: { list: { file: string }[] } } };
    expect(source.unloaded.list.map((size) => size.file)).toEqual(['libs/kit/real.ts']);
  });
});

describe('coverage of each workspace and a package outside them', () => {
  let at: string;
  const BOOTS = { id: 'm', file: 'apps/main/src/main.test.ts', name: 'boots', stopped: false };
  const tree: Record<string, string> = {
    'package.json': JSON.stringify({ name: 'root', private: true, workspaces: ['apps/*', 'libs/*'] }),
    'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }),
    'apps/main/package.json': JSON.stringify({ name: 'main' }),
    'apps/main/src/main.ts': "import { app } from './app';\napp();\n",
    'apps/main/src/app.ts': "import { button } from '../../../libs/ui/button';\nexport function app() {\n  return button();\n}\n",
    'apps/main/src/orphan.ts': 'export function orphan(a: boolean) {\n  return a ? 1 : 2;\n}\n',
    'apps/main/src/main.test.ts': "import './main';\n",
    'libs/ui/package.json': JSON.stringify({ name: 'ui' }),
    'libs/ui/button.ts': 'export function button() {\n  return 1;\n}\n',
    'libs/ui/unused.ts': 'export const unused = 1;\n',
    'fixtures/other/package.json': JSON.stringify({ name: 'other' }),
    'fixtures/other/x.ts': 'export const x = 1;\n',
  };

  beforeAll(async () => {
    at = await recorded(tree, {
      tests: [BOOTS],
      modules: [
        { file: 'apps/main/src/main.ts', blocks: [region('module', [0])] },
        { file: 'apps/main/src/app.ts', blocks: [region('app', [0])] },
      ],
    });
  });

  afterAll(async () => {
    await rm(at, { recursive: true, force: true });
  });

  it('counts each workspace over its own files and over everything it imports', async () => {
    const answer = await ask(['coverage', '--root', at, '--packages']);

    expect(answer.code).toBe(0);
    expect(answer.out).toMatch(/own\s+before reach\s+with imports\s+before reach/u);
    expect(answer.out).toMatch(/ {2}apps\/main\s+50\.0%\s+0\.0%\s+33\.3%\s+0\.0%/u);
    expect(answer.out).toMatch(/ {2}libs\/ui\s+0\.0%\s+—\s+0\.0%\s+—/u);
    expect(answer.out).not.toMatch(/^ {2}fixtures\/other/mu);
  });

  it('refuses a directory and every package at once', async () => {
    const answer = await ask(['coverage', '--root', at, '--packages', '--from', 'apps/main']);

    expect(answer.code).not.toBe(0);
    expect(answer.err).toContain('pass one of them');
  });
});
