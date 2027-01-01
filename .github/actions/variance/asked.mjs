// Whether the workflow asked for the comments on the edited files, as the action's
// `edits` step decided, and so how their scripts say what stood in the way.

import { note, warn } from './forge.mjs';

export const asked = process.env['VARIANCE_EDITS_ASKED'] === 'true';
export const tell = asked ? warn : note;
