import { plural } from '@variance-authority/help/tools';
import { clusterChanges, NOT_WHOLE, type Change } from '@variance-authority/report';
import { EXIT_CLEAN, exitFor } from '../exit.js';
import type { CliObservationRecord, CliRunReport } from './run-report.js';
import { docketOf, type Docket } from './docket.js';
import { census as bar, chip, cmd, copy, markers, px, qualifier, section, slug, text } from './report-html-elements.js';
import { MARK, STYLE } from './report-html-style.js';
import { SCRIPT } from './report-html-script.js';
import { needsReview, presentationImpact, subjects } from './report-html-subjects.js';
import { BY_PATH, type Placement } from './report-html-pictures.js';
import { accumulated, composition } from './report-html-composition.js';
import { coverage, errors } from './report-html-coverage.js';
import { notObserved, settled } from './report-html-settled.js';

/**
 * The run as one HTML page: the third angle on the same docket.
 *
 * Text answers *what happened* at a terminal, the pull-request body answers it in
 * a review thread, and neither can show a picture. This is the angle that can —
 * and it is deliberately the **cheapest rung of presentation infrastructure**:
 * one file, written by the same command that writes the JSON, uploaded as a CI
 * artifact by whatever already uploads CI artifacts. No service, no account, no
 * upload step, no retention policy, nothing to keep running.
 *
 * ## Why it is not a second opinion about the run
 *
 * Everything decided here is decided elsewhere — `docket.ts` for causes and
 * collateral, `clusterChanges` for what a single decision would settle. Adding a
 * fourth renderer must never add a fourth answer, so this file folds nothing it
 * can be handed: it receives values and turns them into elements. That is the
 * property that lets a hosted review surface render *the same docket* server-side
 * and be unable to disagree with the artifact in CI.
 *
 * ## Written for the tenth time it is opened, not the first
 *
 * A reviewer opens this most days, and prose they have already read is friction
 * every time after the first. So a qualification that used to be a sentence is a
 * **marker**: `by area` rather than "largest region, not a named cause", a red
 * `2 failed` segment in the coverage bar rather than "this is not a pass". None
 * of the information is dropped — dropping it is how a page starts lying about
 * coverage — it is compressed into something scannable, with the long form on the
 * `title`. A count is the exception: it says what it counts on the page itself,
 * because a bare number cannot be read at any opening.
 *
 * ## The two constraints a reader has to know
 *
 * **Image paths are relative to the report**, exactly as `ObservationRecord.images`
 * declares them, so this page belongs beside `report.json` rather than anywhere
 * else — unless the caller hands in a {@link Placement} that carries the
 * pictures, which `report-html-pictures.ts` explains. The formatter never opens a
 * file to decide anything: what was found is located before it runs.
 *
 * **It is written in pieces.** A run's page grows with its subjects, and with
 * its pictures when it carries them, and a page joined into one string has a
 * ceiling a large run reaches. The pieces join into the page; nothing here holds
 * more than one subject's card or one slice of a picture.
 *
 * **No network, of any kind.** No stylesheet, no font file, no analytics, no
 * image host. A page that fetches anything renders differently in the reviewer's
 * browser than it did in CI, which is a peculiar failure for this project of all
 * projects to ship. The script is inline and is the comparison itself — a wipe, a
 * blend, a region overlay — which is the part of reviewing a change that a static
 * arrangement of three pictures cannot do.
 */

