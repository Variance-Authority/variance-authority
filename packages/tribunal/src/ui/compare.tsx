/**
 * Any two kept pictures, side A against side B, in the review's own viewer.
 *
 * A build shows the one pair its run compared. Here a reader chooses the pair:
 * two versions of a subject, or two variants. Nothing is decided on it and
 * nothing is written, so the address is the whole of the comparison.
 */

import { useCallback, useEffect, useMemo, useState, type ReactElement } from 'react';
import type { CatalogVersions, KeptPicture } from '../catalog-versions.js';
import type { ReviewClient } from './client.js';
import type { ReadSide } from './difference.js';
import { Raster, type Size } from './plate.js';
import type { Compared, Route } from './route.js';
import { Failure, Go, Skeleton, Topbar, messageOf } from './shell.js';
import { number, when } from './text.js';
import { PairViewer, type ViewedSide, type ViewerMode } from './viewer.js';

const APART: readonly ViewerMode[] = ['side-by-side', 'difference'];
const LAID_OVER: readonly ViewerMode[] = ['wipe', 'blend', 'blink', ...APART];

export function ComparePage({
  client,
  a,
  b,
  go,
}: {
  readonly client: ReviewClient;
  readonly a: Compared;
  readonly b?: Compared | undefined;
  readonly go: (route: Route) => void;
}): ReactElement {
  const ofA = useVersions(client, a);
  const ofB = useVersions(client, b);
  const [loaded, setLoaded] = useState<Readonly<Record<string, Size>>>({});

  const viewed = (name: string, at: Compared | undefined, picture: KeptPicture | undefined): ViewedSide | undefined =>
    at === undefined || picture === undefined
      ? undefined
      : {
          name,
          alt: `${name}: ${at.subject}`,
          src: client.pictureUrl(at.subject, picture.id),
          size: picture.size ?? loaded[picture.id],
          onSize: picture.size === undefined ? (size) => setLoaded((had) => ({ ...had, [picture.id]: size })) : undefined,
        };
  const left = viewed('A', a, ofA.picture);
  const right = viewed('B', b, ofB.picture);
  const alone = left ?? right;

  return (
    <div className="va-app">
      <Topbar
        crumbs={[
          { at: { page: 'builds' }, say: 'Builds' },
          { at: { page: 'catalog' }, say: 'Catalog' },
        ]}
        go={go}
        title="Compare"
      />
      <div className="va-body va-scroll">
        <div className="va-page">
          <div className="va-pair">
            <SideView
              name="A"
              at={a}
              versions={ofA}
              size={left?.size}
              from={ofA}
              subject={a.subject}
              go={go}
              onChoose={(to) => go({ page: 'compare', a: to, ...(b === undefined ? {} : { b }) })}
            />
            <SideView
              name="B"
              at={b}
              versions={ofB}
              size={right?.size}
              from={b === undefined ? ofA : ofB}
              subject={b?.subject ?? a.subject}
              go={go}
              onChoose={(to) => go({ page: 'compare', a, b: to })}
            />
          </div>
          {left !== undefined && right !== undefined ? (
            <>
              <p className="va-note">No policy was run on this pair, so it has no verdict.</p>
              <Pair client={client} a={[a.subject, ofA.picture!.id]} b={[b!.subject, ofB.picture!.id]} left={left} right={right} />
            </>
          ) : alone === undefined ? null : (
            <Raster className="va-pair-alone" src={alone.src} alt={alone.alt} size={alone.size} />
          )}
        </div>
      </div>
    </div>
  );
}

function Pair({
  client,
  a: [subjectA, pictureA],
  b: [subjectB, pictureB],
  left,
  right,
}: {
  readonly client: ReviewClient;
  readonly a: readonly [subject: string, picture: string];
  readonly b: readonly [subject: string, picture: string];
  readonly left: ViewedSide;
  readonly right: ViewedSide;
}): ReactElement {
  const read = useCallback<ReadSide>(
    (side) => (side === 'before' ? client.pictureBlob(subjectA, pictureA) : client.pictureBlob(subjectB, pictureB)),
    [client, subjectA, pictureA, subjectB, pictureB],
  );
  // One picture over another needs both sizes, or they are drawn at two scales.
  const available = left.size !== undefined && right.size !== undefined ? LAID_OVER : APART;
  return <PairViewer available={available} before={left} after={right} read={read} />;
}

