import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { Raster } from '@variance-authority/core/format';
import type { HistoryStore } from '@variance-authority/history';
import type { RasterStore } from '@variance-authority/raster';
import { promotionOf, replacesBaseline, selectByShape, whyNotWhole } from '@variance-authority/report';
import { OperatorError } from '../exit.js';
import { type CliObservationRecord, type CliRunReport, readCliRunReport } from './run-report.js';
import { comparedBaseline, NOBODY_ASKED, type AcceptedPairs } from './carry-accepted.js';
import { keptRaster } from '@variance-authority/store/keep';

/**
 * `variance accept` — record that a person agreed to a change.
 *
 * The command is small and the rule behind it is not: **acceptance promotes an
 * image the run already produced, and never produces one.** A version of this
 * that re-rendered would be re-rendering *here*, days later, possibly on another
 * machine — and would then write that image as the baseline. The subject would be
 * re-based against a render nobody reviewed, and the identity partition that
 * makes durable comparison sound (ADR-0011) would have been crossed by the one
 * command whose whole job is to write into it.
 *
 * So: no browser, no renderer, no document. The inputs are a report and the files
 * it points at, and if the run did not leave an image, this refuses by name and
 * says what to do instead. A refusal is cheap; a baseline recorded from an
 * unreviewed render is permanent and invisible.
 *
 * ## The sidecar
 *
 * A baseline is not bytes. It is bytes plus the identity that painted them, the
 * dimensions, the fonts that were missing, and the digest of the document they
 * came from — the last of which is what lets a later run settle the subject
 * without rendering (see `settle`). None of that is in the report, so the run
 * writes it beside the image as `<name>.json`, in the same pairing the durable
 * store itself uses. A candidate whose sidecar is missing is refused rather than
 * reconstructed: an invented digest would settle every future run to `unchanged`
 * against an image nobody can reproduce.
 *
 * ## What it records, and what it still cannot
 *
 * It records the **acceptance**, and nothing else: one row per `(subject, run)`
 * saying somebody approved what that run proposed for that subject. It does not
 * write observations, because a report carries pixels and regions and the
 * per-component hashes are not in it and cannot be derived from it — a row with
 * fabricated hashes would corrupt every later drift question.
 *
 * That split is what makes both halves possible. The run writes the hashes and
 * cannot know whether anybody agreed; this command knows somebody agreed and
 * cannot know the hashes. Joining them is the store's job, on `(subject, run)`,
 * which is exactly the decision a reviewer makes — and until this existed every
 * observation was `accepted: false` forever, so drift, which sums only approved
 * changes, summed nothing at all.
 *
 * A report with no `run` cannot be joined to anything, so nothing is recorded and
 * the result says so. An invented id would attach somebody's approval to a build
 * that never happened.
 */

export interface AcceptOptions {
  readonly report: CliRunReport;
  /** Directory the report's relative image paths resolve against. */
  readonly reportDir: string;
  readonly store: RasterStore;
  /**
   * Where a pull request keeps what was accepted on it: see `carry-accepted.ts`.
   * With it an accept writes no baseline: only the base's own run does.
   */
  readonly pairs?: AcceptedPairs;
  /** Subject ids named on the command line. Ignored when {@link all} is set. */
  readonly subjects: readonly string[];
  /** Every subject with no baseline yet. Refuses a run that has a changed one. */
  readonly all: boolean;
  /** With {@link all}, also every subject whose accept replaces a baseline. */
  readonly includeChanged?: boolean;

  /**
   * Difference shapes to accept wherever they are the *whole* change.
   *
   * The bulk path, and the reason it is safe: a shape names what changed rather
   * than which screenshots it landed in, so accepting one covers every subject
   * it reached — and a subject where something *else* moved, or may have, is
   * refused by name instead of being swept along. That refusal is the feature. "One accept
   * across forty screenshots" is only better than forty accepts if the forty
   * were genuinely the same change, and this is the only way to be sure.
   *
   * A fingerprint is copied out of a report; every region carries its own
   * (ADR-0025).
   */
  readonly shapes?: readonly string[];
  /** Reads a candidate image and its sidecar. Injected so this is testable on no disk. */
  readonly read: CandidateReader;

  /**
   * Where the acceptance is recorded, when the operator keeps a history.
   *
   * Absent means no record is kept, which is not a failure and not a warning: the
   * baseline on disk is the acceptance that governs the next run, and this row is
   * the part nobody asked for.
   */
  readonly history?: HistoryStore;

  /** The project rows are scoped by. Required whenever `history` is present. */
  readonly project?: string;

  /** Who accepted, written on each row, when the caller was told by something that knows. */
  readonly by?: string;

  /** ISO 8601. Injected, because nothing in a report may come from a hidden clock. */
  readonly now?: () => string;
}

