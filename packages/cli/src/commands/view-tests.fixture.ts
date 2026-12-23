// compass: variance-authority.reach.crossings
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { recordOfCases, withCaseSections } from '@variance-authority/sense/cases';
import { encodeTestCoverage } from '@variance-authority/sense/coverage';
import { testCoverageFile } from '@variance-authority/sense/record-location';
// Sense publishes the case index's readers and not its writer, which only a recording run calls.
import { encodeAsSetExecutionIndex } from '../../../sense/src/test-selection/execution-set-format.js';
import { mappedWorkspace } from './view-map.fixture.js';

const [CORE, DEAD, KIT, APP, LONE] = ['core/src/index.ts', 'core/src/dead.ts', 'kit/src/index.ts', 'app/src/index.ts', 'lone/src/index.ts'].map((file) => `packages/${file}`) as [string, string, string, string, string];

const ASIDE = 'tools/aside/src/index.ts';

interface Case {
  readonly name: string;
  readonly took?: number;
  /** Its test file, where that is not its suite's. */
  readonly file?: string;
  /** The source files it entered a function of. */
  readonly entered: readonly string[];
}

const UNIT: readonly Case[] = [
  { name: 'one file', took: 4, entered: [CORE] },
  { name: 'one package', took: 40, entered: [CORE, DEAD] },
  { name: 'two packages', took: 400, entered: [CORE, KIT] },
  { name: 'enters nothing', file: 'packages/kit/src/index.test.ts', took: 3, entered: [] },
  { name: 'carries no time', file: 'packages/lone/src/index.test.ts', entered: [CORE] },
];
const E2E: readonly Case[] = [{ name: 'four packages', took: 4000, entered: [CORE, KIT, APP, LONE] }];

/** Write `suite`'s record; `files` adds the part that says what each test file cost, where a time is known. */
export function write(root: string, suite: string, file: string, cases: readonly Case[], files?: Readonly<Record<string, number | undefined>>): void {
  const at = testCoverageFile(root, { suite });
  mkdirSync(dirname(at), { recursive: true });
  const modules = [...new Set([APP, DEAD, CORE, KIT, LONE, ...cases.flatMap(({ entered }) => entered)])].map((module) => ({
    file: module,
    // Two regions to a file, so a file a case entered twice is still one file.
    blocks: ['first', 'second'].map((name, line) => ({
      kind: 'function' as const, name, path: name, startLine: line + 1, endLine: line + 1, source: true,
      crossings: cases.flatMap(({ entered }, test) => (entered.includes(module) ? [{ test, distance: 0 }] : [])),
    })),
  }));
  const tests = cases.map(({ name, took, file: own = file }) => ({ id: `${own} > ${name}`, file: own, name, ...(took === undefined ? {} : { duration: took }) }));
  const index = encodeAsSetExecutionIndex({ tests, modules });
  writeFileSync(at, files === undefined ? recordOfCases({ index }) : withCaseSections(encodeTestCoverage({
    version: 3, instrumentation: 'fixture', commit: 'c'.repeat(40), modules: [],
    tests: Object.entries(files).map(([path, duration]) => ({ file: path, ...(duration === undefined ? {} : { duration }), complete: true, preconditions: [] })),
  }), { index }));
}

/** The Map's workspace with two recorded suites, `unit` in `core` but for a case in `kit` and one in `lone`, `e2e` in `app`, and a third that recorded nothing. */
export async function suitesWorkspace(): Promise<string> {
  const root = await mappedWorkspace({ 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' }, e2e: { kind: 'e2e' }, unrun: { kind: 'unit' } } }) });
  write(root, 'unit', 'packages/core/src/index.test.ts', UNIT);
  write(root, 'e2e', 'packages/app/src/index.e2e.ts', E2E);
  return root;
}

/** The Map's workspace under a root that names no package, with `unit` running scripts no package holds. */
export async function unpackagedWorkspace(): Promise<string> {
  const [first, second] = ['scripts/first.ts', 'scripts/second.ts'] as const;
  const root = await mappedWorkspace({
    'package.json': JSON.stringify({ private: true, workspaces: ['packages/*'] }),
    'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' } } }),
    [first]: 'export const first = 1;\n',
    [second]: 'export const second = 2;\n',
  });
  write(root, 'unit', 'packages/core/src/index.test.ts', [
    { name: 'a package and a script', took: 1, entered: [CORE, first] },
    { name: 'two packages and a script', took: 1, entered: [CORE, KIT, first] },
    { name: 'a script', took: 1, entered: [first] },
    { name: 'scripts alone', took: 1, entered: [first, second] },
  ]);
  return root;
}

/**
 * The Map's workspace with `unit` and `e2e` recorded so the packages differ in what their own tests entered:
 * all of `kit` and of `app`, half of `core` with the rest entered by `app`'s test alone, and none of `lone`,
 * which takes `kit`. `bare` takes `core`, and no suite loads it. `aside` is outside the workspaces, and `unit` enters it. `more` files join it.
 */
export async function unevenWorkspace(more: Readonly<Record<string, string>> = {}): Promise<string> {
  const manifest = (name: string, taken: string) => JSON.stringify({ name, exports: './src/index.ts', dependencies: { [taken]: 'workspace:*' } });
  const root = await mappedWorkspace({
    'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' }, e2e: { kind: 'e2e' } } }),
    'packages/lone/package.json': manifest('@t/lone', '@t/kit'),
    [LONE]: "import { kit } from '@t/kit';\nexport const lone = () => kit();\n",
    'packages/bare/package.json': manifest('@t/bare', '@t/core'),
    'packages/bare/src/index.ts': "import { core } from '@t/core';\nexport const bare = () => core();\n",
    'tools/aside/package.json': JSON.stringify({ name: '@t/aside', exports: './src/index.ts' }),
    [ASIDE]: 'export const aside = () => 1;\n',
    ...more,
  });
  write(root, 'unit', 'packages/core/src/index.test.ts', [
    { name: 'core', took: 1, entered: [CORE] },
    { name: 'kit', file: 'packages/kit/src/index.test.ts', took: 1, entered: [KIT, ASIDE] },
  ]);
  write(root, 'e2e', 'packages/app/src/index.e2e.ts', [{ name: 'app', took: 1, entered: [APP, DEAD] }]);
  return root;
}
