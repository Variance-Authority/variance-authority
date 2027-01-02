import {
  greenBecause,
  type AcceptInto,
  type NotObserved,
  type ObservationRecord,
  type RegionRecord,
  type UnstableSubject,
  byReason,
  elementWord,
  isUnstable,
  promotionOf,
  regionRole,
  unstableOf,
} from '@variance-authority/report';
import { errorsOf } from '../exit.js';
import type { CliRunReport } from './run-report.js';

/**
 * The docket: a run report folded into the review items a person can act on.
 *
 * Separate from the rendering because it is the half that carries the argument.
 * Every type here exists to keep two claims apart that a comment would otherwise
 * merge — *this is the edit* against *this is the largest thing that moved*, and
 * *nothing changed* against *nothing was looked at* — and the shapes below are
 * what make the renderer unable to state one in the voice of the other.
 *
 * Nothing here produces a character of output. That is what lets the fold be
 * tested by asserting on counts rather than by matching prose, and what lets the
 * prose change without any of these decisions moving.
 */

/**
 * One review item: a cause, everywhere it is the cause.
 *
 * Keyed by component rather than by subject, which is the entire point. The same
 * `Button` edit seen in 300 stories is one of these with `subjects.length === 300`,
 * and a reviewer reads one line instead of scrolling past 299 restatements of it.
 * A subject two edits reached is in both of their entries, so `subjects` is not
 * summed over entries.
 */
export interface CauseEntry {
  /** Plain text. A renderer escapes it for its own medium; the fold never does. */
  readonly label: string;
  /**
   * `true` when the label is a component name rather than a sentence about why
   * there is none. Decides whether a renderer shows it as a name, which the text cannot say.
   */
  readonly named: boolean;
  readonly files: readonly string[];
  readonly wheres: readonly string[];
  /**
   * Each element these subjects gained or lost, under its component, the cause's own first.
   * One whose component is no cause in its subject is under that subject's first cause alone.
   */
  readonly elements: readonly string[];
  readonly subjects: readonly string[];
  /**
   * Subjects in which the semantic tier actually named this a cause.
   *
   * Fewer than `subjects` when some of those entries were picked by area
   * instead, and empty when none were. Kept as a list rather than a flag because
   * the two are different claims — "this is the edit" and "this is the largest
   * thing that moved" — and printing the second in the voice of the first is
   * exactly the confident wrong attribution this repository refuses elsewhere.
   */
  readonly namedIn: readonly string[];
  /**
   * Subjects whose image shows what {@link CauseEntry.label} says. Those of `namedIn`
   * when a cause was named, since in the rest this is only the largest region. A label
   * that is a place leaves out every subject where the region is somewhere else.
   */
  readonly shownBy: readonly string[];
  readonly pixels: number;
}

/** The components that moved without being the thing that was edited. Counted, never listed. */
export interface Collateral {
  readonly regions: number;
  readonly pixels: number;
  readonly components: number;
  readonly subjects: number;
  /** Regions the run itself found and chose not to record, from `truncated`. */
  readonly unrecorded: number;
  readonly unrecordedPixels: number;
}

/** Regions beside a subject's lead that no component owns, so nothing says whether an edit there moved them. */
export interface Unattributed {
  readonly regions: number;
  readonly pixels: number;
  readonly subjects: number;
}

/** Subjects with a verdict but no region to point at, grouped by the reason. */
export interface Group {
  readonly verdict: ObservationRecord['verdict'];
  readonly because: string;
  readonly subjects: readonly string[];
}

/** Subjects that logged the same errors, whatever their verdicts. A subject is in one of these at most. */
export interface Errored {
  /** The messages, plain text that can hold text from the page under test. */
  readonly because: string;
  readonly subjects: readonly string[];
}

/**
 * Subjects painted under another identity than their baseline, grouped by what
 * moved: an upgrade, a recipe of this tool, another machine (ADR-0090).
 *
 * Unchanged subjects are counted beside the changed ones, because an avalanche
 * is read in proportion: 1,180 of 1,204 changed under one engine bump is the
 * upgrade, and the subjects a source change also reached are found in
 * {@link Docket.causes} like any other.
 */
export interface Move {
  readonly identity: 'recipe' | 'machine';
  /** Each field that moved, `field before → after`, baseline side first. */
  readonly moved: readonly string[];
  readonly changed: readonly string[];
  /** Moved, every changed pixel inside a mask: neither changed nor left alone. */
  readonly ignored: number;
  /** Moved, and a person accepted the difference on this pull request. */
  readonly accepted: number;
  readonly unchanged: number;
}

