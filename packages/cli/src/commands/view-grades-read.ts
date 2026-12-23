// compass: variance-authority.reach.crossings
/** The functions at each grade under each directory the Map lists, counted as `variance grow --file` counts them, for the page of `variance view`. */

import { listedDirectories, type ViewGrades, type ViewMap } from '@variance-authority/report/map';
import { readScope } from '@variance-authority/sense/selection';
import { growPolicy } from '../config-grow.js';
import { messageOf } from '../config-values.js';
import { GRADES } from '../grades.js';
import { readExecutionIndex, type ReadIndex } from './execution-input.js';
import { scopeLeftOut } from './left-out.js';
import { keepingCases, noneKept, type Located } from './view-own-read.js';

/** The counts over `recorded`, for a page that draws `map`; or why there are none. */
export async function readGrades(root: string, recorded: readonly Located[], map: ViewMap, read: ReadIndex = readExecutionIndex): Promise<ViewGrades> {
  if ('unread' in map) return { unread: map.unread };
  const { kept, left } = await keepingCases(recorded, read);
  if (kept.length === 0) return { unread: noneKept(left) };
  try {
    const records = kept.map(({ recording }) => recording);
    const leftOut = await scopeLeftOut(root, [], records);
    const scoped = await readScope({ records, scopes: ['.'], rows: 0, limit: 0, storied: [], judged: [], counted: [...listedDirectories(map).keys()], policy: growPolicy(root), leftOut });
    if ('unread' in scoped) return scoped;
    return { grades: GRADES, counts: Object.fromEntries((scoped.grades.counted ?? []).map(({ path, counts }) => [path, counts])), left };
  } catch (error) {
    return { unread: messageOf(error) };
  }
}
