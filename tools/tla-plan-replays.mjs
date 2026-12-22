import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { replayersOf, rounds, unread, wrongAnswers } from './tla-plan-answers.mjs';
import { declaration, replayScripts } from './tla-plan-declaration.mjs';
import { incompleteReplays, leftOut, replayResults } from './tla-plan-replay-verdict.mjs';

/** A replay starts commands of its own, and one that is starved times out. */
const atOnce = Math.min(4, availableParallelism());

function replayArguments(suite, files, report) {
  return [replayScripts[suite], ...files, '--reporter=json', `--outputFile.json=${report}`];
}

function reported(suite, report) {
  return replayResults(suite, JSON.parse(readFileSync(report, 'utf8'))).map((test) => ({ ...test, name: realpathSync(test.name) }));
}

function runSuite(suite, files, report, env) {
  const result = spawnSync('yarn', [...replayArguments(suite, files, report), '--reporter=default'], { env, stdio: 'inherit' });
  if (result.error) throw new Error(`${suite}: could not run the declared replays: ${result.error.message}`);
  if (result.status !== 0) throw new Error(`${suite}: replay runner exited with ${result.status ?? result.signal}`);
  const reports = reported(suite, report);
  const missed = incompleteReplays(process.cwd(), files, reports);
  if (missed.length > 0) throw new Error(`${suite}: incomplete replays: ${missed.join(', ')}`);
  console.log(`${suite}: passed ${files.size} declared replay ${files.size === 1 ? 'file' : 'files'}`);
  return reports;
}

/**
 * Runs one replay file with wrong answers in its cases. A red run is what is hoped for, so
 * only a run without a report fails.
 */
async function runSwapped(suite, file, report, env) {
  let output = '';
  const child = spawn('yarn', replayArguments(suite, [file], report), { env });
  child.stdout.on('data', (chunk) => { output += chunk; });
  child.stderr.on('data', (chunk) => { output += chunk; });
  await once(child, 'close');
  if (!existsSync(report)) throw new Error(`${suite}: could not replay the wrong answers in ${file}: ${output}`);
  return reported(suite, report);
}

/** What the replays let pass when one answer of a case is a wrong policy's. */
async function uncompared(plans, policies, reports, directory, env) {
  const swaps = plans.flatMap((plan) => {
    const replays = plan.replays.map((replay) => realpathSync(replay.file));
    return plan.checks.flatMap(({ cases }) => cases === undefined ? [] : wrongAnswers({
      path: plan.path,
      cases: JSON.parse(readFileSync(cases.file, 'utf8')),
      answers: cases.answers,
      policies: policies.filter(({ path }) => path === plan.path),
    })).map((swap) => ({ ...swap, replays }));
  });
  const suiteOf = new Map(plans.flatMap(({ replays }) => replays.map((replay) => [realpathSync(replay.file), replay.suite])));
  const packed = rounds(swaps, reports);
  // Only the files that run a replaced case, the slowest first, so none is left to run alone at the end.
  const runs = packed.flatMap((round, index) => {
    const answers = join(directory, `answers-${index}.json`);
    writeFileSync(answers, JSON.stringify(round));
    return reports.filter((report) => round.some((swap) => replayersOf(swap.case, swap.replays, [report]).length > 0))
      .map(({ name, assertionResults }) => ({ index, answers, name, ms: assertionResults.reduce((sum, { duration }) => sum + (duration ?? 0), 0) }));
  }).sort((one, other) => other.ms - one.ms);
  const total = runs.length;
  const swapped = packed.map(() => []);
  await Promise.all(Array.from({ length: Math.min(atOnce, total) }, async () => {
    for (let run = runs.shift(); run !== undefined; run = runs.shift()) {
      const report = join(directory, `swapped-${runs.length}.json`);
      swapped[run.index].push(...await runSwapped(suiteOf.get(run.name), run.name, report, { ...env, TLA_PLAN_WRONG_ANSWERS: run.answers }));
    }
  }));
  const missed = packed.flatMap((round, index) => unread(round, swapped[index]));
  console.log(`replaced ${swaps.length} answers in ${total} runs of a replay file: ${swaps.length - missed.length} were noticed`);
  return missed;
}

/** The plan as its verdict reads it: the real paths of its replays, and the cases it exports. */
function exportedBy({ path, checks, replays }) {
  return {
    path,
    replays: replays.map((replay) => realpathSync(replay.file)),
    exported: checks.flatMap(({ cases }) => cases === undefined ? [] : [{ file: cases.file, cases: JSON.parse(readFileSync(cases.file, 'utf8')) }]),
  };
}

async function main() {
  const { values, positionals: files } = parseArgs({ options: { 'wrong-cases': { type: 'string' } }, allowPositionals: true });
  if (files.length === 0 || !values['wrong-cases']) {
    throw new Error('Usage: node tools/tla-plan-replays.mjs --wrong-cases <file tla-plan.mjs wrote> <declaration.json>...');
  }
  const policies = JSON.parse(readFileSync(values['wrong-cases'], 'utf8'));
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
    const missed = plans.flatMap((plan) => leftOut(exportedBy(plan), reports));
    if (missed.length > 0) throw new Error(missed.join('\n'));
    const passed = await uncompared(plans, policies, reports, directory, env);
    if (passed.length > 0) throw new Error(passed.join('\n'));
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

try {
  await main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
