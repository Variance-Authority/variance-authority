/** The wire envelope shared by admission and start order. */

const ORDINARY = 1;
const TESTED = 3;

export type HandedSelection<Input, Queue> = { readonly read?: string } &
  ({ readonly input: Input } | { readonly queue: Queue });

export function encodeHandedSelection(value: HandedSelection<unknown, unknown>): string {
  return JSON.stringify({ version: 'queue' in value ? TESTED : ORDINARY, ...value });
}

export function decodeHandedSelection(text: string): {
  readonly version: unknown;
  readonly selection?: HandedSelection<unknown, unknown>;
} {
  const { version, input, queue, read } = (JSON.parse(text) as {
    version?: unknown;
    input?: unknown;
    queue?: unknown;
    read?: unknown;
  } | null) ?? {};
  if (read !== undefined && typeof read !== 'string') return { version };
  const record = read === undefined ? {} : { read };
  if (version === ORDINARY && input != null && queue === undefined) {
    return { version, selection: { input, ...record } };
  }
  if (version === TESTED && queue != null && input === undefined) {
    return { version, selection: { queue, ...record } };
  }
  return { version };
}
