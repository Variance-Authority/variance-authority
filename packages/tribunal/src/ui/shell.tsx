/**
 * What the pages share: a link, the row that names one thing, and its waiting and failed states.
 *
 * Apart from the pages because it is the part that must not differ between them:
 * a topbar that moves by four pixels between the docket and a subject reads as a
 * page that reloaded, and a failure rendered two ways is a failure a reader has
 * to learn twice.
 */

import { Fragment, type ReactElement, type ReactNode } from 'react';
import { hrefOf, type Route } from './route.js';
import { segments } from './text.js';

/** Something fetched, in the three states it can be in. Never two. */
export type Loaded<T> =
  | { readonly state: 'loading' }
  | { readonly state: 'failed'; readonly why: string }
  | { readonly state: 'ready'; readonly value: T };

/** An error as a sentence a reader can act on, never an empty list. */
export function Failure({
  why,
  retry,
}: {
  readonly why: string;
  readonly retry: () => void;
}): ReactElement {
  return (
    <p className="va-failure">
      {why}{' '}
      <button type="button" onClick={retry}>
        retry
      </button>
    </p>
  );
}

/**
 * Report prose, with its identifiers set as identifiers.
 *
 * The sentences on this page were written by the observer, not by this surface,
 * and they are shown as written — this is the record, and a review page that
 * paraphrases it is a review page a reviewer cannot check. The only thing done
 * to them is typographic.
 */
export function Prose({ text }: { readonly text: string }): ReactElement {
  return (
    <>
      {segments(text).map((part, index) =>
        part.code ? (
          <code key={`${String(index)}-${part.text}`}>{part.text}</code>
        ) : (
          <Fragment key={`${String(index)}-${part.text}`}>{part.text}</Fragment>
        ),
      )}
    </>
  );
}

/**
 * A link that is a link.
 *
 * `<a href>` rather than a button, because the address is real: a reviewer who
 * middle-clicks a change gets it in a tab, and one who copies the link gets a
 * link that opens on the same change. The click is intercepted so an ordinary
 * navigation stays a repaint — but only the ordinary one. A modified click, or
 * anything but the primary button, is the browser's.
 */
export function Go({
  to,
  go,
  className,
  title,
  current,
  children,
}: {
  readonly to: Route;
  readonly go: (route: Route) => void;
  readonly className?: string | undefined;
  readonly title?: string | undefined;
  /** `page` when this link leads where the reader already is, `true` when it leads to the part they are in. */
  readonly current?: 'page' | 'true' | undefined;
  readonly children: ReactNode;
}): ReactElement {
  return (
    <a
      href={hrefOf(to)}
      className={className}
      {...(title === undefined ? {} : { title })}
      aria-current={current}
      onClick={(event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) {
          return;
        }
        event.preventDefault();
        go(to);
      }}
    >
      {children}
    </a>
  );
}

/**
 * A link out of the Tribunal to a web page, or `plain` where there is none to
 * open. An address a push sent is somebody else's text, and `javascript:` is
 * one too.
 */
export function Out({
  to,
  children,
  plain = <span>{children}</span>,
}: {
  readonly to: string | undefined;
  readonly children: ReactNode;
  readonly plain?: ReactElement;
}): ReactElement {
  return to !== undefined && /^https?:\/\//i.test(to) ? (
    <a href={to} rel="noreferrer">
      {children}
    </a>
  ) : (
    plain
  );
}

/** The row over a page about one thing: which one, and the facts that go with it. */
export function Topbar({
  title,
  subtitle,
  children,
}: {
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly children?: ReactNode;
}): ReactElement {
  return (
    <div className="va-topbar">
      <span className="va-topbar-title">
        <strong>{title}</strong>
        {subtitle === undefined ? null : <span className="va-topbar-sub">{subtitle}</span>}
      </span>
      {children}
    </div>
  );
}

/**
 * The shape of what is coming, while it is coming.
 *
 * A page that answers a fetch with one grey line on an empty ground has thrown
 * away everything it already knew. It knows the build it is opening and roughly
 * how tall the thing landing in a moment is — so the topbar is drawn first and
 * the body is drawn as bars, and when the data lands nothing jumps.
 *
 * The bars are the honest part: they claim a rough size and nothing else. They
 * are not text, so they are hidden from a screen reader, which is told the one
 * true thing instead — that this is loading.
 */
export function Waiting({
  title,
  subtitle,
  bars = 3,
}: {
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly bars?: number;
}): ReactElement {
  return (
    <>
      <Topbar title={title} subtitle={subtitle} />
      <div className="va-body va-scroll">
        <div className="va-page">
          <Skeleton bars={bars} label={`Loading ${title}`} />
        </div>
      </div>
    </>
  );
}

/** The bars themselves, for a page that wants them inside chrome it drew itself. */
export function Skeleton({
  bars = 3,
  label,
}: {
  readonly bars?: number;
  readonly label: string;
}): ReactElement {
  return (
    <div className="va-waiting" role="status" aria-live="polite">
      <span className="va-visually-hidden">{label}</span>
      {Array.from({ length: bars }, (_, index) => (
        <span key={index} className="va-waiting-bar" aria-hidden="true" />
      ))}
    </div>
  );
}

/** The row kept over a failure, so it says what could not be read. */
export function Stalled({
  title,
  subtitle,
  why,
  retry,
}: {
  readonly title: string;
  readonly subtitle?: string | undefined;
  readonly why: string;
  readonly retry: () => void;
}): ReactElement {
  return (
    <>
      <Topbar title={title} subtitle={subtitle} />
      <div className="va-body va-scroll">
        <div className="va-page">
          <Failure why={why} retry={retry} />
        </div>
      </div>
    </>
  );
}

/** The one page with no data on it: an address this surface does not answer. */
export function Nowhere({ go }: { readonly go: (route: Route) => void }): ReactElement {
  return (
    <>
      <Topbar title="No page at this address" />
      <div className="va-body va-scroll">
        <div className="va-page">
          <p className="va-note">
            The link may come from a later version of the surface, or have been edited.
          </p>
          <p>
            <Go to={{ page: 'builds' }} go={go} className="va-mode">
              Go to the builds
            </Go>
          </p>
        </div>
      </div>
    </>
  );
}

export function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
