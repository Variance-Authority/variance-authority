/** `variance doctor`, one invocation of it: the settings in force, then what this machine can observe. */

// compass: variance-authority.reach

import { dirname, resolve } from 'node:path';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { rootConfig } from '@variance-authority/sense/record-location';
import { findConfig, loadConfig } from '../config-load.js';
import { schemaSettings } from '../config-schema.js';
import { EXIT_CLEAN, type ExitCode } from '../exit.js';
import { baselineFinding } from './doctor-baselines.js';
import { configLines } from './doctor-config.js';
import { machineProbes } from './doctor-probes.js';
import { exitForBaselines, exitForDiagnosis, formatBaselines, formatDiagnosis, formatRenderless } from './doctor-report.js';
import { doctor, renderlessDoctor } from './doctor.js';

export async function runDoctor(
  parsed: { readonly config: string; readonly configNamed?: boolean; readonly baselines?: boolean },
  streams: { out(text: string): void },
): Promise<ExitCode> {
  // The store alone: no browser launched, no font measured, so the action can
  // ask it before every run for the price of reading the store's heads.
  if (parsed.baselines === true) {
    const config = await loadConfig(parsed.config);
    const finding = await baselineFinding(config, machineProbes(config));
    streams.out(`${formatBaselines(finding)}\n`);
    return exitForBaselines(finding);
  }
  const found = await findConfig(parsed.config, parsed.configNamed === true);
  const beside = dirname(resolve(parsed.config));
  const root = repositoryRoot(beside);
  const atRoot = rootConfig(beside);
  // Read for its refusals: a value refused at the root is not in force in a folder below it.
  if (atRoot !== undefined && atRoot.file !== resolve(parsed.config)) await findConfig(atRoot.file, true);
  const settings = configLines(found, atRoot, schemaSettings()).join('\n');
  if (found.config === undefined) {
    streams.out(`${settings}\n\n${formatRenderless(await renderlessDoctor(found, root))}\n`);
    return EXIT_CLEAN;
  }
  const diagnosis = await doctor(found.config, machineProbes(found.config), root);
  streams.out(`${settings}\n\n${formatDiagnosis(diagnosis)}\n`);
  return exitForDiagnosis(diagnosis);
}
