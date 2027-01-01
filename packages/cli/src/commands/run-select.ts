/**
 * Everything the diff has to go and fetch before anything can be ruled out — or
 * explained.
 *
 * The decisions themselves are pure functions next door: what to skip in
 * [`affected.ts`](./affected.ts), what the commit reaches in
 * [`reach.ts`](./reach.ts). This is the half with a store, a disk and a
 * subprocess in it. Splitting them is what makes the rules assertable without a
 * repository, a browser or a baseline — and it keeps every input to the
 * narrowing visible in one place, which matters more here than anywhere else in
 * the run: a missing input does not fail, it silently rules out subjects nobody
 * then looks at.
 *
 * ## Two flags, one gathering
 *
 * `--since` narrows and `--against` explains, and they need exactly the same
 * three things: the paths git named, the file graph, and the component list each
 * baseline recorded when it was painted. Fetching that twice would be two disk
 * walks for one answer, and — worse — would let the sentence a run prints about a
 * subject disagree with the reason it skipped one.
 *
 * ## Two grounds under `--since`, and the second one needs the diff itself
 *
 * The paths are enough to ask what a commit *could* have moved. They are not
 * enough to ask what it moved *at the line*, and that is the question the
 * execution journal answers — see [`journey.ts`](./journey.ts). It reads hunk
 * ranges, so `--since` fetches the diff text beside the file list when a journal
 * is there to read it against.
 */

import { UNATTRIBUTED } from '@variance-authority/core/attribute';
import type { SourceIndex } from '@variance-authority/core/attribute';
import {
  beforeReach,
  within,
  type BeforeReach,
  type Relations,
} from '@variance-authority/core/relate';
import { ignoredBy, type ExecutionNarrowing } from '@variance-authority/sense/narrowing';
import { readingLines, withEveryReading, type FileReading } from '@variance-authority/sense/change';
import type { ReachReport } from '@variance-authority/report';
import type { SourceConfig } from '../config-source.js';
import { messageOf } from '../config-values.js';
import { OperatorError } from '../exit.js';
import { affectedSubjects, type Affected } from './affected.js';
import type { Plan } from './collector.js';
import { keyFor } from './plan.js';
import { unenteredSubjects } from './journey.js';
import { withoutManifests, type InstallDiff } from './installed.js';
import { beyondOf, withWhole } from './select-beyond.js';
import { many } from './prose-counts.js';
import { ignoredSaid } from './reach.js';
import { reachOf } from './reach-subjects.js';
import type { ObserveContext, RunDeps, RunOptions } from './run-context.js';

export interface Selection {
  readonly skipped: ReadonlyMap<string, string>;

  /**
   * What the run should say out loud about the narrowing itself.
   *
   * One entry per ground that declined to rule anything out, plus the tally when
   * one of them did. *We could not narrow* and *nothing needed narrowing*
   * produce the same run and mean opposite things about the next one, and with
   * two grounds there are two ways to be in either state — so which ground was
   * consulted, and what each of them concluded, is printed rather than inferred
   * from a count of subjects.
   */
  readonly notes: readonly string[];

  /**
   * The files the explaining diff named, resolved once for every phase that
   * needs them.
   *
   * The composition phase used to compute its own and read `--since` alone, so
   * an `--against` run — one that had walked the diff and written `reach` into
   * the report — handed the movement ladder nothing, and every movement in it
   * fell past the two rungs that read a change set.
   *
   * This is `--against`'s set when `--against` was asked for, because the
   * ladder's question is *what did this commit change*, which is the question
   * that flag asks. `--since` stands in when it is the only one given.
   */
  readonly changed: readonly string[];

  /**
   * The index the narrowing was computed from, handed on rather than rebuilt.
   *
   * The composition phase needs the same map — component name to the file that
   * declares it — to say whether anybody edited what moved, and scanning the
   * source tree twice for one answer is a disk walk nobody asked for.
   */
  readonly source: SourceIndex;

  /**
   * What the commit reaches, when `--against` asked and a graph could answer.
   *
   * Absent under `--since` alone with no file graph configured: the
   * declaration-only selector can name the components a diff touched but not the
   * chain that carried it, and a reach section without trails is a list of names
   * a reviewer cannot check.
   */
  readonly reach?: ReachReport;
}

/**
 * The components a baseline names, or `undefined` when it names none: nodes no
 * component owns do not say what a subject is made of, so a diff can neither
 * rule it out nor be said to miss it.
 */
