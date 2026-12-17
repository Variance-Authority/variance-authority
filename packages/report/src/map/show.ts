// compass: variance-authority.reach.crossings
/**
 * What an address shows: a tab, or one thing by itself, as facts, a picture and
 * tables. An address is `kind/key`, the key percent-encoded; one no tab or row
 * answers says so.
 */

import { html } from './draw.js';
import type { Cell, Column, Detail, Table } from './rows.js';
import { tableOf, written } from './table.js';

/** One tab of a page: what its address shows before any of its parts is opened. */
export interface Tab {
  readonly id: string;
  readonly label: string;
  tables(): readonly Table[];
  facts(): readonly (readonly [string, Cell])[];
  /** Drawn under the facts, where the tab is more than tables. */
  element?(): HTMLElement;
}

/** Everything a page can show, for {@link drawAddress} to pick from. */
export interface Panes {
  readonly tabs: readonly Tab[];
  /** What an address opens by itself; undefined where it names nothing the record holds. */
  detail(kind: string, key: string): Detail | undefined;
}

function factList(facts: readonly (readonly [string, Cell, Column['as']?])[]): HTMLElement {
  const list = html('dl', 'facts');
  for (const [name, value, as] of facts) {
    if (value !== undefined) list.append(html('dt', '', name), html('dd', '', written(value, as)));
  }
  return list;
}

function shownTables(tables: readonly Table[]): HTMLElement[] {
  return tables.map((table) => (table.count === 0 ? html('p', 'empty', `${table.label}: none${table.hint === '' ? '' : ` (${table.hint})`}`) : tableOf(table)));
}

/** `key` as it was before it was percent-encoded; as it stands where it never was. */
function decoded(key: string): string {
  try {
    return decodeURIComponent(key);
  } catch {
    return key;
  }
}

/** Draws in `main` what the address `hash` opens among `panes`, and gives the tab it drew, if one. */
export function drawAddress(panes: Panes, hash: string, main: HTMLElement): Tab | undefined {
  const [kind = '', ...rest] = hash.slice(1).split('/');
  const key = decoded(rest.join('/'));
  const tab: Tab | undefined = panes.tabs.find(({ id }) => id === kind);
  const detail: Detail | undefined = tab === undefined && kind !== '' ? panes.detail(kind, key) : undefined;
  const shown = tab ?? (kind === '' ? panes.tabs[0] : undefined);
  const drawn = [shown?.element?.() ?? detail?.element?.() ?? []].flat();
  if (shown !== undefined) main.replaceChildren(factList(shown.facts()), ...drawn, ...shownTables(shown.tables()));
  else if (detail !== undefined) main.replaceChildren(html('h1', 'title', detail.title), factList(detail.facts), ...drawn, ...shownTables(detail.tables));
  else main.replaceChildren(html('p', 'empty', `The page holds nothing at ${kind}/${key}.`));
  return shown;
}

/** The style of the facts and the tables, beside the code that names their classes. */
export const PANE_STYLE = `
h1.title{font:600 16px/1.4 var(--mono);overflow-wrap:anywhere;margin:0 0 1rem}
section.part{margin:0 0 2.5rem}
section.part h2 .count{color:var(--quiet);font-weight:400;margin-left:.5rem}
section.part .hint{color:var(--quiet);font-size:12px;margin:.15rem 0 .6rem}
.empty{color:var(--quiet);margin:0 0 1rem}
dl.facts{display:grid;grid-template-columns:max-content minmax(0,1fr);gap:.2rem 1.25rem;margin:0 0 2rem;font-size:12px}
dl.facts:empty{display:none}
dl.facts dt{color:var(--quiet)}
dl.facts dd{margin:0;font-family:var(--mono);overflow-wrap:anywhere}
.vfilter{width:100%;max-width:24rem;margin:0 0 .6rem;background:var(--panel);border:1px solid var(--hairline);
border-radius:5px;color:var(--ivory);font:12px/1.6 var(--mono);padding:.35rem .5rem}
.vfilter::placeholder{color:var(--warm)}
.grid{border:1px solid var(--hairline);border-radius:5px;overflow-x:auto;overflow-y:hidden;font:12px/26px var(--mono)}
.grid>*{min-width:var(--wide)}
.scroll{height:calc(var(--shown) * 26px);overflow-y:scroll;overflow-x:hidden}
.body{position:relative}
.row{display:grid;gap:0 .75rem;height:26px;padding:0 .6rem}
.row.head{height:30px;line-height:30px;background:var(--panel);border-bottom:1px solid var(--hairline);scrollbar-gutter:stable;overflow-y:scroll}
.body .row{position:absolute;left:0;right:0;top:0}
.body .row:hover{background:var(--panel)}
.cell{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.cell.path{direction:rtl;text-align:left}
.cell.path>*{direction:ltr;unicode-bidi:isolate}
button.col.num{text-align:right}
.cell.num{text-align:right;font-variant-numeric:tabular-nums}
button.col{all:unset;cursor:pointer;color:var(--quiet);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
button.col:hover,button.col:focus-visible{color:var(--ivory)}
button.col.asc::after{content:' ▲'}
button.col.desc::after{content:' ▼'}
a.go{color:var(--ivory);border-bottom:1px dotted var(--warm)}
a.go:hover{color:var(--orange)}
.track{position:relative;height:26px}
.bar{position:absolute;top:6px;height:14px;display:flex;border-radius:2px;overflow:hidden;background:var(--green)}
.bar i{display:block;height:100%}
.ph.prepare{background:var(--warm)}
.ph.environment{background:var(--quiet)}
.ph.setup{background:#b7923a}
.ph.collect{background:#5f8aa6}
.ph.cases{background:var(--green)}
`;
