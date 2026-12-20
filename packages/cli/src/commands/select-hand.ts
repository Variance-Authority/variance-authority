/**
 * The reading one run makes once and hands to every shard (#2828).
 *
 * `plan` reads the change when it prices the selection (`variance shards
 * --hand`), and writes that reading, the selection's input before any leg is
 * cut, to a file. Each shard cuts its waves and its placement from that file
 * (`VARIANCE_AUTHORITY_READING`) instead of asking git again. Shards that read
 * the change each for itself can read it differently: one whose git fails
 * declines and places every file while its siblings place the selection, and
 * both run the same file. The queue also hands on the decision for its
 * priced leg, so no shard re-reads the sides of the merge.
 */

import { readFile, writeFile } from 'node:fs/promises';
import { OperatorError } from '../exit.js';
import type { Leg } from './select-leg.js';
import type { TestedDecision } from './select-tested-state.js';
import type { SelectInput } from './select.js';

const ORDINARY = 1;
const TESTED = 2;

/** The reading as it travels: the input, and the digest of the record it was read from. */
export interface HandedReading {
  readonly input: SelectInput;
  readonly read?: string;
  readonly tested?: { readonly decision: TestedDecision; readonly leg?: Pick<Leg, 'from' | 'to'> };
}

export async function handReading(file: string, reading: HandedReading): Promise<void> {
  await writeFile(file, JSON.stringify({ version: reading.tested === undefined ? ORDINARY : TESTED, ...reading }));
}

/**
 * The reading a run was handed. One it cannot read throws: its siblings read
 * theirs, and a shard that read the change itself could place other files.
 */
export async function handedReading(file: string): Promise<HandedReading> {
  let text: string;
  try {
    text = await readFile(file, 'utf8');
  } catch (error) {
    throw new OperatorError(`the reading this shard was handed, ${file}, cannot be read (${(error as NodeJS.ErrnoException).code ?? String(error)}), so it would select apart from its siblings`);
  }
  let parsed: { version?: unknown } & Partial<HandedReading>;
  try {
    parsed = JSON.parse(text) as typeof parsed;
  } catch {
    throw new OperatorError(`the reading this shard was handed, ${file}, is not JSON, so it would select apart from its siblings`);
  }
  const { version, input, read, tested } = parsed ?? {};
  if (input?.ground === undefined || (version !== ORDINARY && version !== TESTED) || (version === TESTED && !completed(tested?.decision))) {
    throw new OperatorError(`the reading this shard was handed, ${file}, is not a reading this build writes (version ${String(version)})`);
  }
  return { input, ...(read === undefined ? {} : { read }), ...(version === TESTED && tested !== undefined ? { tested } : {}) };
}

/** Only a final answer can be used as evidence for another shard's selection. */
function completed(decision: TestedDecision | undefined): boolean {
  if (typeof decision?.tested !== 'string') return false;
  switch (decision.kind) {
    case 'declined':
    case 'widened':
      return typeof decision.why === 'string';
    case 'ran':
      return typeof decision.at === 'string';
    case 'kept':
    case 'narrowed':
    case 'empty': {
      const { merge } = decision;
      if (typeof merge?.mainline !== 'string' || typeof merge.tested !== 'string' || typeof merge.fork !== 'string') return false;
      if (decision.kind === 'kept') return Number.isSafeInteger(decision.runs) && decision.runs >= 0;
      return Array.isArray(decision.dropped) && decision.dropped.every((row) =>
        typeof row?.test === 'string' && (row.side === 'mainline' || row.side === 'pull request'));
    }
    default:
      return false;
  }
}
