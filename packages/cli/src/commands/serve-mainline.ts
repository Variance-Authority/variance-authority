// compass: variance-authority.report.agent-surface

import { FROM_MAINLINE } from '@variance-authority/help/tools';
import { measuredMainline } from './mainline-selected.js';

/**
 * The mainline either server of `variance serve` hands a call of the tool `asked`: {@link measuredMainline} for a
 * question measured from it, selected at each call as `variance ask` selects it, and none for any other.
 */
export function mainlineAsked(root: string): (asked: string | undefined) => Promise<{ readonly ref: string; readonly remote: string } | undefined> {
  return async (asked) => (FROM_MAINLINE.some((tool) => tool.name === asked) ? measuredMainline(root) : undefined);
}
