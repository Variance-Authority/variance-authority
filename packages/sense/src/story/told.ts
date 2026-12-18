// compass: variance-authority.reach.story
/**
 * What an execution's functions were handed, read from the stories its heads told: a head started with
 * `VARIANCE_AUTHORITY_STORY=1` tapes each execution the way a test story tapes a case. The addon draws each route with
 * the regions the host cut (`native/src/story_told.rs`) and hands back only the rows a watcher prints.
 */

import { reader, type ToldModule } from './decode.js';

export type { ToldModule } from './decode.js';

/** Every module the stories `stories` went through, so a host can name them before they are drawn. */
export function toldModules(stories: readonly Uint8Array[]): readonly string[] {
  return stories.length === 0 ? [] : reader('storyToldModules')([...stories]);
}

/** One head's tellings of an execution, the regions of the modules they went through, and whether it told more than was kept. */
export interface ToldHead {
  readonly stories: readonly Uint8Array[];
  readonly modules: readonly ToldModule[];
  readonly untold: boolean;
}

/**
 * When the heads of one execution ran it, where their tellings were stamped, and each head's rows: a step a line, at
 * most `limit` of them and the rest counted. `complete` when the execution settled and every head kept every telling.
 */
export function toldExecution(heads: readonly ToldHead[], complete: boolean, limit: number): { readonly span?: string; readonly heads: readonly (readonly string[])[] } {
  const told = reader('storyTold')(
    heads.map((head) => ({ stories: [...head.stories], modules: [...head.modules] })),
    heads.map((head) => head.untold),
    complete,
    limit,
  );
  return { ...(told.span == null ? {} : { span: told.span }), heads: told.heads };
}
