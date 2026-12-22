import { readFileSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { parseSync } from 'oxc-parser';
import picomatch from 'picomatch';
import { PLACES } from './slices.mjs';

const kind = /\.tla(?:\.integration)?\.test\.ts$/;
const collected = picomatch(PLACES);
const tlaName = /^[A-Za-z_][A-Za-z0-9_]*$/;

export function planPath(file) {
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

/** The two laws of the evidence contract that a wrong policy can break in one state. */
export const contractLaws = ['Grounded', 'Accounted'];

/**
 * Holds the plan to its other edge: a replay runs the cases the model wrote. Every case
 * file is imported by a replay, and every replay imports one and hands it whole to the
 * harness. Its tests are the harness's alone, so the harness makes every comparison.
 */
function witnessed(file, checks, replays) {
  const cases = checks.flatMap((check) => check.cases === undefined ? [] : [check.cases.file]);
  if (cases.length === 0) throw new Error(`${file}: no check writes cases, so the replays run nothing the model said`);
  const named = new Set();
  for (const replay of replays) {
    const { program } = parseSync(replay, readFileSync(replay, 'utf8'));
    const name = relative(process.cwd(), replay);
    const imports = program.body.filter((statement) => statement.type === 'ImportDeclaration');
    const fromHarness = ({ source }) => resolve(dirname(replay), source.value) === planPath('tools/tla-replay.js');
    // An import of all of vitest names nothing, and holds `it` and `test` too.
    const ownTests = imports.some(({ source, specifiers }) => source.value === 'vitest'
      && specifiers.some(({ imported }) => [undefined, 'it', 'test'].includes(imported?.name)));
    if (ownTests || !imports.some(fromHarness)) {
      throw new Error(`${file}: ${name} has to declare its tests with tools/tla-replay.ts alone`);
    }
    const runners = new Set(imports.filter(fromHarness).flatMap(({ specifiers }) => specifiers
      .filter(({ imported }) => ['replays', 'replaysTogether'].includes(imported?.name)).map(({ local }) => local.name)));
    const imported = new Map(imports.map(({ source, specifiers }) =>
      [resolve(dirname(replay), source.value), specifiers[0]?.local.name]));
    const reads = cases.filter((path) => imported.has(planPath(path)));
    if (reads.length === 0) throw new Error(`${file}: ${name} imports none of the plan's case files`);
    const handed = new Set(program.body.flatMap(({ type, expression }) =>
      type === 'ExpressionStatement' && expression.type === 'CallExpression'
        && runners.has(expression.callee.name) ? [expression.arguments[1]?.name] : []));
    for (const path of reads) {
      if (!handed.has(imported.get(planPath(path)))) throw new Error(`${file}: ${name} has to hand ${path} whole to the harness`);
      named.add(path);
    }
  }
  const unread = cases.filter((path) => !named.has(path));
  if (unread.length > 0) throw new Error(`${file}: no replay imports ${unread.join(', ')}`);
}

export function declaration(file) {
  const plan = JSON.parse(readFileSync(planPath(file), 'utf8'));
  if (!plan || !Array.isArray(plan.replays) || plan.replays.length === 0 || !configLines(plan.config) || !Array.isArray(plan.checks)) {
    throw new Error(`${file}: expected a model, replay files, config lines, and checks`);
  }
  const model = planPath(plan.model);
  if (extname(model) !== '.tla' || !statSync(model).isFile()) throw new Error(`${file}: expected a .tla model file`);
  const replays = plan.replays.map((replay) => {
    const path = planPath(replay);
    if (!statSync(path).isFile()) throw new Error(`${file}: expected a replay file at ${replay}`);
    if (!kind.test(replay)) throw new Error(`${file}: ${replay} is not named *.tla.test.ts or *.tla.integration.test.ts`);
    if (!collected(relative(process.cwd(), path).split(sep).join('/'))) throw new Error(`${file}: no test suite collects ${replay}`);
    return path;
  });
  const names = new Set();
  for (const check of plan.checks) {
    if (!check || typeof check.name !== 'string' || !check.name.trim() || names.has(check.name) || !configLines(check.config)) {
      throw new Error(`${file}: every check needs a unique name and config lines`);
    }
    names.add(check.name);
    if (check.violates !== undefined && (typeof check.violates !== 'string' || !tlaName.test(check.violates) || check.cases !== undefined)) {
      throw new Error(`${file}/${check.name}: a refutation needs an invariant name and cannot produce cases`);
    }
    if (check.cases !== undefined) {
      const cases = check.cases;
      if (!cases || (cases.count === undefined) === (cases.statesWithoutCases === undefined)
        || (cases.count !== undefined && (!Number.isSafeInteger(cases.count) || cases.count < 1))
        || (cases.statesWithoutCases !== undefined && (!Number.isSafeInteger(cases.statesWithoutCases) || cases.statesWithoutCases < 0))) {
        throw new Error(`${file}/${check.name}: cases need a file and either count or statesWithoutCases`);
      }
      if (extname(planPath(cases.file)) !== '.json') throw new Error(`${file}/${check.name}: cases must be a JSON file`);
    }
  }
  if (!plan.checks.some((check) => check.violates === undefined)) {
    throw new Error(`${file}: expected at least one full exploration`);
  }
  // A model that claims nothing satisfies the contract too.
  if (!plan.checks.some((check) => contractLaws.includes(check.violates))) {
    throw new Error(`${file}: no wrong policy is refuted by ${contractLaws.join(' or ')}, so the mapping onto the contract is untested`);
  }
  witnessed(file, plan.checks, replays);
  return { ...plan, path: file, model, replays };
}