interface Versions {
  readonly read: CatalogVersions | undefined;
  /** What the address names, once found. */
  readonly picture: KeptPicture | undefined;
  readonly loading: boolean;
  readonly failed: string | undefined;
  readonly retry: () => void;
  readonly older: () => void;
}

/**
 * The pictures a side can be, and the one its address names. The list is kept
 * while a reader moves between pictures on it, and read again only for a
 * picture it does not hold.
 */
function useVersions(client: ReviewClient, side: Compared | undefined): Versions {
  const { subject, picture, from } = side ?? {};
  const key = JSON.stringify([subject, picture, from]);
  const [held, setHeld] = useState<{ readonly key: string; readonly subject: string; readonly read: CatalogVersions }>();
  const [failed, setFailed] = useState<{ readonly key: string; readonly why: string }>();
  const [attempt, setAttempt] = useState(0);

  const read = held !== undefined && held.subject === subject ? held.read : undefined;
  const exact = side === undefined ? undefined : read?.pictures.find((each) => isAt(each, side));
  const needed = subject !== undefined && (read === undefined || (exact === undefined && held?.key !== key));

  useEffect(() => {
    if (!needed || subject === undefined) return undefined;
    let dropped = false;
    setFailed(undefined);
    client.versions({ subject, picture, from }).then(
      (page) => dropped || setHeld({ key, subject, read: page }),
      (error: unknown) => dropped || setFailed({ key, why: messageOf(error) }),
    );
    return () => {
      dropped = true;
    };
  }, [client, key, needed, attempt]);

  const older = (): void => {
    if (subject === undefined || read?.next === undefined) return;
    setFailed(undefined);
    client.versions({ subject, picture, from, after: read.next }).then(
      (page) => setHeld((had) => (had?.read === read ? { ...had, read: joined(read, page) } : had)),
      (error: unknown) => setFailed({ key, why: messageOf(error) }),
    );
  };

  // A variant just chosen is drawn from the list it was chosen on, while its own is read.
  const chosen = held?.read.variants.find((each) => each.subject === subject)?.picture;
  const why = failed?.key === key ? failed.why : undefined;
  return {
    read,
    picture:
      exact ??
      (read === undefined
        ? side !== undefined && chosen !== undefined && isAt(chosen, side)
          ? chosen
          : undefined
        : needed || picture === undefined
          ? undefined
          : read.pictures.find((each) => each.id === picture)),
    loading: needed && why === undefined,
    failed: why,
    retry: needed ? () => setAttempt((was) => was + 1) : older,
    older,
  };
}

/** Whether this is the picture an address names, at the place it names. A subject alone names none. */
function isAt(each: KeptPicture, { picture, from }: Compared): boolean {
  if (picture === undefined && from === undefined) return false;
  return (picture === undefined || each.id === picture) && (from === undefined || each.from === from);
}

/** The picture an address names comes with every page, after its builds, so the last page has it in place. */
function joined(had: CatalogVersions, page: CatalogVersions): CatalogVersions {
  const again = new Set(page.pictures.map((each) => each.from));
  const baselines = had.pictures.filter((each) => each.side === 'baseline');
  return {
    ...page,
    pictures: [
      ...baselines,
      ...had.pictures.filter((each) => each.side !== 'baseline' && !again.has(each.from)),
      ...page.pictures.filter((each) => each.side !== 'baseline'),
    ],
  };
}

