// compass: variance-authority.reach.crossings
/**
 * The page's own code: it inflates the record it carries, if any, opens it, and draws
 * the tab or the thing its address names. A live session supplies new Maps.
 */

import './view-buffer.js';
import './view-no-node.js';
import { drawAddress, html, type PlacedModules, type ViewChange, type ViewConcurrent, type ViewGrades, type ViewLanded, type ViewMap, type ViewOwn } from '@variance-authority/report/map';
import type { History } from './view-history-tables.js';
import type { MachinesBeside } from '@variance-authority/sense/recorded';
import { openRecord } from './view-record.js';
import { everyRows, type EveryRead } from './view-every.js';
import { evidencePane } from './view-evidence.js';
import { viewNavigation } from './view-nav.js';
import { panesOf, viewAddress } from './view-panes.js';
import { liveMapPicker, type LiveMapControls } from './view-live-picker.js';
import type { ViewTests } from './view-tests.js';

/** The bytes the page carries at `id`, base64 of gzip; undefined where there were none to carry. */
async function carried(id: string): Promise<Uint8Array | undefined> {
  const held = document.getElementById(id);
  if (held === null) return undefined;
  const packed = Uint8Array.from(atob(held.textContent!), (letter) => letter.charCodeAt(0));
  const plain = new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(plain).arrayBuffer());
}

/** The JSON the page carries at `id`, where `variance view` read it. */
function carriedJson<T>(id: string): T | undefined {
  const held = document.getElementById(id)?.textContent;
  return held === undefined || held === null ? undefined : (JSON.parse(held) as T);
}

/** The JSON the page carries packed at `id`. */
async function inflated<T>(id: string): Promise<T | undefined> {
  const bytes = await carried(id);
  return bytes === undefined ? undefined : (JSON.parse(new TextDecoder().decode(bytes)) as T);
}

async function open(): Promise<void> {
  const main = document.querySelector('main')!;
  const suite = document.body.dataset['suite'] ?? '';
  const [bytes, every, tests] = await Promise.all([carried('recording'), inflated<EveryRead>('every'), inflated<ViewTests>('tests')]);
  const record = bytes === undefined ? undefined : openRecord(bytes, carriedJson<MachinesBeside>('ran'), document.body.dataset['attempts'] === 'kept');
  let map = carriedJson<ViewMap>('map');
  const coverage = record?.coverage;
  const shared = {
    every,
    evidence: every !== undefined ? evidencePane(() => everyRows(every), 'every recorded suite together') : coverage === undefined ? undefined : evidencePane(coverage.evidence),
    recording: document.body.dataset['recordPath'],
    recordSize: record === undefined ? undefined : Number(document.body.dataset['recordSize']),
    history: carriedJson<History>('history'),
    tests,
    left: carriedJson<readonly string[]>('left'),
    own: carriedJson<ViewOwn>('own'),
    grades: carriedJson<ViewGrades>('grades'),
    change: carriedJson<ViewChange>('change'),
    landed: carriedJson<ViewLanded>('landed'),
    concurrent: carriedJson<ViewConcurrent>('concurrent'),
  };
  const makePanes = (map: ViewMap | undefined, under: PlacedModules['under'] | undefined) => panesOf(record, suite, { ...shared, map, under });
  let panes = makePanes(map, carriedJson<PlacedModules['under']>('under'));
  const live = carriedJson<LiveMapControls>('live-map');
  const navigate = viewNavigation(main, document.querySelector('.tabs')!);
  const show = () => {
    const hash = viewAddress(location.hash || (live === undefined ? '' : '#map'), map);
    const shown = drawAddress(panes, hash, main);
    navigate(panes, shown?.id ?? hash.slice(1).split('/', 1)[0]!, (record?.coverage?.timeline.count ?? 0) > 0);
    scrollTo(0, 0);
  };
  if (live !== undefined) {
    main.before(liveMapPicker(live, map !== undefined && 'scope' in map ? map.scope?.from ?? '' : '', (next) => {
      map = next.map;
      panes = makePanes(map, next.under);
      history.replaceState(null, '', '#map');
      show();
    }));
  }
  addEventListener('hashchange', show);
  show();
  document.body.dataset['opened'] = 'yes';
}

open().catch((error: unknown) => {
  document.querySelector('main')!.replaceChildren(html('p', 'empty', `The record could not be opened: ${String(error)}`));
  document.body.dataset['opened'] = 'no';
});
