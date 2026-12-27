// compass: variance-authority.report.agent-surface

/**
 * A shell command read for what the hook answers: each program it runs, and
 * where that program stood.
 */

import { join, resolve } from 'node:path';
import { commandsOf } from '@variance-authority/core/words';

/** One command of a line, and the directories it may have run in, the likelier first. */
export interface Ran {
  readonly words: readonly string[];
  /** Whether another command's output is piped into it. */
  readonly piped: boolean;
  readonly dirs: readonly [string, ...string[]];
}

/**
 * The commands of `line`, or none when the line does not say where they all ran
 * or cannot be split. The host reports the directory as the line left it, or as
 * it was when the host puts it back, so a relative `cd` is read both ways.
 */
export function ranBy(line: string, cwd: string, home: string): readonly Ran[] {
  const ran: Ran[] = [];
  let dirs: readonly [string, ...string[]] = [cwd];
  for (const { words, piped } of commandsRead(line)) {
    if (!words.some((word) => /^(?:cd|pushd|popd)$/.test(word))) {
      ran.push({ words, piped, dirs });
      continue;
    }
    const [to = '~', ...more] = words.slice(words[1] === '--' ? 2 : 1);
    const at = words[0] !== 'cd' || more.length > 0 || to.startsWith('-') ? undefined : pathAt(to, dirs[0], home);
    if (at === undefined) return [];
    dirs = /^[/~]/.test(to) || (dirs.length === 1 && dirs[0] !== cwd) || at === cwd ? [at] : [at, cwd];
  }
  return ran;
}

/** Where `word`, a path as a command run in `dir` was given it, is, or nothing when a variable, a glob or another user's home says where. */
export function pathAt(word: string, dir: string, home: string): string | undefined {
  if (/^~[^/]|[$*?{]/.test(word)) return undefined;
  return /^~(?:\/|$)/.test(word) ? join(home, word.slice(1)) : resolve(dir, word);
}

/** The folder everything `word` matches is under: the path itself, or what stands above its first glob. */
export function folderAt(word: string, dir: string, home: string): string | undefined {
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