function namesIn(recorded: readonly string[] | undefined): readonly string[] | undefined {
  const names = recorded?.filter((component) => component !== UNATTRIBUTED);
  return names?.length === 0 ? undefined : names;
}

/** Whether a run reads the file graph: `--against` alone asks for it, `--since` only when the config turns it on. */
export function readsGraph(source: SourceConfig | undefined, asked: { readonly since?: unknown; readonly against?: unknown }): boolean {
  return source !== undefined && (asked.since === undefined ? asked.against !== undefined : source.relations === true);
}

/**
 * What the diff ruled out and what it reaches, or `undefined` when nothing asked
 * for either.
 *
 * **It refuses rather than guesses.** A `--since` with no `source.dirs` in the
 * config cannot know where components are declared, and narrowing on an empty
 * index would rule out the entire suite. That is an operator error and is raised
 * as one; the alternative is a green run over nothing. `--against` refuses on the
 * same ground. Alone it reads the file graph unasked, since its answer is the
 * chain; beside a `--since` that narrows without the graph it is refused, since
 * a graph that explained but did not choose could name a component as reached
 * while its subject was skipped.
 */
export async function selectionFor(
  plan: Plan,
  context: Pick<ObserveContext, 'config' | 'deps' | 'renderer'>,
  options: RunOptions,
): Promise<Selection | undefined> {
  const { config, deps, renderer } = context;

  // Two flags, two questions, and given both they are two refs. `--since` asks
  // which subjects are worth running; `--against` asks what to blame when one of
  // them moves. Collapsing them to a precedence dropped the `--against` ref
  // without a word, and the report then said it had explained the run against
  // the ref it had narrowed by.
  const explains = options.against ?? options.since;
  if (explains === undefined) return undefined;

  const asked = options.since === undefined ? '`--against`' : '`--since`';
  const scan = deps.scanSource;
  if (config.source === undefined || scan === undefined) {
    throw new OperatorError(
      `${asked} reads a run against a diff, and needs to know where your components are ` +
        'declared. Add `source: { dirs: [...] }` to the config. Without it no changed file could ' +
        'be matched to a component.',
    );
  }

  // The component list a baseline recorded, read from the sidecar without the
  // image: this is `describe`'s whole reason to exist, and selection is the
  // second caller that would otherwise have paid a megabyte per subject to ask a
  // question about names.
  const baselines = new Map<string, readonly string[] | undefined>();
  for (const planned of plan.subjects) {
    const described = await deps.store.describe(
      keyFor(planned),
      renderer.identityFor({ viewport: planned.viewport ?? config.viewport }),
    );
    baselines.set(planned.subject.id, namesIn(described?.components));
  }

  const source = await scan(config.source.dirs);

  // For `--since` the graph and the monorepo tool only ever *add*: the first answers
  // a changed file declaring nothing exactly, the second the dependencies that run
  // through built output no `tsconfig` maps back to source.
  const relations =
    readsGraph(config.source, options) && deps.scanRelations !== undefined
      ? await deps.scanRelations(config.source.dirs)
      : undefined;

  // What the run rests on before any test imports it, walked once. Computed
  // here rather than inside either caller for the reason the graph is: the
  // selector and the report must refuse for the same reason, and two walks
  // would let one of them refuse while the other explained.
  const before =
    relations === undefined || config.before === undefined
      ? undefined
      : beforeReach(relations, config.before, { sensed: config.source.dirs });

  const dirsFor = async (ref: string): Promise<readonly string[] | undefined> =>
    config.source?.changes !== undefined && deps.changedProjects !== undefined
      ? await deps.changedProjects(ref)
      : undefined;

  const changedDirs = await dirsFor(explains.ref);
  // The same call again only when the two flags name two different revisions —
  // which projects a diff touched is a question about a ref, and answering it
  // for the wrong one narrows the suite by a diff nobody asked to narrow by.
  const narrowDirs =
    options.since === undefined || options.since.ref === explains.ref
      ? changedDirs
      : await dirsFor(options.since.ref);

  if (options.against !== undefined && relations === undefined) {
    throw new OperatorError(
      '`--against` explains a run by the file graph, and `--since` narrows without that graph ' +
        'while `source.relations` is off, so the report could name a component as reached whose ' +
        'subject the run skipped. Add `source: { relations: true }` to the config, or pass ' +
        '`--against` without `--since`.',
    );
  }

  // Computed from `diff`, so `--since` gets the explanation for free when a graph
  // is configured: the walk has already happened, and the only difference between
  // the two flags is what the caller does with it.
  const reach =
    relations === undefined
      ? undefined
      : reachOf({
          against: explains.ref,
          changed: explains.changed,
          relations,
          roots: config.source.dirs,
          baselines,
          ...(before === undefined ? {} : { before }),
          ...(changedDirs === undefined ? {} : { changedDirs }),
          ...(explains.install === undefined ? {} : { install: explains.install }),
          ...(explains.movedExports === undefined ? {} : { movedExports: explains.movedExports }),
          ...(options.ignore === undefined ? {} : { ignore: options.ignore }),
        });

  if (options.since === undefined) {
    return {
      source,
      changed: explains.changed,
      skipped: new Map(),
      notes: [],
      ...(reach === undefined ? {} : { reach }),
    };
  }

  const { ref, diff } = options.since;
  const planned = plan.subjects.map((each) => each.subject.id);
  const ignored = ignoredBy(options.ignore, options.since.changed);

  const answer = affectedSubjects({
    planned,
    changed: options.since.changed,
    source,
    roots: config.source.dirs,
    baselines,
    ...(before === undefined ? {} : { before }),
    ...(relations === undefined ? {} : { relations }),
    ...(config.source.unrendered === undefined ? {} : { unrendered: config.source.unrendered }),
    ...(narrowDirs === undefined ? {} : { changedDirs: narrowDirs }),
    ...(options.since.install === undefined ? {} : { install: options.since.install }),
    ...(options.since.movedExports === undefined ? {} : { movedExports: options.since.movedExports }),
    ...(options.ignore === undefined ? {} : { ignore: options.ignore }),
  });

  // Absent with no diff text, no reader or no snapshot: the journal was not
  // consulted, which narrows nothing and is not an error. So is a structural
  // refusal over evidence it does not hold, which the note has already named.
  const install = options.since.install;
  const compared = install === undefined || 'whole' in install ? undefined : install;
  const journal =
    diff === undefined || beyondTheJournal(install, answer)
      ? undefined
      : await journalOf(deps, diff, relations, compared, config.source.dirs);

  // A structural skip the recording contradicts is not proven. That ground reads
  // the components a baseline names and the edges the graph could read, and
  // leaves what neither holds to the execution record — so a subject recorded
  // entering the changed lines is observed. The journal keeps what the structural
  // ground removed; it never removes it a second time.
  const entered = new Set(journal?.entered ?? []);
  const kept = answer.skipped.filter((entry) => entered.has(entry.subject)).map((entry) => entry.subject);
  const skipped = answer.skipped.filter((entry) => !entered.has(entry.subject));

  // Only what survived the structural ground. A journal recorded before a
  // subject existed must not be allowed to rule out a subject the diff plainly
  // reaches, so it reads these and nothing the structural ground removed.
  const surviving = planned.filter((subject) => !skipped.some((entry) => entry.subject === subject));
  const journey =
    journal === undefined
      ? undefined
      : journal.refused !== undefined
        ? { skipped: [], whole: journal.refused }
        : unenteredSubjects({ planned: surviving, whole: journal.whole, entered: journal.entered });

  const because = (entry: { readonly because: string }): string =>
    `not affected by the diff against ${ref}: ${entry.because}`;

  return {
    source,
    changed: explains.changed,
    ...(reach === undefined ? {} : { reach }),
    skipped: new Map([
      ...skipped.map((entry): [string, string] => [entry.subject, because(entry)]),
      ...(journey?.skipped ?? []).map((entry): [string, string] => [entry.subject, because(entry)]),
    ]),
    notes: [
      ...(journal?.probes === undefined ? [] : [journal.probes]),
      ...(journal?.ungraphed === undefined ? [] : [`an import the diff adds or drops is charged as its \`load\` line says, since no file graph could follow it: ${journal.ungraphed}`]),
      // Said once for the run: a file the suite ignores moves only a module that declares it.
      ...(ignored.length === 0 ? [] : [`${ignoredSaid(ignored)}, so only a \`/// <depends>\` on it selects`]),
      ...notesFor(
        ref,
        { ...answer, skipped, kept },
        journey,
        {
          unread: journal?.unread ?? [],
          declined: journal?.declined ?? [],
          stale: journal?.stale ?? [],
        },
        before,
      ),
      // Declared but not walked: what an entry loads is found down the graph.
      ...(relations === undefined && config.before !== undefined
        ? [
            '`before` was not read: what its entries load is walked down the file graph, and ' +
              '`source.relations` is off, so a change to what this run rests on narrowed it like any other file.',
          ]
        : []),
      // What the reader made of each changed file: the files the structural
      // ground did not seed from, then the journal's reading of the rest. A
      // file both read is said once, by the structural ground.
      ...readingLines(withoutSaid(
        [...(options.since.movedExports ?? [])]
          .filter(([, exports]) => exports.length === 0)
          .map(([file]) => ({ file, verdict: 'none' as const, names: [] })),
        journal?.readings ?? [],
      )),
    ],
  };
}

