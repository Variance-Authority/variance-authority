// compass: variance-authority.reach
/** What the native reader of a folder's functions, `scopeFunctions`, takes and answers. */

export interface NativeScopePolicy {
  index: string;
  /** Absolute checkout root: where git is asked what it ignores, and for manifest evidence when the code map cannot answer. */
  root?: string;
  fixed: string[];
  historyComplete: boolean;
  slices: { glob: string; colour: 'critical' | 'standard' | 'flexible' }[];
  support: string[];
}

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
  /** A grade on the ladder. A target lists scopes below it in place of the requested scope and its children. */
  target?: string;
  /** Folders to count by themselves, as `grades.counted` answers, whatever other folder holds them: of the files `scopes` holds, so ask them with `.` there. */
  counted?: string[];
  policy?: NativeScopePolicy;
  leftOut?: NativeScopeLeftOut[];
}

/** The functions a comment leaves out of one file, by their lines in the text the record at `record` of the ask's ran over. */
export interface NativeScopeLeftOut {
  record: number;
  file: string;
  functions: [number, number][];
}

/** One scope graded: a module, a folder, a package or the project, with the median of the level below it and the functions at each grade, `F` to `AAA`. */
export interface NativeScopeGrade {
  path: string;
  level: 'module' | 'folder' | 'package' | 'project';
  median: string;
  counts: number[];
  colour?: 'critical' | 'standard' | 'flexible';
  colourFrom?: 'derived' | 'declared';
  provisional?: true;
}

/** The functions at each grade under one folder, `F` to `AAA`; zero at each where it is recorded and no file of it is in a grade. */
export interface NativeScopeCounts {
  path: string;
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
    grade?: string;
    next?: 'enter' | 'half' | 'every' | 'breaks';
    missing?: { startLine: number; endLine: number }[];
    flexible?: true;
    provisional?: true;
  })[];
  /** The off-page identities, absent under a folder. */
  judgedSteps?: NativeScopeStep[] | null;
  total: number;
  empty: string[];
  unstoried: number;
  record: string[];
  recordFiles: number;
  unrun: number;
  /** Functions a comment leaves out of the recording: in no grade, and not in `unrun`. */
  leftOut: number;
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
  /** The median and counts of what was asked, the scopes listed, how many scopes are below the `target`, how many recorded files are in no grade because git ignores them, and each folder of `counted` that holds a recorded source file. */
  grades: { median?: string; counts: number[]; scopes: NativeScopeGrade[]; counted?: NativeScopeCounts[]; below: number; rolesRead?: boolean; fixHistoryComplete?: boolean; ignored?: number; ignoredRead?: boolean; provisional?: true };
}
