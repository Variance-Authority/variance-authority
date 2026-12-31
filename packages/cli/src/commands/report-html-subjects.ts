import { isFaint } from '@variance-authority/raster';
import {
  AGE_WHY,
  AGE_WORDS,
  ageOf,
  arrivalLine,
  byArrival,
  byBand,
  carriedLine,
  methodLine,
  mixedAges,
  movedWords,
  regionRole,
} from '@variance-authority/report';
import type {
  FindingRecord,
  ObservationRecord,
  PresentationEffectEvidence,
  PresentationEffectRecord,
} from '@variance-authority/report';
import type { CliObservationRecord } from './run-report.js';
import { cmd, copy, markers, opening, px, section, slug, text } from './report-html-elements.js';
import type { Picture, Placement } from './report-html-pictures.js';

/**
 * A subject: the comparison, what moved in it, and what to type next.
 *
 * The largest rung of the page and the only one with a program behind it, so it
 * is its own file. Every decision it renders was made elsewhere — the regions
 * are in the record in the order `rankRegions` put them, and re-sorting them
 * here would be a second opinion.
 */

/* --- subjects ------------------------------------------------------------- */

/**
 * Every subject the page shows, a card at a time.
 *
 * In pieces rather than one string, because this is the part of the page that
 * grows with the run: a reader that writes as it is handed them holds a card,
 * not the suite.
 */
export function* subjects(reviewable: readonly CliObservationRecord[], placement: Placement): Generator<string> {
  if (reviewable.length === 0) return;
  yield opening('Subjects', `${reviewable.length} to look at`);
  for (const entry of reviewable) yield subject(entry, placement);
  yield '</section>';
}

/** Both green verdicts are excluded, for the reason `Docket.reviewable` gives. */
export function needsReview(verdict: ObservationRecord['verdict']): boolean {
  return verdict !== 'unchanged' && verdict !== 'ignored';
}

/** Relationship consequences stay visible without changing which verdicts need review. */
export function presentationImpact(observations: readonly ObservationRecord[]): string {
  const entries = observations.flatMap((entry) => {
    const signal = entry.signals?.presentation;
    if (signal === undefined || signal.verdict === 'unchanged') return [];
    if ('because' in signal) {
      return [
        `<li><code>${text(entry.subject)}</code> ` +
          `<span class="mark warn">changed</span>${text(signal.because)}</li>`,
      ];
    }
    const information = signal.information.contentPreserved
      ? '<span class="mark ok">content preserved</span>'
      : '<span class="mark warn">content changed</span>';
    return [
      `<li><code>${text(entry.subject)}</code>${information}<ul>` +
        signal.effects.map(effectHtml).join('') +
        '</ul></li>',
    ];
  });
  if (entries.length === 0) return '';
  return section(
    'Presentation impact',
    `${entries.length} subject${entries.length === 1 ? '' : 's'}`,
    `<ul class="findings presentation">${entries.join('')}</ul>`,
  );
}

function effectHtml(effect: PresentationEffectRecord): string {
  const identity =
    `<span class="mark warn">${text(effect.transition)}</span>` +
    `<code>${text(effect.rule)}</code>` +
    (effect.contract === undefined ? '' : `<code>${text(effect.contract)}</code>`) +
    `<span>${text(effect.owner)}</span>`;
  if (effect.transition === 'introduced') return `<li>${identity}${evidenceHtml('after', effect.after!)}</li>`;
  if (effect.transition === 'resolved') return `<li>${identity}${evidenceHtml('before', effect.before!)}</li>`;
  return `<li>${identity}${evidenceHtml('before', effect.before!)}${evidenceHtml('after', effect.after!)}</li>`;
}

function evidenceHtml(side: string, evidence: PresentationEffectEvidence): string {
  const measurements = Object.entries(evidence.measurements)
    .sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
    .map(([name, value]) => `${name}=${value}`)
    .join(', ');
  return `<span class="where">${text(`${side} ${evidence.finding}: ${measurements}`)}</span>`;
}

/**
 * One subject: the comparison, what moved in it, and what to type next.
 *
 * The viewer opens on `change` when the run cut one: the largest regions
 * cropped with the rows around them, before beside after with the change
 * marked on both, at one image pixel per screen pixel. A full-page capture
 * fitted to the column is a few pixels per sentence, so the crop is the only picture of a tall page a
 * reviewer can read without leaving it. Without a crop it opens on `regions`
 * for the reason `tribunal` does — a reviewer arriving at a subject should first
 * be told *which boxes moved and who owns them*, because that is the question a
 * screenshot cannot answer and the one that decides whether the change is the
 * one somebody meant to make. The other modes are the category's and are
 * genuinely useful once you already know that.
 *
 * When three images exist the arrangement is **before · diff · after**: the diff
 * is the reason the page is open, and putting it third makes the reader's eye
 * travel past the two things they are trying to compare in order to reach it.
 */
