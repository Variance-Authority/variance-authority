import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, relative, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { sha256HexBytes } from '../packages/core/src/format/sha256.ts';
import { declaration, planPath } from './tla-plan-declaration.mjs';

const prefix = 'VARIANCE_TEST_PLAN ';
function verifiedJar(file) {
  const lock = JSON.parse(readFileSync(planPath('tools/tla-toolchain.json'), 'utf8'));
  if (!lock || typeof lock.url !== 'string' || !/^https:\/\/\S+$/.test(lock.url) || !/^[0-9a-f]{64}$/.test(lock.sha256 ?? '')) {
    throw new Error('tools/tla-toolchain.json must declare an HTTPS URL and SHA-256 digest');
  }
  const jar = resolve(file);
  // GitHub release assets declare full-width SHA-256 checksums.
  const actual = sha256HexBytes(readFileSync(jar));
  if (actual !== lock.sha256) throw new Error(`${jar}: SHA-256 differs from tools/tla-toolchain.json`);
  return jar;
}

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort(codeUnitOrder).map((key) => [key, canonical(value[key])]));
  }
  return value;
}

function casesFrom(output, label, expected) {
  const rows = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line.startsWith(`"${prefix}`)) continue;
    const row = canonical(JSON.parse(JSON.parse(line).slice(prefix.length)));
    rows.push({ row, key: JSON.stringify(row) });
  }
  const distinct = new Set(rows.map(({ key }) => key)).size;
  if (expected < 1 || rows.length !== expected || distinct !== expected) {
    throw new Error(`${label}: expected ${expected} distinct emitted cases, got ${distinct} distinct cases in ${rows.length} rows`);
  }
  const cases = rows.sort((left, right) => codeUnitOrder(left.key, right.key)).map(({ row }) => row);
  return Buffer.from(`${JSON.stringify(cases, null, 2)}\n`);
}

function runCheck(java, jar, directory, plan, check, index) {
  const label = `${plan.path}/${check.name}`;
  const config = join(directory, `${index}.cfg`);
  writeFileSync(config, `${[...plan.config, ...check.config].join('\n')}\n`);
  const run = spawnSync(java, [
    '-XX:+UseParallelGC', '-Xmx512m', '-cp', jar, 'tlc2.TLC', '-workers', '1',
    '-noGenerateSpecTE', '-metadir', join(directory, `states-${index}`), '-config', config, basename(plan.model),
  ], {
    cwd: dirname(plan.model),
    encoding: 'utf8',
    // Fail the check if a model stops converging instead of tying up the rules job.
    timeout: 30_000,
  });
  if (run.error) throw new Error(`${label}: could not run TLC: ${run.error.message}`);
  const fail = (why) => new Error(`${label}: ${why}\n${run.stdout}${run.stderr}`);
  if (check.violates !== undefined) {
    const expected = `Error: Invariant ${check.violates} is violated.`;
    if (run.status !== 12 || !run.stdout.split(/\r?\n/).includes(expected)) throw fail(`expected TLC to refute ${check.violates}`);
    console.log(`${label}: TLC refuted ${check.violates}`);
    return;
  }
  if (run.status !== 0) throw fail(`TLC exited with ${run.status ?? run.signal}`);
  const states = /\b([\d,]+) distinct states found, 0 states left on queue\b/.exec(run.stdout)?.[1];
  if (!states || !run.stdout.includes('Model checking completed. No error has been found.')) throw fail('TLC did not complete exploration');
  if (Number(states.replaceAll(',', '')) === 0) throw fail('TLC found no reachable states');
  console.log(`${label}: TLC explored ${states} distinct states`);
  if (check.cases !== undefined) {
    const expected = check.cases.count ?? Number(states.replaceAll(',', '')) - check.cases.statesWithoutCases;
    return casesFrom(run.stdout, label, expected);
  }
}

function verify(java, jar, plan, snapshots) {
  const directory = mkdtempSync(join(tmpdir(), 'variance-tla-plan-'));
  try {
    for (const [index, check] of plan.checks.entries()) {
      const artifact = runCheck(java, jar, directory, plan, check, index);
      if (artifact === undefined) continue;
      const file = planPath(check.cases.file);
      if (snapshots.has(file)) throw new Error(`${check.cases.file}: only one check can declare these cases`);
      snapshots.set(file, artifact);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

export function explore(script, args) {
  const { values, positionals } = parseArgs({
    args,
    options: { java: { type: 'string' }, jar: { type: 'string' } },
    allowPositionals: true,
  });
  if (!values.java || !values.jar || positionals.length === 0) {
    throw new Error(`Usage: node tools/${script} --java <command> --jar <path> <declaration.json>...`);
  }
  const jar = verifiedJar(values.jar);
  const java = /[/\\]/.test(values.java) ? resolve(values.java) : values.java;
  const plans = positionals.map(declaration);
  const snapshots = new Map();
  for (const plan of plans) verify(java, jar, plan, snapshots);
  const inputs = new Set([planPath('tools/tla-toolchain.json'), ...plans.map((plan) => planPath(plan.path))]);
  for (const file of snapshots.keys()) {
    if (inputs.has(file)) throw new Error(`${relative(process.cwd(), file)}: a fixture cannot replace a proof input`);
  }
  return snapshots;
}
