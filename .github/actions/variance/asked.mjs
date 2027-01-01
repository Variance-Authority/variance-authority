// What the action's `edits` step answered, for the scripts of the steps after it:
// whether the workflow asked for the comments on the edited files, and so how
// they say what stood in the way.

import { sayer } from './edits-rule.mjs';
import { note, warn } from './forge.mjs';

export const asked = process.env['VARIANCE_EDITS_ASKED'] === 'true';
export const tell = sayer(asked, { warn, note });
