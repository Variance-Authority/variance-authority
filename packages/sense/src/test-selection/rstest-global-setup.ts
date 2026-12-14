// compass: variance-authority.reach
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { resolve } from 'node:path';
import { digestString } from '../digest.js';
import type { ModuleId } from '../instrument/index.js';
import { observedSetupInputs } from './governing-config.js';
import { insideRoot } from './instrumented-modules.js';
import { seamModuleId, writeSeamModule, type SelectionRun } from './selection-run.js';

interface GlobalSetup {
  readonly record: string;
  readonly entries: readonly string[];
  readonly inputs: Set<string>;
}

const setups = new WeakMap<SelectionRun, Map<string, GlobalSetup>>();

/** Let Rstest open the collector before the first setup and send what it read after the last. */
export function captureRstestSetup(
  run: SelectionRun,
  root: string,
  project: string | undefined,
  entries: readonly string[],
  inputs: Set<string>,
): readonly string[] | undefined {
  if (entries.length === 0) return undefined;
  const key = digestString(JSON.stringify([root, project]));
  const record = resolve(run.runDirectory, `rstest-setup-${key}.json`);
  const begin = seamModuleId(root, run, `global-setup-${key}`);
  const end = seamModuleId(root, run, `global-inputs-${key}`);
  run.shims.add(begin);
  run.shims.add(end);
  let declared = setups.get(run);
  if (declared === undefined) setups.set(run, (declared = new Map()));
  declared.set(key, { record, entries: entries.map((file) => resolve(root, file)), inputs });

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
  for (const { record, entries, inputs } of setups.get(run)?.values() ?? []) {
    if (!existsSync(record)) continue;
    const ids = JSON.parse(readFileSync(record, 'utf8')) as readonly ModuleId[];
    rmSync(record);
    for (const file of entries) if (insideRoot(run.root, file) && existsSync(file)) inputs.add(file);
    for (const file of observedSetupInputs(run, ids)) inputs.add(file);
  }
}
