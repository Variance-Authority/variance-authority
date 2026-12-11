/**
 * The memory a variance Node process may hold, watched by the addon's
 * `memory_ceiling.rs`: past half its limit it warns on stderr, and at the limit
 * it stops itself with exit 2. The limit is 20 GiB unless
 * `VARIANCE_AUTHORITY_MEMORY_LIMIT` names another, in MiB.
 *
 * A native thread watches rather than a Node timer, because a synchronous addon
 * call holds Node's only thread for as long as it runs. Only the CLI's entry
 * starts it: the instrument loads the addon inside an adopter's test workers,
 * whose memory is theirs.
 */

// compass: variance-authority.report.agent-surface

import { native } from './addon.js';

export interface NativeMemoryCeiling {
  /** Watch this process as `command`; throws the refusal of a limit it cannot read. */
  guardMemory?(command: string): void;
}

/**
 * Watch this process for the rest of its life, as `command` names it in what it
 * prints. The refusal of a limit it cannot read, or nothing once it watches. A
 * process with no addon is not watched: V8 bounds its own heap, and what grows
 * outside that heap is the addon's.
 */
export function guardMemory(command: string): string | undefined {
  try {
    native()?.guardMemory?.(command);
    return undefined;
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}