function subject(entry: CliObservationRecord, placement: Placement): string {
  const named = entry.images ?? {};
  const left = SIDES.flatMap((side) => {
    const page = named[side] === undefined ? undefined : placement.omitted(named[side]);
    return page === undefined ? [] : [[side, page] as const];
  });
  const images: Partial<Record<Side, string>> = { ...named };
  for (const [side] of left) delete images[side];
  const has = {
    before: images.before !== undefined,
    after: images.after !== undefined,
    diff: images.diff !== undefined,
    change: images.change !== undefined,
  };
  const modes = modesFor(has, entry.regions.length);
  const opens = new Set(OPENS[modes[0] ?? 'trio']);

  const stage =
    modes.length === 0
      ? '<p class="none">no images kept</p>'
      : '<div class="stage" data-mode="' +
        text(modes[0] ?? 'trio') +
        '">' +
        SIDES.map((side) => picture(side, images[side], placement, opens.has(side))).join('') +
        '<div class="boxes"></div><div class="handle"></div>' +
        '</div>' +
        leftOut(left);

  const toolbar =
    modes.length < 2
      ? ''
      : '<div class="modes">' +
        modes
          .map(
            (mode, index) =>
              `<button type="button" data-mode="${text(mode)}"${index === 0 ? ' class="on"' : ''}>` +
              `${text(mode)}<kbd>${index + 1}</kbd></button>`,
          )
          .join('') +
        '<span class="grow"></span>' +
        '<input type="range" class="blend" min="0" max="100" value="50" aria-label="blend">' +
        '</div>';

  return (
    `<article class="subject" id="s-${text(slug(entry.subject))}" data-subject="${text(entry.subject)}" ` +
    `data-verdict="${text(entry.verdict)}" tabindex="-1">` +
    '<div class="top">' +
    `<i class="dot ${text(entry.verdict)}"></i>` +
    `<code class="id">${text(entry.subject)}</code>` +
    `<span class="verdict ${text(entry.verdict)}">${text(entry.verdict)}</span>` +
    markers(entry) +
    '<span class="grow"></span>' +
    `<span class="px">${px(entry.changedPixels)}</span>` +
    '</div>' +
    `<p class="because">${text(entry.because)}</p>` +
    toolbar +
    stage +
    components(entry.moved) +
    regions(entry) +
    findings(entry) +
    commands(entry) +
    '</article>'
  );
}

type Side = 'before' | 'diff' | 'after' | 'change';

/** In the order the stage lays them out. */
const SIDES: readonly Side[] = ['before', 'diff', 'after', 'change'];

/** The pictures each mode shows, so the ones a card opens on are carried first. */
const OPENS: Readonly<Record<string, readonly Side[]>> = {
  change: ['change'],
  regions: ['after'],
  wipe: ['before', 'after'],
  blend: ['before', 'after'],
  blink: ['before', 'after'],
  trio: ['before', 'diff', 'after'],
  diff: ['diff'],
};

/**
 * The full pages the page does not carry, by name and size, for the reason
 * `report-html-pictures` gives. Each is still a file beside `report.json`.
 */
function leftOut(pages: readonly (readonly [Side, Picture])[]): string {
  if (pages.length === 0) return '';
  const sizes = pages.map(([side, page]) => `${side} ${dimensions(page)}`).join(' · ');
  return (
    `<p class="left" title="Longer than 16,384 pixels, so this file does not carry it; the change picture shows what moved in it. Each is a file beside report.json.">` +
    `${text(sizes)}<span class="mark quiet">full page not carried</span></p>`
  );
}

function dimensions({ width, height }: Picture): string {
  return `${width ?? '?'}×${height ?? '?'}`;
}

/**
 * One side of the comparison. Lazy, because a run's pictures decoded at once
 * are gigabytes of bitmap and a reviewer looks at a few of them at a time.
 */
function picture(side: Side, path: string | undefined, placement: Placement, opens: boolean): string {
  if (path === undefined) return '';
  return `<img class="${side}" ${placement.attributes(path, opens)} alt="${side === 'change' ? 'before beside after, the change marked' : side}" loading="lazy" decoding="async">`;
}

