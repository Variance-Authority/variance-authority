import { toldExecution, toldModules, type ToldHead, type ToldModule } from '@variance-authority/sense/story';
import type { HeadRan } from '@variance-authority/vantage';
import type { CutModules } from './tool.js';

// compass: variance-authority.report.agent-surface

/**
 * What an execution's functions were handed, read from the stories its head
 * told: a head started with `VARIANCE_AUTHORITY_STORY=1` tapes each execution
 * the way a test story tapes a case, and says what each function was handed.
 *
 * The route is read and drawn by the same code a test story is, with the
 * regions the host cut from the checkout, so a step, its arms and what was
 * handed there, `» handed name=value`, read as they do under `variance story`.
 */

const storiesOf = (head: HeadRan): Uint8Array[] => (head.stories ?? []).map((story) => Buffer.from(story, 'base64'));

/** Every module the stories a head told went through. */
export function toldIds(head: HeadRan): readonly string[] {
  return toldModules(storiesOf(head));
}

/** How many lines of one head's stories are printed before the rest are counted. */
const TOLD = 80;

/** The regions the host cut of each module a head's stories went through, where it cut every one of a module's regions. */
function modulesOf(head: HeadRan, stories: readonly Uint8Array[], cut: CutModules | undefined): ToldModule[] {
  const modules = cut?.get(head.instrumentation);
  const named: ToldModule[] = [];
  for (const id of new Set(toldModules(stories))) {
    const read = modules?.get(id);
    if (read === undefined || !read.instrumented) continue;
    // A region whose kind the host did not say is not one this reading can place.
    if (read.blocks.some((block) => block.kind === undefined)) continue;
    const blocks: (typeof read.blocks)[number][] = [];
    for (const block of read.blocks) blocks[block.ordinal] = block;
    // A module with an ordinal the host did not cut is not one either.
    if (Object.keys(blocks).length !== blocks.length) continue;
    const columns = { id, kind: [] as string[], name: [] as string[], path: [] as string[], startLine: [] as number[], endLine: [] as number[] };
    for (const block of blocks) {
      columns.kind.push(block.kind!);
      columns.name.push(block.name);
      columns.path.push(block.path);
      columns.startLine.push(block.startLine ?? -1);
      columns.endLine.push(block.startLine === undefined ? -1 : block.endLine ?? block.startLine);
    }
    named.push(columns);
  }
  return named;
}

/** When the heads of one execution ran it, and each head's rows, a step a line, with what was handed under it. */
export function toldOf(heads: readonly HeadRan[], cut: CutModules | undefined, complete: boolean): { readonly span?: string; readonly heads: readonly (readonly string[])[] } {
  const told: ToldHead[] = heads.map((head) => {
    const stories = storiesOf(head);
    return { stories, modules: modulesOf(head, stories, cut), untold: head.untold !== undefined };
  });
  return toldExecution(told, complete, TOLD);
}

/** One head's rows as `toldOf` drew them, with how many tellings the watcher did not keep. */
export function toldRows(head: HeadRan, rows: readonly string[]): string[] {
  const more = head.stories === undefined ? '' : ' more';
  const untold = head.untold === undefined ? [] : [`    told ${head.untold}${more} ${head.untold === 1 ? 'time' : 'times'}, which the watcher did not keep`];
  return [...rows, ...untold];
}
