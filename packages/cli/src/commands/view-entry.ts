// compass: variance-authority.reach.crossings
/**
 * The page's own code: it inflates the record it carries, if any, opens it, and draws
 * the tab or the thing its address names. A live session supplies new Maps.
 */

import './view-buffer.js';
import './view-no-node.js';
import { drawAddress, html, type Panes, type PlacedModules, type ViewChange, type ViewConcurrent, type ViewGrades, type ViewLanded, type ViewMap, type ViewOwn } from '@variance-authority/report/map';
import type { History } from './view-history-tables.js';
import type { MachinesBeside } from '@variance-authority/sense';
import { openRecord } from './view-record.js';
import { panesOf, viewAddress } from './view-panes.js';
import { liveMapPicker } from './view-live-picker.js';
import type { ViewLens } from '../config-view.js';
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

function draw(panes: Panes, main: HTMLElement, hash: string): void {
  const shown = drawAddress(panes, hash, main);
  document.querySelectorAll('.tabs a').forEach((link) => link.setAttribute('aria-current', link.getAttribute('href') === `#${shown?.id}` ? 'page' : 'false'));
  scrollTo(0, 0);
}

async function open(): Promise<void> {
  const main = document.querySelector('main')!;
  const suite = document.body.dataset['suite'] ?? '';
  const [bytes, cases] = await Promise.all([carried('recording'), carried('tests')]);
  const tests = cases === undefined ? undefined : (JSON.parse(new TextDecoder().decode(cases)) as ViewTests);
  const record = bytes === undefined ? undefined : openRecord(bytes, carriedJson<MachinesBeside>('ran'), document.body.dataset['attempts'] === 'kept');
  let map = carriedJson<ViewMap>('map');
  const shared = {
    history: carriedJson<History>('history'),
    tests,
    own: carriedJson<ViewOwn>('own'),
    grades: carriedJson<ViewGrades>('grades'),
    change: carriedJson<ViewChange>('change'),
    landed: carriedJson<ViewLanded>('landed'),
    concurrent: carriedJson<ViewConcurrent>('concurrent'),
  };
  const makePanes = (map: ViewMap | undefined, under: PlacedModules['under'] | undefined) => panesOf(record, suite, { ...shared, map, under });
  let panes = makePanes(map, carriedJson<PlacedModules['under']>('under'));
  const lenses = carriedJson<readonly ViewLens[]>('lenses');
  document.querySelector('.tabs')!.replaceChildren(
    ...panes.tabs.map(({ id, label }) => {
      const link = html('a', '', label) as HTMLAnchorElement;
      link.href = `#${id}`;
      return link;
    }),
  );
  const show = () => draw(panes, main, viewAddress(location.hash, map, lenses !== undefined));
  if (lenses !== undefined) {
    main.before(liveMapPicker(lenses, map !== undefined && 'scope' in map ? map.scope?.from ?? '' : '', (next, from) => {
      map = next.map;
      panes = makePanes(map, next.under);
      const url = new URL(location.href);
      url.searchParams.set('from', from);
      url.hash = 'map';
      history.replaceState(null, '', url);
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