function modesFor(
  has: { before: boolean; after: boolean; diff: boolean; change: boolean },
  regionCount: number,
): readonly string[] {
  const modes: string[] = [];
  if (has.change) modes.push('change');
  if (has.after && regionCount > 0) modes.push('regions');
  if (has.before && has.after) modes.push('wipe', 'blend', 'blink');
  if (has.before && has.diff && has.after) modes.push('trio');
  else if (has.diff) modes.push('diff');
  if (modes.length === 0 && has.after) modes.push('trio');
  return modes;
}

/**
 * The components whose hashes changed, with the elements and the declared
 * values that did. Above the regions, as in the text answer: a region is a box
 * of pixels, and this is the edit that drew it.
 */
function components(moved: ObservationRecord['moved']): string {
  if (moved === undefined || moved.length === 0) return '';

  const rows = moved.map(movedWords).map(
    ({ role, component, what, elements, changed }) =>
      `<li><span class="mark ${role === 'cause' ? 'cause' : 'quiet'}">${role}</span>` +
      `<code>${text(component)}</code><span class="where">${text(what)}</span>` +
      (elements.length + changed.length === 0
        ? ''
        : `<p class="why">${text([...elements, ...changed].join('\n'))}</p>`) +
      '</li>',
  );
  return `<p class="band-head">components</p><ul class="folds">${rows.join('')}</ul>`;
}

/**
 * Every region, with its own fingerprint reachable.
 *
 * The rows are wired to the overlay in both directions — hovering a row lights
 * its box, hovering a box lights the row — because a table of coordinates that
 * the reader has to project onto the image themselves is the failure the region
 * overlay exists to fix. `cause` first: `rankRegions` already sorted them, and a
 * table that re-sorted would be a second opinion.
 */
function regions(entry: ObservationRecord): string {
  if (entry.regions.length === 0 && entry.truncated === undefined) return '';

  const rows = entry.regions
    .map((region, index) => {
      // `cause` leads the table; `faint` draws its box dashed. A record written before grades has none.
      const role = regionRole(region);
      const classes = [...(region.cause ? ['cause'] : []), ...(region.grade !== undefined && isFaint(region.grade) ? ['faint'] : [])];
      return (
        `<tr data-region="${index}" data-box="${region.x},${region.y},${region.width},${region.height}"` +
        `${classes.length === 0 ? '' : ` class="${classes.join(' ')}"`}>` +
        `<td>${role === undefined ? '' : `<span class="mark ${role === 'cause' ? 'cause' : 'quiet'}">${role}</span>`}` +
        (region.unattributed === true
          ? '<span class="mark warn" title="No box contained this region — a wrong scale or origin.">unattributed</span>'
          : '') +
        '</td>' +
        `<td>${region.component === undefined ? '<span class="nil">—</span>' : `<code>${text(region.component)}</code>`}</td>` +
        `<td>${region.file === undefined ? '<span class="nil">—</span>' : copy(region.file)}</td>` +
        `<td class="where">${region.where === undefined ? '' : text(region.where)}</td>` +
        `<td class="num">${region.x}×${region.y} ${region.width}·${region.height}</td>` +
        `<td class="num">${px(region.pixels)}</td>` +
        `<td>${region.fingerprint === undefined ? '<span class="nil">—</span>' : copy(region.fingerprint, 12)}</td>` +
        '</tr>'
      );
    })
    .join('');

  const truncated =
    entry.truncated === undefined
      ? ''
      : `<p class="truncated"><span class="mark warn">+${entry.truncated.regions} not recorded</span>` +
        `<span class="px">${px(entry.truncated.pixels)}</span></p>`;

  return (
    '<table class="regions"><thead><tr>' +
    '<th>role</th><th>component</th><th>file</th><th>where</th>' +
    '<th class="num">box</th><th class="num">px</th><th>fingerprint</th>' +
    `</tr></thead><tbody>${rows}</tbody></table>${truncated}`
  );
}

