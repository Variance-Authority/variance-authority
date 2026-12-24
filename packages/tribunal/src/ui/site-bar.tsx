// compass: variance-authority.review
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

/** The parts, in the order they are offered. */
const PARTS = [
  ['builds', 'Builds'],
  ['catalog', 'Catalog'],
  ['map', 'Map'],
  ['notes', 'Notes'],
  ['changelog', 'Changelog'],
] as const satisfies readonly (readonly [Page, string])[];

/** The part every page is filed under: a page left out does not compile. */
const PART_OF: Readonly<Record<Page, (typeof PARTS)[number][0]>> = {
  builds: 'builds',
  build: 'builds',
  change: 'builds',
  subject: 'builds',
  run: 'builds',
  catalog: 'catalog',
  compare: 'catalog',
  map: 'map',
  notes: 'notes',
  changelog: 'changelog',
};

export function SiteBar({
  here,
  go,
}: {
  /** The open page. Absent at an address the surface does not answer, which is under no part. */
  readonly here: Page | undefined;
  readonly go: (route: Route) => void;
}): ReactElement {
  const signIn = useContext(SignIn);
  const part = here === undefined ? undefined : PART_OF[here];
  return (
    <header className="va-site">
      <Mark />
      <nav aria-label="Pages">
        {PARTS.map(([page, say]) => (
          <Go
            key={page}
            to={{ page }}
            go={go}
            current={here === page ? 'page' : part === page ? 'true' : undefined}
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
