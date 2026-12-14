// compass: variance-authority.reach
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { digestString } from '../digest.js';
import type { ModuleId } from '../instrument/index.js';
import { observedSetupInputs, recordConfigInputs } from './governing-config.js';
import { projectKey } from './rstest-entries.js';
import { seamModuleId, writeSeamModule, type SelectionRun } from './selection-run.js';

interface ResolvedRstest {
  readonly root?: string;
  readonly name?: string;
  readonly globalSetup?: readonly string[];
  readonly browser?: { readonly enabled?: boolean };
  readonly testNamePattern?: string | RegExp;
}

export interface RstestHost {
  readonly getRstestConfig: () => ResolvedRstest;
  readonly modifyRstestConfig?: (change: (config: ResolvedRstest) => { globalSetup: readonly string[] } | undefined) => void;
}

const setups = new WeakMap<SelectionRun, Map<string, ReadonlySet<string>>>();

/** Register the resolved project names and bracket the global setup Rstest will run. */
export function captureRstestSetup(run: SelectionRun, host: RstestHost, configs: Set<string>, loaded: Set<string>): void {
  const name = host.getRstestConfig().name;
  if (name !== undefined) {
    const key = projectKey(name);
    configs.add(key);
    recordConfigInputs(run, key, []);
  }
  host.modifyRstestConfig?.(({ globalSetup, root, name }) => {
    if (root === undefined || globalSetup === undefined || globalSetup.length === 0) return undefined;
    const wrapped = bracket(run, root, name, globalSetup, configs);
    if (wrapped === undefined) return undefined;
    for (const file of wrapped) loaded.add(resolve(root, file));
    return { globalSetup: wrapped };
  });
}

/** Open the collector before the first entry and send what it read after the last. */
function bracket(
  run: SelectionRun,
  root: string,
  project: string | undefined,
  entries: readonly string[],
  configs: ReadonlySet<string>,
): readonly string[] | undefined {
  const key = digestString(JSON.stringify([root, project]));
  const record = resolve(run.runDirectory, `rstest-setup-${key}.json`);
  const begin = seamModuleId(root, run, `global-setup-${key}`);
  const end = seamModuleId(root, run, `global-inputs-${key}`);
  // The browser stage puts the same project through a second compiler for setup.
  if (entries[0] === begin && entries.at(-1) === end) return undefined;
  run.shims.add(begin);
  run.shims.add(end);
  let declared = setups.get(run);
  if (declared === undefined) setups.set(run, (declared = new Map()));
  declared.set(record, configs);

  const collector = `createRequire(${JSON.stringify(import.meta.url)})('./collectors.cjs').attach(globalThis, false)`;
  writeSeamModule(run, begin, `
import { createRequire } from 'node:module';
export default function begin() { ${collector}; }
`);
  writeSeamModule(run, end, `
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
export default function finish() {
  const active = ${collector};
  mkdirSync(${JSON.stringify(run.runDirectory)}, { recursive: true });
  writeFileSync(${JSON.stringify(record)}, JSON.stringify(active.registered()), 'utf8');
}
`);
  return [begin, ...entries, end];
}

/** Join the inputs of each setup Rstest ran before the coverage fold reads its case journals. */
export function recordRstestSetupInputs(run: SelectionRun): void {
  for (const [record, configs] of setups.get(run) ?? []) {
    if (!existsSync(record)) continue;
    const ids = JSON.parse(readFileSync(record, 'utf8')) as readonly ModuleId[];
    rmSync(record);
    const inputs = observedSetupInputs(run, ids);
    if (configs.size === 0) for (const file of inputs) run.preconditions.add(file);
    for (const key of configs) recordConfigInputs(run, key, inputs);
  }
}
