// compass: variance-authority.reach
/** What the native reader of a folder's functions, `scopeFunctions`, takes and answers. */

/** What `scopeFunctions` is asked: the records nearest first, the folders or a test, the cuts, and what stories and kept verdicts were found. */
export interface NativeScopeAsk {
  records: string[];
  scopes: string[];
  /** In place of `scopes`, the test file whose cases' functions are the area, and the one case of it `testName` chooses. */
  testFile?: string;
  testName?: string;
  rows: number;
  limit: number;
  /** `<test file>\0<name>` of each case a story was kept for. */
  storied: string[];
  judged: string[];
}

/** `scopeFunctions`' answer: the rows shown and the counts, never a list as long as the area. */
export interface NativeScopeRead {
  /** `path` is the path the record reads each by, as `regionKey` keys it. */
  rows: { file: string; name: string; path: string; startLine: number; endLine: number }[];
  total: number;
  empty: string[];
  unstoried: number;
  record: string[];
  recordFiles: number;
  unrun: number;
  unjudged: number;
  judge: { file: string; test: string }[];
  unrunFiles: number;
  /** Under a test: its cases the records hold, why none holds one when none does, and those that stopped, the first `limit` of them. */
  cases?: number | null;
  unchosen?: string | null;
  /** Under a test's case: the name of the case its name chose, which may hold the name asked rather than be it. */
  chose?: string | null;
  stopped: string[];
  stoppedCases: number;
}
