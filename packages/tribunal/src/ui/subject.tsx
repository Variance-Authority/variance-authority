/**
 * One render, whole: the picture on the left and everything that is not the
 * picture on the right.
 *
 * Apart from the build page because it is the deepest address on the surface and
 * the only one where the raster is the subject rather than the evidence. What
 * reaches it is a link from a change — the reviewer has already been told what
 * moved and why, and came here to look.
 */

import { useEffect, useRef, useState, type ReactElement } from 'react';
import type { ConcernState } from '../concern-types.js';
import { fromText } from '../kept-from.js';
import type { Decision, SubjectView } from '../review-types.js';
import { ActionBar, type Place } from './action-bar.js';
import { BaselineMovedNotice, movedOf } from './baseline-moved.js';
import type { MovedBaseline, ReviewClient } from './client.js';
import { Concerns, type Asked } from './concerns.js';
import { DecisionControls } from './decision.js';
import type { Ruler } from './distance.js';
import { Findings } from './findings.js';
import { gapsOf } from './gaps.js';
import { glanceOf, type Blamed, type Glance } from './glance.js';
import { SubjectHistory } from './history.js';
import { MovedHere } from './moved.js';
import { Repeated } from './repeated.js';
import type { Route } from './route.js';
import { senseOfSubject } from './sense.js';
import { Go, messageOf } from './shell.js';
import { count, number } from './text.js';
import { Viewer } from './viewer.js';

/**
 * One subject: its name, state and verdict across the top, the render on the
 * left, what else is known on the right, and the way along underneath.
 *
 * The head and the bar sit outside the scrolling panes, so on a full-page capture
 * the verdict stays where it was. The column holds only cards with something to
 * say; what nobody measured gets one line in it, from {@link gapsOf}.
 */
