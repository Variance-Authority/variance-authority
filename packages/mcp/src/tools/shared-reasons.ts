import { byReason } from '@variance-authority/report';

/**
 * One line per subject, except where subjects share a reason: then the reason
 * once, with a count, and each subject named under it.
 *
 * An upgrade or a first run gives thousands of subjects one reason. The fold
 * is `byReason`, shared with the pull-request docket; the lines are this
 * answer's. What goes `below` a subject is its own, so it is never folded.
 */
export function oncePerReason(
  lines: readonly {
    readonly label: string;
    readonly subject: string;
    readonly because: string;
    readonly below?: string;
  }[],
): readonly string[] {
  const listed = lines.map(({ label, because, subject, below }) => ({ label, because, subject: { subject, below } }));
  return byReason(listed).flatMap(({ label, because, subjects }) =>
    subjects.length === 1
      ? [`[${label}] ${subjects[0]!.subject}: ${because}`, ...under('    ', subjects[0]!.below)]
      : [
          `[${label}] ${subjects.length} subjects: ${because}`,
          ...subjects.flatMap(({ subject, below }) => [`    ${subject}`, ...under('      ', below)]),
        ],
  );
}

function under(indent: string, below: string | undefined): readonly string[] {
  return below === undefined ? [] : [`${indent}${below}`];
}