/**
 * Whether the structural ground refused for a reason the journal cannot
 * overrule.
 *
 * Two of its refusals are about evidence the journal never had. An install that
 * could not be compared may have moved any package, and no line of the diff
 * shows it. A diff that moves what the run rests on — `before` — moves a
 * file nothing imports, which the journal holds no row for and so answers with
 * nobody. A journal consulted after either would rule out every subject the
 * structural ground had just kept, over a change it never saw.
 *
 * Both are carried: the install is the reading the structural ground was
 * handed, and the `before` files are the ones its walk refused on.
 */
function beyondTheJournal(install: InstallDiff | undefined, answer: Affected): boolean {
  return (install !== undefined && 'whole' in install) || (answer.rests ?? []).length > 0;
}

/**
 * The journal's reading of the diff, given the file graph whenever it needs one.
 *
 * A changed file no probe can sit in — a stylesheet — is answered by the
 * modules that import it, and a reader with no graph leaves it `unread`, where
 * it keeps no subject. The structural ground kept every subject because it could
 * not place that same file, so a journal read without the graph would rule out
 * every subject that renders it. The structural ground takes the graph only when
 * `source.relations` asks; this ground scans for one itself, when a first reading
 * left a path under `source.dirs` unread (the scan holds none outside them), or charged
 * a file whole for an import it could not follow, which stands if no current graph is had.
 *
 * A bumped package is read as the files that import it, changed whole, and only
 * the graph can say which files those are, so a reading that carries one is
 * handed a graph from the start. With no scanner to build one the journal is not consulted
 * at all: it would hear nothing of the bump, which the structural ground could not place.
 */
