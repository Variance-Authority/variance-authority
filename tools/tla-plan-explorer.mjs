/// <depends path="./tla2tools.jar" />
/// <depends path="./tla-test-plans/evidence/EvidenceClaims.tla" />
import { execFile } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { canonicalize } from '@variance-authority/core/format';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { INTEGRATION_CORES } from './slices.mjs';
import { contractLaws, declaration, planPath } from './tla-plan-declaration.mjs';

const prefix = 'VARIANCE_TEST_PLAN ';
const contract = 'EvidenceClaims.tla';

/**
 * TLC, kept in this repository: the TLA+ project replaces the file its release serves, and a
 * committed case is only as stable as the build that printed it. The jar is that project's own
 * build, unmodified: its manifest names the commit, and it carries its licence files.
 */
const tlcJar = planPath('tools/tla2tools.jar');

const filled = (value) => typeof value === 'object' && value !== null && !Array.isArray(value) && Object.keys(value).length > 0;

/**
 * The cases TLC printed. The model says what each one asks and what it answers, so a field it
 * adds is either named an answer, and compared by the replay, or refused here.
 */
export function casesFrom(output, label, expected) {
  const rows = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line.startsWith(`"${prefix}`)) continue;
    const { question, answers, ...loose } = JSON.parse(JSON.parse(line).slice(prefix.length));
    if (!filled(question) || !filled(answers) || Object.keys(loose).length > 0) {
      throw new Error(`${label}: a case is [question |-> [...], answers |-> [...]] and nothing else, got ${line}`);
    }
    // In this order, so the cases are sorted by what they ask.
    rows.push(canonicalize([question, answers]));
  }
  const distinct = new Set(rows).size;
  if (expected < 1 || rows.length !== expected || distinct !== expected) {
    throw new Error(`${label}: expected ${expected} distinct emitted cases, got ${distinct} distinct cases in ${rows.length} rows`);
  }
  const cases = rows.sort(codeUnitOrder).map((row) => JSON.parse(row)).map(([question, answers]) => ({ question, answers }));
  return Buffer.from(`${JSON.stringify(cases, null, 2)}\n`);
}

/** The modules TLC read out of `directory`. The ones it carries itself are in its jar, and the contract is a copy. */
export function modulesRead(output, directory) {
  return output.split(/\r?\n/).flatMap((line) => /^Parsing file (.+\.tla)$/.exec(line)?.[1] ?? [])
    .filter((file) => file.startsWith(`${directory}${sep}`));
}

/**
 * The module TLC runs: the plan's model, held to the evidence contract.
 *
 * The model names its own `readings`, `claims`, `requested`, `gaps`, `pending`
 * and `published`. The mapping is written here and not in the model, so TLC
 * refuses a model that leaves one out, and no model can check a weaker contract.
 */
function heldToContract(model) {
  return [
    '---- MODULE Held ----',
    `EXTENDS ${basename(model, '.tla')}`,
    'Contract == INSTANCE EvidenceClaims',
    ...contractLaws.map((law) => `${law} == Contract!${law}`),
    'Refines == Contract!Spec',
    '====',
    '',
  ].join('\n');
}

/** One TLC process, to its exit: an exit code other than 0 is an answer, and a process that did not run is not. */
function tlc(java, args, directory) {
  return new Promise((done) => {
    // Fail the check if a model stops converging instead of tying up its shard.
    execFile(java, args, { cwd: directory, encoding: 'utf8', timeout: 30_000, maxBuffer: 16 * 1024 * 1024 }, (error, stdout, stderr) => {
      done({ error: typeof error?.code === 'string' ? error : undefined, status: error === null ? 0 : error.code ?? error.signal, stdout, stderr });
    });
  });
}

