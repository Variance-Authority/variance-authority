// compass: variance-authority/runtime/attention
/**
 * What the distillation tests read from: coverage rows and a case index
 * written as one record, and the source tree of a checkout that holds the edges
 * a fixture names.
 */
import { execFileSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, posix } from 'node:path';
import { encodeAsSetExecutionIndex, type ExecutionIndex } from '@variance-authority/sense/execution';
import { encodeTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { withCaseSections } from '@variance-authority/sense/cases';
import { updateSourceIndex } from '@variance-authority/sense/published';
import { sourceTreeOf, type SourceTree } from '@variance-authority/sense/source-index';
import { distillFile, type FileDistillation, type FileDistillInput } from './file.js';
import type { ScopeRecord } from './scope.js';

/** The record a run writes: its coverage rows, layered over nothing, and its case index in the set spelling. */
export function recordOf(coverage: TestCoverage, execution: ExecutionIndex): Uint8Array {
  return withCaseSections(encodeTestCoverage(coverage), { index: encodeAsSetExecutionIndex(execution) });
}

/**
 * The source tree of a checkout whose files hold the static imports `edges`
 * names, a file in `republishing` re-exporting every one it writes, and the
 * literal `import()`s `lazy` names, and nothing else.
 */
export function treeOf(edges: Edges, republishing: readonly string[] = [], lazy: Edges = {}): Promise<SourceTree> {
  const said = JSON.stringify([edges, republishing, lazy]);
  const tree = trees.get(said) ?? drawTree(edges, republishing, lazy);
  trees.set(said, tree);
  return tree;
}

type Edges = Readonly<Record<string, readonly string[]>>;

/** Each checkout is written and indexed once, however many cases ask for the same edges. */
const trees = new Map<string, Promise<SourceTree>>();

async function drawTree(edges: Edges, republishing: readonly string[], lazy: Edges): Promise<SourceTree> {
  const text = new Map<string, string>();
  const write = (given: Edges, statement: (from: string, said: string) => string): void => {
    for (const [from, targets] of Object.entries(given)) {
      for (const to of targets) {
        const path = posix.relative(posix.dirname(from), to);
        text.set(from, `${text.get(from) ?? ''}${statement(from, `'${path.startsWith('.') ? path : `./${path}`}'`)};\n`);
        if (!text.has(to)) text.set(to, '');
      }
    }
  };
  write(edges, (from, said) => republishing.includes(from) ? `export * from ${said}` : `import ${said}`);
  write(lazy, (_, said) => `import(${said})`);
  const checkout = await mkdtemp(join(tmpdir(), 'variance-distill-tree-'));
  try {
    for (const [file, imports] of text) {
      await mkdir(dirname(join(checkout, file)), { recursive: true });
      await writeFile(join(checkout, file), imports);
    }
    for (const args of [['init', '--quiet'], ['add', '.']]) execFileSync('git', args, { cwd: checkout });
    const index = join(checkout, 'source-index.bin');
    await updateSourceIndex(checkout, { index });
    return (await sourceTreeOf(checkout, index))!;
  } finally {
    await rm(checkout, { recursive: true, force: true });
  }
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
