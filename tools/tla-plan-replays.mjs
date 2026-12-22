import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { declaration, replayScripts } from './tla-plan-declaration.mjs';
import { incompleteReplays, leftOut, replayResults } from './tla-plan-replay-verdict.mjs';

function runSuite(suite, files, report, env) {
  const result = spawnSync('yarn', [
    replayScripts[suite], ...files, '--reporter=default', '--reporter=json', `--outputFile.json=${report}`,
  ], { env, stdio: 'inherit' });
  if (result.error) throw new Error(`${suite}: could not run the declared replays: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${suite}: replay runner exited with ${result.status ?? result.signal}`);
  const testResults = replayResults(suite, JSON.parse(readFileSync(report, 'utf8')));
  const reports = testResults.map((test) => ({ ...test, name: realpathSync(test.name) }));
  const missed = incompleteReplays(process.cwd(), files, reports);
  if (missed.length > 0) throw new Error(`${suite}: incomplete replays: ${missed.join(', ')}`);
  console.log(`${suite}: passed ${files.size} declared replay ${files.size === 1 ? 'file' : 'files'}`);
  return reports;
}

/** Each case file of the plan with the cases none of the plan's own replays ran. */
function leftOutOf({ path, checks, replays }, reports) {
  const files = new Set(replays.map((replay) => realpathSync(replay.file)));
  const own = reports.filter((test) => files.has(test.name));
  return checks.flatMap(({ cases }) => {
    if (cases === undefined) return [];
    const missed = leftOut(JSON.parse(readFileSync(cases.file, 'utf8')), own);
    if (missed.length === 0) return [];
    return [[`${path}: no replay ran ${missed.length} of the cases in ${cases.file}:`, ...missed.map((row) => `  ${JSON.stringify(row)}`)].join('\n')];
  });
}

function main() {
  const files = process.argv.slice(2);
  if (files.length === 0) throw new Error('Usage: node tools/tla-plan-replays.mjs <declaration.json>...');
  const plans = files.map(declaration);
  const suites = new Map();
  for (const { replays } of plans) {
    for (const replay of replays) {
      const suite = suites.get(replay.suite) ?? new Set();
      suite.add(realpathSync(replay.file));
      suites.set(replay.suite, suite);
    }
  }
  // The selector is the subject of these tests and cannot decide whether to run them.
  const { VARIANCE_AUTHORITY_SINCE: _since, ...env } = process.env;
  const directory = mkdtempSync(join(tmpdir(), 'variance-tla-replays-'));
  try {
    const reports = [...suites].flatMap(([suite, files]) => runSuite(suite, files, join(directory, `${suite}.json`), env));
    const missed = plans.flatMap((plan) => leftOutOf(plan, reports));
    if (missed.length > 0) throw new Error(missed.join('\n'));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
