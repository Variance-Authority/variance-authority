// compass: variance-authority.reach.crossings
/**
 * `variance view`'s page: the record itself, whole, and the code that opens it.
 *
 * The record is embedded as gzip in base64, because a page opened from a file
 * can fetch nothing beside it. Nothing is picked out of the record here: what
 * is shown is decided in the page, from the bytes.
 */

import { MAP_STYLE, PANE_STYLE, type PlacedModules, type ViewChange, type ViewConcurrent, type ViewGrades, type ViewLanded, type ViewMap, type ViewOwn } from '@variance-authority/report/map';
import { chip, text } from './report-html-elements.js';
import { MARK, PAGE } from './report-html-style.js';
import { VIEW_NAV_STYLE } from './view-nav.js';
import { OVERVIEW_STYLE } from './view-overview.js';
import { TESTS_STYLE } from './view-tests-draw.js';
import type { History } from './view-history-tables.js';
import { LIVE_MAP_STYLE, type LiveMapControls } from './view-live-picker.js';
import type { MachinesBeside } from '@variance-authority/sense/recorded';

/** What a page carries: the record, what is known of it outside its own bytes, and the map of the checkout. */
export interface Carried {
  /** What the root manifest calls the project; absent where it gives no name. */
  readonly project?: string | undefined;
  readonly suite?: string;
  /** Absent where nothing is recorded, and the page is the map alone. */
  readonly record?: {
    /** Where it was read from. */
    readonly recording: string;
    /** Its bytes there. */
    readonly size: number;
    /** The record with its runs raw, gzipped. */
    readonly packed: Buffer;
    /** Whether its attempts are kept, as the addon says: the page cannot ask it. */
    readonly attempts: boolean;
  };
  /** The figures of every recorded suite together, their JSON gzipped, in place of one record. */
  readonly every?: Buffer;
  /** Each suite left out of `record`'s page for want of a usable record, and why. */
  readonly left?: readonly string[];
  /** The cases of every recorded suite, their JSON gzipped; absent where nothing is recorded. */
  readonly tests?: Buffer;
  /** What each package's own tests entered over every recorded suite; absent where nothing is recorded. */
  readonly own?: ViewOwn;
  /** The functions at each grade under every directory of the map, over every recorded suite; absent where nothing is recorded. */
  readonly grades?: ViewGrades;
  /** What the checkout changed since it left the mainline, or why that was not read. */
  readonly change: ViewChange;
  /** The commits that changed each package in the window, or why they were not read. */
  readonly landed: ViewLanded;
  /** The unmerged changes of the repository; absent where they were not asked for. */
  readonly concurrent?: ViewConcurrent;
  /** The checkout's packages, or why there is no map of them. */
  readonly map: ViewMap;
  /** The start controls offered by a live Map session. */
  readonly live?: LiveMapControls | undefined;
  /** Where in the map each source file of the record is; absent where either holds none. */
  readonly under?: PlacedModules['under'];
  /** The mainline series the History tab draws; absent where none was read. */
  readonly history?: History;
  /** The machine each test file ran on, from the runs beside the record; absent where none is there. */
  readonly ran?: MachinesBeside;
  /** The page's own code. */
  readonly code: string;
}

/** The record and the map as one self-contained page. */
export function viewPage(carried: Carried): string {
  const { record } = carried;
  const named = carried.project === undefined ? '' : `${text(carried.project)} · `;
  const suite = carried.suite === undefined ? '' : chip('suite', carried.suite);
  return [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    `<title>${named}variance view</title>`,
    `<style>${PAGE}${STYLE}${PANE_STYLE}${MAP_STYLE}${EVIDENCE_STYLE}${VIEW_NAV_STYLE}${OVERVIEW_STYLE}${TESTS_STYLE}${carried.live === undefined ? '' : LIVE_MAP_STYLE}</style>`,
    `</head><body data-suite="${text(carried.suite ?? '')}"${record === undefined ? '' : ` data-record-path="${text(record.recording)}" data-record-size="${record.size}"`}${record?.attempts === true ? ' data-attempts="kept"' : ''}>`,
    `<header><div class="brand">${MARK}<span>variance</span></div>` +
      `<h1>${named}${record === undefined && carried.every === undefined ? 'Map' : 'Run report'}</h1><div class="chips">${suite}</div></header>`,
    '<nav class="tabs" aria-label="views"></nav>',
    '<main><p class="empty">Opening the page…</p></main>',
    ...(record === undefined ? [] : [packed('recording', record.packed)]),
    ...(carried.every === undefined ? [] : [packed('every', carried.every)]),
    ...(carried.tests === undefined ? [] : [packed('tests', carried.tests)]),
    `<script id="map" type="application/json">${json(carried.map)}</script>`,
    ...(carried.live === undefined ? [] : [`<script id="live-map" type="application/json">${json(carried.live)}</script>`]),
    `<script id="change" type="application/json">${json(carried.change)}</script>`,
    `<script id="landed" type="application/json">${json(carried.landed)}</script>`,
    ...(carried.concurrent === undefined ? [] : [`<script id="concurrent" type="application/json">${json(carried.concurrent)}</script>`]),
    ...(carried.under === undefined ? [] : [`<script id="under" type="application/json">${json(carried.under)}</script>`]),
    ...(carried.left === undefined ? [] : [`<script id="left" type="application/json">${json(carried.left)}</script>`]),
    ...(carried.own === undefined ? [] : [`<script id="own" type="application/json">${json(carried.own)}</script>`]),
    ...(carried.grades === undefined ? [] : [`<script id="grades" type="application/json">${json(carried.grades)}</script>`]),
    ...(carried.history === undefined ? [] : [`<script id="history" type="application/json">${json(carried.history)}</script>`]),
    ...(carried.ran === undefined ? [] : [`<script id="ran" type="application/json">${json(carried.ran)}</script>`]),
    `<script>${carried.code.replaceAll('</script', '<\\/script')}</script>`,
    '</body></html>',
  ].join('\n');
}

