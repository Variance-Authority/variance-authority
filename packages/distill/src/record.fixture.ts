// compass: variance-authority/runtime/attention
/**
 * What the distillation tests read from: coverage rows and a case index
 * written as one record, and a file graph from the edges a fixture names.
 */
import { relationsOf, type Relation, type Relations } from '@variance-authority/core/relate';
import { encodeAsSetExecutionIndex, type ExecutionIndex } from '@variance-authority/sense/execution';
import { encodeTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { withCaseSections } from '@variance-authority/sense/cases';
import { distillFile, type FileDistillation, type FileDistillInput } from './file.js';
import type { ScopeRecord } from './scope.js';

/** The record a run writes: its coverage rows, layered over nothing, and its case index in the set spelling. */
export function recordOf(coverage: TestCoverage, execution: ExecutionIndex): Uint8Array {
  return withCaseSections(encodeTestCoverage(coverage), { index: encodeAsSetExecutionIndex(execution) });
}

const file = (name: string) => ({ kind: 'file', name }) as const;

/**
 * The file graph of the static imports `edges` names, a file in `republishing`
 * re-exporting every one it writes, and the literal `import()`s `lazy` names.
 */
export function graphOf(
  edges: Readonly<Record<string, readonly string[]>>,
  republishing: readonly string[] = [],
  lazy: Readonly<Record<string, readonly string[]>> = {},
): Relations {
  const relations: Relation[] = [];
  for (const [from, targets] of Object.entries(edges)) {
    const kind = republishing.includes(from) ? 'reexports' : 'imports';
    for (const to of targets) relations.push({ from: file(from), to: file(to), kind });
  }
  for (const [from, targets] of Object.entries(lazy)) {
    for (const to of targets) relations.push({ from: file(from), to: file(to), kind: 'dynamic' });
  }
  return relationsOf({ relations });
}

/** `distillFile` over the record its coverage rows and case index write. */
export function distillOf(
  { coverage, execution, ...input }: Omit<FileDistillInput, 'record'> & { readonly coverage: TestCoverage; readonly execution: ExecutionIndex },
): FileDistillation {
  return distillFile({ ...input, record: recordOf(coverage, execution) });
}

type Block = TestCoverage['modules'][number]['blocks'][number];

/** One module: which test files evaluated it, its length, and which of those files' cases entered it. */
export interface ScopeModule {
  readonly by: readonly string[];
  readonly lines?: number;
  readonly enteredBy?: readonly string[];
  readonly barrel?: boolean;
}

/** A record of test files with one finished case each, from its modules. */
export function scopeRecord(
  modules: Readonly<Record<string, ScopeModule>>,
  options: {
    readonly suite?: string;
    readonly incomplete?: readonly string[];
    readonly times?: Readonly<Record<string, Pick<TestCoverage['tests'][number], 'duration' | 'phases'>>>;
  } = {},
): ScopeRecord {
  const files = [...new Set(Object.values(modules).flatMap((module) => module.by))].sort();
  const coverage: TestCoverage = {
    version: 3,
    instrumentation: 'fixture-instrumentation',
    tests: files.map((file) => ({ file, complete: !options.incomplete?.includes(file), preconditions: [], ...options.times?.[file] })),
    modules: Object.entries(modules).map(([file, module]) => {
      const root: Block = {
        ordinal: 0, kind: 'module', digest: `${file}#root`, name: '', path: '', source: true,
        testFiles: module.by, loadedBy: module.by, startLine: 1, endLine: module.lines ?? 10,
      };
      const run: Block = {
        ordinal: 1, kind: 'function', owner: 0, digest: `${file}#run`, name: 'run', path: 'run',
        source: true, testFiles: module.by, startLine: 2, endLine: 2,
      };
      return { file, sourceDigest: file, instrumented: true, blocks: module.barrel === true ? [root] : [root, run] };
    }),
  };
  const execution: ExecutionIndex = {
    tests: files.map((file) => ({ id: `${file} > one`, file, name: 'one', stopped: false })),
    modules: Object.entries(modules).map(([file, module]) => ({
      file,
      blocks: [{
        kind: 'function', name: 'run', path: 'run', startLine: 2, endLine: 2, source: true,
        crossings: (module.enteredBy ?? []).map((test) => ({ test: files.indexOf(test), distance: 0 })),
      }],
    })),
  };
  return { ...(options.suite === undefined ? {} : { suite: options.suite }), record: recordOf(coverage, execution) };
}
