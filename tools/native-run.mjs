/**
 * Which run a build takes its native scanner from. Prints nothing when none is
 * left. The choice is `nativeRun`'s; the lines under it only read GitHub's
 * artifact list from stdin and print the answer.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

/**
 * The run holding the newest upload still kept, out of GitHub's artifact list.
 * A fork's run answers the same API under the same name and can hold any
 * bytes, so only a run whose head is in this repository counts.
 */
export function nativeRun(artifacts) {
  return artifacts
    .filter(({ expired, workflow_run: run }) => !expired && run?.repository_id != null && run.head_repository_id === run.repository_id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]?.workflow_run.id;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const run = nativeRun(JSON.parse(readFileSync(0, 'utf8')).artifacts);
  if (run !== undefined) console.log(run);
}
