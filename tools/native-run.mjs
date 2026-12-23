/**
 * Which run a build takes its native scanner from: the one holding the newest
 * upload still kept, out of GitHub's artifact list; nothing when none is left.
 * A fork's run answers the same API under the same name and can hold any
 * bytes, so only a run whose head is in this repository counts.
 */
export function nativeRun(artifacts) {
  return artifacts
    .filter(({ expired, workflow_run: run }) => !expired && run?.repository_id != null && run.head_repository_id === run.repository_id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]?.workflow_run.id;
}
