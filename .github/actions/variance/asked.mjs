// Whether the workflow asked for the comments on the edited files, as the action's
// `edits` step decided, and so how its steps and scripts say what stood in the way.
//
//   node asked.mjs <what a step has to say>

import { basename } from 'node:path';
import { note, warn } from './forge.mjs';

export const asked = process.env['VARIANCE_EDITS_ASKED'] === 'true';
export const tell = asked ? warn : note;

if (basename(process.argv[1]) === 'asked.mjs') tell(process.argv[2]);
