// What the action's `edits` step answered, for the scripts of the steps after it:
// whether the workflow asked for the comments on the edited files.

import { failed } from './edits-rule.mjs';
import { say } from './forge.mjs';

export const asked = process.env['VARIANCE_EDITS_ASKED'] === 'true';

/** Say that `what` came to nothing, and why. */
export const sayFailed = (what, error) => say(failed(asked, what, error));