/** How many subjects one move reached. */
export const subjectsIn = ({ changed, ignored, accepted, unchanged }: Move): number =>
  changed.length + ignored + accepted + unchanged;

export interface Docket {
  readonly causes: readonly CauseEntry[];
  /**
   * Subjects read twice in a row, with nothing changed between, whose readings
   * disagreed outside what they declared they assert on. In report order.
   *
   * Kept out of {@link Docket.causes} because a cause says what this change
   * moved, and this subject moves on its own: its verdict came from whichever
   * reading was taken first, so a reviewer handed its largest region as the edit
   * is handed a coin flip in the voice of a finding. Neither a change nor a pass;
   * `exitFor` holds the run open over each.
   */
  readonly unstable: readonly UnstableSubject[];
  /** Largest first; empty when every subject was painted under its baseline's identity. */
  readonly moves: readonly Move[];
  readonly collateral: Collateral;
  readonly unattributed: Unattributed;
  readonly withoutCause: readonly Group[];
  /**
   * Observations a person has to decide about.
   *
   * Both green verdicts are excluded, not one. `ignored` means pixels moved and
   * every one of them fell inside something the operator already excluded — the
   * decision was made when the rule was written, and `exitFor`, `variance_summary`
   * and the review backend all treat it as green. A docket that counted it would
   * put a number in the pull-request comment that the exit code contradicts.
   * `new` is excluded for the same reason, and counted in {@link Docket.fresh}.
   */
  readonly reviewable: number;
  /**
   * Subjects with no baseline. Not a change, so not counted as one to review:
   * nothing moved, and nobody has yet said what the subject should look like.
   */
  readonly fresh: number;
  /**
   * Subjects `accept` would promote, asked of `promotionOf` rather than decided
   * here: the comment offers accept only when it would land, and a second rule
   * for that would drift from the one `accept` applies.
   */
  readonly promotable: number;
  /**
   * Those of {@link Docket.reviewable} that are {@link Docket.promotable} too.
   * Retention does not decide it: where a history service is configured, `accept`
   * records the approval for a run that keeps no baselines too.
   */
  readonly acceptable: number;
  readonly failed: readonly NotObserved[];
  /**
   * Subjects that logged an `error`, which `exitFor` holds the run open over even
   * when the images agree: they agree about less than the whole subject.
   */
  readonly errored: readonly Errored[];
  /** How many subjects {@link Docket.errored} holds. */
  readonly erring: number;
  readonly excluded: number;
  /**
   * Subjects this change provably cannot reach.
   *
   * Counted apart from `excluded` because it is the opposite kind of fact. An
   * exclusion is a standing decision that survives the commit; this is a
   * conclusion about *this* diff, and next week's diff reaches them again.
   */
  readonly unreached: number;
  /** Font family → how many subjects were rendered without it. */
  readonly missingFonts: ReadonlyMap<string, number>;
}

interface CauseAccumulator {
  /** What each subject's first region here would be called. They differ where no component owns it. */
  readonly labels: Map<string, Label>;
  readonly files: Set<string>;
  readonly wheres: Set<string>;
  /** The cause's own component's, and every other component's: the words, by the whole change, since they cut a long name. */
  readonly elements: { readonly own: Map<string, string>; readonly other: Map<string, string> };
  readonly subjects: string[];
  readonly namedIn: string[];
  pixels: number;
}

/**
 * Fold a run report into a docket: one entry per cause, everything else counted.
 *
 * A subject is in the entry of every region marked cause, else in the entry of
 * its first region, and the fallback is the load-bearing half. `rankRegions` sorts causes
 * first and area second, so when the semantic tier named nothing — a profile
 * without provenance, a change with no traceable root — every region comes back
 * `cause: false` and the subject would have no entry at all. Dropping it would be
 * a changed subject that appears in no list, which is the one outcome forbidden
 * everywhere else in this system. So it gets an entry built from its largest
 * region, and {@link CauseEntry.namedIn} records that nothing named it, so the
 * rendering can say "largest region" rather than "the cause".
 */
