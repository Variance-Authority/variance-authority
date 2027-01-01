import { clusterChanges, NOT_WHOLE, type Change } from '@variance-authority/report';
import { ERRORS_HOLD } from '../exit.js';
import type { CliRunReport } from './run-report.js';
import type { CommentLimits } from './comment.js';
import type { CauseEntry, Collateral, Docket } from './docket.js';
import { cappedItems, code, count } from './comment-text.js';
import type { Pictures } from './comment-images.js';
import { leadSubject } from './comment-lead.js';

/**
 * The docket rendered: every block of the comment body, and every limit it
 * states.
 *
 * Separate from `comment.ts` because that file owns one decision — whether a
 * comment exists at all — and separate from `docket.ts` because this half
 * carries none of the counting. Everything here is a function from an already
 * folded docket to markdown, which is what lets the prose be argued about without
 * touching a single number.
 *
 * The rule every block obeys: **nothing is capped silently.** A truncated list
 * that does not say it was truncated reads as complete coverage, which is the
 * failure this whole system exists to avoid — reproduced, this time, in the one
 * artifact a human actually looks at.
 */

/**
 * Everything the lead summarised, inside one element a reviewer opens on purpose.
 *
 * `<details>` rather than a second comment or a shorter docket: the docket's rule
 * is that nothing is capped silently, and folding keeps every line of it in the
 * body while taking it out of the first screen.
 */
export function foldBlocks(inner: readonly string[]): readonly string[] {
  return ['<details><summary>Causes, coverage and what painted the images</summary>', ...inner, '</details>'];
}

/** Which run this is and what painted it, which the reviewer needs only when a render is in doubt. */
export function metaBlocks(report: CliRunReport): readonly string[] {
  return [
    [
      describeIdentity(report),
      `${report.retention} retention`,
      report.at,
      ...(report.intent !== undefined ? [`intent: ${report.intent}`] : []),
    ].join(' · '),
  ];
}

/**
 * The docket itself: causes, then one sentence counting everything else.
 *
 * The order is the product. A reviewer who reads only the first entry has read
 * the edit; a reviewer who reads only the collateral line has read a number they
 * can size. Reverse the two and they have read three hundred lines about a
 * padding change and stopped before reaching the token that caused it.
 */
/**
 * The changes one accept settles in several subjects, after the causes: a
 * reviewer reads what happened before being offered a way to approve it at once.
 *
 * The command reads the run's files, so it is printed only beside a link to the
 * report (`linked`). A subject it would refuse is counted under it.
 */
export function bulkBlocks(
  report: CliRunReport,
  limits: CommentLimits,
  linked: boolean,
): readonly string[] {
  const { changes, ungrouped } = clusterChanges(report.observations);
  const changed = report.observations.filter((o) => o.verdict === 'changed').length;

  // One change reaching one subject is not a batch, and offering a bulk command
  // for it adds a line that saves nobody anything.
  const bulk = changes.filter((change) => change.settles.length > 1);
  if (bulk.length === 0) return [];

  const shown = bulk.slice(0, limits.causes);
  const settled = new Set(shown.flatMap((change) => change.settles));

  return [
    '### One decision, several subjects',
    `${changed} changed subject(s) are ${changes.length} distinct change(s). ` +
      `Accepting the ${count(shown.length, 'change')} below settles ` +
      `${count(settled.size, 'subject')}.`,
    shown.map((change) => bulkItem(change, linked)).join('\n\n'),
    ...(bulk.length > shown.length
      ? [
          `${count(bulk.length - shown.length, 'more shape')} acceptable in bulk in the run report.`,
        ]
      : []),
    ...(ungrouped.length > 0
      ? [
          `No difference shape for ${count(ungrouped.length, 'changed subject')}: the run read ` +
            'no markup there, or only the accessibility tree changed, so each one has to be ' +
            'reviewed on its own.',
        ]
      : []),
  ];
}

