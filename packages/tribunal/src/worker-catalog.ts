import { CATALOG_LIMIT, createCatalog, type CatalogCursor } from './catalog.js';
import { VERSIONS_LIMIT, readVersions, type VersionsCursor } from './catalog-versions.js';
import type { TribunalBindings } from './bindings.js';
import { seen, type Granted } from './worker-auth.js';
import { BadRequest, count, imageResponse, json, optional, requireMethod, required } from './worker-http.js';

/** Every subject the deployment knows, `?query=` narrowing it, `?after=` and `?limit=` paging it. */
export const CATALOG_PATH = '/review/catalog';

/** The picture a catalog item names, by `?subject=` and `?picture=`. */
const CATALOG_PICTURE_PATH = `${CATALOG_PATH}/picture`;

/** Every picture kept of `?subject=`, and its variants. `?after=` and `?limit=` page its builds. */
const CATALOG_VERSIONS_PATH = `${CATALOG_PATH}/versions`;

/** Answers one request on a path this file owns. Each is a read of what a reviewer sees. */
export type CatalogRoute = (granted: Granted, url: URL, request: Request) => Promise<Response>;

export function createCatalogRoutes(
  options: TribunalBindings & { readonly project: string },
): CatalogRoute {
  const catalog = createCatalog(options);
  return async (granted, url, request) => {
    seen(granted, url.pathname);
    requireMethod(request, 'GET');

    if (url.pathname === CATALOG_PICTURE_PATH) {
      const bytes = await catalog.picture(required(url, 'subject'), required(url, 'picture'));
      // Cached for good like a build's image: the name is the stored object's,
      // and a subject whose picture changes is listed with another name.
      return bytes === null ? json(404, { error: 'this subject has no such picture' }) : imageResponse(bytes);
    }

    if (url.pathname === CATALOG_VERSIONS_PATH) {
      return json(
        200,
        await readVersions(options.db, options.project, {
          subject: required(url, 'subject'),
          picture: optional(url, 'picture'),
          from: optional(url, 'from'),
          limit: limitOf(url, VERSIONS_LIMIT, 'builds'),
          after: cursorOf<VersionsCursor>(url, ['number', 'string']),
        }),
      );
    }

    if (url.pathname !== CATALOG_PATH) return json(404, { error: `nothing is served at ${url.pathname}` });
    return json(
      200,
      await catalog.page({
        query: optional(url, 'query'),
        limit: limitOf(url, CATALOG_LIMIT, 'subjects'),
        after: cursorOf<CatalogCursor>(url, ['string', 'string']),
      }),
    );
  };
}

function limitOf(url: URL, most: number, what: string): number | undefined {
  const asked = optional(url, 'limit');
  const limit = asked === undefined ? undefined : count(asked);
  if (limit !== undefined && (limit < 1 || limit > most)) {
    throw new BadRequest(`${url.pathname} reads 1 to ${most} ${what} at once; received limit=${limit}`);
  }
  return limit;
}

/** `after`, when it is a JSON list of these types, as the `next` it was sent as is. */
function cursorOf<Cursor extends readonly unknown[]>(url: URL, types: readonly string[]): Cursor | undefined {
  const value = optional(url, 'after');
  if (value === undefined) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    parsed = undefined;
  }
  if (Array.isArray(parsed) && parsed.length === types.length && types.every((type, at) => typeof parsed[at] === type)) {
    return parsed as unknown as Cursor;
  }
  throw new BadRequest('`after` is the `next` of the page before, sent back unchanged');
}
