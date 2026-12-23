/**
 * The memory a variance Node process may hold, watched by the addon's
 * `memory_ceiling.rs`: past half its limit it warns on stderr, and at the limit
 * it stops itself with exit 2. The limit is 20 GiB unless
 * `VARIANCE_AUTHORITY_MEMORY_LIMIT` names another, in MiB.
 *
 * A native thread watches rather than a Node timer, because a synchronous addon
 * call holds Node's only thread for as long as it runs. Only the published
 * programs' entries start it: the instrument loads the addon inside an adopter's
 * test workers, whose memory is theirs.
 */

// compass: variance-authority.report.agent-surface

import addon from './addon.cjs';

export interface NativeMemoryCeiling {
  /** Watch this process as `command`; throws the refusal of a limit it cannot read. */
  guardMemory?(command: string): void;
}

/** What a program exits with when its limit cannot be read: the CLI's code for its own defect. */
const REFUSED = 2;

/**
 * Watch this process for the rest of its life, as `command` names it in what it
 * prints; a program's entry calls it before anything else runs. A limit it
 * cannot read is refused on stderr, under the command's program, and the process
 * exits 2 before it runs anything. A process with no addon is not watched: V8
 * bounds its own heap, and what grows outside that heap is the addon's.
 */
export function guardMemory(command: string): void {
  try {
    addon.native()?.guardMemory?.(command);
  } catch (error) {
    const program = command.split(' ')[0] ?? command;
    process.stderr.write(`${program}: ${error instanceof Error ? error.message : String(error)}\n`);
    process.exit(REFUSED);
  }
}
