import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { declaration, replayScripts } from './tla-plan-declaration.mjs';

function runSuite(suite, files, report, env) {
  const result = spawnSync('yarn', [
    replayScripts[suite], ...files, '--reporter=default', '--reporter=json', `--outputFile.json=${report}`,
  ], { env, stdio: 'inherit' });
  if (result.error) throw new Error(`${suite}: could not run the declared replays: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${suite}: replay runner exited with ${result.status ?? result.signal}`);
  const { testResults } = JSON.parse(readFileSync(report, 'utf8'));
  if (!Array.isArray(testResults)) throw new Error(`${suite}: Vitest did not report replay results`);
  const byFile = Map.groupBy(testResults, (test) => realpathSync(test.name));
  const missed = [...files].flatMap((file) => {
    const name = relative(process.cwd(), file);
    const reports = byFile.get(file);
    if (reports === undefined) return [`${name} (did not run)`];
    if (reports.some((test) => test.status !== 'passed' || !test.assertionResults?.length
      || test.assertionResults.some((assertion) => assertion.status !== 'passed'))) {
      return [`${name} (has missing or non-passing assertions)`];
    }
    return [];
  });
  if (missed.length > 0) throw new Error(`${suite}: incomplete replays: ${missed.join(', ')}`);
  console.log(`${suite}: passed ${files.size} declared replay ${files.size === 1 ? 'file' : 'files'}`);
}

function main() {
  const files = process.argv.slice(2);
  if (files.length === 0) throw new Error('Usage: node tools/tla-plan-replays.mjs <declaration.json>...');
  const suites = new Map();
  for (const { replays } of files.map(declaration)) {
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
    for (const [suite, files] of suites) runSuite(suite, files, join(directory, `${suite}.json`), env);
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
