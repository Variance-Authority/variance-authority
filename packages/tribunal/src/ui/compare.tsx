/**
 * Any two kept pictures, side A against side B, in the review's own viewer.
 *
 * A build shows the one pair its run compared. Here a reader chooses the pair:
 * two versions of a subject, or two variants. Nothing is decided on it and
 * nothing is written, so the address is the whole of the comparison.
 */

import { useCallback, useMemo, useState, type ReactElement } from 'react';
import type { CatalogVersions, KeptPicture } from '../catalog-versions.js';
import { fromOf } from '../kept-from.js';
import type { ReviewClient } from './client.js';
import type { ReadSide } from './difference.js';
import { Rest, usePages, type Pages } from './paged.js';
import { Raster, type Size } from './plate.js';
import type { Compared, Route } from './route.js';
import { Go, Topbar } from './shell.js';
import { number, when } from './text.js';
import { PairViewer, type ViewedSide, type ViewerMode } from './viewer.js';

const UNSIZED: readonly ViewerMode[] = ['side-by-side'];
const SIZED: readonly ViewerMode[] = ['wipe', 'blend', 'blink', 'side-by-side', 'difference'];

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
              other={ofB}
              go={go}
              onChoose={(to) => go({ page: 'compare', a: to, ...(b === undefined ? {} : { b }) })}
            />
            <SideView
              name="B"
              at={b}
              versions={ofB}
              size={right?.size}
              other={ofA}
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
  // Every other mode needs both sizes, or the two are drawn at two scales. Side by side is where a size is learned.
  const available = left.size !== undefined && right.size !== undefined ? SIZED : UNSIZED;
  return <PairViewer available={available} before={left} after={right} read={read} />;
}

/** A list, with the side it was read for. */
interface Listed extends CatalogVersions {
  readonly of: Compared;
}

interface Versions {
  readonly pages: Pages<Listed>;
  /** The list, once it is this subject's. */
  readonly read: Listed | undefined;
  /** What the address names, once found. */
  readonly picture: KeptPicture | undefined;
  /** Whether a list that could hold the picture is still to come. */
  readonly needed: boolean;
}

/**
 * The pictures a side can be, and the one its address names. The list is kept
 * while a reader moves between pictures on it, and read again only for a
 * picture it does not hold.
 */
function useVersions(client: ReviewClient, side: Compared | undefined): Versions {
  const [asked, setAsked] = useState(side);
  const ask = useMemo(
    () =>
      asked === undefined
        ? undefined
        : async (after?: Listed): Promise<Listed> => ({
            ...(await client.versions({ ...asked, after: after?.next })),
            of: asked,
          }),
    [client, asked],
  );
  const pages = usePages(ask, joined);

  const held = pages.read;
  const read = held !== undefined && held.of.subject === side?.subject ? held : undefined;
  const exact = side === undefined ? undefined : read?.pictures.find((each) => isAt(each, side));
  const needed = side !== undefined && (read === undefined || (exact === undefined && !isSame(read.of, side)));
  // Back on a list still held, it is the one asked for again, and a failure of the other is dropped.
  const wanted = needed ? side : read?.of;
  if (wanted !== undefined && (asked === undefined || !isSame(asked, wanted))) setAsked(wanted);

  // A variant just chosen is drawn from the list it was chosen on, while its own is read.
  const chosen = held?.variants?.find((each) => each.subject === side?.subject)?.picture;
  const elsewhere = !needed
    ? read?.pictures.find((each) => each.id === side?.picture)
    : chosen !== undefined && isAt(chosen, side)
      ? chosen
      : undefined;
  return { pages, read, picture: exact ?? elsewhere, needed };
}

const isSame = (one: Compared, other: Compared): boolean =>
  one.subject === other.subject && one.picture === other.picture && one.from === other.from;

/** Whether this is the picture an address names, at the place it names. A subject alone names none. */
const isAt = (each: KeptPicture, { picture, from }: Compared): boolean =>
  each.id === picture && (from === undefined || each.from === from);

/** The picture an address names comes with every page, after its builds, so the last page has it in place. */
function joined({ pictures, variants = [] }: Listed, page: Listed): Listed {
  const again = new Set(page.pictures.map((each) => each.from));
  return { ...page, variants, pictures: [...pictures.filter((each) => !again.has(each.from)), ...page.pictures] };
}

/** What one side is, and what else it can be. */
function SideView({
  name,
  at,
  versions,
  size,
  other,
  go,
  onChoose,
}: {
  readonly name: 'A' | 'B';
  readonly at: Compared | undefined;
  readonly versions: Versions;
  /** Recorded with the picture, or learned when it loaded. */
  readonly size: Size | undefined;
  /** The other side, whose list this one is chosen from while it has none. */
  readonly other: Versions;
  readonly go: (route: Route) => void;
  readonly onChoose: (to: Compared) => void;
}): ReactElement {
  const { picture, needed, pages } = versions;
  const own = versions.read !== undefined && versions.read.pictures.length + (versions.read.variants?.length ?? 0) > 0;
  const list = own ? versions.read : needed ? undefined : other.read;
  const options =
    list === undefined
      ? []
      : [
          ...list.pictures.map((each) => ({ subject: list.of.subject, picture: each, variant: false })),
          ...(list.variants ?? []).map((each) => ({ ...each, variant: true })),
        ];
  const current = !own ? -1 : options.findIndex((each) => !each.variant && each.picture === picture);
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
          ) : needed || at.picture === undefined ? null : (
            <p className="va-failure">{namedBy(at.from)} is no longer kept.</p>
          )}
        </div>
      )}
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
          {list?.variants?.length ? <optgroup label="Variants">{listed(true)}</optgroup> : null}
        </select>
      )}
      {at === undefined ? null : <Rest pages={pages} label={`Loading the pictures of ${at.subject}`} more="Older builds" />}
    </section>
  );
}

function Said({
  subject,
  picture: { side, label, build, commit, branch, at, renderer, moved },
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
        {renderer === undefined
          ? moved === undefined
            ? 'renderer not recorded'
            : `renderer differs from the after: ${moved.join(', ')}`
          : `${renderer.renderer}, ${renderer.engine}, ${renderer.platform}, ${renderer.deviceScaleFactor}× scale`}
        {size === undefined ? null : `, ${number(size.width)}\u00a0×\u00a0${number(size.height)}`}
      </p>
    </>
  );
}

/** One line in the list. */
function placeOf({ side, label, build, branch, at, renderer }: KeptPicture): string {
  return [
    side === 'baseline' ? `baseline${label === undefined ? '' : ` “${label}”`}${renderer === undefined ? '' : `, ${renderer.engine}`}` : `${side} of ${build ?? ''}`,
    ...(branch === undefined ? [] : [branch]),
    when(at),
  ].join(', ');
}

/** What an address says of a picture that is gone. */
function namedBy(text: string | undefined): string {
  const from = text === undefined ? undefined : fromOf(text);
  if (from === undefined) return 'This picture';
  if (from.side !== 'baseline') return `The ${from.side} of ${from.build}`;
  return from.label === '' ? 'The baseline' : `The baseline “${from.label}”`;
}
