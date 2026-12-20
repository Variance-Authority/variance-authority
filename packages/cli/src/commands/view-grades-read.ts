// compass: variance-authority.reach.crossings
/** The functions at each grade under each directory the Map lists, counted as `variance grow --file` counts them, for the page of `variance view`. */

import { listedDirectories, type ViewGrades, type ViewMap } from '@variance-authority/report/map';
import { readScope } from '@variance-authority/sense/test-selection';
import { growPolicy } from '../config-grow.js';
import { messageOf } from '../config-values.js';
import { GRADES } from '../grades.js';
import { scopeLeftOut } from './left-out.js';
import { keepingCases, NO_CASES, type Located } from './view-own-read.js';

/** The counts over `recorded`, for a page that draws `map`; or why there are none. */
export async function readGrades(root: string, recorded: readonly Located[], map: ViewMap): Promise<ViewGrades> {
  if ('unread' in map) return { unread: map.unread };
  const { kept, left } = keepingCases(recorded);
  if (kept.length === 0) return { unread: NO_CASES };
  try {
    const records = kept.map(({ recording }) => recording);
    const leftOut = await scopeLeftOut(root, [], records);
    const read = await readScope({ records, scopes: ['.'], rows: 0, limit: 0, storied: [], judged: [], counted: [...listedDirectories(map).keys()], policy: growPolicy(root), leftOut });
    if ('unread' in read) return read;
    return { grades: GRADES, counts: Object.fromEntries((read.grades.counted ?? []).map(({ path, counts }) => [path, counts])), left };
  } catch (error) {
    return { unread: messageOf(error) };
  }
}
