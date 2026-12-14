/**
 * The shapes of a concern, apart from the store so the Worker and the page can
 * name them without a database binding — the reason
 * [`review-types.ts`](./review-types.ts) is apart from `review.ts`.
 */

/**
 * Where a concern stands.
 *
 * `open` is suspected and nobody has picked it up; `investigating` is somebody
 * looking; `resolved` is answered, either way; `noted` is a remark that asks for
 * nothing. None of them is a verdict on the pixels — that is a decision.
 */
export type ConcernState = 'open' | 'investigating' | 'resolved' | 'noted';

export const CONCERN_STATES: readonly ConcernState[] = ['open', 'investigating', 'resolved', 'noted'];

/** The picture a concern was raised on. It is named for good, and not kept for it. */
export interface ConcernPicture {
  /** The stored image's name, as the catalog's picture route takes it. */
  readonly id: string;
  /** A side of the concern's build, or a baseline read apart from any build. */
  readonly side: 'before' | 'after' | 'baseline';
  /** Whether this deployment can still show it for this subject. */
  readonly held: boolean;
}

/** A rectangle on the picture the concern was raised on. */
export interface ConcernRegion {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /**
   * The component the run attributed the rectangle to when it was raised.
   * Absent when the region had none, or the caller sent a bare rectangle. It
   * still names the place once that build's images are swept.
   */
  readonly component?: string;
}

/** One step in a concern's trail. The last one is its state. */
export interface ConcernEvent {
  readonly state: ConcernState;
  readonly by: string;
  readonly at: string;
  readonly note?: string;
  readonly hypothesis?: string;
}

/**
 * What a reviewer suspected about one render, and everything since.
 *
 * Anchored to the subject, not to the build it was raised in: `build` says where
 * it was seen, and every later build of the subject shows it. A concern never
 * moves a baseline and an approval never resolves a concern.
 *
 * `commit` and `branch` are the build's, copied, so they outlast it. They and
 * `picture` are absent on a concern raised before they were kept.
 */
export interface Concern {
  readonly id: number;
  /** Absent when it was raised on a baseline. */
  readonly build?: string;
  /** Set when this deployment no longer keeps `build`. */
  readonly expired?: true;
  readonly commit?: string;
  readonly branch?: string;
  /** Absent too when the build kept no picture of the subject. */
  readonly picture?: ConcernPicture;
  readonly subject: string;
  readonly title: string;
  /** Absent when the concern is about the whole render. */
  readonly region?: ConcernRegion;
  /**
   * What the reviewer pointed at, as they named it: `CartSummary.tsx:84`, a
   * component, `baseline`. Empty when they pointed at nothing.
   */
  readonly evidence: readonly string[];
  readonly by: string;
  readonly at: string;
  readonly state: ConcernState;
  readonly events: readonly ConcernEvent[];
}

/** How many concerns stand in each state, over the subjects one build showed. */
export type ConcernTally = Readonly<Record<ConcernState, number>>;

/** The picture a concern is raised on: one of a build's, or any still kept for the subject. */
export type RaisedOn =
  | {
      readonly build: string;
      /** Unset is the side `picture` is on, else `after`, or `before` when that is all the build kept. */
      readonly side?: 'before' | 'after';
      /** The id of the picture its writer saw. Refused when the build was pushed again without it. */
      readonly picture?: string;
    }
  | {
      readonly build?: never;
      readonly side?: never;
      /** The subject's baseline, or else the picture of the newest build that has it. */
      readonly picture: string;
    };

export type RaiseConcern = RaisedOn & {
  readonly subject: string;
  readonly title: string;
  readonly by: string;
  readonly note?: string;
  readonly hypothesis?: string;
  readonly region?: ConcernRegion;
  readonly evidence?: readonly string[];
  /** `open` when unset. */
  readonly state?: ConcernState;
};

export interface MoveConcern {
  readonly state: ConcernState;
  readonly by: string;
  readonly note?: string;
  readonly hypothesis?: string;
}

/** Which concerns to read. Every field narrows; none set reads the project's. */
export interface ConcernQuery {
  readonly subject?: string;
  /**
   * Every concern on a subject this build showed, whichever build raised it.
   * A join rather than a subject list: D1 binds at most 100 values a statement,
   * and a build shows thousands of subjects.
   */
  readonly seenIn?: string;
  readonly state?: ConcernState;
  /** Words that must each be in the title, the subject, or a note or hypothesis of the trail. */
  readonly query?: string | undefined;
  /** The newest this many. Every match when unset. */
  readonly limit?: number | undefined;
  /** Only concerns raised before this one: the `next` of the page before. */
  readonly before?: number | undefined;
}

export interface ConcernPage {
  /** In the order they were raised, whichever page this is. */
  readonly concerns: readonly Concern[];
  /** What to pass as `before` for the page of older ones. Absent on the last. */
  readonly next?: number;
}
