// compass: variance-authority.reach.crossings
/**
 * The page's own code: it inflates the record it carries, if any, opens it, and draws
 * the tab or the thing its address names. It asks the network for nothing.
 */

import './view-buffer.js';
import './view-no-node.js';
import type { History } from './view-history-tables.js';
import type { MachinesBeside } from '@variance-authority/sense';
import type { PlacedModules, ViewMap } from './view-map.js';
import type { ViewOwn } from './view-own.js';
import { openRecord } from './view-record.js';
import { panesOf, type Panes, type Tab } from './view-panes.js';
import type { ViewTests } from './view-tests.js';
import { tableOf, written } from './view-table.js';
import type { Cell, Column, Detail, Table } from './view-rows.js';

const made = (tag: string, className = '', text = ''): HTMLElement => {
  const element = document.createElement(tag);
  element.className = className;
  element.textContent = text;
  return element;
};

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

function factList(facts: readonly (readonly [string, Cell, Column['as']?])[]): HTMLElement {
  const list = made('dl', 'facts');
  for (const [name, value, as] of facts) {
    if (value !== undefined) list.append(made('dt', '', name), made('dd', '', written(value, as)));
  }
  return list;
}

function shownTables(tables: readonly Table[]): HTMLElement[] {
  return tables.map((table) => (table.count === 0 ? made('p', 'empty', `${table.label}: none${table.hint === '' ? '' : ` (${table.hint})`}`) : tableOf(table)));
}

function draw(panes: Panes, main: HTMLElement): void {
  const [kind = '', ...rest] = location.hash.slice(1).split('/');
  const key = decodeURIComponent(rest.join('/'));
  const tab: Tab | undefined = panes.tabs.find(({ id }) => id === kind);
  const detail: Detail | undefined = tab === undefined && kind !== '' ? panes.detail(kind, key) : undefined;
  const shown = tab ?? (kind === '' ? panes.tabs[0] : undefined);
  document.querySelectorAll('.tabs a').forEach((link) => link.setAttribute('aria-current', link.getAttribute('href') === `#${shown?.id}` ? 'page' : 'false'));
  const drawn = [shown?.element?.() ?? detail?.element?.() ?? []].flat();
  if (shown !== undefined) main.replaceChildren(factList(shown.facts()), ...drawn, ...shownTables(shown.tables()));
  else if (detail !== undefined) main.replaceChildren(made('h1', 'title', detail.title), factList(detail.facts), ...drawn, ...shownTables(detail.tables));
  else main.replaceChildren(made('p', 'empty', `The page holds nothing at ${kind}/${key}.`));
  scrollTo(0, 0);
}

async function open(): Promise<void> {
  const main = document.querySelector('main')!;
  const suite = document.body.dataset['suite'] ?? '';
  const [bytes, cases] = await Promise.all([carried('recording'), carried('tests')]);
  const tests = cases === undefined ? undefined : (JSON.parse(new TextDecoder().decode(cases)) as ViewTests);
  const record = bytes === undefined ? undefined : openRecord(bytes, carriedJson<MachinesBeside>('ran'), document.body.dataset['attempts'] === 'kept');
  const panes = panesOf(record, suite, carriedJson<History>('history'), carriedJson<ViewMap>('map'), carriedJson<PlacedModules['under']>('under'), tests, carriedJson<ViewOwn>('own'));
  document.querySelector('.tabs')!.replaceChildren(
    ...panes.tabs.map(({ id, label }) => {
      const link = made('a', '', label) as HTMLAnchorElement;
      link.href = `#${id}`;
      return link;
    }),
  );
  addEventListener('hashchange', () => draw(panes, main));
  draw(panes, main);
  document.body.dataset['opened'] = 'yes';
}

open().catch((error: unknown) => {
  document.querySelector('main')!.replaceChildren(made('p', 'empty', `The record could not be opened: ${String(error)}`));
  document.body.dataset['opened'] = 'no';
});
