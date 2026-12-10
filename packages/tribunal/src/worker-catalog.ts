import { CATALOG_LIMIT, createCatalog, type CatalogCursor } from './catalog.js';
import type { TribunalBindings } from './bindings.js';
import { seen, type Granted } from './worker-auth.js';
import { BadRequest, count, imageResponse, json, optional, requireMethod, required } from './worker-http.js';

/** Every subject the deployment knows, `?query=` narrowing it, `?after=` and `?limit=` paging it. */
export const CATALOG_PATH = '/review/catalog';

/** The picture a catalog item names, by `?subject=` and `?picture=`. */
export const CATALOG_PICTURE_PATH = `${CATALOG_PATH}/picture`;

/** Answers one request on a path this file owns. Both are reads of what a reviewer sees. */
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

    const asked = optional(url, 'limit');
    const limit = asked === undefined ? undefined : count(asked);
    if (limit !== undefined && (limit < 1 || limit > CATALOG_LIMIT)) {
      throw new BadRequest(`${CATALOG_PATH} reads 1 to ${CATALOG_LIMIT} subjects at once; received limit=${limit}`);
    }
    const after = optional(url, 'after');
    return json(
      200,
      await catalog.page({
        query: optional(url, 'query'),
        limit,
        after: after === undefined ? undefined : asCursor(after),
      }),
    );
  };
}

function asCursor(value: string): CatalogCursor {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    parsed = undefined;
  }
  if (Array.isArray(parsed) && parsed.length === 2 && parsed.every((part) => typeof part === 'string')) {
    return parsed as unknown as CatalogCursor;
  }
  throw new BadRequest('`after` is the `next` of the page before, sent back unchanged');
}