export type CandidateReader = (pngPath: string) => Promise<Raster>;

export interface Accepted {
  readonly subject: string;
  readonly verdict: CliObservationRecord['verdict'];
  /** The image that became the baseline, as the report named it. */
  readonly from: string;
}

export interface Refused {
  readonly subject: string;
  readonly because: string;
}

export interface AcceptResult {
  readonly accepted: readonly Accepted[];
  readonly refused: readonly Refused[];
  /**
   * Subjects `--all` passed over because they already are the baseline.
   *
   * Counted rather than listed, and counted rather than omitted: "accepted 2"
   * over a 300-subject run reads as though 298 were ignored for some reason.
   */
  readonly alreadyBaseline: number;
  /** Subjects `--all` passed over because their difference was accepted earlier on this pull request. */
  readonly alreadyAccepted: number;
  /** Ignored differences `--all` left as they are, because taking one replaces a baseline. */
  readonly ignoredLeft: number;
  /** Differences a rule absorbed, which nobody was asked about: a pull request keeps no decision on one. */
  readonly settledByRule: number;
  /**
   * Unchanged subjects written again: under this run's identity when the one
   * that painted the baseline moved (ADR-0090), or to record the snapshot of
   * its nodes the baseline did not keep (ADR-0027). Counted apart from `accepted`: their pixels did not move, so nobody approved
   * a change, and neither the history record nor the commit message is told one.
   */
  readonly restamped: number;

  /**
   * What the history record was told, or why it was told nothing.
   *
   * Present only when a store is configured. `recorded` counts the subjects whose
   * acceptance was written; `because` is there when none could be, and it is
   * printed rather than swallowed — a record that silently stops receiving
   * approvals reports every reviewed change as unreviewed, and every drift total
   * over that window drops to zero with nothing to say why.
   */
  readonly approvals?: {
    readonly recorded: number;
    readonly because?: string;
  };
}

/**
 * The run report `accept` promotes out of, or a refusal that says why there is none.
 *
 * A missing file here is not a defect in this tool: it is the state of a
 * repository where the run this command exists to finish has not happened. Left
 * to `readRunReport`, it arrives as an `ENOENT` stack under "a defect in the
 * tool", which sends the reader to file a bug about their own working directory.
 *
 * The third sentence is the one that costs a cold reader an afternoon. Baselines
 * written by `@variance-authority/playwright-test` look exactly like a store this
 * command should promote into, and they carry no run report at all, so the
 * refusal has to name that package rather than only the file it could not open.
 */
export async function reportToPromoteFrom(path: string): Promise<CliRunReport> {
  try {
    return await readCliRunReport(path);
  } catch (error) {
    if ((error as NodeJS.ErrnoException | null)?.code !== 'ENOENT') throw error;

    throw new OperatorError(
      `there is no run report at ${path}, which is where \`report\` in your configuration ` +
        'points. `accept` promotes a candidate that a `variance run` produced and wrote there, ' +
        'so run `variance run` first and accept from the report it leaves behind.\n' +
        'If those baselines were written by `@variance-authority/playwright-test`, there is no ' +
        'run report to promote from: that package compares inside your Playwright suite, and you ' +
        'promote its baselines with `playwright test --update-snapshots`, not with this command.',
      { cause: error },
    );
  }
}

