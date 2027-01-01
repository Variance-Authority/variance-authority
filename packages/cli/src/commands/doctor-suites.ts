// compass: variance-authority.reach

import type { RecordOrigin } from '@variance-authority/sense/mainline';
import { asOperator } from '../as-operator.js';
import { recordHeld, selectedRecordOf } from './mainline-selected.js';

/**
 * Whether each declared suite has recorded, as this machine holds it. Only a
 * runner's config says whether it is wrapped, so the record a wrapped run leaves
 * is what is observed. Not recorded yet is the state before a first run, so this
 * never moves the exit code.
 */
export interface SuitesFinding {
  readonly suites: readonly SuiteReading[];
}

export interface SuiteReading {
  readonly name: string;
  readonly kind: string;
  /** The record a reader would open, or this checkout's own when none is held. */
  readonly file: string;
  /** Whose record that is; absent when no layer holds one. */
  readonly origin?: RecordOrigin;
  /** No layer holds that record, and a run over uncommitted edits was kept beside where it would be. */
  readonly uncommitted?: true;
}

/** The finding for the repository at `root`; absent when its root config declares no suite. */
export async function suitesFinding(root: string): Promise<SuitesFinding | undefined> {
  const { declaredSuites } = await import('@variance-authority/sense/suites');
  const { localRecordOf } = await import('@variance-authority/sense/commit-runs');
  const declared = asOperator(() => declaredSuites(root));
  if (declared === undefined) return undefined;
  const suites: SuiteReading[] = [];
  for (const suite of declared) {
    const record = await asOperator(() => selectedRecordOf(root, suite.name, suite));
    const uncommitted = record.origin === undefined && (await recordHeld(localRecordOf(record.file)));
    suites.push({ name: suite.name, kind: suite.kind, ...record, ...(uncommitted ? { uncommitted } : {}) });
  }
  return { suites };
}

const FROM: Record<RecordOrigin, string> = {
  own: 'recorded in this checkout',
  mainline: "not recorded in this checkout; a reader opens the mainline's record as last fetched",
  primary: "not recorded in this checkout; a reader opens the primary checkout's record",
};

export function formatSuites(finding: SuitesFinding): readonly string[] {
  const count = finding.suites.length;
  return [
    `suites: ${count} declared in the root variance.config.json`,
    ...finding.suites.flatMap((suite) => {
      const [state, next] = standing(suite);
      return [`  ${suite.name} (${suite.kind}): ${state}`, `    ${next}`];
    }),
  ];
}

/** What is held of a suite, and its file or what writes it. */
function standing(suite: SuiteReading): readonly [state: string, next: string] {
  if (suite.origin !== undefined) return [FROM[suite.origin], suite.file];
  if (suite.uncommitted) {
    return ['recorded over uncommitted edits only', `a run with the edits committed writes ${suite.file}, the record a selection reads`];
  }
  return ['not recorded yet', `${writer(suite)} writes ${suite.file}`];
}

/** What writes a suite's first record. */
function writer(suite: SuiteReading): string {
  return suite.kind === 'job'
    ? `\`variance job --suite ${suite.name} -- <command>\``
    : "a run of its runner, with that runner's config wrapped by its seam's `withTestSelection`,";
}
