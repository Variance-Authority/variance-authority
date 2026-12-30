import type { CallSiteResolver, SourceIndex } from '@variance-authority/core/attribute';
import type {
  Diagnostic,
  PageRegion,
  RenderDocument,
  SemanticSnapshot,
  SubjectRef,
  Viewport,
} from '@variance-authority/core/format';

/**
 * The contract a collector satisfies, restated here rather than imported.
 *
 * The CLI declares the same shapes and this package does not depend on it — a
 * surface package pulling in the binary would put a config parser, a docket and
 * six commands into an adopter's dependency tree to describe four values
 * (ADR-0024). What keeps the two copies honest is that the CLI imports *this*
 * collector in its own tests, so a drift between them fails a build rather than
 * a run.
 */

/**
 * The subset of a run's configuration this collector reads. A region field it
 * leaves out is pinned to `UTC` or `en-US`, never the host's.
 */
export interface CollectorConfig extends PageRegion {
  readonly viewport: Viewport;
  readonly fonts?: readonly string[];
  /**
   * Subtrees this project excludes, from `config.ignore` (spec 0024).
   *
   * Only the two fields a page needs: a rule id to record the mark under, and a
   * selector to find it with. Everything else about a rule — its reason, its
   * expiry, the bands it narrows to — is decided after collection, where a clock
   * and the whole run's diffs are available and a browser is not.
   */
  readonly ignore?: readonly {
    readonly id: string;
    readonly select?: string;
    /**
     * Subjects the rule names. Read here to decide what to send, and never sent.
     *
     * A page can resolve a selector and cannot know which subject it is one of,
     * so scoping has to happen on this side of the boundary. Without it a rule
     * written for one route marks its element in every subject that renders the
     * same shared layout, and a real regression inside that element is absorbed
     * everywhere — an ignore silencing more than it says, which is the one thing
     * the mechanism must not do.
     */
    readonly subjects?: readonly string[];

    /** Tags the subject must carry. Read here to decide what to send, never sent. */
    readonly tags?: readonly string[];
  }[];

  /**
   * Images to serve as nothing, from `config.blank`.
   *
   * Handed to the driver rather than to the page, because it is enforced on the
   * wire — before a byte is decoded, and therefore before the layout it would
   * have participated in exists. Not scoped by subject, and it cannot be: a
   * request carries no idea which subject will end up using it, which is the
   * same reason the asset map is per page rather than per subject.
   */
  readonly blank?: readonly {
    readonly id: string;
    readonly url?: string;
    readonly minPixels?: number;
    readonly maxPixels?: number;
  }[];

  /**
   * The subjects section of the config, as the operator wrote it.
   *
   * `index` is optional because it belongs to `subjects.kind: "storybook"`, and
   * a config naming any other kind still reaches this collector — the kind is
   * chosen in the config and the collector is chosen in the config, and nothing
   * makes the operator pick a matching pair. Typed as always present, the first
   * thing to read it hands `undefined` to `node:path` and the adopter gets a
   * TypeError about an argument instead of a sentence naming the wrong word.
   */
  readonly subjects: { readonly index?: string };
}

export interface PlannedSubject {
  readonly subject: SubjectRef;
  readonly viewport?: Viewport;

  /**
   * What the subject declares itself to be, from the artifact that produced it.
   *
   * Storybook's built index carries `tags` and does not carry a story's
   * `parameters`, so a tag is the one per-story declaration the index can plan
   * from — and it is the right one anyway: what a subject *is* belongs in its
   * own name, next to it, rather than in a central file repeating every id.
   * How a story is *read* — excluded, resized, read at several widths — comes
   * from its parameters, which are read when the story is reached: see
   * {@link Visit}.
   *
   * Selection lives here; definition lives in the config. A tag is a word a
   * story wears, and what that word *means* is the operator's to write down
   * once, where a typo can be refused by name.
   */
  readonly tags?: readonly string[];
}

export interface Plan {
  readonly subjects: readonly PlannedSubject[];
  readonly notObserved: readonly unknown[];
  readonly warnings: readonly string[];
}

