/**
 * The code map of a checkout, and the one drawing of it: its boxes, what each
 * takes, the colourings, and the tables about one area, package or folder.
 *
 * Whoever holds the map's data draws it with this, in a page of its own:
 * {@link mapPane} says what each address shows and {@link drawAddress} draws it.
 * Every text in the data is drawn as text.
 */

export type { ViewChange } from './change.js';
export type { ConcurrentChange, ViewConcurrent } from './concurrent.js';
export { listedDirectories, type DrawnMap, type MapArea, type MapFolder, type MapPackage, type PlacedModules, type ViewMap } from './code-map.js';
export { CATEGORIES, REST, type GradeCounts, type ViewGrades } from './colour.js';
export { html, MAP_STYLE } from './draw.js';
export type { ViewLanded } from './landed.js';
export { gapsOf, percentOf, type Gap, type OwnCount, type OwnCounts, type ViewOwn } from './own.js';
export { mapPane, type Beside, type MapPane } from './pane.js';
export { decodeMap, encodeMap, MAP_ENTRY, type PublishedMap } from './published.js';
export { address, gathered, listed, once, rowsOf, type Bar, type Cell, type Column, type Detail, type Table } from './rows.js';
export { drawAddress, PANE_STYLE, type Panes, type Tab } from './show.js';
export { sorted, tableOf, written } from './table.js';
