#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { digestString } from '@variance-authority/core/format';
import { codeUnitOrder } from '@variance-authority/core/segment';

const testPath = 'packages/cli/src/commands/select-tested-contract.test.ts';
const casesPath = 'packages/cli/src/commands/__fixtures__/select-tested-contract.cases.json';
const planPrefix = 'QUEUE_PLAN ';
const faults = {
  'trust-matching-tree': 'NoUnearnedReuse',
  'endpoint-only': 'NoUnearnedReuse',
  'trust-recorded-inventory': 'NoLostCollectedFile',
};

function inlineSpec() {
  const test = readFileSync(testPath, 'utf8');
  const spec = /^const queueReuseSpec = String\.raw`([\s\S]*?)^`;/m.exec(test)?.[1];
  if (!spec || spec.includes('${')) throw new Error(`${testPath}: expected an inline TLA+ spec without interpolation`);
  return spec.replaceAll('\r\n', '\n');
}

function checkPolicy(dir, java, jar, policy, refutation) {
  const config = `${policy}.cfg`;
  writeFileSync(join(dir, config), [
    `CONSTANT Policy = "${policy}"`,
    'INIT Init',
    'NEXT Plan',
    'CHECK_DEADLOCK FALSE',
    'INVARIANTS NoUnearnedReuse NoLostOrdinarySkips NoLostCollectedFile Export',
    '',
  ].join('\n'));
  const run = spawnSync(java, [
    '-XX:+UseParallelGC', '-Xmx512m', '-cp', jar, 'tlc2.TLC',
    '-workers', '1', '-noGenerateSpecTE', '-config', config, 'QueueReuse.tla',
  ], { cwd: dir, encoding: 'utf8', timeout: 30_000 });
  if (run.error) throw new Error(`${policy}: could not run TLC: ${run.error.message}`);
  const fail = (message) => new Error(`${policy}: ${message}\n${run.stdout}${run.stderr}`);
  if (refutation) {
    if (run.status !== 12 || !run.stdout.includes(`Invariant ${refutation} is violated`)) {
      throw fail(`expected TLC to refute ${refutation}`);
    }
    console.log(`${policy}: TLC refuted ${refutation}`);
    return;
  }
  if (run.status !== 0) throw fail(`TLC exited with ${run.status ?? run.signal}`);
  const rows = run.stdout.split(/\r?\n/)
    .filter((line) => line.startsWith(`"${planPrefix}`))
    .map((line) => JSON.parse(JSON.parse(line).slice(planPrefix.length)));
  const exhausted = /\b(\d+) distinct states found, 0 states left on queue\b/.exec(run.stdout);
  if (!exhausted || Number(exhausted[1]) !== rows.length + 1) {
    throw fail('TLC did not export every reachable plan state');
  }
  return rows;
}

function sortedSet(value, field) {
  if (!Array.isArray(value) || value.some((file) => typeof file !== 'string')
      || new Set(value).size !== value.length) {
    throw new Error(`Invalid file set in ${field}`);
  }
  return [...value].sort(codeUnitOrder);
}

function normalizedCases(rows) {
  const scenarios = new Map();
  const files = new Set();
  const cases = rows.map((row) => {
    const { phase, scenario, wholeTreeProof, shardFiles } = row;
    if (phase !== 'planned' || typeof scenario !== 'string' || typeof wholeTreeProof !== 'boolean' || !Number.isSafeInteger(shardFiles) || shardFiles < 0) {
      throw new Error('Invalid state exported by the contract');
    }
    const ordinary = sortedSet(row.ordinary, 'ordinary');
    const skip = sortedSet(row.skip, 'skip');
    const key = JSON.stringify(ordinary);
    const variants = scenarios.get(scenario) ?? new Set();
    if (variants.has(key)) throw new Error(`Duplicate plan for ${scenario} with ordinary set ${key}`);
    variants.add(key);
    scenarios.set(scenario, variants);
    for (const file of ordinary) files.add(file);
    return { scenario, ordinary, skip, wholeTreeProof, shardFiles };
  });
  if (scenarios.size === 0 || [...scenarios.values()].some((sets) => sets.size !== 2 ** files.size)
      || cases.some(({ skip }) => skip.some((file) => !files.has(file)))) {
    throw new Error('Expected every ordinary skip set for each queue scenario');
  }
  return cases.sort((left, right) =>
    codeUnitOrder(left.scenario, right.scenario)
    || codeUnitOrder(JSON.stringify(left.ordinary), JSON.stringify(right.ordinary)));
}

function main() {
  const [java, jar, mode, ...extra] = process.argv.slice(2);
  if (!java || !jar || extra.length || (mode !== undefined && mode !== '--write')) {
    throw new Error('Usage: node tools/queue-test-plan.mjs <java> <tla2tools.jar> [--write]');
  }
  const model = inlineSpec();
  const dir = mkdtempSync(join(tmpdir(), 'variance-queue-test-plan-'));
  let cases;
  try {
    writeFileSync(join(dir, 'QueueReuse.tla'), model);
    const javaCommand = /[/\\]/.test(java) ? resolve(java) : java;
    const jarPath = resolve(jar);
    cases = normalizedCases(checkPolicy(dir, javaCommand, jarPath, 'contract', false));
    for (const [fault, invariant] of Object.entries(faults)) {
      checkPolicy(dir, javaCommand, jarPath, fault, invariant);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
  const artifact = {
    specBytes: Buffer.byteLength(model),
    specDigest: digestString(model),
    cases,
  };
  const expected = Buffer.from(JSON.stringify(artifact, null, 2) + '\n');
  if (mode === '--write') {
    writeFileSync(casesPath, expected);
    console.log(`Wrote ${cases.length} queue contract plans to ${casesPath}`);
    return;
  }
  if (!readFileSync(casesPath).equals(expected)) {
    throw new Error(`${casesPath} differs from the checked plans. Regenerate with --write.`);
  }
  console.log(`Verified ${cases.length} queue contract plans`);
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
