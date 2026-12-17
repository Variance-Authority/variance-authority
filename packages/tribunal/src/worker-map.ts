import { findEntry, readLine, type ShareMiss } from '@variance-authority/core/share';
import { decodeMap, MAP_ENTRY, type PublishedMap } from '@variance-authority/report/map';
import { seen, type Granted } from './worker-auth.js';
import { json, optional, requireMethod } from './worker-http.js';
import { shareReader, type ShareSurface } from './worker-share.js';

/** The code map a mainline's publish left in the share, `?line=` naming the mainline. */
export const MAP_PATH = '/review/map';

/** What {@link MAP_PATH} answers. Neither `published` nor `newer`: no map was published there. */
export interface MapAnswer {
  /** The mainline it was asked of. */
  readonly line: string;
  readonly published?: PublishedMap & { readonly commit: string };
  /** The formats the line holds it in, each newer than this deployment reads. */
  readonly newer?: readonly string[];
}

/** Answers {@link MAP_PATH}: a read of what a reviewer sees. */
export type MapRoute = (granted: Granted, url: URL, request: Request) => Promise<Response>;

export function createMapRoute(surface: ShareSurface): MapRoute {
  const share = shareReader(surface);
  return async (granted, url, request) => {
    seen(granted, url.pathname);
    requireMethod(request, 'GET');
    return json(200, await publishedMap(share, optional(url, 'line') ?? 'main'));
  };
}

async function publishedMap(share: ReturnType<typeof shareReader>, line: string): Promise<MapAnswer> {
  const broken = (why: string): Error => new Error(`the map published for mainline ${line} cannot be read: ${why}`);
  const without = (miss: ShareMiss): MapAnswer => {
    if (miss.kind === 'absent') return { line };
    if (miss.kind === 'newer') return { line, newer: miss.names };
    throw broken(miss.detail);
  };
  const held = await readLine(share, { kind: 'mainline', name: line });
  if ('kind' in held) return without(held);
  const entry = findEntry(held.manifest, MAP_ENTRY);
  if ('kind' in entry) return without(entry);
  const bytes = await held.entry(entry);
  if (!(bytes instanceof Uint8Array)) throw broken('detail' in bytes ? bytes.detail : 'the share lost its bytes');
  const map = decodeMap(bytes);
  if (map === undefined) throw broken('it is not a map');
  return { line, published: { commit: entry.commit, ...map } };
}
