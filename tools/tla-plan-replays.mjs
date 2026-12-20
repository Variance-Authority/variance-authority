import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { declaration, replayScripts } from './tla-plan-declaration.mjs';
import { incompleteReplays, replayResults } from './tla-plan-replay-verdict.mjs';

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
