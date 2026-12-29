/** The addon's selection for a recorded suite, as `select`'s callers read it. */

// compass: variance-authority.reach

import type { LineRange } from '@variance-authority/sense/change';
import { formatProbeNote } from '@variance-authority/sense/coverage';
import type { SelectionReason } from '@variance-authority/sense/narrowing';
import { recutSelection, selectRecorded, type SelectionAsked } from '@variance-authority/sense/suites';
import { OperatorError } from '../exit.js';
import { currentProbeRecord } from './probes-gap.js';
import type { Leg } from './select-leg.js';
import { placingOf, suiteAnswer, type SuiteReading } from './select-suite.js';
import type { TestSelection } from './select.js';
import type { RecordSource } from './suite-base.js';

/**
 * The change read once against one record. Asked with a leg it holds every
 * distance, so each shard cuts its own without reading the change again.
 */
export interface ReadOnce {
  /** The addon's JSON. */
  readonly answer: string;
  readonly source?: RecordSource;
}

/** What the addon prints as `node`: `--format json`, and what only a caller in process reads. */
interface Answered extends Omit<TestSelection, 'causes' | 'at' | 'commit' | 'source' | 'recorded'> {
  readonly reasons?: readonly SelectionReason[];
  readonly selected?: readonly { readonly test: string; readonly reasons: readonly number[] }[];
  readonly journal: Pick<TestSelection, 'at' | 'commit' | 'recorded'>;
  readonly held?: {
    readonly whole?: readonly string[];
    readonly changed?: readonly string[];
    readonly mainline?: readonly string[];
    readonly added?: readonly string[];
    readonly unheld?: readonly string[];
    readonly unrunAtHead?: readonly string[];
    readonly stands?: boolean;
    readonly job?: boolean;
  };
}

/** The legs one caller cuts, and whether another leg runs what they leave. */
export interface Cutting {
  readonly leg?: Leg;
  /**
   * The legs are the waves of one shard, which read one record or cut one
   * handed reading: a leg that starts past 0 hops runs only what the record
   * placed in it, so no file runs in two waves (`TestSelection.only`).
   */
  readonly partition?: boolean;
  /**
   * The hops every wave of this shard runs, as the run's orchestrator priced
   * them: each wave places their files as one and keeps its own, so the waves
   * together take one part. Absent, a wave is placed alone.
   */
  readonly placing?: Pick<Leg, 'from' | 'to'>;
}

const EVERY_HOP = '0-';

export async function readOnce(asked: Omit<SelectionAsked, 'atDistance' | 'environment' | 'partition' | 'source'>, cutting: Cutting, source?: RecordSource): Promise<ReadOnce> {
  const answered = selectRecorded({
    ...asked,
    ...(source === undefined ? {} : { source: source.says }),
    ...(cutting.leg === undefined ? {} : { atDistance: EVERY_HOP, environment: cutting.leg.by === 'environment', partition: cutting.partition === true }),
  });
  if (answered === undefined) throw new OperatorError('the record cannot be read against this change');
  if (answered.answer === undefined) throw new OperatorError(answered.refused);
  const answer = answered.probeGap === true ? await finishProbes(answered.answer, asked) : answered.answer;
  return { answer, ...(source === undefined ? {} : { source }) };
}

/** Resolve the optional shared record before turning a structured probe gap into a note. */
async function finishProbes(answer: string, { root, suite }: Pick<SelectionAsked, 'root' | 'suite'>): Promise<string> {
  type Note = string | { readonly probes: { readonly record: string; readonly recordedUnder: string } };
  const read = JSON.parse(answer) as Omit<Answered, 'notes'> & { readonly notes: readonly Note[] };
  const notes = await Promise.all(read.notes.map(async (note) => {
    if (typeof note === 'string') return note;
    const { record, recordedUnder } = note.probes;
    const current = await currentProbeRecord(record, root, suite);
    return formatProbeNote(record, recordedUnder, current, undefined, '--execution');
  }));
  return JSON.stringify({ ...read, notes });
}

/** The selection as sets, cut to the leg asked for, or `undefined` where the reading holds no distance to cut by. */
export function selectionOnce({ answer, source }: ReadOnce, { leg, placing, partition }: Cutting): SuiteReading | undefined {
  if (leg === undefined) return said(answer, source);
  const cut = (span: Pick<Leg, 'from' | 'to'>, apart: boolean) => recutSelection(answer, {
    atDistance: `${span.from}-${span.to === Number.MAX_SAFE_INTEGER ? '' : span.to}`,
    environment: leg.by === 'environment',
    partition: apart,
  });
  const own = cut(leg, partition === true);
  if (own === undefined) return undefined;
  const placed = placing === undefined ? undefined : cut(placing, true);
  return { ...said(own, source), ...(placed === undefined ? {} : { placing: placingOf(JSON.parse(placed) as Answered) }) };
}

function said(answer: string, source?: RecordSource): SuiteReading {
  const { reasons = [], selected, journal, held, ...printed } = JSON.parse(answer) as Answered;
  const some = (key: 'mainline' | 'added' | 'unheld' | 'unrunAtHead') => (held?.[key]?.length ? { [key]: held[key] } : {});
  const reading: TestSelection = {
    ...printed,
    ...journal,
    ...(source === undefined ? {} : { source }),
    ...(selected === undefined ? {} : {
      causes: selected.map(({ test, reasons: named }) => ({ test, via: named.map((at) => reasons[at]!) })),
    }),
    ...some('mainline'),
    ...some('added'),
    ...some('unheld'),
    ...some('unrunAtHead'),
    ...(held?.job === true ? { job: true } : {}),
  };
  const edited = reading.distances !== undefined || reading.ground === 'before' ? held?.changed : undefined;
  return suiteAnswer(reading, held?.whole ?? [], edited);
}

/**
 * The recorded lines the change entered, by file, or `undefined` where a case
 * cannot be told apart: no record was charged, or tests stand at commits of
 * their own and one file's lines mean something else for each.
 */
export function entered({ answer }: ReadOnce, { reading }: SuiteReading): ReadonlyMap<string, readonly LineRange[]> | undefined {
  if (reading.ground !== 'read' || (JSON.parse(answer) as Answered).held?.stands === true) return undefined;
  const ranges = new Map<string, LineRange[]>();
  for (const via of (reading.causes ?? []).flatMap((cause) => cause.via)) {
    if (via.kind !== 'region') continue;
    const file = ranges.get(via.file) ?? [];
    file.push({ start: via.startLine, end: via.endLine });
    ranges.set(via.file, file);
  }
  return ranges;
}
