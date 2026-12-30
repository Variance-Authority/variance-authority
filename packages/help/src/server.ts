import type { Readable, Writable } from 'node:stream';
import { serve } from '@variance-authority/mcp';
import type { Tree } from '@variance-authority/mcp/tools';
import { readOfferings, type Help } from '@variance-authority/package/help';
import { refreshViews } from '@variance-authority/sense/commit-runs';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { caughtUp, foundNothingAnswer, outlived } from './caught-up.js';
import { keptCurrent } from './kept-current.js';
import { generationSourceIndex } from './names-read.js';
import { readWorkspaceForAnswer, type AnsweringOptions } from './read.js';
import { readAgain, workspaceGeneration } from './snapshot.js';
import { concurrent, containment, HELP, landed, RECORDED, UNCOMPARED_HELP } from './tools.js';
import type { Mainline } from './tools/concurrent.js';

/**
 * The transport, and one decision that could not go anywhere else.
 *
 * The decision is when to produce another generation. Asking a question is a
 * read of the last value the producer published; it is not permission to ask
 * Git what changed or to rebuild that value, and {@link readAgain} decides when
 * the generation held is replaced: expired, or one newer was published. Every answer says when that
 * generation was produced, so freshness is evidence rather than hidden work,
 * and a `justAnswer` answer says it may miss later changes. A
 * refusal from a reused generation, or an answer whose named files changed
 * since it, is asked again of one read now, as {@link caughtUp} decides for
 * this server and `variance serve`; `variance ask` and the binary answer from
 * the published generation and never ask again.
 *
 * `tools/surface.check.ts` holds the shape of what is served to the recorded
 * surface. No prose in this file reaches a client — `initialize` sends a name
 * and a version — so what is written here is a comment rather than the server's
 * self-description.
 */

export interface WorkspaceOptions extends AnsweringOptions {
  readonly input?: Readable;
  readonly output?: Writable;
  /** The mainline a call of the tool `asked` measures from. Absent for a host that selects none, where such a question is refused. */
  readonly mainline?: (asked: string | undefined) => Promise<Mainline | undefined>;
}

/** The subject of a question that reads no workspace: no generation, so nothing dates its answer. */
const NOTHING_READ: Help = { packages: [], deep: [], unfollowed: [], byPath: [], exported: [], unreadable: [] };

/**
 * Serve one workspace generation over MCP, refreshing it only when permitted.
 *
 * Returns the stop function because stopping is the only thing a caller can
 * usefully do to a running transport. Ordinary mode checks manifests once before
 * serving, so a path that is not a workspace fails at startup. `justAnswer`
 * touches only the recorded generation and lets its absence be the refusal.
 */
export function serveWorkspace(root: string, options: WorkspaceOptions = {}): () => void {
  const { input, output, justAnswer = false, refreshAfterMs = 60 * 60 * 1000, mainline, ...reading } = options;
  if (!Number.isFinite(refreshAfterMs) || refreshAfterMs < 0) {
    throw new Error('refreshAfterMs must be a finite, non-negative number');
  }

  // Ordinary mode validates the manifests before serving. Recorded mode cannot
  // spend even that read: the published generation owns both the answer and its
  // refusal when absent.
  if (!justAnswer) readOfferings(root, { ...reading, tolerant: reading.tolerant ?? true });

  let cached: Help | undefined;

  // The graph the reading already drew, and the tree built out of it.
  //
  // A question that names a path needs to know which files that path reaches,
  // and the scan behind every reading has just worked that out — so the arrows
  // come back through `records` and the tree is folded from them rather than
  // from a second walk of the repository. `serve` settles the subject before it
  // asks for the tree, so by the time this runs the records are this request's.
  //
  // Built on demand and held against the records it was built from: most
  // questions name no path, and a reading where nothing moved hands back the
  // same array, so an unchanged checkout folds the graph once however many
  // paths are asked about it.
  let tree: Tree | undefined;

  const readNow = async (after: number): Promise<Help> => {
    let nextTree: Tree | undefined;
    const read = await readWorkspaceForAnswer(root, {
      ...reading,
      justAnswer,
      refreshAfterMs: after,
      tree: (drawn: Tree) => {
        nextTree = drawn;
      },
    });
    cached = read;
    tree = nextTree;
    return read;
  };

  const kept = keptCurrent(reading.index ?? sourceIndexPath(root), justAnswer);

  return serve({
    input: input ?? process.stdin,
    output: output ?? process.stdout,
    served: justAnswer ? UNCOMPARED_HELP : HELP,
    unseen: kept.unseen,
    tree: () => tree,
    // The index the reading opened, so a question that names a name reads the generation it answers from.
    sourceIndex: (subject: Help) => generationSourceIndex(subject, root, reading.index),
    root,
    ...(mainline === undefined ? {} : { mainline }),
    // `justAnswer` reads nothing but what was published, so its answer stands.
    ...(justAnswer ? {} : {
      again: async (asked: string | undefined, subject: Help, started: number, input: Readonly<Record<string, unknown>>) => {
        return caughtUp(
          workspaceGeneration(subject),
          started,
          () => readNow(0),
          (read = subject) => outlived(asked, read, input, { root, ...(tree === undefined ? {} : { tree }) }, started, subject),
        );
      },
      outlived: (asked: string | undefined, input: Readonly<Record<string, unknown>>, subject: Help, started: number) =>
        outlived(asked, subject, input, { root, ...(tree === undefined ? {} : { tree }) }, started),
    }),
    // A name nothing declares is the answer, said as `variance ask` says it: from
    // the generation it was refused from, whose date line says it may miss later
    // changes when it was made before the call. Keeping it fresh is `variance index`'s job.
    answered: (thrown: unknown, subject: Help, again, started) => foundNothingAnswer(thrown, again, workspaceGeneration(subject), kept.outdated(again, workspaceGeneration(subject), started)),
    // No question here compares one call with the last, and a copy of the whole
    // reading, held beside the one a changed file asks for, is what ran a large
    // checkout's server out of heap.
    remember: (help: Help) => help,
    subject: async (asked) => {
      if (asked === containment.name || asked === concurrent.name || asked === landed.name) return NOTHING_READ;
      if (RECORDED.some((one) => one.name === asked)) await refreshViews(root).catch(() => undefined);
      // Connecting and listing the tools read no source.
      if (asked !== undefined) await kept.ask();
      try {
        const again = await readAgain(cached, root, { ...(reading.index === undefined ? {} : { index: reading.index }), justAnswer, refreshAfterMs });
        if (cached === undefined || again === true) cached = await readNow(refreshAfterMs);
        else if (again === undefined) kept.unread('gone');
      } catch (failure) {
        // A workspace mid-edit — a manifest saved half-written, a file being
        // rewritten — must not take the server down. The previous reading is
        // stale, not wrong; the first one failing is a different thing and there
        // is nothing to answer with.
        if (cached === undefined) throw failure;
        kept.unread('unreadable');
      }
      return cached;
    },
  });
}