export async function accept(options: AcceptOptions): Promise<AcceptResult> {
  const { report } = options;
  const accepted: Accepted[] = [];
  const refused: Refused[] = [];
  let alreadyBaseline = 0;
  let alreadyAccepted = 0;
  let ignoredLeft = 0;
  let settledByRule = 0;
  let restamped = 0;

  if (!options.all && (options.shapes ?? []).length === 0 && options.subjects.length === 0) {
    throw new OperatorError(
      'name at least one subject, or pass --all. Accepting nothing is not the same as ' +
        'accepting everything, and this command will not guess which was meant.',
    );
  }

  const shapes = new Set(options.shapes ?? []);
  let targets: readonly CliObservationRecord[];

  if (options.all) {
    if (options.includeChanged !== true) refuseChanged(report);
    targets = report.observations;
  } else if (shapes.size > 0) {
    const selected = selectByShape(report.observations, shapes);

    if (selected.whole.length === 0 && selected.partial.length === 0) {
      // Distinct from "nothing was accepted". A fingerprint is pasted from a
      // report, and the overwhelmingly likely cause of no match at all is that
      // it came from a different run — which is worth saying, because the
      // operator can check it.
      throw new OperatorError(
        `the shape(s) ${[...shapes].join(', ')} appear in no region of this run. ` +
          'A fingerprint is copied from a region in a report; check it came from this one.',
      );
    }

    // Named, not silently skipped. These are subjects the operator was thinking
    // about — the shape is in them — and being told which ones were left behind
    // is the difference between a bulk accept and a bulk surprise.
    for (const observation of selected.partial) {
      refused.push({ subject: observation.subject, because: whyNotWhole(observation) });
    }

    targets = selected.whole;
  } else {
    targets = options.subjects.map((subject) => find(report, subject));
  }

  for (const observation of targets) {
    // The rules live in `report` because something has to be able to ask them
    // without promoting anything — an agent proposing this command, a preview of
    // the commit message it would write. This command applies them; it does not
    // own them, and a second copy here is how a preview starts describing an
    // update that never happens.
    const promotion = promotionOf(observation);

    if (promotion.kind === 'already-baseline' || promotion.kind === 'already-accepted') {
      // Under `--all` this is the overwhelming majority and is not a finding.
      // Named explicitly, it is worth a sentence: the operator asked for
      // something that would do nothing, and silence would look like success.
      if (!options.all) refused.push({ subject: observation.subject, because: promotion.because });
      else if (promotion.kind === 'already-accepted') alreadyAccepted += 1;
      else alreadyBaseline += 1;
      continue;
    }

    if (promotion.kind === 'refused') {
      refused.push({ subject: observation.subject, because: promotion.because });
      continue;
    }

    if (options.pairs !== undefined && observation.verdict === 'ignored') {
      if (options.all) settledByRule += 1;
      else refused.push({ subject: observation.subject, because: NOBODY_ASKED });
      continue;
    }

    if (options.all && options.includeChanged !== true && replacesBaseline(observation)) {
      ignoredLeft += 1;
      continue;
    }

    // The candidate comes off the promotion rather than being re-read here: a
    // second `images?.after` would be a second place that can disagree about
    // whether this subject has one.
    const after = promotion.from;

    const path = resolve(options.reportDir, after);
    let raster: Raster;
    try {
      raster = await options.read(path);
    } catch (error) {
      refused.push({
        subject: observation.subject,
        because: `its candidate image could not be read (${messageOf(error)}); this command ` +
          'never re-renders, so there is nothing to fall back to',
      });
      continue;
    }

    const { kind, address } = observation.origin ?? {};
    const key = {
      subject: observation.subject,
      ...observation.baselineKey,
      ...(kind === undefined ? {} : { kind }),
      ...(address === undefined ? {} : { address }),
    };
    const kept = await keptRaster(raster);
    const { pairs } = options;
    if (pairs === undefined) await options.store.put(key, kept);
    if (observation.verdict === 'unchanged') {
      // A record brought up to date is the base's to write, and nobody decided anything here.
      if (pairs === undefined) restamped += 1;
      else alreadyBaseline += 1;
      continue;
    }
    if (pairs !== undefined) {
      let before: Raster | undefined;
      try {
        before = await comparedBaseline(observation, (image) => options.read(resolve(options.reportDir, image)));
      } catch (error) {
        refused.push({ subject: observation.subject, because: messageOf(error) });
        continue;
      }
      await pairs.keep(key, before, kept);
    }
    accepted.push({ subject: observation.subject, verdict: observation.verdict, from: after });
  }

  return {
    accepted,
    refused,
    alreadyBaseline,
    alreadyAccepted,
    ignoredLeft,
    settledByRule,
    restamped,
    ...(options.history === undefined
      ? {}
      : { approvals: await recordApprovals(options, accepted) }),
  };
}

/**
 * Stop a bulk accept that would replace a baseline nobody said to replace.
 *
 * A new subject has no baseline to lose; a changed one may be the regression the
 * run was there to catch. Asked before anything is written, so the refusal
 * leaves the store as it was.
 */
function refuseChanged(report: CliRunReport): void {
  const count = (verdict: CliObservationRecord['verdict']): number =>
    report.observations.filter((entry) => entry.verdict === verdict).length;
  const changed = count('changed');
  if (changed === 0) return;

  throw new OperatorError(
    `this run has ${count('new')} new subject(s) and ${changed} changed subject(s), and --all ` +
      'alone accepts only new ones, so nothing was accepted. Accepting a changed subject replaces ' +
      'its baseline: read the changes with `variance report`, then pass `--all --include-changed` ' +
      'to accept both, or name the subjects to accept.',
  );
}

/**
 * Tell the record that somebody agreed, for the subjects that were accepted.
 *
 * Only the subjects actually accepted here. A subject that was already the
 * baseline was approved by whoever made it one, in the run that produced it, and
 * re-approving it under *this* run's id would attach a decision to a build that
 * never proposed the change.
 *
 * Never throws. A history service that is down must not leave an acceptance behind a
 * failed command: it is already written, and a caller that retried would find
 * every subject already accepted and record nothing at all. So the failure is a sentence in the result.
 */