function bulkItem(change: Change, linked: boolean): string {
  const who = change.component ?? 'no component';
  const partial = (['mixed', 'cut', 'refused'] as const)
    .filter((why) => change[why].length > 0)
    .map((why) => `It also appears in ${count(change[why].length, 'subject')} where ${NOT_WHOLE[why]}.`);

  return (
    `- **${who}**${change.file === undefined ? '' : ` — ${code(change.file)}`}\n` +
    `  Settles ${count(change.settles.length, 'subject')} (${change.pixels}px).` +
    (linked ? `\n  ${code(`variance accept --shape ${change.fingerprint}`)}` : '') +
    (partial.length === 0
      ? ''
      : `\n  ${partial.join(' ')} Those are refused by name and stay for review.`)
  );
}

export function causeBlocks(
  docket: Docket,
  limits: CommentLimits,
  pictures: Pictures,
  shownAbove: ReadonlySet<string>,
): readonly string[] {
  if (docket.causes.length === 0) return [];

  const shown = docket.causes.slice(0, limits.causes);
  const hidden = docket.causes.slice(limits.causes);

  // The first entry has its picture above the fold when the lead shows one, and a
  // subject is pictured once in the whole comment.
  const lead = leadSubject(docket);
  const pictured = new Set(shownAbove);
  const items = shown.map((entry, index) => {
    const example =
      index === 0 && lead !== undefined
        ? undefined
        : entry.subjects.find((subject) => !pictured.has(subject));
    if (example !== undefined) pictured.add(example);
    return causeItem(entry, index + 1, limits, example === undefined ? undefined : pictures(example));
  });

  const omitted =
    hidden.length === 0
      ? []
      : [
          `${hidden.length} more cause(s) reaching ` +
            `${new Set(hidden.flatMap((entry) => entry.subjects)).size} subject(s) ` +
            `(${hidden.reduce((sum, entry) => sum + entry.pixels, 0)}px) in the run report.`,
        ];

  return ['### Causes', items.join('\n\n'), ...omitted, ...collateralBlocks(docket.collateral)];
}

function causeItem(
  entry: CauseEntry,
  position: number,
  limits: CommentLimits,
  picture: string | undefined,
): string {
  const reach =
    entry.namedIn.length === 0
      ? // Stated in a different voice, because it is a different claim. Area
        // ranks the displaced above the displacer, so this is "the biggest thing
        // that moved", and calling it the cause would be a confident attribution
        // nobody made.
        `largest region in ${count(entry.subjects.length, 'subject')}, ` +
        `${entry.pixels}px; no cause named, ranked by area`
      : entry.namedIn.length === entry.subjects.length
        ? `the cause in ${count(entry.subjects.length, 'subject')}, ${entry.pixels}px`
        : `the cause in ${entry.namedIn.length} of ${count(entry.subjects.length, 'subject')}, ` +
          `${entry.pixels}px — in the rest it is the largest region, ranked by area`;

  const place = [
    ...locationLine(entry.files, '', 'file'),
    ...locationLine(entry.wheres, 'in ', 'place'),
    ...locationLine(entry.elements, '', 'element'),
  ];

  const subjects = `seen in ${namedSubjects(entry.subjects, limits)}`;

  const label = entry.named ? code(entry.label) : entry.label;
  return [
    `${position}. **${label}** — ${reach}`,
    ...place,
    subjects,
    ...(picture === undefined ? [] : [picture]),
  ]
    .map((line, index) => (index === 0 ? line : `    ${line}`))
    .join('\n');
}

/** The first subjects by name, and a count of those it leaves out. */
function namedSubjects(subjects: readonly string[], limits: CommentLimits): string {
  const named = subjects.slice(0, limits.subjects).map(code).join(', ');
  const rest = subjects.length - Math.min(subjects.length, limits.subjects);
  return rest === 0 ? named : `${named} and ${count(rest, 'other subject')} not listed`;
}

/**
 * One location, and an honest count of the others.
 *
 * A component grouped across two hundred subjects can sit in a different landmark
 * in each of them, and printing only the first as though it were *the* place
 * would be a claim about 199 subjects nobody checked. So the first is printed and
 * the rest are counted.
 */
function locationLine(
  values: readonly string[],
  prefix: string,
  noun: string,
): readonly string[] {
  const first = values[0];
  if (first === undefined) return [];

  const others =
    values.length === 1 ? '' : ` and ${count(values.length - 1, `other ${noun}`)}`;

  return [`${prefix}${code(first)}${others}`];
}