/** What one side is, and what else it can be. */
function SideView({
  name,
  at,
  versions,
  size,
  from,
  subject,
  go,
  onChoose,
}: {
  readonly name: 'A' | 'B';
  readonly at: Compared | undefined;
  readonly versions: Versions;
  /** Recorded with the picture, or learned when it loaded. */
  readonly size: Size | undefined;
  /** The list to choose from: the other side's, while this one has none. */
  readonly from: Versions;
  readonly subject: string;
  readonly go: (route: Route) => void;
  readonly onChoose: (to: Compared) => void;
}): ReactElement {
  const { picture, loading, failed, retry } = versions;
  const options = useMemo(
    () => [
      ...(from.read?.pictures ?? []).map((each) => ({ subject, picture: each, variant: false })),
      ...(from.read?.variants ?? []).map((each) => ({ ...each, variant: true })),
    ],
    [from.read, subject],
  );
  const current = at === undefined ? -1 : options.findIndex((each) => !each.variant && each.picture === picture);
  const listed = (variant: boolean): (ReactElement | null)[] =>
    options.map((each, index) =>
      each.variant !== variant ? null : (
        <option key={index} value={index} disabled={each.picture === undefined}>
          {variant ? `${each.subject}: ` : ''}
          {each.picture === undefined ? 'no picture kept' : placeOf(each.picture)}
        </option>
      ),
    );

  return (
    <section data-side={name} aria-label={`Side ${name}`}>
      <h3>{name}</h3>
      {at === undefined ? null : (
        <div className="va-compared">
          <code>{at.subject}</code>
          {picture !== undefined ? (
            <Said subject={at.subject} picture={picture} size={size} go={go} />
          ) : loading || failed !== undefined || (at.picture === undefined && at.from === undefined) ? null : (
            <p className="va-failure">{at.from === undefined ? 'This picture' : `The ${namedBy(at.from)}`} is no longer kept.</p>
          )}
        </div>
      )}
      {loading ? <Skeleton bars={2} label={`Loading the pictures of ${subject}`} /> : null}
      {failed === undefined ? null : <Failure why={failed} retry={retry} />}
      {options.length === 0 ? null : (
        <select
          aria-label={`Picture for side ${name}`}
          value={current === -1 ? '' : current}
          onChange={(event) => {
            const to = options[Number(event.target.value)];
            if (to?.picture !== undefined) onChoose({ subject: to.subject, picture: to.picture.id, from: to.picture.from });
          }}
        >
          <option value="" disabled>
            Choose a picture
          </option>
          <optgroup label="Versions">{listed(false)}</optgroup>
          {from.read?.variants.length ? <optgroup label="Variants">{listed(true)}</optgroup> : null}
        </select>
      )}
      {versions.read?.next === undefined || failed !== undefined ? null : (
        <button type="button" onClick={versions.older}>
          Older builds
        </button>
      )}
    </section>
  );
}

function Said({
  subject,
  picture: { side, label, build, commit, branch, at, renderer },
  size,
  go,
}: {
  readonly subject: string;
  readonly picture: KeptPicture;
  readonly size: Size | undefined;
  readonly go: (route: Route) => void;
}): ReactElement {
  return (
    <>
      <p>
        {side === 'baseline' ? `baseline${label === undefined ? '' : ` “${label}”`}` : side}
        {build === undefined ? null : (
          <>
            {side === 'baseline' ? ', drawn by ' : ' of '}
            <Go to={{ page: 'subject', build, subject }} go={go}>
              {build}
            </Go>
          </>
        )}
        {commit === undefined ? null : (
          <>
            {' '}
            at <code>{commit}</code>
          </>
        )}
        {branch === undefined ? null : ` on ${branch}`}, {when(at)}
      </p>
      <p className="va-note">
        {renderer.renderer}, {renderer.engine}, {renderer.platform}, {renderer.deviceScaleFactor}× scale
        {size === undefined ? null : `, ${number(size.width)}\u00a0×\u00a0${number(size.height)}`}
      </p>
    </>
  );
}

/** One line in the list. */
function placeOf({ side, label, build, branch, at, renderer }: KeptPicture): string {
  return [
    side === 'baseline' ? `baseline${label === undefined ? '' : ` “${label}”`}, ${renderer.engine}` : `${side} of ${build ?? ''}`,
    ...(branch === undefined ? [] : [branch]),
    when(at),
  ].join(', ');
}

/** What an address says of a picture that is gone. */
function namedBy(from: string): string {
  const [side = '', ...rest] = from.split(':');
  if (side !== 'baseline') return `${side} of ${rest.join(':')}`;
  const label = rest.slice(1).join(':');
  return label === '' ? 'baseline' : `baseline “${label}”`;
}
