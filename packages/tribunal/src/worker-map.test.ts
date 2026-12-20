// The map read, through the whole handler, of what the share's own client wrote.

import { httpLineCell, publishLine, type ShareLine } from '@variance-authority/core/share';
import { encodeMap, MAP_ENTRY, type DrawnMap, type PublishedMap } from '@variance-authority/report/map';
import { variancePrecondition } from '@variance-authority/sense/precondition';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bearerPolicy, createMemoryR2, createSqliteD1 } from './testing.js';
import { createTribunal, type Tribunal } from './worker.js';

const INGEST = 'ingest-token-0123456789';
const REVIEW = 'review-token-0123456789';
const ORIGIN = 'https://variance.example.com';
const MAIN: ShareLine = { kind: 'mainline', name: 'main' };
const COMMITTED = '2026-06-01T10:00:00+00:00';

const mapOf = (name: string): DrawnMap => ({ current: true, areas: [], roles: [], packages: [{ package: name, directory: name, layer: 1, takes: [] }] });

let worker: Tribunal;
let bucket: ReturnType<typeof createMemoryR2>;

beforeEach(async () => {
  variancePrecondition('fixture', { network: 'stubbed' });
  bucket = createMemoryR2();
  worker = createTribunal({
    db: await createSqliteD1(),
    bucket,
    project: 'shop',
    policy: bearerPolicy({ ingest: INGEST, review: REVIEW }),
  });
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) => worker.fetch(new Request(url, init)));
});

afterEach(() => vi.unstubAllGlobals());

const publish = (line: ShareLine, name: string, commit: string, bytes: Uint8Array) =>
  publishLine(httpLineCell({ endpoint: `${ORIGIN}/share/`, headers: { authorization: `Bearer ${INGEST}` } }), line, [{ name, commit, bytes }], {
    descends: async () => false,
    image: async () => bytes,
  });

async function asked(path = '/review/map', token = REVIEW): Promise<readonly [number, unknown]> {
  const answer = await worker.fetch(new Request(`${ORIGIN}${path}`, { headers: { authorization: `Bearer ${token}` } }));
  return [answer.status, await answer.json()];
}

describe('the map a mainline published', () => {
  it('is answered with its commit and when that was made, and a branch does not replace it', async () => {
    await publish(MAIN, MAP_ENTRY, 'aaaa', encodeMap({ committed: COMMITTED, map: mapOf('kit') }));
    await publish({ kind: 'branch', name: 'main' }, MAP_ENTRY, 'bbbb', encodeMap({ committed: COMMITTED, map: mapOf('other') }));
    expect(await asked()).toEqual([200, { line: 'main', published: { commit: 'aaaa', committed: COMMITTED, map: mapOf('kit') } }]);
  });

  it('is of the commit its entry names, whatever its own bytes say', async () => {
    await publish(MAIN, MAP_ENTRY, 'aaaa', encodeMap({ committed: COMMITTED, map: mapOf('kit'), commit: null } as PublishedMap));
    expect(await asked()).toMatchObject([200, { published: { commit: 'aaaa' } }]);
  });

  it('is of the mainline CI published last, whatever the project calls it, or of the one the request names', async () => {
    await publish({ kind: 'mainline', name: 'release/2.0' }, MAP_ENTRY, 'aaaa', encodeMap({ committed: COMMITTED, map: mapOf('old') }));
    await publish({ kind: 'mainline', name: 'trunk' }, MAP_ENTRY, 'bbbb', encodeMap({ committed: COMMITTED, map: mapOf('kit') }));
    await publish({ kind: 'branch', name: 'feature' }, MAP_ENTRY, 'cccc', encodeMap({ committed: COMMITTED, map: mapOf('other') }));
    expect(await asked()).toMatchObject([200, { line: 'trunk', published: { commit: 'bbbb' } }]);
    expect(await asked('/review/map?line=release/2.0')).toMatchObject([200, { line: 'release/2.0', published: { commit: 'aaaa' } }]);
  });

  it('is said to be missing when no mainline published, and when the line holds no map', async () => {
    expect(await asked()).toEqual([200, {}]);
    expect(await asked('/review/map?line=main')).toEqual([200, { line: 'main' }]);
    await publish(MAIN, 'report-v1', 'aaaa', new Uint8Array([1]));
    expect(await asked()).toEqual([200, { line: 'main' }]);
  });

  it('is named by its formats when a newer CLI wrote it', async () => {
    await publish(MAIN, 'map-v9', 'aaaa', new Uint8Array([1]));
    expect(await asked()).toEqual([200, { line: 'main', newer: ['map-v9'] }]);
  });

  it('is a failure, and not a missing map, when its bytes are no map', async () => {
    await publish(MAIN, MAP_ENTRY, 'aaaa', new Uint8Array([1]));
    expect(await asked()).toEqual([500, { error: 'the map published for mainline main cannot be read: it is not a map' }]);
  });

  it('is a failure, and not a missing map, when the store holds no line it can read or lost the map\'s bytes', async () => {
    const why = async () => (await asked('/review/map?line=main'))[1];
    await publish(MAIN, MAP_ENTRY, 'aaaa', encodeMap({ committed: COMMITTED, map: mapOf('kit') }));
    const whole = bucket.get.bind(bucket);
    const held = (manifest: typeof whole, rest: typeof whole) => vi.spyOn(bucket, 'get').mockImplementation((key) => (key.endsWith('manifest.json') ? manifest : rest)(key));
    held(whole, async () => null);
    expect(await why()).toEqual({ error: 'the map published for mainline main cannot be read: the share lost its bytes' });
    held(async () => ({ httpEtag: '"1"', arrayBuffer: async () => new TextEncoder().encode('{').buffer }), whole);
    expect(await why()).toEqual({ error: expect.stringMatching(/^the map published for mainline main cannot be read: ./u) });
  });

  it('is refused to the credential CI holds', async () => {
    expect((await asked('/review/map', INGEST))[0]).toBe(403);
  });
});
