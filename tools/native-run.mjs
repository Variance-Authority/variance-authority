/**
 * Which run a build takes its native scanner from: the newest upload still
 * kept, out of GitHub's artifact list on stdin. A fork's run answers the same
 * API under the same name and can hold any bytes, so only a run whose head is
 * in this repository counts. Prints nothing when none is left.
 */
import { readFileSync } from 'node:fs';

const newest = JSON.parse(readFileSync(0, 'utf8')).artifacts
  .filter(({ expired, workflow_run: run }) => !expired && run?.repository_id != null && run.head_repository_id === run.repository_id)
  .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0];
if (newest !== undefined) console.log(newest.workflow_run.id);
