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
  /** A grade, as the ladder spells it: the scopes below it are listed, worst first, in place of the asked scope and the level under it. */
  target?: string;
}

/** One scope graded: a module, a folder or the project, with the median of the level below it and the functions at each grade, `F` to `AAA`. */
export interface NativeScopeGrade {
  path: string;
  level: 'module' | 'folder' | 'project';
  median: string;
  counts: number[];
}

/** Identity of a function in the frame that owns its file. */
export interface NativeScopeStep {
  file: string;
  name: string;
  /** The path the record reads it by, as `regionKey` keys it. */
  path: string;
  startLine: number;
  endLine: number;
}

/** `scopeFunctions`' answer: the rows shown, counts and a test's off-page functions in files with judged breaks. */
export interface NativeScopeRead {
  rows: (NativeScopeStep & {
    /** The grade the record alone gives it, the one requirement it still misses, and the regions no case entered. */
    grade: string;
    next: 'enter' | 'half' | 'every' | 'breaks';
    missing: { startLine: number; endLine: number }[];
  })[];
  /** The off-page identities, absent under a folder. */
  judgedSteps?: NativeScopeStep[] | null;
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
  /** The median and counts of what was asked, the scopes listed, and how many scopes are below the `target`. */
  grades: { median: string; counts: number[]; scopes: NativeScopeGrade[]; below: number };
}
