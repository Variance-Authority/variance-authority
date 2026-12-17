// compass: variance-authority/runtime/attention
/**
 * The review a CI run kept, read back on a laptop.
 *
 * A pull request's comment is `review.md`, and the workflow uploads
 * `review.json` beside it. That JSON is the whole answer: every region, every
 * test file's reach, each case once. The comment prints a part of it. A
 * reader who wants the rest asks for the run, and the GitHub CLI, which
 * already holds their login and knows the repository of the checkout,
 * downloads the artifact. Nothing is recomputed: the answer is the one the
 * run gave, printed in the format asked for. The file is read a member at a
 * time, so one weighing more than a string holds is read too.
 */

import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { OperatorError } from '../exit.js';
import { jsonOfBytes } from '../json-pieces.js';
import { gh, ghFailed, type Gh } from './gh.js';
import type { Review } from './review.js';
import { reviewOfJson, type ReviewJson } from './review-json.js';

export interface RunRequest {
  /** A run id, or the URL of a run or of one of its jobs. */
  readonly run: string;
  readonly artifact: string;
  readonly root: string;
}

/** A run named by id or by its URL, and the repository the URL names; `flag` is the option that took it. */
export function runOf(text: string, flag = '--from-run'): { readonly id: string; readonly repo?: string } {
  if (/^\d+$/u.test(text)) return { id: text };
  const url = /github\.com\/([^/]+\/[^/]+)\/actions\/runs\/(\d+)/u.exec(text);
  if (url !== null) return { id: url[2]!, repo: url[1]! };
  throw new OperatorError(`${flag} takes a run id or the URL of a run, not \`${text}\``);
}

/** Downloads the run's review artifact with `gh` and reads the review it holds. */
export async function reviewFromRun(request: RunRequest, exec: Gh = gh): Promise<Review> {
  const { id, repo } = runOf(request.run);
  const into = await mkdtemp(join(tmpdir(), 'variance-review-'));
  try {
    const args = ['run', 'download', id, '--name', request.artifact, '--dir', into, ...(repo === undefined ? [] : ['--repo', repo])];
    try {
      await exec(args, { cwd: request.root });
    } catch (error) {
      throw new OperatorError(ghFailed(error, `gh ${args.slice(0, 5).join(' ')}`, '--from-run'));
    }
    let bytes: Buffer;
    try {
      bytes = await readFile(join(into, 'review.json'));
    } catch (error) {
      if ((error as { code?: unknown }).code !== 'ENOENT') throw error;
      throw new OperatorError(`run ${id}'s artifact \`${request.artifact}\` holds no review.json, so there is no review to print.`);
    }
    try {
      return reviewOfJson(jsonOfBytes(bytes) as unknown as Review | ReviewJson);
    } catch (error) {
      if ((error as { code?: unknown }).code !== 'ERR_STRING_TOO_LONG') throw error;
      // Written before each case was named once, one changed file's regions may spell more than one string holds.
      throw new OperatorError(`run ${id}'s artifact \`${request.artifact}\` holds a review.json one of whose files is longer than one string can hold, as one written before each case was named once can be; \`review.md\` beside it is the review the run printed.`);
    }
  } finally {
    await rm(into, { recursive: true, force: true });
  }
}

