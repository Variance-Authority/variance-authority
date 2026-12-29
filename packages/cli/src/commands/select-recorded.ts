/** The addon's selection for a recorded suite, as `select`'s callers read it. */

// compass: variance-authority.reach

import type { SelectionReason } from '@variance-authority/sense/narrowing';
import { selectRecorded, type SelectionAsked } from '@variance-authority/sense/suites';
import { suiteAnswer, type SuiteReading } from './select-suite.js';
import type { TestSelection } from './select.js';
import type { RecordSource } from './suite-base.js';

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
    readonly job?: boolean;
  };
}

/** The selection of one suite's record, or `undefined` where the addon cannot read it. */
export function recordedSelection(asked: SelectionAsked, source?: RecordSource): SuiteReading | undefined {
  const answered = selectRecorded(source === undefined ? asked : { ...asked, source: source.says });
  if (answered === undefined) return undefined;
  const { reasons = [], selected, journal, held, ...said } = JSON.parse(answered.answer) as Answered;
  const some = (key: 'mainline' | 'added' | 'unheld' | 'unrunAtHead') => (held?.[key]?.length ? { [key]: held[key] } : {});
  const reading: TestSelection = {
    ...said,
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