/** Collateral is counted and not listed: displacement is not an edit, and a line each would bury the causes. */
function collateralBlocks(collateral: Collateral): readonly string[] {
  const lines: string[] = [];

  if (collateral.regions > 0) {
    // The component clause is dropped rather than printed as zero: a tree with no
    // provenance has no components, and "in 0 component(s)" invites the reader to
    // go looking for the ones that were counted.
    const within =
      collateral.components > 0 ? `in ${count(collateral.components, 'component')} ` : '';

    lines.push(
      `Collateral: ${count(collateral.regions, 'further region')} ` +
        `(${collateral.pixels}px) ${within}` +
        `across ${count(collateral.subjects, 'subject')} moved with the changes above.`,
    );
  }

  if (collateral.unrecorded > 0) {
    // The run's own truncation, carried through rather than absorbed. Two silent
    // caps compose into a number nobody can reconstruct.
    lines.push(
      `The run itself did not record ${count(collateral.unrecorded, 'smaller region')} ` +
        `(${collateral.unrecordedPixels}px); they are counted in the report and listed nowhere.`,
    );
  }

  return lines;
}

/**
 * Subjects painted under another identity, one line per move, beside the lead:
 * what an upgrade changed against what it left alone is read first.
 */
export function moveBlocks(docket: Docket, limits: CommentLimits): readonly string[] {
  if (docket.moves.length === 0) return [];

  const items = docket.moves.map((move) => {
    const total = move.changed.length + move.ignored + move.unchanged;
    const what = move.moved.map((field) => `**${field}**`).join(', ');
    const masked = move.ignored === 0 ? '' : `; ${move.ignored} ignored by an ignore or a sensitivity`;
    if (move.changed.length === 0) return `- ${what} — none of ${count(total, 'subject')} changed${masked}`;
    const named = move.changed.slice(0, limits.subjects).map(code).join(', ');
    const rest = move.changed.length - Math.min(move.changed.length, limits.subjects);
    const more = rest === 0 ? '' : ` and ${count(rest, 'other')} not listed`;
    return `- ${what} — ${move.changed.length} of ${count(total, 'subject')} changed: ${named}${more}${masked}`;
  });

  return ['### Painted under another identity', items.join('\n')];
}

/**
 * Subjects with a verdict and nothing to point at.
 *
 * `new` is the one a reader — or an agent — will otherwise treat as a failure
 * of the code. It is listed anyway: nobody has agreed what a new subject should
 * look like, which is why the heading names it NEW rather than counting it as a
 * review.
 */
export function withoutCauseBlocks(docket: Docket, limits: CommentLimits): readonly string[] {
  if (docket.withoutCause.length === 0) return [];

  const items = docket.withoutCause.map((group) => {
    const named = group.subjects.slice(0, limits.subjects).map(code).join(', ');
    const rest = group.subjects.length - Math.min(group.subjects.length, limits.subjects);

    return (
      `- **${group.verdict}** — ${count(group.subjects.length, 'subject')}: ${group.because}\n` +
      `    ${named}${rest === 0 ? '' : ` and ${count(rest, 'other')} not listed`}`
    );
  });

  return ['### Nothing to point at', items.join('\n')];
}

/**
 * What the run did not look at, and what that does to the sentence above.
 *
 * `failed` entries are listed, and above the fold, because each has its own
 * reason, a count of them tells a reviewer nothing they can act on, and the
 * heading counts them among what needs review. `excluded` and unreached entries
 * are counted in the fold by {@link skippedBlocks}: an exclusion was decided in
 * a reviewed file (config, story tags, a page's marker), the run report keeps
 * its reason, and re-litigating it on every pull request gets it deleted.
 */
export function coverageBlocks(
  report: CliRunReport,
  docket: Docket,
  limits: CommentLimits,
): readonly string[] {
  if (report.notObserved === undefined) {
    return [
      '### Coverage',
      'This report does not state which subjects it did not observe, so silence about a ' +
        'subject here cannot be read as a pass.',
    ];
  }

  if (docket.failed.length === 0) return [];

  return [
    '### Not observed',
    [
      `${count(docket.failed.length, 'subject')} the run meant to observe and could not — ` +
        'not a pass:',
      ...cappedItems(
        docket.failed,
        limits.notObserved,
        (entry) => `- ${code(entry.subject)} — ${entry.because}`,
      ),
    ].join('\n'),
  ];
}

