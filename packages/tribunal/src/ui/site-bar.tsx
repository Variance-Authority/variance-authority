// compass: variance-authority/review
/**
 * The bar over every page: whose surface this is, every part of it, and the way in.
 *
 * Drawn once by `ReviewApp`, above whichever page is open, so it is the same
 * element before and after a navigation. A page draws only what is about itself.
 */

import { useContext, type ReactElement } from 'react';
import { Mark } from './mark.js';
import { SignIn } from './reading.js';
import type { Route } from './route.js';
import { Go } from './shell.js';

type Page = Route['page'];

/** The parts, in the order they are offered, and the pages that are filed under each. */
const PARTS: readonly { readonly to: Route; readonly say: string; readonly under: readonly Page[] }[] = [
  { to: { page: 'builds' }, say: 'Builds', under: ['build', 'change', 'subject', 'run'] },
  { to: { page: 'catalog' }, say: 'Catalog', under: ['compare'] },
  { to: { page: 'map' }, say: 'Map', under: [] },
  { to: { page: 'notes' }, say: 'Notes', under: [] },
  { to: { page: 'changelog' }, say: 'Changelog', under: [] },
];

export function SiteBar({
  here,
  go,
}: {
  /** The open page. Absent at an address the surface does not answer, which is under no part. */
  readonly here: Page | undefined;
  readonly go: (route: Route) => void;
}): ReactElement {
  const signIn = useContext(SignIn);
  return (
    <header className="va-site">
      <Mark />
      <nav aria-label="Pages">
        {PARTS.map(({ to, say, under }) => (
          <Go
            key={say}
            to={to}
            go={go}
            current={here === to.page ? 'page' : here !== undefined && under.includes(here) ? 'true' : undefined}
          >
            {say}
          </Go>
        ))}
      </nav>
      {signIn === undefined ? null : (
        <a href={signIn} className="va-mode">
          Sign in<span className="va-site-why"> to decide</span>
        </a>
      )}
    </header>
  );
}
