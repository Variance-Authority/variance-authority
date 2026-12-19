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
import { TESTS_STYLE } from './view-tests-draw.js';
import type { History } from './view-history-tables.js';
import { LIVE_MAP_STYLE, type LiveMapControls } from './view-live-picker.js';
import type { MachinesBeside } from '@variance-authority/sense';

/** What a page carries: the record, what is known of it outside its own bytes, and the map of the checkout. */
export interface Carried {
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
  /** The cases of every recorded suite, their JSON gzipped; absent where nothing is recorded. */
  readonly tests?: Buffer;
  /** What each package's own tests entered over every recorded suite; absent where nothing is recorded. */
  readonly own?: ViewOwn;
  /** The functions at each grade under every directory of the map, over every recorded suite; absent where nothing is recorded. */
  readonly grades?: ViewGrades;
  /** What the checkout changed since it left the mainline, or why that was not read; absent where it was not asked for. */
  readonly change?: ViewChange;
  /** The commits that changed each package in the window, or why they were not read; absent where they were not asked for. */
  readonly landed?: ViewLanded;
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
  const chips = [
    ...(carried.suite === undefined ? [] : [chip('suite', carried.suite)]),
    ...(record === undefined ? [] : [chip('record', record.recording.split('/').slice(-2).join('/'), record.recording), chip('size', `${record.size.toLocaleString('en-US')} bytes`)]),
  ];
  return [
    '<!doctype html>',
    '<html lang="en"><head><meta charset="utf-8">',
    '<meta name="viewport" content="width=device-width,initial-scale=1">',
    '<title>variance view</title>',
    `<style>${PAGE}${STYLE}${PANE_STYLE}${MAP_STYLE}${TESTS_STYLE}${carried.live === undefined ? '' : LIVE_MAP_STYLE}</style>`,
    `</head><body data-suite="${text(carried.suite ?? '')}"${record?.attempts === true ? ' data-attempts="kept"' : ''}>`,
    `<header><div class="brand">${MARK}<span>variance</span></div>` +
      `<h1>view<span class="more">${record === undefined ? 'the checkout’s packages' : 'the recording, as it was written'}</span></h1><div class="chips">${chips.join('')}</div></header>`,
    '<nav class="tabs" aria-label="views"></nav>',
    '<main><p class="empty">Opening the page…</p></main>',
    ...(record === undefined ? [] : [packed('recording', record.packed)]),
    ...(carried.tests === undefined ? [] : [packed('tests', carried.tests)]),
    `<script id="map" type="application/json">${json(carried.map)}</script>`,
    ...(carried.live === undefined ? [] : [`<script id="live-map" type="application/json">${json(carried.live)}</script>`]),
    ...(carried.change === undefined ? [] : [`<script id="change" type="application/json">${json(carried.change)}</script>`]),
    ...(carried.landed === undefined ? [] : [`<script id="landed" type="application/json">${json(carried.landed)}</script>`]),
    ...(carried.concurrent === undefined ? [] : [`<script id="concurrent" type="application/json">${json(carried.concurrent)}</script>`]),
    ...(carried.under === undefined ? [] : [`<script id="under" type="application/json">${json(carried.under)}</script>`]),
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
.tabs{display:flex;flex-wrap:wrap;gap:.25rem;padding:0 max(.45rem,calc((100% - 96rem) / 2 + .45rem));border-bottom:1px solid var(--hairline);background:var(--deep);position:sticky;top:0;z-index:15}
.tabs a{padding:.5rem .8rem;font-size:12px;color:var(--quiet);border-bottom:2px solid transparent}
.tabs a:hover{color:var(--ivory)}
.tabs a[aria-current=page]{color:var(--ivory);border-bottom-color:var(--orange)}
.ph.prepare{background:var(--warm)}
.ph.environment{background:var(--quiet)}
.ph.setup{background:#b7923a}
.ph.collect{background:#5f8aa6}
.ph.cases{background:var(--green)}
`;