export function SubjectPanel({
  client,
  reviewer,
  build,
  ran,
  subject,
  siblings,
  anchor,
  far,
  sourced,
  go,
  place,
  onGo,
  onDecided,
  onConcerned,
}: {
  readonly client: ReviewClient;
  readonly reviewer: string;
  readonly build: string;
  /** When that build ran. */
  readonly ran: string;
  readonly subject: SubjectView;
  /** The other stories of this subject's component, drawn by the build page, which holds them. */
  readonly siblings?: ReactElement | null | undefined;
  /** The change this render is filed under, which distances are measured from. */
  readonly anchor?: string | undefined;
  /** How far each component here is from that change, when a diff was read. */
  readonly far?: Ruler | undefined;
  /** Whether the run resolved any source file — see {@link RegionTable}. */
  readonly sourced?: boolean | undefined;
  /** Opens another page; the earlier builds named under the decision link through it. */
  readonly go?: ((route: Route) => void) | undefined;
  /** Where this render sits in the rail's queue, for the bar's position and its keys. */
  readonly place?: Place | undefined;
  /** Open another render of this build; without it the bar offers no way along. */
  readonly onGo?: ((subject: string) => void) | undefined;
  /**
   * Reads the build again; the panel takes no decision until it has. It reports
   * its own failure and never rejects: a build that cannot be read again is the
   * page's to say, with its own retry, and the panel it replaces goes with it.
   */
  readonly onDecided: () => void | Promise<void>;
  /** Told after a concern on this subject was raised or moved. */
  readonly onConcerned?: (() => void) | undefined;
}): ReactElement {
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  // What moved, when the service refused a decision because the baseline moved
  // under it. Apart from `failed` because it is not a failure to retry: the page
  // is out of date, and the remedy is to read the subject again.
  const [moved, setMoved] = useState<MovedBaseline | null>(null);
  const [asked, setAsked] = useState<Asked | undefined>(undefined);
  const [writing, setWriting] = useState(false);
  const [decisions, setDecisions] = useState(0);
  const page = useRef<HTMLDivElement>(null);

  const suspect = (state: ConcernState): void => setAsked((was) => ({ state, seq: (was?.seq ?? 0) + 1 }));

  // This panel used to be remounted per subject, which threw away the comparison
  // mode and the magnification along with everything else — sixty re-clicks to
  // read twenty subjects the same way. Those are the reviewer's working method
  // and they stay; a failure from the last subject and its scroll position are
  // not, and are what the remount was really for.
  useEffect(() => {
    setBusy(false);
    setFailed(null);
    setMoved(null);
    page.current?.scrollTo({ top: 0 });
  }, [subject.subject]);

  const decide = async (decision: Decision): Promise<void> => {
    setBusy(true);
    setFailed(null);
    setMoved(null);
    try {
      await client.decide(build, subject.subject, decision, reviewer, undefined, subject.baselineVersion);
      setDecisions((was) => was + 1);
      await onDecided();
    } catch (error) {
      // Kept on the page rather than swallowed. A decision that silently did not
      // land is a reviewer who believes a baseline was promoted and a next run
      // that reports the same change again.
      const refused = movedOf(error);
      if (refused === undefined) setFailed(messageOf(error));
      else setMoved(refused);
    } finally {
      setBusy(false);
    }
  };

  // Until the build answers again the page still holds the version it read, and
  // a decision taken in between would send it and be refused a second time.
  const reload = async (): Promise<void> => {
    setMoved(null);
    setBusy(true);
    try {
      await onDecided();
    } finally {
      setBusy(false);
    }
  };

  const gaps = gapsOf(subject);
  const kept = (['before', 'after'] as const).flatMap((side) => {
    const picture = subject.pictures?.[side];
    return picture === undefined ? [] : { subject: subject.subject, picture, from: fromText({ side, build }) };
  });

  return (
    <section className="va-subject">
      <header className="va-subject-head">
        <h3>{subject.subject}</h3>
        <span className={`va-verdict va-${subject.verdict}`}>{subject.verdict}</span>
        <DecisionControls subject={subject} busy={busy} onDecide={(decision) => void decide(decision)} />
      </header>

      <div className="va-subject-says">
        <Repeated subject={subject} ran={ran} go={go} />
        {failed === null ? null : <p className="va-failure">{failed}</p>}
        {moved === null ? null : (
          <BaselineMovedNotice
            moved={moved}
            reload="Reload this subject"
            busy={busy}
            onReload={() => void reload()}
          />
        )}
      </div>

      <div className="va-subject-panes">
      <div className="va-stage va-scroll" ref={page}>
        <div className="va-page">
          <Glanced subject={subject} />
          <p className="va-said">{subject.because}</p>
          {siblings}

          <Viewer client={client} build={build} subject={subject} sourced={sourced} />
          {go === undefined || kept.length === 0 ? null : (
            <p>
              <Go to={{ page: 'compare', a: kept[0]!, ...(kept[1] === undefined ? {} : { b: kept[1] }) }} go={go}>
                Compare with another version or variant
              </Go>
            </p>
          )}
        </div>
      </div>

      <aside className="va-aside va-scroll">
        <Concerns
          client={client}
          reviewer={reviewer}
          on={{ build }}
          build={build}
          subject={subject}
          asked={asked}
          onWriting={setWriting}
          onChanged={onConcerned}
          read={decisions}
        />

        {senseOfSubject(subject).unmeasured !== undefined ? null : (
          <section className="va-card">
            <h2>What moved</h2>
            <MovedHere subject={subject} anchor={anchor} far={far} />
          </section>
        )}

        {subject.findings === undefined || subject.findings.length === 0 ? null : (
          <section className="va-card">
            <h2>Findings</h2>
            <Findings subject={subject} />
          </section>
        )}

        {gaps.length === 0 ? null : (
          <section className="va-card">
            <h2>Not measured</h2>
            <ul className="va-gaps">
              {gaps.map((gap) => (
                <li key={gap}>{gap}</li>
              ))}
            </ul>
          </section>
        )}

        <section className="va-card">
          <h2>The record</h2>
          <SubjectHistory client={client} subject={subject} />
        </section>
      </aside>
      </div>

      <ActionBar place={place} writing={writing} onSuspect={suspect} onGo={onGo} />
    </section>
  );
}

