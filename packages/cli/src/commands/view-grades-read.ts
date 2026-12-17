// compass: variance-authority.reach.crossings
/** The functions at each grade under each directory the Map lists, counted as `variance grow --file` counts them, for the page of `variance view`. */

import { listedDirectories, type ViewGrades, type ViewMap } from '@variance-authority/report/map';
import { readScope } from '@variance-authority/sense/test-selection';
import { growPolicy } from '../config-grow.js';
import { messageOf } from '../config-values.js';
import { GRADES } from '../grades.js';
import { scopeRecords } from './grow-readings.js';

/** The counts over every recorded suite, for a page that draws `map`; or why there are none. */
export async function readGrades(root: string, map: ViewMap): Promise<ViewGrades> {
  if ('unread' in map) return { unread: map.unread };
  try {
    const { records, refused } = await scopeRecords({ root });
    const read = await readScope({ records: [...records], scopes: ['.'], rows: 0, limit: 0, storied: [], judged: [], counted: [...listedDirectories(map).keys()], policy: growPolicy(root) });
    if ('unread' in read) return read;
    return {
      grades: GRADES,
      counts: Object.fromEntries((read.grades.counted ?? []).map(({ path, counts }) => [path, counts])),
      left: refused.map(({ suite, reason }) => `${suite}: ${reason}`),
    };
  } catch (error) {
    return { unread: messageOf(error) };
  }
}