export function docketOf(report: CliRunReport, into?: AcceptInto): Docket {
  const causes = new Map<string, CauseAccumulator>();
  const withoutRegion: { label: ObservationRecord['verdict']; because: string; subject: string }[] = [];
  const missingFonts = new Map<string, number>();
  const errors: { label: 'error'; because: string; subject: string }[] = [];
  const collateralComponents = new Set<string>();
  const collateralSubjects = new Set<string>();
  const moves = new Map<string, { identity: Move['identity']; moved: readonly string[]; changed: string[]; ignored: number; accepted: number; unchanged: number }>();

  let reviewable = 0;
  let fresh = 0;
  let promotable = 0;
  let acceptable = 0;
  let collateralRegions = 0;
  let collateralPixels = 0;
  const unattributedSubjects = new Set<string>();
  let unattributedRegions = 0;
  let unattributedPixels = 0;
  let unrecorded = 0;
  let unrecordedPixels = 0;

  for (const observation of report.observations) {
    const promotes = promotionOf(observation, into).kind === 'promotable';
    if (promotes) promotable += 1;

    for (const font of observation.missingFonts ?? []) {
      missingFonts.set(font, (missingFonts.get(font) ?? 0) + 1);
    }

    const messages = new Set(errorsOf(observation).map((logged) => logged.message));
    if (messages.size > 0) errors.push({ label: 'error', because: [...messages].join('; '), subject: observation.subject });

    const identity = observation.signals?.identity;
    if (identity !== undefined) {
      const moved = observation.signals?.moved ?? [];
      const key = `${identity}\u0000${moved.join('\u0000')}`;
      const move = moves.get(key) ?? { identity, moved, changed: [], ignored: 0, accepted: 0, unchanged: 0 };
      if (observation.verdict === 'changed') move.changed.push(observation.subject);
      else if (greenBecause(observation).kind === 'accepted') move.accepted += 1;
      else if (observation.verdict === 'ignored') move.ignored += 1;
      else move.unchanged += 1;
      moves.set(key, move);
    }

    // Before the green verdicts, because under `--flakes` an `unchanged` verdict
    // can carry one: it agreed with its baseline and not with itself.
    // Listed by `unstableOf`, which every surface reads.
    if (isUnstable(observation)) continue;

    if (observation.verdict === 'unchanged' || observation.verdict === 'ignored') continue;
    if (observation.verdict === 'new') fresh += 1;
    else {
      reviewable += 1;
      if (promotes) acceptable += 1;
    }

    const named = observation.regions.filter((region) => region.cause);
    const leads = named.length > 0 ? named : observation.regions.slice(0, 1);
    const [lead] = leads;

    if (lead === undefined) {
      // `new`, and anything the cheap tiers settled: a verdict
      // with no geometry behind it. Grouped by the reason rather than listed one
      // per subject, because 300 subjects with no baseline share one sentence and
      // repeating it 300 times says nothing the count does not.
      withoutRegion.push({ label: observation.verdict, because: observation.because, subject: observation.subject });
      continue;
    }

    // The entries this subject has a cause in. A set, because one
    // component can move in several places and the subject is still one.
    const reached = new Set<CauseAccumulator>();
    for (const region of leads) {
      const key = keyOf(region);
      const entry = causes.get(key) ?? {
        labels: new Map<string, Label>(),
        files: new Set<string>(),
        wheres: new Set<string>(),
        elements: { own: new Map<string, string>(), other: new Map<string, string>() },
        subjects: [],
        namedIn: [],
        pixels: 0,
      };
      causes.set(key, entry);
      reached.add(entry);
      if (!entry.labels.has(observation.subject)) entry.labels.set(observation.subject, labelOf(region));
      entry.pixels += region.pixels;
      if (region.file !== undefined) entry.files.add(region.file);
      if (region.where !== undefined) entry.wheres.add(region.where);
    }
    for (const entry of reached) {
      entry.subjects.push(observation.subject);
      if (lead.cause) entry.namedIn.push(observation.subject);
    }

    // An element is listed once: under its own component's cause, or under the
    // first cause when its component is none.
    const [first] = reached;
    for (const { component, elements = [] } of observation.moved ?? []) {
      const own = causes.get(component);
      const held = own !== undefined && reached.has(own) ? own.elements.own : first?.elements.other;
      for (const change of elements) {
        const key = JSON.stringify([component, change.presence, change.kind, change.label]);
        held?.set(key, `${component}: ${elementWord(change)}`);
      }
    }

    for (const region of observation.regions) {
      if (region.cause || region === lead) continue;
      if (regionRole(region) !== 'collateral') {
        unattributedRegions += 1;
        unattributedPixels += region.pixels;
        unattributedSubjects.add(observation.subject);
        continue;
      }
      collateralRegions += 1;
      collateralPixels += region.pixels;
      if (region.component !== undefined) collateralComponents.add(region.component);
      collateralSubjects.add(observation.subject);
    }

    if (observation.truncated !== undefined) {
      unrecorded += observation.truncated.regions;
      unrecordedPixels += observation.truncated.pixels;
    }
  }

  const entries = [...causes.values()]
    .map((entry) => ({
      ...labelled(entry),
      files: [...entry.files],
      wheres: [...entry.wheres],
      elements: [...entry.elements.own.values(), ...entry.elements.other.values()],
      subjects: entry.subjects,
      namedIn: entry.namedIn,
      pixels: entry.pixels,
    }))
    // Named causes first, then reach, then pixels. Reach before pixels because
    // the question a reviewer is answering is "how much of the product does this
    // touch", and one enormous region in one story is a smaller decision than a
    // small region in two hundred.
    .sort(
      (a, b) =>
        Number(b.namedIn.length > 0) - Number(a.namedIn.length > 0) ||
        b.subjects.length - a.subjects.length ||
        b.pixels - a.pixels,
    );

  const notObserved = report.notObserved ?? [];

  return {
    causes: entries,
    unstable: unstableOf(report).subjects,
    moves: [...moves.values()].sort(
      (a, b) => subjectsIn(b) - subjectsIn(a),
    ),
    collateral: {
      regions: collateralRegions,
      pixels: collateralPixels,
      components: collateralComponents.size,
      subjects: collateralSubjects.size,
      unrecorded,
      unrecordedPixels,
    },
    unattributed: {
      regions: unattributedRegions,
      pixels: unattributedPixels,
      subjects: unattributedSubjects.size,
    },
    withoutCause: byReason(withoutRegion).map(({ label, because, subjects }) => ({
      verdict: label,
      because,
      subjects,
    })),
    reviewable,
    fresh,
    promotable,
    acceptable,
    failed: notObserved.filter((entry) => entry.kind === 'failed'),
    errored: byReason(errors),
    erring: errors.length,
    excluded: notObserved.filter((entry) => entry.kind === 'excluded').length,
    unreached: notObserved.filter((entry) => entry.kind === 'unreached').length,
    missingFonts,
  };
}