async function journalOf(
  deps: RunDeps,
  diff: string,
  relations: Relations | undefined,
  install: Extract<InstallDiff, { readonly moved: unknown }> | undefined,
  dirs: readonly string[],
): Promise<(ExecutionNarrowing & { readonly probes?: string; readonly refused?: string; readonly ungraphed?: string }) | undefined> {
  const read = async (graph?: Relations) => {
    const beyond = beyondOf(graph, install);
    const narrowing = await deps.readJourney?.(withWhole(diff, beyond.files), graph);
    // The install comparison has already answered for the lockfile and the manifests.
    return narrowing === undefined
      ? undefined
      : withEveryReading({ ...narrowing, unread: [...withoutManifests(narrowing.unread, install?.manifests ?? []), ...beyond.unplaced].sort() });
  };
  if (relations !== undefined) return read(relations);
  const needsGraph = (install?.packages.length ?? 0) > 0 || (install?.moved.length ?? 0) > 0;
  if (deps.scanRelations === undefined) return needsGraph ? undefined : read();
  if (needsGraph) return read(await deps.scanRelations(dirs));
  const first = await read();
  if (first?.unread.some((path) => within(path, dirs))) return read(await deps.scanRelations(dirs));
  if (!first?.readings?.some((one) => one.verdict !== undefined && one.unfollowed)) return first;
  const graph = await deps.scanRelations(dirs).catch(messageOf);
  if (typeof graph === 'string') return { ...first, ungraphed: graph };
  const followed = await read(graph);
  return followed?.refused === undefined ? followed : { ...first, ungraphed: followed.refused };
}

/**
 * What the run prints about its own narrowing.
 *
 * The tally names both grounds and prints a zero for either of them, because the
 * interesting number is the one that is zero: a journal that ruled out nothing
 * over a diff the file graph could not narrow is a build with no probes in it,
 * and a line reading *`0` by what they entered* is the only thing on the page
 * that says so.
 *
 * The other zero is the whole suite, and it gets a line of its own. A run that
 * ruled out every subject because the diff reached components no baseline
 * records has either found a corner nobody watches or gone blind to a server
 * component, and the two are one shape from inside the selector — so the names it
 * could not match are printed rather than left to be inferred from an empty
 * report.
 */
