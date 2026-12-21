/** Which earlier run already compiled this checkout's native scanner. */
import { appendFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

/** The artifact's name: the compiled inputs' git identity, whose `:` an artifact name may not hold. */
export function nativeArtifact(identity) {
  return `variance-native-${identity.replaceAll(':', '-')}`;
}

/**
 * The run that made the newest upload still kept. A fork's run answers the same
 * API under the same name and can hold any bytes, so only a run whose head is
 * in this repository counts.
 */
export function runWithScanner(artifacts) {
  return artifacts
    .filter(({ expired, workflow_run: run }) => !expired && run?.repository_id != null && run.head_repository_id === run.repository_id)
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))[0]?.workflow_run.id;
}

async function lookup(name) {
  const { GITHUB_API_URL, GITHUB_REPOSITORY, GITHUB_TOKEN } = process.env;
  const response = await fetch(`${GITHUB_API_URL}/repos/${GITHUB_REPOSITORY}/actions/artifacts?per_page=100&name=${encodeURIComponent(name)}`, {
    headers: { accept: 'application/vnd.github+json', authorization: `Bearer ${GITHUB_TOKEN}` },
    signal: AbortSignal.timeout(20_000),
  });
  if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
  return runWithScanner((await response.json()).artifacts);
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const name = process.argv[2];
  // A lookup that fails costs a compile, never the job.
  let run;
  try {
    run = await lookup(name);
    console.log(run === undefined ? `native scanner: no earlier run holds ${name}` : `native scanner: run ${run} holds ${name}`);
  } catch (error) {
    console.log(`native scanner: looking for ${name} failed, so it is not borrowed: ${error.message}`);
  }
  appendFileSync(process.env.GITHUB_OUTPUT, `run=${run ?? ''}\n`);
}
