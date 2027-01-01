#!/usr/bin/env node
//
// What a step of the action has to say about the comments on the edited files.
//
//   node tell-edits.mjs <message>

import { tell } from './asked.mjs';

tell(process.argv[2]);
