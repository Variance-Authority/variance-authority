/**
 * What the attempts of a case handed the worker, kept by the case's key: the
 * Eyes journals they closed, how each one ended and the checks each entered.
 * A retry in the same worker adds to the same lists.
 */

import type { EnteredCheck, ObservedAttempt, ObservedCase, ObservedEyes } from '@variance-authority/sense/journal';

export interface AttemptNotes {
  readonly eyes: (key: string, ...journals: ObservedEyes[]) => void;
  readonly ended: (key: string, attempt: ObservedAttempt) => void;
  readonly checked: (key: string, check: EnteredCheck) => void;
  /** The case's notes in the shape the record reads, with no field for a list nobody kept. */
  readonly of: (key: string) => Pick<ObservedCase, 'eyes' | 'attempts' | 'checks'>;
}

export function attemptNotes(): AttemptNotes {
  const looked = new Map<string, ObservedEyes[]>();
  const tried = new Map<string, ObservedAttempt[]>();
  const entered = new Map<string, EnteredCheck[]>();
  const append = <Value>(map: Map<string, Value[]>, key: string, ...values: Value[]): void =>
    void map.set(key, [...(map.get(key) ?? []), ...values]);
  return {
    eyes: (key, ...journals) => append(looked, key, ...journals),
    ended: (key, attempt) => append(tried, key, attempt),
    checked: (key, check) => append(entered, key, check),
    of: (key) => {
      const eyes = looked.get(key);
      const attempts = tried.get(key);
      const checks = entered.get(key);
      return {
        ...(eyes === undefined ? {} : { eyes }),
        ...(attempts === undefined ? {} : { attempts }),
        ...(checks === undefined ? {} : { checks }),
      };
    },
  };
}
