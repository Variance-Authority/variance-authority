/**
 * The search of the catalog and of the notes: every word asked for is somewhere
 * in what is searched, in any order and either case.
 */

/** What a reader typed, as the value {@link everyWord} is bound to. Nothing typed matches everything. */
export const wordsOf = (query: string): string => JSON.stringify(query.split(/\s+/).filter((word) => word !== ''));

/** SQL: `found` holds for each of the bound `words`. `found` is made of {@link holdsWord}. */
export const everyWord = (words: string, found: string): string =>
  `NOT EXISTS (SELECT 1 FROM json_each(${words}) word WHERE NOT (${found}))`;

/**
 * SQL: one of these columns has the word. `instr`, because D1 refuses a `LIKE`
 * pattern over 50 bytes and a file path is longer.
 */
export const holdsWord = (...columns: readonly string[]): string =>
  `instr(lower(${columns.map((column) => `coalesce(${column}, '')`).join(' || char(10) || ')}), lower(word.value)) > 0`;
