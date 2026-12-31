import { byReason } from '@variance-authority/report';

/**
 * One line per subject, except where subjects share a reason: then the reason
 * once, with a count, and each subject named under it.
 *
 * An upgrade or a first run gives thousands of subjects one reason. The fold
 * is `byReason`, shared with the pull-request docket; the lines are this
 * answer's. `images` belong to one subject, so they go under it.
 */
export function oncePerReason(
  lines: readonly {
    readonly label: string;
    readonly subject: string;
    readonly because: string;
    readonly images: string;
  }[],
): readonly string[] {
  const listed = lines.map(({ label, because, subject, images }) => ({ label, because, subject: { subject, images } }));
  return byReason(listed).flatMap(({ label, because, subjects }) =>
    subjects.length === 1
      ? [`[${label}] ${subjects[0]!.subject}: ${because}`, ...under('    ', subjects[0]!.images)]
      : [
          `[${label}] ${subjects.length} subjects: ${because}`,
          ...subjects.flatMap(({ subject, images }) => [`    ${subject}`, ...under('      ', images)]),
        ],
  );
}

function under(indent: string, images: string): readonly string[] {
  return images === '' ? [] : [`${indent}${images}`];
}