async function recordApprovals(
  options: AcceptOptions,
  accepted: readonly Accepted[],
): Promise<NonNullable<AcceptResult['approvals']>> {
  const { report, project, history, by } = options;

  if (history === undefined || project === undefined) {
    return { recorded: 0, because: 'no history store is configured, so nothing was recorded' };
  }
  if (accepted.length === 0) return { recorded: 0 };
  if (report.run === undefined) {
    return {
      recorded: 0,
      because:
        'this report does not say which run produced it, so the acceptance has nothing to point ' +
        'at and was not recorded. Runs name themselves from `--run` and `--commit` or from the ' +
        'CI environment; an id invented here would attach an approval to a build that never ' +
        'happened',
    };
  }

  const at = (options.now ?? ((): string => new Date().toISOString()))();
  const runId = report.run.id;

  try {
    await history.approve(
      accepted.map((entry) => ({
        project,
        subject: entry.subject,
        run: runId,
        at,
        ...(by !== undefined ? { by } : {}),
      })),
    );
    return { recorded: accepted.length };
  } catch (error) {
    return {
      recorded: 0,
      because:
        `the acceptance was not recorded: ${error instanceof Error ? error.message : String(error)}. ` +
        'What was accepted is on disk; what is missing is the row that would let a ' +
        'later drift question count these changes as approved',
    };
  }
}

/**
 * The default reader: the PNG, plus the sidecar the run wrote beside it.
 *
 * The sidecar alone when the report named *it* as the candidate. A subject that
 * occupies no pixels has no PNG to pair, and reading one would be this command
 * inventing evidence the run deliberately did not record.
 */
export async function readCandidate(path: string): Promise<Raster> {
  const jsonPath = path.endsWith('.json') ? path : `${path.replace(/\.png$/, '')}.json`;
  const [meta, bytes] = await Promise.all([
    readFile(jsonPath, 'utf8'),
    path === jsonPath ? undefined : readFile(path),
  ]);

  const parsed = JSON.parse(meta) as Partial<Raster>;
  if (parsed.identity === undefined || parsed.documentDigest === undefined) {
    // A baseline with no identity cannot be partitioned and a baseline with no
    // document digest can never settle a later run without rendering. Both are
    // silent failures months later, so they are loud ones now.
    throw new Error(
      `${jsonPath} is not a raster sidecar: it has no \`identity\` and \`documentDigest\``,
    );
  }

  return {
    ...(parsed as Omit<Raster, 'bytes'>),
    ...(bytes === undefined ? {} : { bytes: bytes.toString('base64') }),
  };
}

/** The acceptance, as the operator reads it. Every subject named is accounted for. */
export function formatAcceptance(result: AcceptResult): string {
  const replaced = result.accepted.filter(replacesBaseline).length;
  const lines = [
    `accepted ${result.accepted.length} subject(s)` +
      (result.accepted.length > 0 ? ` (${result.accepted.length - replaced} new, ${replaced} changed)` : '') +
      (result.alreadyBaseline > 0 ? `, ${result.alreadyBaseline} already the baseline` : '') +
      (result.alreadyAccepted > 0 ? `, ${result.alreadyAccepted} already accepted on this pull request` : '') +
      (result.settledByRule > 0 ? `, ${result.settledByRule} settled by a rule` : '') +
      (result.restamped > 0 ? `, ${result.restamped} unchanged and re-stamped` : '') +
      (result.refused.length > 0 ? `, refused ${result.refused.length}` : ''),
    ...result.accepted.map((entry) => `  [accepted] ${entry.subject} — ${entry.from}`),
    ...(result.ignoredLeft > 0
      ? [`  ${result.ignoredLeft} ignored difference(s) left: --include-changed accepts them too`]
      : []),
    ...result.refused.map((entry) => `  [refused]  ${entry.subject}: ${entry.because}`),
    // Printed whenever a store was configured, including the successful case: an
    // operator who set one up should be able to see it working without opening
    // the database, and the sentence for a failure has to land somewhere.
    ...(result.approvals === undefined
      ? []
      : [
          result.approvals.because === undefined
            ? `  recorded ${result.approvals.recorded} acceptance(s) in the history record`
            : `  history: ${result.approvals.because}`,
        ]),
  ];
  return lines.join('\n');
}

function find(report: CliRunReport, subject: string): CliObservationRecord {
  const found = report.observations.find((entry) => entry.subject === subject);
  if (found !== undefined) return found;

  const skipped = (report.notObserved ?? []).find((entry) => entry.subject === subject);
  if (skipped !== undefined) {
    throw new OperatorError(
      `\`${subject}\` was not observed by this run (${skipped.because}), so there is no ` +
        'change to accept',
    );
  }

  throw new OperatorError(
    `this run has no subject \`${subject}\`; it has: ` +
      report.observations.map((entry) => entry.subject).join(', '),
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
