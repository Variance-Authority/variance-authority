/**
 * A subject list nobody had to write down.
 *
 * The no-code on-ramp this category is bought for: Percy takes a sitemap, a URL
 * list or a static directory and needs no code changes at all, and a `routes` map
 * copied out of a sitemap by hand is the same list twice — one of which is
 * maintained.
 *
 * **A sitemap is not a test plan, and this does not pretend otherwise.** It is
 * whatever the application chose to publish, which is why the collector states
 * how many entries it found and refuses an empty one rather than planning a run
 * over nothing. What it buys is that a page added to the site is watched without
 * a second commit; what it costs is that a page *removed* from the sitemap stops
 * being watched, silently, which is the trade `subjects.kind: "list"` exists for
 * when it matters.
 */

import type { PlannedSubject } from './contract.js';
import { operatorError } from './operator.js';

/**
 * The `<loc>` values in a sitemap, in document order.
 *
 * A regex rather than an XML parser, and the reason is the one this project keeps
 * arriving at: the question is *which URLs does this document list*, which needs
 * no tree, no namespaces and no dependency. A sitemap index — a sitemap of
 * sitemaps — is not followed, because fetching what a fetched document points at
 * is a crawler, and a crawler is a different product with a different failure
 * mode.
 */
export function locationsIn(xml: string): readonly string[] {
  const found: string[] = [];

  for (const match of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) {
    const url = match[1];
    if (url !== undefined && url !== '') found.push(decodeEntities(url));
  }

  return found;
}

/**
 * A URL as a subject id: its path, without the leading slash.
 *
 * Stable across environments on purpose. Keying by the whole URL would make a
 * staging run and a production run two different suites with two sets of
 * baselines, and the page is the same page. A trailing slash collapses to the
 * name below it, and the site root becomes `/` rather than an empty id — an
 * id nothing can name is an id nothing can `--subjects` or accept.
 */
export function subjectIdFor(url: string): string {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    path = url;
  }

  const trimmed = path.replace(/\/+$/, '');
  return trimmed === '' ? '/' : trimmed.replace(/^\/+/, '');
}

/**
 * A route as the plan carries it, named so a baseline path can hold it.
 *
 * A store names a subject's file after the last segment of its id unless the
 * plan gives it a name, and the site root `/` has no segment: the default
 * `{title}/{name}-{engine}` would render `-chromium`, which it refuses. The
 * root is named `index`, the file a server answers `/` with. The id stays `/`,
 * because the id is what an operator types back at `--subjects`. At a declared
 * width the root is `index @1280`, filed as `index-1280`, beside `about-1280`.
 */
export function plannedRoute(id: string, address?: string): PlannedSubject {
  return rootNamed({ subject: { id, kind: 'route' }, ...(address === undefined ? {} : { address }) });
}

/**
 * The part of a route's URL a report may carry: no credentials, and no query,
 * which is where a protected preview takes its token.
 *
 * `servedAt` is the run's own file server. Its port changes every run, so a page
 * it serves is addressed by its path. Absent for a URL no server answers.
 */
export function addressOf(url: string, servedAt?: string): string | undefined {
  if (!URL.canParse(url)) return undefined;
  const { protocol, origin, pathname, hash } = new URL(url);
  if (protocol !== 'http:' && protocol !== 'https:') return undefined;
  return `${origin === servedAt ? '' : origin}${pathname}${hash}`;
}

/** The same naming over a planned subject the route collector did not plan itself. */
export function rootNamed<S extends PlannedSubject>(planned: S): S {
  return planned.subject.id === '/' && planned.name === undefined ? { ...planned, name: 'index' } : planned;
}

/**
 * Routes from a sitemap's own `<loc>` entries, on the server `sitemap` was read
 * from.
 *
 * Each entry keeps its path and query and takes the sitemap's origin. A site
 * generates its sitemap for where it is published, so the copy a local or
 * preview server answers still names production, and visiting those URLs would
 * photograph production and report it as the build under test. The protocol
 * puts every entry on the sitemap's own host, so the host an entry names is the
 * one part of it that says nothing about which page it is.
 *
 * Two URLs whose paths collide — `/search?q=a` and `/search?q=b`, or one path
 * on two hosts — would be one subject with two addresses, and whichever came
 * last would silently own it. That is refused by name: a sitemap listing one
 * path twice is a sitemap the operator has to look at, and guessing is how a run
 * watches one page while reporting another.
 */
