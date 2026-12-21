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

/**
 * The edge from a model to the contract it refines, read from the model.
 *
 * `Upper == INSTANCE Contract` maps the model's state onto the contract's, and
 * `Refines == Upper!Spec` says every behaviour of the model is one of the
 * contract's. A mapping can satisfy that and still mean nothing, so the
 * contract itself has to refute one of the plan's wrong policies.
 */
function refinement(source, checks) {
  const instance = /^(\w+) == INSTANCE (\w+)\b/m.exec(source);
  if (!instance) throw new Error('the model refines no contract; map its state with `Upper == INSTANCE <Contract>`');
  const [, alias, contract] = instance;
  const property = new RegExp(`^(\\w+) == ${alias}!Spec$`, 'm').exec(source)?.[1];
  if (!property) throw new Error(`the model maps ${contract} but defines no \`Refines == ${alias}!Spec\``);
  const checked = (check) => check.config.some((line) => /^PROPERT(Y|IES)\b/.test(line) && line.split(/\s+/).includes(property));
  const unchecked = checks.find((check) => check.violates === undefined && !checked(check));
  if (unchecked) throw new Error(`${unchecked.name}: a passing policy has to check PROPERTY ${property}`);
  const laws = new Set([...source.matchAll(new RegExp(`^(\\w+) == ${alias}!(?!Spec$)\\w+$`, 'gm'))].map(([, law]) => law));
  if (!checks.some((check) => laws.has(check.violates))) {
    throw new Error(`no wrong policy is refuted by a law of ${contract}, so the mapping to it is untested`);
  }
  return contract;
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
      if (extname(planPath(cases.file)) !== '.json') throw new Error(`${file}/${check.name}: cases must be a JSON file`);
    }
  }
  if (!plan.checks.some((check) => check.violates === undefined)) {
    throw new Error(`${file}: expected at least one full exploration`);
  }
  let refines;
  try {
    refines = refinement(readFileSync(model, 'utf8'), plan.checks);
  } catch (error) {
    throw new Error(`${file}: ${error.message}`, { cause: error });
  }
  return { ...plan, path: file, model, replays, refines };
}
