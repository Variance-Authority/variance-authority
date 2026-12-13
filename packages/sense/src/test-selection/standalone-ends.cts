// compass: variance-authority.reach
import fs = require('node:fs');
import path = require('node:path');
import crypto = require('node:crypto');
import type { Failure } from './attempts-record.js';

/** The private directory a standalone break gives its runner for early case outcomes. */
const ENDS_VARIABLE = 'VARIANCE_AUTHORITY_STANDALONE_ENDS';

interface CaseFailure {
  readonly file: string;
  readonly name: string;
  readonly invocation: number;
  readonly failure?: Failure;
}

/** Give each file and project its own stream within the break's scratch directory. */
function failureWriter(directory: string): (failure: CaseFailure) => void {
  fs.mkdirSync(directory, { recursive: true });
  const file = path.join(directory, `${process.pid}-${crypto.randomUUID()}.jsonl`);
  return (failure) => fs.appendFileSync(file, `${JSON.stringify(failure)}\n`);
}

export = { ENDS_VARIABLE, failureWriter };