/** Gzipped bytes, inflated in the page. */
const packed = (id: string, bytes: Buffer): string => `<script id="${id}" type="application/octet-stream">${bytes.toString('base64')}</script>`;

/** JSON that no `</script` or comment opener inside it can end early. */
const json = (value: unknown): string => JSON.stringify(value).replaceAll('<', '\\u003c');

const STYLE = `
main{max-width:96rem;margin:0 auto;padding:1.5rem 1.25rem 4rem}
header{position:static;padding-inline:max(1.25rem,calc((100% - 96rem) / 2 + 1.25rem))}
.tabs{display:flex;flex-wrap:nowrap;overflow-x:auto;white-space:nowrap;gap:.25rem;padding:0 max(.45rem,calc((100% - 96rem) / 2 + .45rem));border-bottom:1px solid var(--hairline);background:var(--deep);position:sticky;top:0;z-index:15}
.tabs a{flex:none;padding:.5rem .8rem;font-size:12px;color:var(--quiet);border-bottom:2px solid transparent}
.tabs a:hover{color:var(--ivory)}
.tabs a[aria-current=page]{color:var(--ivory);border-bottom-color:var(--orange)}
.ph.prepare{background:var(--warm)}
.ph.environment{background:var(--quiet)}
.ph.setup{background:#b7923a}
.ph.collect{background:#5f8aa6}
.ph.cases{background:var(--green)}
`;

export const EVIDENCE_STYLE = `
.evidence-controls,.evidence-path,.evidence-legend{display:flex;flex-wrap:wrap;gap:.45rem .8rem;align-items:center}
.evidence-controls{justify-content:space-between}
.evidence select,.evidence-path button{font:inherit;background:var(--panel);color:var(--ivory);border:1px solid var(--hairline);border-radius:4px;padding:.3rem .5rem}
.evidence-note{color:var(--quiet);margin:.7rem 0}
.evidence-canvas{position:relative;overflow:hidden;height:clamp(280px,52vh,520px);border:1px solid var(--hairline);background:var(--deep)}
.evidence-tile{box-sizing:border-box;position:absolute;display:flex;flex-direction:column;justify-content:center;text-align:left;overflow:hidden;white-space:nowrap;border:0;border-radius:0;padding:0;box-shadow:inset 0 0 0 1px var(--deep);color:var(--ink,#f3f4f6);background:var(--fill,#3d536c);font:inherit;font-size:10px;line-height:1.3;cursor:pointer}
.evidence-tile span,.evidence-tile strong{box-sizing:border-box;display:block;max-width:100%;padding-inline:3px;overflow:hidden;text-overflow:ellipsis}
.evidence-tile.outer{flex-direction:row;justify-content:flex-start;align-items:flex-start;line-height:20px}
.evidence-tile.outer strong{flex:none}
.evidence-tile:hover{box-shadow:inset 0 0 0 2px var(--ivory);color:var(--ink,#f3f4f6)}
.evidence-legend{padding:0;list-style:none;font-size:12px}
.evidence-legend[hidden]{display:none}
.evidence-legend li::before{content:'';display:inline-block;width:.65em;height:.65em;margin-right:.35em;border-radius:2px;background:var(--swatch);border:1px solid #fff4}
.evidence-data{margin-top:1rem}
`;