export function* reportHtml(report: CliRunReport, placement: Placement = BY_PATH): Generator<string> {
  const docket = docketOf(report);
  const status = statusOf(report, docket);
  const reviewable = report.observations.filter((entry) => needsReview(entry.verdict));
  const clustering = clusterChanges(report.observations);
  const wide = {
    changes: clusters(clustering.changes, clustering.ungrouped),
    presentation: presentationImpact(report.observations),
    composition: composition(report),
    across: accumulated(report),
    settled: settled(report.observations),
    unobserved: notObserved(report),
    coverage: coverage(report, docket),
  };

  const parts: (string | Iterable<string>)[] = [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${text(title(docket, status))}</title>`,
    `<style>${STYLE}</style>`,
    `</head><body data-status="${text(status)}">`,
    masthead(report, docket, status),
    '<main>',
    rail(report, docket, reviewable),
    '<div class="pane">',
    asked(docket),
    narrowNote(wide, reviewable),
    errors(docket),
    wide.changes,
    subjects(reviewable, placement),
    wide.presentation,
    wide.composition,
    wide.across,
    wide.settled,
    wide.unobserved,
    wide.coverage,
    '</div>',
    '</main>',
    `<script>${SCRIPT}</script>`,
    // After the script, which defines what each payload calls, and after every
    // card, so the page is whole before the first picture arrives.
    placement.carried(),
    '</body></html>',
  ];

  let first = true;
  for (const part of parts) {
    const pieces = typeof part === 'string' ? [part] : part;
    let opened = false;
    for (const piece of pieces) {
      if (piece === '') continue;
      if (!opened && !first) yield '\n';
      opened = true;
      first = false;
      yield piece;
    }
  }
}

/**
 * The decision the page is opened for, in the pane so it scrolls away with it.
 * Accepting is left out only where `accept` would refuse every changed subject.
 */
function asked(docket: Docket): string {
  if (docket.reviewable === 0) return '';
  const answers = docket.acceptable > 0 ? 'if it is, accept it; if not,' : 'if it is not,';
  return `<p class="asked">Decide whether each change is intended: ${answers} fix the code and run again.</p>`;
}

/**
 * What a narrow screen leaves out, said where the reader starts.
 *
 * A phone gets each subject's verdict, its reason and its images, which is what
 * a reviewer away from a desk can judge. The rest is analysis laid out for a
 * wide screen — tables whose columns are the point, a composition graph, commands
 * that only run in a checkout — and squeezed into 390px it is a page nobody can
 * read, so the stylesheet hides it. Hiding it silently would read as a report
 * that has nothing more to say, so this names every part the page holds and the
 * phone does not show. It is built from the same rendered parts the pane
 * carries, so it cannot name a section the page does not have.
 */
function narrowNote(
  wide: Readonly<Record<'changes' | 'presentation' | 'composition' | 'across' | 'settled' | 'unobserved' | 'coverage', string>>,
  reviewable: readonly CliObservationRecord[],
): string {
  const held = [
    [wide.changes, 'changes grouped by shape'],
    [reviewable.some((entry) => entry.regions.length > 0) ? 'regions' : '', 'region tables'],
    [reviewable.length > 0 ? 'commands' : '', 'commands for a checkout'],
    [wide.presentation, 'presentation impact'],
    [wide.composition, 'composition'],
    [wide.across, 'history across runs'],
    [wide.settled, 'settled subjects'],
    [wide.unobserved, 'what was not observed'],
    [wide.coverage, 'coverage'],
  ]
    .filter(([part]) => part !== '')
    .map(([, name]) => name as string);
  if (held.length === 0) return '';

  const list =
    held.length === 1 ? (held[0] as string) : `${held.slice(0, -1).join(', ')} and ${held.at(-1) as string}`;
  return (
    '<p class="narrow-note">This screen shows each subject with its reason, images and changed components. ' +
    `A wider screen also shows ${text(list)}.</p>`
  );
}

type Status = 'incomplete' | 'review' | 'clean';

/** Clean only where the exit code is: `exitFor` owns what holds a check red, and is asked. */
function statusOf(report: CliRunReport, docket: Docket): Status {
  if (docket.failed.length > 0) return 'incomplete';
  return exitFor(report) === EXIT_CLEAN ? 'clean' : 'review';
}

/**
 * The browser tab, which is the part read in a strip 20 characters wide.
 *
 * Counts first and the leading cause after, because a tab is scanned rather than
 * read and the number is what decides whether to switch to it.
 */
function title(docket: Docket, status: Status): string {
  const [first] = docket.causes;
  return `${counts(docket, status).join(' · ')}${first === undefined ? '' : ` · ${first.label}`} — variance`;
}

/** What there is to look at, one count per reason; the status itself when there is none. */
function counts(docket: Docket, status: Status): readonly string[] {
  const parts: string[] = [];
  if (docket.reviewable > 0) parts.push(`${docket.reviewable} to review`);
  if (docket.erring > 0) parts.push(`${docket.erring} logged an error`);
  if (docket.unstable.length > 0) parts.push(`${docket.unstable.length} unstable`);
  if (docket.fresh > 0) parts.push(`${docket.fresh} new`);
  if (docket.failed.length > 0) parts.push(`${docket.failed.length} failed`);
  return parts.length === 0 ? [status] : parts;
}

/* --- the masthead --------------------------------------------------------- */

/**
 * Identity above the findings rather than in a footer.
 *
 * A visual report read on a different machine from the one that painted it is the
 * normal case, and the identity is what says whether the two are even comparable.
 * Putting it where a reader has already scrolled past would make it a detail; it
 * is the precondition for every image below being meaningful. It is a row of
 * chips rather than a definition list because after the first read it is checked,
 * not read — the eye goes to one field.
 */
function masthead(report: CliRunReport, docket: Docket, status: Status): string {
  const { identity } = report;
  const chips: string[] = [];

  if (report.run !== undefined) {
    chips.push(chip('run', report.run.id));
    chips.push(chip('commit', report.run.commit.slice(0, 10), report.run.commit));
  }
  chips.push(chip('at', report.at));
  chips.push(
    chip(
      'renderer',
      `${identity.renderer} ${identity.engine} ${identity.platform} @${identity.deviceScaleFactor}x`,
    ),
  );
  chips.push(chip('baselines', report.retention));
  if (identity.fonts.length > 0) {
    chips.push(chip('fonts', String(identity.fonts.length), identity.fonts.join('\n')));
  }
  if (report.stabilization !== undefined && report.stabilization.length > 0) {
    chips.push(
      chip('steps taken to steady the page', String(report.stabilization.length), report.stabilization.join('\n')),
    );
  }

  return (
    '<header>' +
    `<div class="brand">${MARK}<span>variance</span></div>` +
    headline(docket, status) +
    (report.intent === undefined ? '' : `<p class="intent">${text(report.intent)}</p>`) +
    `<div class="chips">${chips.join('')}</div>` +
    census(report, docket) +
    '</header>'
  );
}

/**
 * The one line, and it names the thing rather than counting it.
 *
 * The counts are in the bar directly below and would be duplicated here; what a
 * bar cannot say is *what happened*, and after the tenth read that is the only
 * word being looked for. `incomplete` outranks a cause because a run that failed
 * to observe subjects has no standing to lead with a finding.
 */
function headline(docket: Docket, status: Status): string {
  if (status === 'incomplete' && docket.reviewable === 0) {
    return '<h1 class="bad">incomplete</h1>';
  }
  if (status === 'clean') return docket.fresh === 0 ? '<h1 class="ok">clean</h1>' : `<h1>${docket.fresh} new</h1>`;
  const [first, ...rest] = docket.causes;
  const lead =
    first === undefined
      ? counts(docket, status)[0]
      : `${text(first.label)}${first.named ? '' : '<span class="mark area">by area</span>'}`;
  return (
    `<h1>${lead}` +
    (rest.length === 0 ? '' : `<span class="more">+${rest.length} more</span>`) +
    (status === 'incomplete' ? `<span class="mark warn">${docket.failed.length} failed</span>` : '') +
    '</h1>'
  );
}

/**
 * Every subject the run planned, as one bar, in proportion.
 *
 * This is where a coverage hole is refused, and it is refused by arithmetic
 * rather than by a sentence: the segments are the run's whole plan, so a red
 * `failed` segment is *visibly* part of the same bar as the green one and cannot
 * be read past. A page that listed only findings would look complete on a run
 * that failed to observe half the suite.
 */
function census(report: CliRunReport, docket: Docket): string {
  const counted = new Map<string, number>();
  for (const observation of report.observations) {
    counted.set(observation.verdict, (counted.get(observation.verdict) ?? 0) + 1);
  }

  const segments: [string, number][] = [
    ['changed', counted.get('changed') ?? 0],
    ['new', counted.get('new') ?? 0],
    ['failed', docket.failed.length],
    ['ignored', counted.get('ignored') ?? 0],
    ['excluded', docket.excluded],
    ['unreached', docket.unreached],
    ['unchanged', counted.get('unchanged') ?? 0],
  ];
  const total = segments.reduce((sum, [, n]) => sum + n, 0);
  if (total === 0) return '';

  return bar(
    segments.map(([name, n]) => ({
      name,
      n,
      title: `${n} ${name}`,
      key: `<button type="button" class="key ${name}" data-filter="${text(name)}"><i></i><b>${n}</b> ${text(name)}</button>`,
    })),
  );
}

/* --- the rail ------------------------------------------------------------- */

/**
 * What is worth looking at, in the order a reviewer should look at it.
 *
 * Causes above subjects because the decision is nearly always about a component
 * and only incidentally about a subject: forty stories moved, one thing changed.
 * It is a filter rather than a table of contents — clicking a cause narrows the
 * pane to the subjects it reached, which is the motion the docket exists to make
 * possible.
 */
function rail(
  report: CliRunReport,
  docket: Docket,
  reviewable: readonly CliObservationRecord[],
): string {
  const causes = docket.causes
    .map((entry) => {
      const marker = qualifier(entry);
      return (
        `<button type="button" class="cause" data-subjects="${text(entry.subjects.join(' '))}">` +
        `<span class="name">${entry.named ? `<code>${text(entry.label)}</code>` : text(entry.label)}</span>` +
        marker +
        `<span class="n">${entry.subjects.length}</span>` +
        (entry.files.length === 0
          ? ''
          : `<span class="file">${text(entry.files[0] ?? '')}</span>`) +
        `<span class="px">${px(entry.pixels)}</span>` +
        '</button>'
      );
    })
    .join('');

  const list = [
    ...reviewable.map(
      (entry) =>
        `<a class="row" href="#s-${text(slug(entry.subject))}" data-verdict="${text(entry.verdict)}" ` +
        `data-subject="${text(entry.subject)}">` +
        `<i class="dot ${text(entry.verdict)}"></i>` +
        `<code>${text(entry.subject)}</code>` +
        markers(entry) +
        `<span class="px">${px(entry.changedPixels)}</span>` +
        '</a>',
    ),
    ...report.observations
      .filter((entry) => !needsReview(entry.verdict))
      .map((entry) => quiet(entry.subject, entry.verdict, '#Settled')),
    ...(report.notObserved ?? []).map((entry) =>
      quiet(entry.subject, entry.kind, '#Not-observed'),
    ),
  ].join('');

  return (
    '<nav class="rail">' +
    '<input type="search" id="filter" placeholder="filter  /" autocomplete="off" spellcheck="false">' +
    (causes === '' ? '' : `<h2>Causes</h2><div class="causes">${causes}</div>`) +
    (list === '' ? '' : `<h2>Subjects</h2><div class="rows">${list}</div>`) +
    '</nav>'
  );
}
/**
 * A rail row for a subject that is not a finding.
 *
 * Present so that every segment of the census bar narrows this list to something,
 * and `quiet` so that it does not lengthen the rail on arrival — the default view
 * is what needs review, and three hundred unchanged rows above it would bury the
 * four that do. It carries no pixel count: `unchanged` is zero by definition and
 * a subject nobody observed has no number at all, so a column of `0px` here would
 * be one lie printed twice.
 */
function quiet(subject: string, verdict: string, anchor: string): string {
  return (
    `<a class="row quiet hidden" href="${anchor}" data-verdict="${text(verdict)}" ` +
    `data-subject="${text(subject)}">` +
    `<i class="dot ${text(verdict)}"></i>` +
    `<code>${text(subject)}</code>` +
    '</a>'
  );
}

/* --- clusters ------------------------------------------------------------- */

/**
 * The distinct things that happened, above the subjects they happened to.
 *
 * A token edit across forty stories is one decision, and the fingerprint is what
 * makes that a fact rather than an impression: same shape, position removed. The
 * number that matters is `settles` — how much of the review one command would
 * finish — and it is separate from `subjects` because everywhere else `accept`
 * would refuse the change, or accepting could promote an unreviewed difference
 * alongside a reviewed one: something the shape does not name also moved, or the
 * run did not record every region.
 */
function clusters(changes: readonly Change[], ungrouped: readonly string[]): string {
  if (changes.length === 0 && ungrouped.length === 0) return '';

  const rows = changes
    .map((change) => {
      const settles = change.settles.length;
      const touches = change.subjects.length;
      return (
        '<li>' +
        '<div class="head">' +
        (change.component === undefined
          ? '<span class="mark area" title="No region with this shape was attributed to a component, so nothing here names the code that drew it.">shape only</span>'
          : `<code class="comp">${text(change.component)}</code>`) +
        (change.file === undefined ? '' : `<span class="file">${text(change.file)}</span>`) +
        `<span class="grow"></span>` +
        `<span class="settles${settles === 0 ? ' none' : ''}" title="Subjects a single decision settles: this shape is their whole change, and it can be accepted.">${settles}<em> of ${plural(touches, 'subject')} can be accepted with this change</em></span>` +
        '</div>' +
        `<div class="fp">${copy(change.fingerprint)}</div>` +
        (settles === 0 ? `<p class="note">${settlesNone(change)}</p>` : '') +
        '<div class="cmds">' +
        (settles === 0 ? '' : cmd(`variance accept --shape ${change.fingerprint}`)) +
        cmd(ignoreSnippet(change), 'ignore rule') +
        '</div>' +
        `<div class="subs">${change.subjects
          .map(
            (subject) =>
              `<a href="#s-${text(slug(subject))}"${
                change.settles.includes(subject)
                  ? ''
                  : ` class="partial" title="--shape will not settle it: ${
                      NOT_WHOLE[whyNot(change, subject)]
                    }."`
              }><code>${text(subject)}</code></a>`,
          )
          .join('')}</div>` +
        '</li>'
      );
    })
    .join('');

  const orphans =
    ungrouped.length === 0
      ? ''
      : `<p class="ungrouped"><span class="mark warn" title="These subjects changed and produced no fingerprint — nothing to group them by, and never folded into a catch-all.">${ungrouped.length} ungrouped</span>` +
        ungrouped.map((subject) => `<code>${text(subject)}</code>`).join('') +
        '</p>';

  return section(
    'Changes',
    'each different change once, the one that accepts the most subjects first',
    `<ol class="clusters">${rows}</ol>${orphans}`,
    'changed',
  );
}

/** Why a shape does not settle one subject it is in. */
function whyNot(change: Change, subject: string): keyof typeof NOT_WHOLE {
  if (change.refused.includes(subject)) return 'refused';
  return change.cut.includes(subject) ? 'cut' : 'mixed';
}

/** What to do about a shape that settles none of its subjects, and why it settles none. */
function settlesNone(change: Change): string {
  const refused = change.refused.length;
  if (refused === change.subjects.length) return `No subject here can be accepted: ${NOT_WHOLE.refused} in each.`;

  const why = (['mixed', 'cut'] as const)
    .filter((reason) => change[reason].length > 0)
    .map((reason) => NOT_WHOLE[reason])
    .join(', or ');
  return `Accept each subject here by name${refused === 0 ? '' : `, except ${refused} where ${NOT_WHOLE.refused}`}: ${why}.`;
}

/** The rule as it would be pasted, from `docs/ignores.md`. Never invented here. */
function ignoreSnippet(change: Change): string {
  return JSON.stringify(
    {
      ignore: [
        {
          id: change.component === undefined ? 'name-me' : change.component.toLowerCase(),
          reason: 'why this is not the subject',
          fingerprints: [change.fingerprint],
        },
      ],
    },
    null,
    2,
  );
}
