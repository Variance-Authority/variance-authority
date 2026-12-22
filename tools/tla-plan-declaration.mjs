import { readFileSync, statSync } from 'node:fs';
import { extname, isAbsolute, relative, resolve, sep } from 'node:path';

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
  return { ...plan, path: file, model, replays };
}
