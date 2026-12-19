import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve, sep } from 'node:path';
import { parseArgs } from 'node:util';
import { codeUnitOrder } from '@variance-authority/core/segment';
import { parseSync } from 'oxc-parser';

const prefix = 'VARIANCE_TEST_PLAN ';
const tlaName = /^[A-Za-z_][A-Za-z0-9_]*$/;
const scriptName = /^[A-Za-z_$][A-Za-z0-9_$]*$/;

function planPath(file) {
  if (typeof file !== 'string' || isAbsolute(file)) throw new Error(`Expected a repository-relative path: ${file}`);
  const path = resolve(file);
  const fromRoot = relative(process.cwd(), path);
  if (!fromRoot || fromRoot === '..' || fromRoot.startsWith(`..${sep}`) || isAbsolute(fromRoot)) {
    throw new Error(`Path leaves the repository: ${file}`);
  }
  return path;
}

function configLines(lines) {
  return Array.isArray(lines) && lines.every((line) => typeof line === 'string' && !/[\r\n]/.test(line));
}

function declaration(file) {
  const plan = JSON.parse(readFileSync(planPath(file), 'utf8'));
  if (!plan || typeof plan.binding !== 'string' || !scriptName.test(plan.binding)
    || typeof plan.module !== 'string' || !tlaName.test(plan.module) || !configLines(plan.config) || !Array.isArray(plan.checks)) {
    throw new Error(`${file}: expected source, binding, module, config lines, and checks`);
  }
  const names = new Set();
  for (const check of plan.checks) {
    if (!check || typeof check.name !== 'string' || !check.name.trim() || names.has(check.name) || !configLines(check.config)) {
      throw new Error(`${file}: every check needs a unique name and config lines`);
    }
    names.add(check.name);
    if (check.violates !== undefined && (typeof check.violates !== 'string' || !tlaName.test(check.violates) || check.cases !== undefined)) {
      throw new Error(`${file}/${check.name}: a refutation needs an invariant name and cannot produce cases`);
    }
    if (check.cases !== undefined) planPath(check.cases);
  }
  if (!plan.checks.some((check) => check.violates === undefined)) {
    throw new Error(`${file}: expected at least one full exploration`);
  }
  return { ...plan, path: file, source: planPath(plan.source) };
}

function modelOf(plan) {
  // Read the actual declaration without evaluating the test module.
  const source = readFileSync(plan.source, 'utf8').replaceAll('\r\n', '\n');
  const parsed = parseSync(plan.source, source);
  if (parsed.errors.length > 0) throw new Error(`${plan.source}: ${parsed.errors[0].message}`);
  const declarations = parsed.program.body.flatMap((statement) => {
    const node = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
    return node?.type === 'VariableDeclaration' && node.kind === 'const' ? node.declarations : [];
  });
  const matches = declarations.filter(({ id }) => id.type === 'Identifier' && id.name === plan.binding);
  const model = matches[0]?.init;
  const tag = model?.tag;
  if (matches.length !== 1 || model?.type !== 'TaggedTemplateExpression'
    || tag?.type !== 'MemberExpression' || tag.computed
    || tag.object.type !== 'Identifier' || tag.object.name !== 'String'
    || tag.property.type !== 'Identifier' || tag.property.name !== 'raw'
    || model.quasi.expressions.length !== 0 || !model.quasi.quasis[0].value.raw.trim()) {
    throw new Error(`${plan.path}: expected one top-level String.raw literal named ${plan.binding} without interpolation`);
  }
  return model.quasi.quasis[0].value.raw;
}

function verifiedJar(file) {
  const lock = JSON.parse(readFileSync(planPath('tools/tla-toolchain.json'), 'utf8'));
  if (!lock || typeof lock.url !== 'string' || !/^https:\/\/\S+$/.test(lock.url) || !/^[0-9a-f]{64}$/.test(lock.sha256 ?? '')) {
    throw new Error('tools/tla-toolchain.json must declare an HTTPS URL and SHA-256 digest');
  }
  const jar = resolve(file);
  const actual = createHash('sha256').update(readFileSync(jar)).digest('hex');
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

function casesFrom(output, label) {
  const rows = [];
  for (const line of output.split(/\r?\n/)) {
    if (!line.startsWith(`"${prefix}`)) continue;
    const row = canonical(JSON.parse(JSON.parse(line).slice(prefix.length)));
    rows.push({ row, key: JSON.stringify(row) });
  }
  if (rows.length === 0) throw new Error(`${label}: TLC emitted no ${prefix.trim()} cases`);
  const cases = rows.sort((left, right) => codeUnitOrder(left.key, right.key)).map(({ row }) => row);
  return Buffer.from(`${JSON.stringify(cases, null, 2)}\n`);
}

function runCheck(java, jar, directory, plan, check, index) {
  const label = `${plan.path}/${check.name}`;
  const config = `${index}.cfg`;
  writeFileSync(join(directory, config), `${[...plan.config, ...check.config].join('\n')}\n`);
  const run = spawnSync(java, [
    '-XX:+UseParallelGC', '-Xmx512m', '-cp', jar, 'tlc2.TLC', '-workers', '1',
    '-noGenerateSpecTE', '-metadir', join(directory, `states-${index}`), '-config', config, `${plan.module}.tla`,
  ], { cwd: directory, encoding: 'utf8', timeout: 30_000 });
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
  if (check.cases !== undefined) return casesFrom(run.stdout, label);
}

function verify(java, jar, plan, snapshots) {
  const model = modelOf(plan);
  const directory = mkdtempSync(join(tmpdir(), 'variance-tla-plan-'));
  try {
    writeFileSync(join(directory, `${plan.module}.tla`), model);
    for (const [index, check] of plan.checks.entries()) {
      const artifact = runCheck(java, jar, directory, plan, check, index);
      if (artifact === undefined) continue;
      const file = planPath(check.cases);
      if (snapshots.has(file)) throw new Error(`${check.cases}: only one check can declare these cases`);
      snapshots.set(file, artifact);
    }
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

function main() {
  const { values, positionals } = parseArgs({
    options: { java: { type: 'string' }, jar: { type: 'string' }, write: { type: 'boolean' } },
    allowPositionals: true,
  });
  if (!values.java || !values.jar || positionals.length === 0) {
    throw new Error('Usage: node tools/tla-plan.mjs --java <command> --jar <path> [--write] <declaration.json>...');
  }
  const jar = verifiedJar(values.jar);
  const java = /[/\\]/.test(values.java) ? resolve(values.java) : values.java;
  const plans = positionals.map(declaration);
  const snapshots = new Map();
  for (const plan of plans) verify(java, jar, plan, snapshots);
  for (const [file, expected] of snapshots) {
    const name = relative(process.cwd(), file);
    if (values.write) {
      writeFileSync(file, expected);
      console.log(`Wrote ${name}`);
    } else {
      if (!readFileSync(file).equals(expected)) throw new Error(`${name}: cases differ from TLC output; regenerate with --write`);
      console.log(`Verified ${name}`);
    }
  }
}

try {
  main();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
