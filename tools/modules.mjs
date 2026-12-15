import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * Every tracked module, by every name Node and TypeScript load one under.
 *
 * Shared because five checks each typed this list by hand and every one typed
 * it short: the `.cts` modules are the ones loaded inside another runner's
 * sandbox, and while the line count left them out, `journal-format.cts` reached
 * 527 lines unread. A rule about source reads this list, so the extensions are
 * named once. It is JavaScript so a runner under `tools/` reads it as a check does.
 */

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** Tracked files under the patterns in the checkout at `root`, as `git ls-files` names them. */
export const trackedIn = (root, ...patterns) =>
  execFileSync('git', ['ls-files', '-z', '--', ...patterns], { cwd: root, encoding: 'utf8', maxBuffer: 1 << 28 })
    .split('\0')
    // Tracked but removed from the working tree: a deletion not yet committed.
    .filter((file) => file !== '' && existsSync(join(root, file)));

/** Tracked files under the patterns in this repository. */
export const tracked = (...patterns) => trackedIn(ROOT, ...patterns);

/** A path under a directory of fixtures: input data a test reads, not source a rule holds. */
export const FIXTURE = /(^|\/)(__fixtures__|fixtures)\//;

export const MODULES = tracked('*.ts', '*.tsx', '*.mts', '*.cts', '*.js', '*.jsx', '*.mjs', '*.cjs');
