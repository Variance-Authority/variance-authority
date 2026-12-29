/**
 * The change between two commits a record holds runs of, read under fixed git
 * settings so an operator's own `diff.*` configuration cannot move the lines.
 */

// compass: variance-authority.reach

import { diffLines, GIT_PLAIN } from '../git-plain.js';

/** Runs git in the checkout and answers its output. */
export type Git = (...args: string[]) => string;

/**
 * The change from the snapshot's commit back to `stand`: the snapshot's text is
 * the old side, so the hunks are numbered in the lines the rows hold.
 */
export const standDiff = (git: Git, commit: string, stand: string): string => git(...GIT_PLAIN, ...diffLines(commit, stand));