function notesFor(
  ref: string,
  answer: {
    readonly skipped: readonly unknown[];
    readonly kept: readonly string[];
    readonly whole?: string;
    readonly unwatched?: readonly string[];
  },
  journey: { readonly skipped: readonly unknown[]; readonly whole?: string } | undefined,
  journal: { readonly unread: readonly string[]; readonly declined: readonly string[]; readonly stale: readonly string[] },
  before: BeforeReach | undefined,
): readonly string[] {
  const ruled = answer.skipped.length + (journey?.skipped.length ?? 0);
  const { kept } = answer;
  // Every subject ruled out is no longer true once the recording kept one.
  const unwatched = kept.length === 0 ? (answer.unwatched ?? []) : [];
  const { stale } = journal;
  const unentered = journal.unread;
  const { declined } = journal;

  const unread = before?.unread ?? [];

  return [
    ...(unread.length === 0
      ? []
      : [
          `\`before\` names ${many(unread.length, 'file')} the scan does not hold ` +
            `(${unread.slice(0, 3).join(', ')}${unread.length > 3 ? ', …' : ''}), so ` +
            `${unread.length === 1 ? 'it covers its own path' : 'each covers its own path'} and ` +
            'nothing below it. That is the whole answer for a `.nvmrc` or a CI workflow, which ' +
            'have nothing under them to read; for a harness config it means the setup files it ' +
            'loads are still narrowing to nothing.',
        ]),
    ...(answer.whole === undefined
      ? []
      : [`\`--since ${ref}\` did not narrow this run: ${answer.whole}`]),
    ...(unwatched.length === 0
      ? []
      : [
          `\`--since ${ref}\` ruled out every subject: it reaches ${many(unwatched.length, 'component')} ` +
            `no baseline records (${unwatched.slice(0, 3).join(', ')}${unwatched.length > 3 ? ', …' : ''}) — ` +
            'either nothing here watches that surface, or something here paints it without ' +
            'recording it, which is what a server component always does. `source.unrendered: ' +
            '"whole"` is the second.',
        ]),
    ...(kept.length === 0
      ? []
      : [
          `\`--since ${ref}\` kept ${many(kept.length, 'subject')} the diff ruled out: the last run ` +
            `recorded ${kept.length === 1 ? 'it' : 'them'} entering the changed lines ` +
            `(${kept.slice(0, 3).join(', ')}${kept.length > 3 ? ', …' : ''}).`,
        ]),
    ...(journey?.whole === undefined
      ? []
      : [`\`--since ${ref}\` was not narrowed by execution: ${journey.whole}`]),
    ...(unentered.length === 0
      ? []
      : [
          `the execution journal records nothing about ${many(unentered.length, 'changed file')} ` +
            `(${unentered.slice(0, 3).join(', ')}${unentered.length > 3 ? ', …' : ''}), so ` +
            `${unentered.length === 1 ? 'it kept' : 'they kept'} no subject in the run.`,
        ]),
    ...(declined.length === 0
      ? []
      : [
          `the suite declines relations, so ${many(declined.length, 'changed file')} its record did not measure ` +
            `(${declined.slice(0, 3).join(', ')}${declined.length > 3 ? ', …' : ''}) kept no subject in the run.`,
        ]),
    ...(stale.length === 0
      ? []
      : [
          `the recording was cut from a text of ${many(stale.length, 'changed file')} that neither ` +
            `the commit it names nor the cache holds ` +
            `(${stale.slice(0, 3).join(', ')}${stale.length > 3 ? ', …' : ''}), so ` +
            `${stale.length === 1 ? 'its line numbers mean' : 'their line numbers mean'} ` +
            'something else here and every subject that covered ' +
            `${stale.length === 1 ? 'it' : 'them'} is kept. The next run that loads ` +
            `${stale.length === 1 ? 'it' : 'them'} records ${stale.length === 1 ? 'it' : 'them'} again.`,
        ]),
    ...(ruled === 0
      ? []
      : [
          `\`--since ${ref}\` ruled out ${many(ruled, 'subject')}: ` +
            `${answer.skipped.length} by what the diff declares and reaches, ` +
            `${journey?.skipped.length ?? 0} by what the last run recorded as covered.`,
        ]),
  ];
}

/** `first`, then each of `then` whose file `first` does not name. */
function withoutSaid(first: readonly FileReading[], then: readonly FileReading[]): readonly FileReading[] {
  const said = new Set(first.map((reading) => reading.file));
  return [...first, ...then.filter((reading) => !said.has(reading.file))];
}