export type Collected =
  | {
      readonly ok: true;
      readonly document: RenderDocument;
      readonly snapshot?: SemanticSnapshot;
      readonly source?: SourceIndex;

      /**
       * Stabilization tricks applied to the page before this subject was read.
       *
       * Reported so a run can say what it did to somebody else's page. The
       * digest of the same list is in the environment key, which is what names a
       * differently-stabilized baseline as the cause of a change; this is the
       * half a person reads.
       */
      readonly stabilization?: readonly string[];

      /**
       * What the adapter noticed about the *way* this subject was produced.
       *
       * Not about the picture — the document and the snapshot carry that — but
       * about the reading: a story Storybook finished by reporting it failed, a
       * preview that had to be reloaded to show it, a render that never
       * finished. Each of those leaves a real image that a run can compare, and
       * each of them changes what a person should conclude from a green verdict,
       * so they travel with the subject rather than being dropped at the seam.
       */
      readonly diagnostics?: readonly Diagnostic[];
    }
  | {
      readonly ok: false;
      readonly because: string;
      /**
       * The subject asked not to be read, and was not: an exclusion the run
       * reports with its reason, not a failure. Absent for every other refusal.
       */
      readonly excluded?: true;
    };

/** One subject a visit read: the subject as it was realized, and its reading. */
export interface VisitedSubject {
  readonly planned: PlannedSubject;
  readonly collected: Collected;
}

/**
 * What reaching one planned subject produced, when it is not one reading.
 *
 * A plan is made before any subject is visited, and some of what decides how a
 * subject is read is only known at the visit: a story's widths live in its
 * parameters, which are read when its file is loaded. So a visit may realize
 * several subjects — one per width, each the planned id at that width,
 * `<id>@<digits>` — or the planned subject at a viewport it declared, and say
 * what it could not read on the way. A visit that realizes any other id fails
 * its story.
 */
export interface Visit {
  readonly subjects: readonly VisitedSubject[];
  readonly warnings?: readonly string[];
  /**
   * Present when the visit could not learn every subject the planned one
   * realizes — a story whose parameters were not read, so its widths are
   * unknown. The run then treats what the store holds of the planned subject
   * as it does for a subject it did not visit: planned, not left behind.
   */
  readonly incomplete?: true;
}

export interface CollectorContext {
  readonly config: CollectorConfig;
  /** Computed by the run from the story index. Returned unchanged. */
  readonly plan?: Plan;
}

export interface Collector {
  plan(): Promise<Plan>;
  collect(subject: PlannedSubject): Promise<Collected | Visit>;

  /**
   * The frames a snapshot carries, spent on demand.
   *
   * Present when the collector drives a browser, because resolving a frame means
   * fetching the module it names and the page is the only place that request is
   * already correct. Absent otherwise, and absence is not a degradation: it means
   * either that nothing captured frames, or that the run has no live page to
   * fetch through — and both are a report without call sites rather than a
   * report that is wrong.
   *
   * Handed to `locateSites` with the few nodes a region or a finding names. The
   * resolver is per collector rather than per subject: the cache is what makes
   * this bounded, and a suite's subjects share their modules.
   */
  readonly callSites?: CallSiteResolver;

  /**
   * Collect this subject again, in a world nothing else has touched.
   *
   * The saving this whole tool is built on is that the world is *not* rebuilt
   * between subjects (ADR-0009): one browser, one page, one Storybook, for the
   * length of a run. What it buys is the possibility that story B renders
   * differently because story A ran first — and a comparison cannot tell that
   * apart from a regression, because both arrive as "the pixels moved".
   *
   * One clean collection settles it. If the difference is gone with nothing else
   * in the world, the baseline was right and the session moved this subject, and
   * the run reports `order-dependent` rather than asking anybody to accept it.
   *
   * Optional in the contract the CLI declares, because a collector holding a
   * single page open has no clean world to offer and the run says so rather than
   * reading silence as "nothing leaked". This collector implements it: a
   * Storybook preview can be opened twice, and the second one costs a browser
   * launch — which is why the run only spends it on subjects it already called
   * `changed`, up to `alone.limit`.
   */
  collectAlone?(subject: PlannedSubject): Promise<Collected>;

  /**
   * Another standing world from the same recipe and the same server, for a
   * second worker. Optional in the contract the CLI declares; absent, a run
   * configured with `workers` collects in one world and says so.
   */
  openWorker?(): Promise<Collector>;

  /**
   * `costs` is what the run timed for each story, first collection to
   * decision, by subject id; the execution record carries it as each story's
   * duration. `run.part` says the run left subjects of the suite out, and the
   * record says it holds part of the suite.
   */
  close(costs?: ReadonlyMap<string, number>, run?: { readonly part?: true }): Promise<void>;
}
