// compass: variance-authority.reach
import type { Failure } from './attempts-record.js';

/** The private directory a standalone break gives its runner for early case outcomes. */
const ENDS_VARIABLE = 'VARIANCE_AUTHORITY_STANDALONE_ENDS';

interface CaseFailure {
  readonly file: string;
  readonly name: string;
  readonly invocation: number;
  readonly failure?: Failure;
}

/** Each process writes its own stream of failures, as a shared run's seam writes its attempt lines. */
function failureWriter(directory: string): (failure: CaseFailure) => void {
  // Required as it is called, as `jest-standalone-ends.cts` requires it: only the build names it `.cjs`.
  const { lineWriter } = require('./case-breaks.cjs') as typeof import('./case-breaks.cjs');
  return lineWriter<CaseFailure>(directory);
}

export = { ENDS_VARIABLE, failureWriter };
