/// <depends path="../../../packages/cli/src/bin.ts" />
/// <depends path="../../../packages/tribunal/src/node/bin.ts" />
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
export const PACKAGE_ROOT = join(HERE, '..');
export const ARTIFACT_ROOT = join(PACKAGE_ROOT, 'artifacts');
/** Where `variance.config.json` has the run write: ignored, and cleared before each run. */
export const RUN_ROOT = join(PACKAGE_ROOT, '.variance');

const PACKAGES = join(PACKAGE_ROOT, '..', '..', 'packages');
const CLI = join(PACKAGES, 'cli', 'dist', 'bin.js');
const TOKEN = 'mobile-case-ingest';
/** The run's id in the Tribunal. */
export const BUILD = 'smaller-buttons-1';

/** One `variance` command, run in this directory as a project runs it. */
function variance(argv, variant, codes = [0]) {
  const run = spawnSync(process.execPath, [CLI, ...argv], {
    cwd: PACKAGE_ROOT,
    encoding: 'utf8',
    env: { ...process.env, MOBILE_CASE_VARIANT: variant, VARIANCE_TRIBUNAL_INGEST_TOKEN: TOKEN },
  });
  if (!codes.includes(run.status ?? -1)) {
    throw new Error(`variance ${argv.join(' ')} exited ${run.status}\n${run.stdout}${run.stderr}`);
  }
  return run.stdout;
}

const report = async () => JSON.parse(await readFile(join(RUN_ROOT, 'run.json'), 'utf8'));

/**
 * Run the case through the CLI: record and accept a baseline per device, run
 * the unchanged page again, then run the page that lost its touch rule.
 */
export async function runMobileCase() {
  await rm(RUN_ROOT, { recursive: true, force: true });
  variance(['run'], 'before', [0, 1]);
  variance(['accept', '--all'], 'before');
  variance(['run'], 'before');
  const again = await report();
  // 1: the run found changes that need review, which is the case.
  const text = variance(['run'], 'after', [1]);
  return { again, changed: await report(), text };
}

/**
 * Push the last run to a Tribunal started for this case, hand its address to
 * `review`, and stop it. The port is the one `variance.config.json` names.
 */
export async function reviewed(review) {
  const kept = await mkdtemp(join(tmpdir(), 'mobile-case-'));
  const tribunal = spawn(process.execPath, [join(PACKAGES, 'tribunal', 'dist', 'node', 'bin.js')], {
    env: {
      ...process.env,
      VARIANCE_TRIBUNAL_PORT: '7793',
      VARIANCE_TRIBUNAL_PROJECT: 'mobile-case',
      VARIANCE_TRIBUNAL_INGEST_TOKEN: TOKEN,
      VARIANCE_TRIBUNAL_REVIEWER: 'reviewer',
      VARIANCE_TRIBUNAL_DB: join(kept, 'tribunal.db'),
      VARIANCE_TRIBUNAL_STORAGE: join(kept, 'objects'),
    },
  });
  const ended = once(tribunal, 'exit');
  try {
    let refused = '';
    tribunal.stderr.on('data', (chunk) => (refused += chunk));
    await Promise.race([
      once(tribunal.stdout, 'data'),
      ended.then(() => Promise.reject(new Error(`the Tribunal did not start\n${refused}`))),
    ]);
    variance(['push', '--run', BUILD, '--commit', 'a'.repeat(40), '--branch', 'smaller-buttons'], 'after');
    return await review('http://127.0.0.1:7793');
  } finally {
    tribunal.kill();
    await ended;
    await rm(kept, { recursive: true, force: true });
  }
}