async function runCheck(java, directory, plan, check, index) {
  const label = `${plan.path}/${check.name}`;
  const config = join(directory, `${index}.cfg`);
  const refines = check.violates === undefined ? ['PROPERTY Refines'] : [];
  writeFileSync(config, `${[...plan.config, ...check.config, ...refines].join('\n')}\n`);
  // A check lives for less than a second. With the optimising compiler and the parallel collector,
  // the same checks take 72 s of processor time instead of 43 s.
  const run = await tlc(java, [
    '-XX:+UseSerialGC', '-XX:TieredStopAtLevel=1', '-Xmx512m', `-DTLA-Library=${dirname(plan.model)}`, '-cp', tlcJar, 'tlc2.TLC', '-workers', '1',
    '-noGenerateSpecTE', '-metadir', join(directory, `states-${index}`), '-config', config, 'Held.tla',
  ], directory);
  if (run.error) throw new Error(`${label}: could not run TLC: ${run.error.message}`);
  const modules = modulesRead(run.stdout, dirname(plan.model));
  const fail = (why) => new Error(`${label}: ${why}\n${run.stdout}${run.stderr}`);
  // Said in TLC's own words, so a build that says it differently fails here and not by reporting no model.
  if ([0, 12].includes(run.status) && !modules.includes(plan.model)) throw fail(`TLC does not say it read ${plan.model}`);
  if (check.violates !== undefined) {
    const expected = `Error: Invariant ${check.violates} is violated.`;
    if (run.status !== 12 || !run.stdout.split(/\r?\n/).includes(expected)) throw fail(`expected TLC to refute ${check.violates}`);
    console.log(`${label}: TLC refuted ${check.violates}`);
    return { modules };
  }
  if (run.status !== 0) throw fail(`TLC exited with ${run.status}`);
  const states = /\b([\d,]+) distinct states found, 0 states left on queue\b/.exec(run.stdout)?.[1];
  if (!states || !run.stdout.includes('Model checking completed. No error has been found.')) throw fail('TLC did not complete exploration');
  if (Number(states.replaceAll(',', '')) === 0) throw fail('TLC found no reachable states');
  console.log(`${label}: TLC explored ${states} distinct states, all of them refining EvidenceClaims`);
  if (check.cases === undefined) return { modules };
  const expected = check.cases.count ?? Number(states.replaceAll(',', '')) - check.cases.statesWithoutCases;
  return { modules, cases: casesFrom(run.stdout, label, expected) };
}

/** Where a plan's checks run: the module TLC is given and the contract it is held to. */
function workspace(plan, root, index) {
  const directory = join(root, String(index));
  mkdirSync(directory);
  // Beside `Held.tla`, where TLC looks first: a model's own folder cannot bring a contract in its place.
  copyFileSync(resolve('tools/tla-test-plans/evidence', contract), join(directory, contract));
  writeFileSync(join(directory, 'Held.tla'), heldToContract(plan.model));
  return directory;
}

/** Every check of every plan, a process each and `atOnce` of them at a time: the cases they wrote, and the modules they read. */
export async function explore(java, plans, atOnce) {
  const root = mkdtempSync(join(tmpdir(), 'variance-tla-plan-'));
  const runs = new Map();
  try {
    const checks = plans.flatMap((plan, at) => {
      const directory = workspace(plan, root, at);
      return plan.checks.map((check, index) => ({ plan, check, index, directory }));
    });
    const waiting = checks.values();
    const settled = await Promise.allSettled(Array.from({ length: atOnce }, async () => {
      for (const one of waiting) runs.set(one.check, await runCheck(java, one.directory, one.plan, one.check, one.index));
    }));
    const failed = settled.filter(({ status }) => status === 'rejected');
    if (failed.length > 0) throw new Error(failed.map(({ reason }) => reason.message).join('\n'));
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  const snapshots = new Map();
  for (const check of plans.flatMap((plan) => plan.checks)) {
    const { cases } = runs.get(check);
    if (cases === undefined) continue;
    const file = planPath(check.cases.file);
    if (snapshots.has(file)) throw new Error(`${check.cases.file}: only one check can declare these cases`);
    snapshots.set(file, cases);
  }
  const inputs = new Set([tlcJar, ...plans.map((plan) => planPath(plan.path))]);
  for (const file of snapshots.keys()) {
    if (inputs.has(file)) throw new Error(`${relative(process.cwd(), file)}: a fixture cannot replace a proof input`);
  }
  return { snapshots, modules: [...runs.values()].flatMap((run) => run.modules) };
}

/**
 * Explores the plan beside a test file: `shard-fold.json` for `shard-fold.integration.test.ts`.
 *
 * Answers where the two have come apart. `stale` holds the case files that are not what the model
 * wrote, which `tla-plan-regenerate.mjs` writes again. `undeclared` holds the models TLC read that
 * the plan does not list under `instances`; `tla-plan-reach.check.ts` holds the test to that list.
 */
export async function explored(url) {
  const plan = declaration(relative(process.cwd(), fileURLToPath(url).replace(/\.integration\.test\.ts$/, '.json')));
  // Other test files run beside this one, so it takes the cores of one worker.
  const { snapshots, modules } = await explore('java', [plan], Math.min(INTEGRATION_CORES, availableParallelism()));
  const shown = (files) => [...new Set(files)].map((file) => relative(process.cwd(), file)).sort(codeUnitOrder);
  return {
    stale: shown([...snapshots].filter(([cases, written]) => !readFileSync(cases).equals(written)).map(([cases]) => cases)),
    undeclared: shown(modules.filter((file) => file !== plan.model && !plan.instances.includes(file))),
  };
}
