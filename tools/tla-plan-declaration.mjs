import { readFileSync, statSync } from 'node:fs';
import { dirname, extname, isAbsolute, relative, resolve, sep } from 'node:path';
import { parseSync } from 'oxc-parser';

export const replayScripts = {
  unit: 'test:unit',
  integration: 'test:integration',
};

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
 * file is imported by a replay, and every replay imports one.
 */
function witnessed(file, checks, replays) {
  const cases = checks.flatMap((check) => check.cases === undefined ? [] : [check.cases.file]);
  if (cases.length === 0) throw new Error(`${file}: no check writes cases, so the replays run nothing the model said`);
  const named = new Set();
  for (const replay of replays) {
    const { program } = parseSync(replay.file, readFileSync(replay.file, 'utf8'));
    const imported = new Set(program.body.flatMap((statement) =>
      statement.type === 'ImportDeclaration' ? [resolve(dirname(replay.file), statement.source.value)] : []));
    const reads = cases.filter((path) => imported.has(planPath(path)));
    if (reads.length === 0) throw new Error(`${file}: ${relative(process.cwd(), replay.file)} imports none of the plan's case files`);
    for (const path of reads) named.add(path);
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
    if (!replay || typeof replay.suite !== 'string' || !Object.hasOwn(replayScripts, replay.suite)) {
      throw new Error(`${file}: each replay needs a file and a unit or integration suite`);
    }
    const path = planPath(replay.file);
    if (!statSync(path).isFile()) throw new Error(`${file}: expected a replay file at ${replay.file}`);
    return { file: path, suite: replay.suite };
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
      if (!Array.isArray(cases.answers) || cases.answers.length === 0 || !cases.answers.every((field) => typeof field === 'string')) {
        throw new Error(`${file}/${check.name}: cases need "answers", the fields of a case the model decides`);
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
