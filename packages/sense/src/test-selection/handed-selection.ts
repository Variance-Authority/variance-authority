/** The transport shared by the shard planner, admission, and start order. */

// compass: variance-authority.reach

import type { TestDistance } from './distance.js';

const ORDINARY = 4;
const TESTED = 3;
const LEGACY = 1;

type Once = { readonly answer: string };
type Measured = { readonly distances?: readonly TestDistance[] };
type Reading<Ordinary extends Once, Tested> =
  | { readonly kind: 'ordinary'; readonly once: Ordinary; readonly read: string | undefined }
  | { readonly kind: 'tested'; readonly queue: Tested | undefined; readonly read: string | undefined }
  | { readonly kind: 'legacy'; readonly ground: Measured | undefined }
  | { readonly kind: 'unrecognized' };

type Transport<Ordinary extends Once, Tested> = { readonly read?: string } &
  ({ readonly once: Ordinary } | { readonly queue: Tested });

/** Encode the planner's once-read ordinary selection or its finished tested-queue selection. */
export function encodeHandedSelection<Ordinary extends Once, Tested>(reading: Transport<Ordinary, Tested>): string {
  const { read } = reading;
  return JSON.stringify('queue' in reading
    ? { version: TESTED, queue: reading.queue, read }
    : { version: ORDINARY, once: reading.once, read });
}

/** Read the envelope before admission checks the payload or start order reads its distances. */
export function decodeHandedSelection<Ordinary extends Once, Tested>(text: string): Reading<Ordinary, Tested> & { readonly version: unknown } {
  const parsed = JSON.parse(text) as {
    readonly version?: unknown;
    readonly once?: Ordinary;
    readonly queue?: Tested;
    readonly input?: { readonly ground?: Measured };
    readonly read?: string;
  } | null;
  const { version, once, queue, input, read } = parsed ?? {};
  if (version === ORDINARY && queue === undefined && typeof once?.answer === 'string') return { version, kind: 'ordinary', once, read };
  if (version === TESTED && once === undefined) return { version, kind: 'tested', queue, read };
  if (version === LEGACY && queue === undefined) return { version, kind: 'legacy', ground: input?.ground };
  return { version, kind: 'unrecognized' };
}
