// compass: variance-authority.report.agent-surface

/**
 * A shell command read for what the hook answers: each program it runs, and
 * where that program stood.
 */

import { isAbsolute, join, resolve } from 'node:path';
import { commandsOf } from '@variance-authority/core/words';

/** One command of a line, and the directories it may have run in, the likelier first: `undefined` for one the line does not say. */
export interface Ran {
  readonly words: readonly string[];
  /** Whether another command's output is piped into it. */
  readonly piped: boolean;
  readonly dirs: readonly (string | undefined)[];
}

/**
 * The commands of `line`, or none when a `cd` in it does not say where it leads
 * or it cannot be split. The host reports the directory as the line left it, or
 * as it was when the host puts it back, so a relative `cd` is read both ways.
 * What ran before a `cd` ran in a directory nobody reports, unless an earlier
 * one named its directory from the root or the home.
 */
export function ranBy(line: string, cwd: string, home: string): readonly Ran[] {
  let ran: Ran[] = [];
  let dirs: readonly [string, ...string[]] = [cwd];
  // Whether a `cd` has named its directory from the root or the home, so what follows it is not read from `cwd`.
  let anchored = false;
  for (const { words, piped } of commandsRead(line)) {
    if (!words.some((word) => /^(?:cd|pushd|popd)$/.test(word))) {
      ran.push({ words, piped, dirs });
      continue;
    }
    const [to = '~', ...more] = words.slice(words[1] === '--' ? 2 : 1);
    const at = words[0] !== 'cd' || more.length > 0 || to.startsWith('-') || /[$*?{]/.test(to) ? undefined : pathAt(to, dirs[0], home);
    if (at === undefined) return [];
    if (!anchored) ran = ran.map((before) => ({ ...before, dirs: [undefined] }));
    anchored ||= /^[/~]/.test(to);
    dirs = anchored || at === cwd ? [at] : [at, cwd];
  }
  return ran;
}

/** Where `word`, a path as a command run in `dir` was given it, is, taken as it is written: its quotes are gone, so a `$` or a `*` in it may be the name's own. Nothing for another user's home, or a relative path when `dir` is not known. */
export function pathAt(word: string, dir: string | undefined, home: string): string | undefined {
  if (/^~[^/]/.test(word)) return undefined;
  if (word.startsWith('~')) return join(home, word.slice(1));
  return dir === undefined && !isAbsolute(word) ? undefined : resolve(dir ?? '/', word);
}

/** The folder everything `word` matches is under: the path itself, or what stands above its first glob. */
export function folderAt(word: string, dir: string | undefined, home: string): string | undefined {
  return word.includes('$') ? undefined : pathAt(word.replace(/[^/]*[*?{].*$/s, ''), dir, home);
}

/** The commands of a line, or none when it cannot be split: a comment's apostrophe opens a quote. */
function commandsRead(line: string): ReturnType<typeof commandsOf> {
  try {
    return commandsOf(line);
  } catch {
    return [];
  }
}
