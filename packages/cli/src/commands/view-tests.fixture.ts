// compass: variance-authority.reach.crossings
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { recordOfCases, testCoverageFile } from '@variance-authority/sense/test-selection';
// Sense publishes the case index's readers and not its writer, which only a recording run calls.
import { encodeAsSetExecutionIndex } from '../../../sense/src/test-selection/execution-set-format.js';
import { mappedWorkspace } from './view-map.fixture.js';

const [CORE, DEAD, KIT, APP, LONE] = ['core/src/index.ts', 'core/src/dead.ts', 'kit/src/index.ts', 'app/src/index.ts', 'lone/src/index.ts'].map((file) => `packages/${file}`) as [string, string, string, string, string];

interface Case {
  readonly name: string;
  readonly took?: number;
  /** The source files it entered a function of. */
  readonly entered: readonly string[];
}

const UNIT: readonly Case[] = [
  { name: 'one file', took: 4, entered: [CORE] },
  { name: 'one package', took: 40, entered: [CORE, DEAD] },
  { name: 'two packages', took: 400, entered: [CORE, KIT] },
  { name: 'enters nothing', took: 3, entered: [] },
  { name: 'carries no time', entered: [CORE] },
];
const E2E: readonly Case[] = [{ name: 'four packages', took: 4000, entered: [CORE, KIT, APP, LONE] }];

function write(root: string, suite: string, file: string, cases: readonly Case[]): void {
  const at = testCoverageFile(root, { suite });
  mkdirSync(dirname(at), { recursive: true });
  const modules = [APP, DEAD, CORE, KIT, LONE].map((module) => ({
    file: module,
    // Two regions to a file, so a file a case entered twice is still one file.
    blocks: ['first', 'second'].map((name, line) => ({
      kind: 'function' as const, name, path: name, startLine: line + 1, endLine: line + 1, source: true,
      crossings: cases.flatMap(({ entered }, test) => (entered.includes(module) ? [{ test, distance: 0 }] : [])),
    })),
  }));
  const tests = cases.map(({ name, took }) => ({ id: `${file} > ${name}`, file, name, ...(took === undefined ? {} : { duration: took }) }));
  writeFileSync(at, recordOfCases({ index: encodeAsSetExecutionIndex({ tests, modules }) }));
}

/** The Map's workspace with two recorded suites, `unit` in `core` and `e2e` in `app`, and a third that recorded nothing. */
export async function suitesWorkspace(): Promise<string> {
  const root = await mappedWorkspace({ 'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit' }, e2e: { kind: 'e2e' }, unrun: { kind: 'unit' } } }) });
  write(root, 'unit', 'packages/core/src/index.test.ts', UNIT);
  write(root, 'e2e', 'packages/app/src/index.e2e.ts', E2E);
  return root;
}
