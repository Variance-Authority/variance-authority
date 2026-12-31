/**
 * Opening a recording: the run it folds into, and what every process of it
 * reads to record into the same one. `runner.ts` publishes it as
 * `startRecording`; a seam of this package opens it here, where it can say the
 * run leaves test files of the suite out.
 */

import { resolve } from 'node:path';
import type { InstrumentMode } from '../instrument/index.js';
import { probesRegions } from '../instrument/identity.js';
import { finishedCase } from './case-durations.js';
import { recordFileFor } from './record-location.js';
import { repositoryRoot } from './repository-root.js';
import { reportedDuration } from './reported-time.js';
import type { Recording, RecordingOptions } from './runner.js';
import { foldRun } from './selection-fold.js';
import { newRun, prepareStoryRun } from './selection-run.js';

/** The environment variable that names the open recording to every process of the run. */
export const RECORDING_VARIABLE = 'VARIANCE_AUTHORITY_RECORDING';

/** What every process of the run reads from {@link RECORDING_VARIABLE}. */
export interface Carried {
  readonly root: string;
  readonly runDirectory: string;
  readonly caseDirectory: string;
  readonly mode: InstrumentMode;
  readonly continuations: boolean;
  readonly cadence: boolean;
  /** Where each case's story goes, when the run asked for stories. */
  readonly story?: string;
}

/**
 * `startRecording`, for a seam of ours that knows whether the run leaves test
 * files of the suite out: `part` says so in the record. A runner we do not own
 * cannot tell us, so `startRecording` says nothing either way.
 */
export function openRecording(options: RecordingOptions, part: boolean): Recording {
  const root = repositoryRoot(resolve(options.root ?? '.'));
  const coverageFile = recordFileFor(root, process.cwd(), options);
  const mode = options.mode ?? 'presence';
  const run = newRun(coverageFile, root, mode);
  run.part = part;
  prepareStoryRun(run);
  const { story } = run;
  for (const file of options.preconditions ?? []) run.preconditions.add(resolve(file));
  const carried: Carried = {
    root,
    runDirectory: run.runDirectory,
    caseDirectory: run.caseDirectory,
    mode,
    continuations: options.continuations === true,
    // Under `loads` no region is probed for a line of a test to have reached first.
    cadence: options.cadence !== false && probesRegions(mode),
    ...(story === undefined ? {} : { story }),
  };
  const value = JSON.stringify(carried);
  process.env[RECORDING_VARIABLE] = value;

  const fold = foldRun(run, {
    coverageFile,
    shims: [],
    derive: true,
    unreached:
      'No module reported to this run: check that registerRecording() or ' +
      'instrumentModule() runs in every process that loads product source, and that those ' +
      `processes inherit ${RECORDING_VARIABLE}.`,
  });
  return {
    env: { [RECORDING_VARIABLE]: value },
    async finish(files) {
      try {
        await fold(files.map((file) => ({
          filepath: resolve(file.file),
          complete: file.complete,
          ...reportedDuration(file.duration),
          ...(file.cases === undefined ? {} : {
            cases: file.cases.map((test) => finishedCase(
              typeof test.name === 'string' ? test.name : test.name.join(' > '),
              undefined,
              test.duration,
              test.limit,
            )),
          }),
        })));
      } finally {
        if (process.env[RECORDING_VARIABLE] === value) delete process.env[RECORDING_VARIABLE];
      }
    },
  };
}