/**
 * What subjects logged that holds the check red, above the fold: the pictures
 * cannot show it, so nothing else in the comment says why the check failed.
 */
export function erroredBlocks(docket: Docket, limits: CommentLimits): readonly string[] {
  if (docket.errored.length === 0) return [];

  return [
    '### Errors',
    [
      `${ERRORS_HOLD}:`,
      ...cappedItems(
        docket.errored,
        limits.causes,
        ({ because, subjects }) =>
          `- ${code(because)} — ${count(subjects.length, 'subject')}: ${namedSubjects(subjects, limits)}`,
      ),
    ].join('\n'),
  ];
}

/** What the run chose not to render, counted: neither is a gap in the answer. */
export function skippedBlocks(docket: Docket): readonly string[] {
  return [
    ...(docket.excluded === 0
      ? []
      : [
          `${count(docket.excluded, 'subject')} excluded on purpose and not listed.`,
        ]),
    // Stated as work avoided rather than coverage lost, because that is what it
    // is: the run read the diff and every stored baseline and concluded these
    // could not have moved. A comment that filed them beside the exclusions
    // would report the reasoning as a gap.
    ...(docket.unreached === 0
      ? []
      : [
          `${count(docket.unreached, 'subject')} not rendered because this change cannot ` +
            'reach them.',
        ]),
  ];
}

/**
 * Run-level complaints, plus the one per-subject warning that invalidates images.
 *
 * A missing font is not cosmetic. The renderer substituted something, so the
 * metrics in those images are not the product's, and a reviewer approving them by
 * eye is approving a screenshot of a different layout.
 */
export function warningBlocks(report: CliRunReport, docket: Docket): readonly string[] {
  const fonts = [...docket.missingFonts.entries()].map(
    ([font, subjects]) =>
      `the renderer lacked ${code(font)} in ${count(subjects, 'subject')}; those images ` +
      "are of a substituted font and their metrics are not the product's",
  );
  const stated = report.warnings ?? [];

  // An alert rather than a section, and above the fold: it decides whether the
  // images under it can be trusted at all.
  const lines = [...fonts, ...stated];
  if (lines.length === 0) return [];
  const listed = lines.length === 1 ? lines : lines.map((line) => `- ${line}`);
  return [['> [!WARNING]', ...listed.map((line) => `> ${line}`)].join('\n')];
}

function describeIdentity(report: CliRunReport): string {
  const { renderer, engine, platform, deviceScaleFactor } = report.identity;
  return `${renderer} (${engine}, ${platform}, ${deviceScaleFactor}x)`;
}

/**
 * The one finding on the page that no reviewer of this pull request could have
 * reached, and the reason it is printed above the causes.
 *
 * Every other block answers *what moved in this run*, which is a comparison
 * between two states and is exactly what the reviewer is already looking at. This
 * answers *how far it has moved altogether*, which is a sum across approvals —
 * eleven correct approvals of 2px each are eleven correct decisions and one 22px
 * change nobody made. The reviewer about to make the twelfth is the only person
 * who can act on it, and the pull request is the only place they are standing.
 *
 * It leads rather than follows because a reviewer who has read the first cause
 * has often already left, and because it does not compete with the docket for
 * that position: it is empty on almost every run, and on the run where it is not,
 * it changes how every line under it should be read.
 *
 * The sentence itself comes from the package that owns the arithmetic, not from
 * here — the same `because` the summary and the MCP tools print. A second phrasing
 * of a number this load-bearing is how a human and an agent end up disagreeing
 * about what the record said.
 */
export function driftBlocks(report: CliRunReport, limits: CommentLimits): readonly string[] {
  const moved = Object.entries(report.drift ?? {});
  if (moved.length === 0) return [];

  const shown = moved.slice(0, limits.drift);
  const items = shown.map(([, record]) => `- ${record.because}`);

  return [
    '### Further than any single review saw',
    `${count(moved.length, 'token')} moved in this run, and the record sums every approved ` +
      'change in the window. No review saw these totals, because each of them approved one step:',
    items.join('\n'),
    ...(moved.length > shown.length
      ? [
          `${count(moved.length - shown.length, 'more drifted token')} in the run report.`,
        ]
      : []),
  ];
}
