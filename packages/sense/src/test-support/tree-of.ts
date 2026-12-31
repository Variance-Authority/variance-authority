import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, posix } from 'node:path';
import { updateSourceIndex } from '../published.js';
import { sourceTreeOf, type SourceTree } from '../source-tree.js';
import { git, write } from './parse-store-fixture.js';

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
  const state = (given: Edges, statement: (from: string, said: string) => string): void => {
    for (const [from, targets] of Object.entries(given)) {
      for (const to of targets) {
        const path = posix.relative(posix.dirname(from), to);
        text.set(from, `${text.get(from) ?? ''}${statement(from, `'${path.startsWith('.') ? path : `./${path}`}'`)};\n`);
        if (!text.has(to)) text.set(to, '');
      }
    }
  };
  state(edges, (from, said) => republishing.includes(from) ? `export * from ${said}` : `import ${said}`);
  state(lazy, (_, said) => `import(${said})`);
  const checkout = await mkdtemp(join(tmpdir(), 'variance-tree-of-'));
  try {
    for (const [file, imports] of text) await write(checkout, file, imports);
    git(checkout, 'init', '--quiet');
    git(checkout, 'add', '.');
    const index = join(checkout, 'source-index.bin');
    await updateSourceIndex(checkout, { index });
    return (await sourceTreeOf(checkout, index))!;
  } finally {
    await rm(checkout, { recursive: true, force: true });
  }
}
