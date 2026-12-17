// compass: variance-authority.report.agent-surface
import type { Flags } from './args.js';

export interface ParsedHook {
  readonly command: 'hook';
  /** Whether it only writes its log, and leaves every output as it was. */
  readonly logOnly: boolean;
}

/** `hook [--log-only]`, with the host's payload on stdin. */
export function parseHookArgs(flags: Flags): ParsedHook {
  return { command: 'hook', logOnly: flags.present.has('--log-only') };
}
