/** Legs of a selection written out by hand, cut by the addon as a shard cuts them from a stored answer. */

// compass: variance-authority.reach

import type { SelectionCause, SelectionReason, TestDistance } from '@variance-authority/sense/narrowing';
import type { Leg } from './select-leg.js';
import { selectionOnce, type Cutting } from './select-recorded.js';
import type { SuiteReading } from './select-suite.js';
import type { SelectGround } from './select.js';

/** A reading that narrowed: what the record holds, and what the change entered. */
export interface Narrowed {
  readonly whole: readonly string[];
  readonly entered: readonly string[];
  readonly incomplete?: readonly string[];
  readonly because?: readonly SelectionCause[];
  readonly distances: readonly TestDistance[];
  readonly unrunAtHead?: readonly string[];
}

/** A reading that could not narrow, so the whole suite runs. */
export interface Unnarrowed {
  readonly ground: Exclude<SelectGround, 'read'>;
  readonly widened: string;
  readonly rests?: readonly string[];
}

export type Uncut = Narrowed | Unnarrowed;

const journal = { at: '/cache/coverage.bin', commit: 'c0ffee' };
const none = { mainline: [], added: [], unheld: [], unrunAtHead: [], placed: [], legNotes: 0 };
const open = { leg: { from: 0 }, left: [], because: '', unread: [], stale: [] };

/** `uncut` as the addon answers the open leg from 0, which every other leg is cut from. */
function answerOf(uncut: Uncut): string {
  if ('ground' in uncut) {
    return JSON.stringify({ ...open, ...uncut, skip: [], notes: [''], journal, held: { ...none, whole: [] } });
  }
  const { whole, entered, incomplete = [], because, distances, unrunAtHead = [] } = uncut;
  const known = new Map(distances.map((distance) => [distance.test, distance]));
  // The addon lists every entered test, and an incomplete one only where its hops could be counted.
  const placed = incomplete.filter((test) => !entered.includes(test) && known.get(test)?.hops !== undefined);
  const measured = [...entered, ...placed].sort().map((test) => known.get(test) ?? { test, bearing: 'unexplained' });
  const reasons: SelectionReason[] = [];
  const selected = because?.map(({ test, via }) => ({ test, reasons: via.map((reason) => reasons.push(reason) - 1) }));
  return JSON.stringify({
    ...open,
    ground: 'read',
    skip: whole.filter((test) => !entered.includes(test)),
    distances: measured,
    incomplete,
    ...(selected === undefined ? {} : { reasons, selected }),
    notes: [],
    journal: { ...journal, recorded: { whole: whole.length, entered: entered.length } },
    held: { ...none, whole, unrunAtHead, placed },
  });
}

export function suiteOf(uncut: Uncut, leg: Leg & Pick<Cutting, 'partition' | 'placing'>): SuiteReading {
  const cut = selectionOnce({ answer: answerOf(uncut) }, { leg, placing: leg.placing, partition: leg.partition });
  if (cut === undefined) throw new Error('the addon does not read this as an answer to an open leg from 0');
  return cut;
}

export const inLeg = (uncut: Uncut, leg: Leg) => suiteOf(uncut, leg).reading;
