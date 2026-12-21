/** The row cap keeps the newest events and presents them in chronological order. */
const newestFirst = 'at_ms DESC, rowid DESC';
const oldestFirst = 'at_ms ASC, rowid ASC';

function matching(table: string, filter: string, columns = '*'): string {
  return `SELECT ${columns} FROM ${table} WHERE 1 = 1${filter}`;
}

/** Ordinary history rows use the same paging in the snapshot and standalone reads. */
export const historyPage = {
  matching,
  count(table: string, filter: string): string {
    return matching(table, filter, 'COUNT(*) AS total');
  },
  rows(table: string, filter: string, limit?: string): string {
    const query = matching(table, filter);
    return limit === undefined
      ? `${query} ORDER BY ${oldestFirst}`
      : `${query} ORDER BY ${newestFirst} LIMIT ${limit}`;
  },
};
