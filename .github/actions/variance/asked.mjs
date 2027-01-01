// What the action's `edits` step answered, for the scripts of the steps after it:
// whether the workflow asked for the comments on the edited files, and so how
// they say what stood in the way.

import { teller } from './forge.mjs';

export const asked = process.env['VARIANCE_EDITS_ASKED'] === 'true';
export const tell = teller(asked);
