// compass: variance-authority.reach
/** The rows of a selection trial, from the artifacts its runs uploaded. */

import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OperatorError } from '../exit.js';
import { actions, downloadRun, type Gh } from './gh.js';
import type { TrialRow } from './trial-row.js';

const FLAG = '`trial report`';
const PER_PAGE = 100;
/** Downloads at once: each is a process, and GitHub limits how many requests one token has open. */
const AT_ONCE = 8;

interface Artifact {
  readonly expired: boolean;
  readonly created_at: string;
  readonly workflow_run: { readonly id: number } | null;
}

/** The row in the file at `path`, refused when it is not one. */
export async function rowAt(path: string): Promise<TrialRow> {
  let row: Partial<TrialRow> | null;
  try {
    row = JSON.parse(await readFile(path, 'utf8')) as Partial<TrialRow> | null;
  } catch (error) {
    throw new OperatorError(`${path} could not be read as a row of a selection trial: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (row?.format !== 1 || typeof row.at !== 'string') throw new OperatorError(`${path} holds no row of a selection trial this version reads`);
  return row as TrialRow;
}

export interface TrialWindow {
  readonly root: string;
  readonly artifact: string;
  /** The oldest instant a row may have been uploaded at, in ms. */
  readonly after: number;
  /** The window as it was asked for. */
  readonly window: string;
}

/** The rows the repository's runs uploaded after `after`, with a note for each kind it could not read. */
export async function downloadedRows({ root, artifact, after, window }: TrialWindow, exec: Gh): Promise<{ readonly rows: readonly TrialRow[]; readonly notes: readonly string[] }> {
  const found = await artifactsAfter(root, artifact, after, exec);
  const expired = found.filter((one) => one.expired).length;
  const runs = [...new Set(found.flatMap((one) => one.expired || one.workflow_run === null ? [] : [one.workflow_run.id]))];
  if (runs.length === 0) {
    throw new OperatorError(`no run of the last ${window} kept an artifact named ${artifact}${expired === 0 ? '' : ` that GitHub still holds: ${expired} expired`}. The review action uploads one for each pull request it runs with \`selection: shadow\``);
  }
  const dir = await mkdtemp(join(tmpdir(), 'variance-trial-'));
  try {
    const rows: TrialRow[] = [];
    const lost: string[] = [];
    let next = 0;
    const take = async (): Promise<void> => {
      for (let run = runs[next++]; run !== undefined; run = runs[next++]) {
        const into = join(dir, String(run));
        const failed = await downloadRun({ root, flag: FLAG }, String(run), { name: artifact }, into, exec);
        if (failed !== undefined) {
          lost.push(failed);
          continue;
        }
        try {
          // bound: the one file an artifact of the trial holds.
          rows.push(...await Promise.all((await readdir(into)).map((name) => rowAt(join(into, name)))));
        } catch (error) {
          if (!(error instanceof OperatorError)) throw error;
          lost.push(error.message);
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(AT_ONCE, runs.length) }, take));
    if (rows.length === 0) throw new OperatorError(`none of the ${runs.length} rows could be read. The first: ${lost[0]}`);
    return {
      rows,
      notes: [
        ...(expired === 0 ? [] : [`${expired} more expired on GitHub and are not counted.`]),
        ...(lost.length === 0 ? [] : [`${lost.length} more could not be read and are not counted. The first: ${lost[0]}`]),
      ],
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** GitHub lists artifacts newest first, so the first one past the window ends the listing. */
async function artifactsAfter(root: string, name: string, after: number, exec: Gh): Promise<readonly Artifact[]> {
  const found: Artifact[] = [];
  for (let page = 1; ; page += 1) {
    const query = new URLSearchParams({ name, per_page: String(PER_PAGE), page: String(page) });
    const { artifacts } = await actions<{ artifacts: readonly Artifact[] }>({ root, flag: FLAG }, `artifacts?${query.toString()}`, exec);
    const inside = artifacts.filter((one) => Date.parse(one.created_at) >= after);
    found.push(...inside);
    if (inside.length < PER_PAGE) return found;
  }
}