export function routesFrom(xml: string, sitemap: string): Readonly<Record<string, string>> {
  const routes: Record<string, string> = {};
  const listedAs: Record<string, string> = {};
  const origin = new URL(sitemap).origin;

  for (const location of locationsIn(xml)) {
    let listed: URL;
    try {
      listed = new URL(location, sitemap);
    } catch (error) {
      throw operatorError(`the sitemap at ${sitemap} lists ${location}, which is not a URL`, { cause: error });
    }
    const url = `${origin}${listed.pathname}${listed.search}`;
    const id = subjectIdFor(url);
    // Judged on what the sitemap listed, not on the visit: two hosts that list
    // one path are two pages, and the visit would make them one.
    const existing = listedAs[id];

    if (existing !== undefined && existing !== listed.href) {
      throw operatorError(
        `this sitemap lists two URLs whose paths are both \`${id}\` (${existing} and ${listed.href}). ` +
          'One subject cannot have two addresses, and picking either would watch one page while ' +
          'reporting the other — list the routes explicitly instead',
      );
    }

    routes[id] = url;
    listedAs[id] = listed.href;
  }

  return routes;
}

/**
 * Fetch a sitemap and turn it into routes.
 *
 * Every failure here is loud. A run that answered an unreachable sitemap with an
 * empty plan would report a clean suite that observed nothing — the exact shape
 * of green-over-unwatched this project refuses everywhere else — so an empty
 * sitemap is refused as firmly as a missing one.
 */
export async function discover(sitemap: string): Promise<Readonly<Record<string, string>>> {
  let xml: string;
  try {
    const response = await fetch(sitemap);
    if (!response.ok) {
      throw operatorError(`the sitemap at ${sitemap} answered ${response.status}`);
    }
    xml = await response.text();
  } catch (error) {
    throw operatorError(
      `the sitemap at ${sitemap} could not be read (${error instanceof Error ? error.message : String(error)}). ` +
        'A run that answered this with an empty plan would report a clean suite that observed ' +
        'nothing',
      { cause: error },
    );
  }

  const routes = routesFrom(xml, sitemap);
  if (Object.keys(routes).length === 0) {
    throw operatorError(
      `the sitemap at ${sitemap} lists no <loc> entries, so this run has no subjects. ` +
        'Planning zero subjects and exiting 0 is indistinguishable from a suite that passed',
    );
  }

  return routes;
}

/**
 * Routes from the HTML files in a built directory.
 *
 * `index.html` in a directory becomes that directory's own address — `about/`
 * rather than `about/index.html` — because that is the URL the site will be
 * deployed at, and a baseline keyed on the file name would be a baseline for a
 * page nobody visits. The root's `index.html` becomes `/`, for the reason
 * `subjectIdFor` gives it a name at all.
 *
 * `cart/empty.html` becomes `cart/empty` for the same reason: an id is the name
 * an operator types back at `--subjects` and `variance accept`, not the path the
 * build happened to write, and `.html` on one sibling but not the one beside it
 * that was `index.html` is a difference nobody asked for. The URL keeps the
 * extension — that is what the server is asked for — and only the id drops it.
 *
 * Two files that would answer to one id — `cart/empty.html` and
 * `cart/empty/index.html` — are refused by name, the way a sitemap listing one
 * path twice is: whichever sorted last would silently own the baseline.
 */
export function routesFromFiles(
  files: readonly string[],
  baseUrl: string,
): Readonly<Record<string, string>> {
  const routes: Record<string, string> = {};
  const sources: Record<string, string> = {};

  for (const file of [...files].sort()) {
    const normalized = file.replace(/\\/g, '/');
    const path = normalized.replace(/(^|\/)index\.html$/, '$1');
    const url = `${baseUrl.replace(/\/+$/, '')}/${path}`;
    const id = subjectIdFor(url).replace(/\.html$/, '');

    const claimed = sources[id];
    if (claimed !== undefined && claimed !== normalized) {
      throw operatorError(
        `this directory holds two pages that are both the subject \`${id}\` (${claimed} and ` +
          `${normalized}). One subject cannot have two addresses, and picking either would watch ` +
          'one page while reporting the other — rename one, or list the routes explicitly instead',
      );
    }

    sources[id] = normalized;
    routes[id] = url;
  }

  return routes;
}

/**
 * Exactly one source of subjects, or a refusal naming what was given.
 *
 * Two lists cannot be one. Merging them quietly is how a run ends up watching a
 * page nobody listed — and an empty `routes` is refused for the mirror reason a
 * sitemap with no entries is: a run over no subjects that exits 0 is
 * indistinguishable from a suite that passed.
 */
export function declaredOnce(options: {
  readonly routes?: Readonly<Record<string, string>>;
  readonly sitemap?: string;
  readonly directory?: string;
}): void {
  const given = (['routes', 'sitemap', 'directory'] as const).filter(
    (name) => options[name] !== undefined,
  );

  if (given.length > 1) {
    throw operatorError(
      `routeCollector was given ${given.join(' and ')}. Two lists cannot be one, and merging ` +
        'them quietly is how a run watches a page nobody listed — declare one',
    );
  }

  if (
    given.length === 0 ||
    (options.routes !== undefined && Object.keys(options.routes).length === 0)
  ) {
    throw operatorError(
      'routeCollector needs at least one route, or a `sitemap` or `directory` to discover them; ' +
        'a run over no subjects is not a run',
    );
  }
}

/** The five XML entities, which are the only ones a sitemap may contain. */
function decodeEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}
