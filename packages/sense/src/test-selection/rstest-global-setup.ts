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

interface SetupInputs {
  readonly declared: ReadonlySet<string>;
  readonly record?: string;
}

const setups = new WeakMap<SelectionRun, Map<string | undefined, SetupInputs>>();

/** Bracket the setup Rstest resolved and remember which reported project governs its inputs. */
export function captureRstestSetup(run: SelectionRun, host: RstestHost, declared: ReadonlySet<string>, loaded: Set<string>): void {
  host.modifyRstestConfig?.(({ globalSetup, root, name }) => {
    const config = name === undefined ? undefined : projectKey(name);
    let inputs = setups.get(run);
    if (inputs === undefined) setups.set(run, (inputs = new Map()));
    if (globalSetup === undefined || globalSetup.length === 0) {
      inputs.set(config, { declared });
      return undefined;
    }
    if (root === undefined) return undefined;
    const wrapped = bracket(run, root, name, globalSetup);
    if (wrapped === undefined) return undefined;
    inputs.set(config, { declared, record: wrapped.record });
    for (const file of wrapped.entries) loaded.add(resolve(root, file));
    return { globalSetup: wrapped.entries };
  });
}

/** Open the collector before the first entry and send what it read after the last. */
function bracket(
  run: SelectionRun,
  root: string,
  project: string | undefined,
  entries: readonly string[],
): { readonly entries: readonly string[]; readonly record: string } | undefined {
  const key = digestString(JSON.stringify([root, project]));
  const record = resolve(run.runDirectory, `rstest-setup-${key}.json`);
  const begin = seamModuleId(root, run, `global-setup-${key}`);
  const end = seamModuleId(root, run, `global-inputs-${key}`);
  // The browser stage puts the same project through a second compiler for setup.
  if (entries[0] === begin && entries.at(-1) === end) return undefined;
  run.shims.add(begin);
  run.shims.add(end);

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
  return { entries: [begin, ...entries, end], record };
}

/** Join the inputs of each setup Rstest ran before the coverage fold reads its case journals. */
export function recordRstestSetupInputs(run: SelectionRun): void {
  for (const [key, { declared, record }] of setups.get(run) ?? []) {
    const inputs = declared === run.preconditions ? [] : [...declared];
    if (record !== undefined) {
      // Rstest runs setup for only one of its environment partitions. Leave an
      // unobserved partition to the record's fallback for unknown configurations.
      if (!existsSync(record)) continue;
      const ids = JSON.parse(readFileSync(record, 'utf8')) as readonly ModuleId[];
      rmSync(record);
      for (const file of observedSetupInputs(run, ids)) inputs.push(file);
    }
    if (key === undefined) {
      for (const file of inputs) run.preconditions.add(file);
    } else {
      // A project may inherit the same declared Set as a sibling. Keep its
      // observations out of that Set so cases in the sibling cannot inherit them.
      if (run.configs.get(key) === declared) run.configs.set(key, new Set(declared));
      recordConfigInputs(run, key, inputs);
    }
  }
}