/**
 * Defects in this render, with no baseline consulted — labelled, and dated.
 *
 * The half a comparison structurally cannot produce: a control that never had an
 * accessible name compares equal to itself forever, so approving the first
 * baseline approves the defect. `[]` is *inspected and clean* and absent is
 * *nothing looked* — so an empty array prints a marker rather than nothing at
 * all, which is the only way the two states are distinguishable on a page.
 *
 * The block used to be a bare `<ul>` under no heading of any kind, printing rule
 * slugs and clauses in a run: a reader had to work out both what sort of report
 * it was and whether any of it was their doing. Both answers are on the record,
 * and both are read here through the same fold the review page reads them
 * through — `byBand` for the heading, `byArrival` for the order — because a
 * reviewer who checks the page against the service should find the same sentence,
 * not a second wording of it.
 *
 * The order is the load-bearing half. What this change brought is the list; what
 * it did not bring is a `<details>` with a count on it, shut. A reviewer reading
 * a report of their own commit cannot act on the defects the baseline already
 * carried, and a page that prints those at the same size — or first — is a page
 * they learn to close.
 */
function findings(entry: ObservationRecord): string {
  if (entry.findings === undefined) return '';
  if (entry.findings.length === 0) {
    return '<p class="findings"><span class="mark ok" title="This render was inspected and no defect was found. Absent would mean nothing looked.">no defects found</span></p>';
  }

  const { arrived, rest, dated } = byArrival(entry.findings);
  const carried = carriedLine(entry.findings);
  const why = rest.some((finding) => ageOf(finding) === 'standing') ? 'standing' : 'undated';

  return (
    '<div class="findings">' +
    `<p class="findings-lead${arrived.length > 0 ? ' mine' : ''}">` +
    `${text(arrivalLine(entry.findings))}</p>` +
    (arrived.length === 0 ? '' : bands(arrived)) +
    (dated ? '' : bands(rest)) +
    (carried === undefined
      ? ''
      : '<details class="findings-rest">' +
        `<summary>${text(carried)}</summary>` +
        `<p class="note">${text(AGE_WHY[why])}</p>` +
        bands(rest) +
        '</details>') +
    `<p class="findings-why">${text(methodLine(entry.findings))}</p>` +
    '</div>'
  );
}

/** One list, banded — the same markup on either side of the fold. */
function bands(findings: readonly FindingRecord[]): string {
  const dated = mixedAges(findings);

  return byBand(findings)
    .map(
      (group) =>
        `<p class="band-head">${text(group.title)}</p><ul>` +
        group.findings.map((finding) => row(finding, dated)).join('') +
        '</ul>',
    )
    .join('');
}

/**
 * One defect, worded with its date only where its neighbours disagree about theirs.
 *
 * The class stays on every row, because the orange edge is what a reader scans.
 * The phrase does not: the list is split by date now, so the heading above it has
 * already said *arrived with this change*, and saying it again on each of twenty
 * rows is a column of one repeated word.
 */
function row(finding: FindingRecord, dated: boolean): string {
  const age = ageOf(finding);
  return (
    `<li class="finding ${text(age)}">` +
    `<span class="mark warn">${text(finding.rule)}</span>${text(finding.what)}` +
    (finding.component === undefined ? '' : `<code>${text(finding.component)}</code>`) +
    (finding.file === undefined ? '' : `<span class="file">${text(finding.file)}</span>`) +
    (dated
      ? `<span class="age ${text(age)}" title="${text(AGE_WHY[age])}">${text(AGE_WORDS[age])}</span>`
      : '') +
    '</li>'
  );
}

/**
 * What to type next, ready to paste, and folded away.
 *
 * Every decision this tool supports is a command, and a reviewer who has to
 * reconstruct the subject id by hand is a reviewer who will do it wrong once.
 * But each one needs a checkout and a terminal, and this page is as often read
 * on a phone from a pull request's link: four open buttons per subject were half
 * of every card there, answering a question nobody holding a phone can act on.
 * So they sit behind one line that says what they need, and each says what it
 * does rather than naming the verb. `again` before `alone` because reading a
 * subject twice is the cheaper question and it invalidates the other one:
 * something that will not read the same way twice has nothing for `alone` to
 * reproduce.
 */
function commands(entry: CliObservationRecord): string {
  const id = entry.subject;
  const out = [
    cmd(`variance accept ${id}`, 'take this render as the baseline'),
    cmd(`variance again ${id}`, 'render it twice: does it hold still?'),
    cmd(`variance alone ${id}`, 'render it by itself: did a neighbour move it?'),
    cmd(`variance report --subject ${id}`, 'this subject in the terminal'),
  ];
  return (
    '<details class="cmds-fold"><summary>Commands for a checkout</summary>' +
    `<div class="cmds">${out.join('')}</div></details>`
  );
}