/**
 * The three measurements, before the sentence that used to carry them.
 *
 * A reviewer arriving here has one question — *what changed* — and the line that
 * answered it was prose: pixels, then a name, then a resize, then a caveat, in
 * one two-hundred-character sentence with the interesting part in the middle.
 * Read once. Skipped on the second subject, because the shape of it is the same
 * every time and a reader who has parsed it twice stops looking for where the
 * numbers moved.
 *
 * Three cells instead, each a number over its unit. Nothing to read in order,
 * because these are three answers to one question and a reviewer takes them at a
 * glance or not at all. The sentence stays underneath and stays quiet: it is the
 * run's own words, it carries the collection's complaints, and demoting it is
 * not the same as dropping it.
 *
 * `null` for a subject with nothing to measure. An unchanged render would get
 * three cells reading `—`, which is a page insisting it has something to say.
 */
function Glanced({ subject }: { readonly subject: SubjectView }): ReactElement | null {
  const at = glanceOf(subject);
  if (at.pixels === 0 && at.grew === undefined && at.blamed.length === 0) return null;

  return (
    <div className="va-glance">
      <Cause at={at} />
      {at.grew === undefined ? null : (
        <p className="va-glance-cell">
          <b>
            {at.grew.by > 0 ? '+' : ''}
            {number(at.grew.by)} px
          </b>
          <span>{at.grew.axis}</span>
          <small>
            {number(at.grew.from.width)}×{number(at.grew.from.height)} →{' '}
            {number(at.grew.to.width)}×{number(at.grew.to.height)}
          </small>
        </p>
      )}
      {at.pixels === 0 ? null : (
        <p className="va-glance-cell">
          <b>{number(at.pixels)} px</b>
          <span>{count(at.regions, 'region')}</span>
          {at.landedIn === undefined ? null : <small>drawn over {at.landedIn}</small>}
        </p>
      )}
    </div>
  );
}

/**
 * Who moved, per the hashes — which is not who the regions are named after.
 *
 * The distinction this cell exists for. A region is named from where its box
 * landed, so an edit that pushed its container reports under the container;
 * these entries compared digests and never saw a pixel. On the subject that
 * prompted this, the prose said `Card` and the hashes say `Button`, and only one
 * of those is a file anybody edited.
 *
 * A cause no region names is marked rather than left implicit. That is the two
 * tiers disagreeing about where a change is, and it is the state a reviewer
 * should distrust the picture in.
 */
function Cause({ at }: { readonly at: Glance }): ReactElement | null {
  if (!at.measured) return null;
  if (at.blamed.length === 0) {
    return (
      <p className="va-glance-cell va-glance-none">
        <b>nothing owned it</b>
        <span>every digest matched</span>
      </p>
    );
  }

  const shown = at.blamed.slice(0, 2);

  return (
    <p className="va-glance-cell va-glance-cause">
      <b>
        {shown.map((each) => each.component).join(', ')}
        {at.blamed.length > shown.length ? ` +${number(at.blamed.length - shown.length)}` : ''}
      </b>
      <span>{sense(shown)}</span>
      {shown[0]?.grew === undefined || shown.length > 1 ? null : (
        <small>{sized(shown[0].grew)}</small>
      )}
      {shown.every((each) => each.drawn) ? null : (
        <small className="va-glance-off" title="the hashes name it; no region does">
          no region carries it
        </small>
      )}
    </p>
  );
}

/**
 * A box delta, on the axes that moved.
 *
 * Both axes get the cross form and one gets a word, because *+36 x +8 px* with a
 * zero in it is a reader working out which number is the one that changed.
 */
function sized({ width, height }: { readonly width: number; readonly height: number }): string {
  const w = `${width > 0 ? '+' : ''}${number(width)}`;
  const h = `${height > 0 ? '+' : ''}${number(height)}`;
  if (width === 0) return `${h} px tall`;
  if (height === 0) return `${w} px wide`;
  return `${w} × ${h} px`;
}

/**
 * The bands, once each, in the order they were found.
 *
 * A component present on one side only says that instead: `added` and `removed`
 * are not bands and a list that folded them in would report a control that did
 * not exist before as having changed its geometry.
 */
function sense(blamed: readonly Blamed[]): string {
  const presence = [...new Set(blamed.map((each) => each.presence).filter(Boolean))];
  if (presence.length > 0) return presence.join(', ');
  return [...new Set(blamed.flatMap((each) => each.bands))].join(' · ');
}