/**
 * The key two regions must share to be one review item.
 *
 * `component` first, because that is the thing a person edits. `path` is the
 * fallback for a tree with no provenance — an address rather than a name, but a
 * stable one. Unattributed regions collapse to a single key on purpose: three
 * hundred regions no box contained is one finding ("the scale or the origin is
 * wrong"), not three hundred.
 */
function keyOf(region: RegionRecord): string {
  if (region.unattributed === true) return '\u0000unattributed';
  return region.component ?? region.path ?? '\u0000unknown';
}

/** An entry's label, from the first subject that can speak for it, and every subject it is true of. */
function labelled({ labels, namedIn }: CauseAccumulator): Label & Pick<CauseEntry, 'shownBy'> {
  const named = new Set(namedIn);
  const speaking = [...labels].filter(([subject]) => named.size === 0 || named.has(subject));
  const [, first] = speaking[0]!;
  return { ...first, shownBy: speaking.filter(([, { label }]) => label === first.label).map(([subject]) => subject) };
}

type Label = Pick<CauseEntry, 'label' | 'named'>;

/**
 * The label as **plain text**, and a flag for whether it is a name or a sentence.
 *
 * It used to arrive markdown-escaped, which read as a small convenience and was
 * a renderer decision taken inside the fold. The cost surfaced the moment a third
 * rendering existed: an HTML page received a component name wrapped in backticks
 * and would have had to *undo* another renderer's formatting to show it — two
 * renderers disagreeing about one docket, which is the whole thing this file is
 * separate in order to prevent.
 *
 * So the fold decides what the label *is* and each rendering decides how to show
 * it. `named` is the distinction a renderer cannot recover from the string:
 * `Button` is a thing somebody can grep for, while "region outside every box" is
 * a sentence. Both can hold text from the page, so every rendering escapes both.
 */
function labelOf(region: RegionRecord): Label {
  if (region.unattributed === true) {
    return {
      label: 'region outside every box (check scale or origin)',
      named: false,
    };
  }

  if (region.component !== undefined) return { label: region.component, named: true };

  // No component, so no name — and `path` is not one. A tree without provenance
  // is every page this project did not write in React, and labelling its lead
  // region `0/1` published a pull-request comment whose first cause was a child
  // index in code voice. `named: true` then told the renderer it was greppable,
  // which is how "**`0/1`** — largest changed region" reached a reviewer with
  // nothing in it to open, search for, or edit.
  //
  // The landmark phrase is the intended answer and `locate` builds it from roles
  // and names; a page with neither leaves it empty, and then the honest label is
  // the geometry, which at least finds the thing in the diff image. `keyOf` goes
  // on grouping by `path` — an address is a poor name and a perfectly good key.
  if (region.where !== undefined && region.where !== '') {
    return { label: `a region in ${region.where}`, named: false };
  }

  return {
    label: `a region at ${region.x},${region.y} (${region.width}×${region.height})`,
    named: false,
  };
}
