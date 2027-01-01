#!/usr/bin/env node
//
// Say that the CLI wrote no comments on the edited files.
//
//   <the CLI> comment --help | node tell-edits.mjs <the code it failed with>

import { readFileSync } from 'node:fs';
import { sayFailed } from './asked.mjs';

sayFailed('the comments on the edited files could not be written', {
  help: readFileSync(0, 'utf8'),
  message: `the CLI exited with ${process.argv[2]}`,
});
