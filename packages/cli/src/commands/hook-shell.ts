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
  readonly dirs: readonly string[];
}

/**
 * The commands of `line` that ran somewhere known. The host reports the
 * directory as the line left it, or as it was when the host puts it back, so a
 * relative `cd` is read both ways. After a `cd` by a variable, a glob, `-` or
 * another user's home, nothing is known until the next absolute one.
 */
export function ranBy(line: string, cwd: string, home: string): readonly Ran[] {
  const ran: Ran[] = [];
  let dirs: readonly string[] = [cwd];
  for (const { words, piped } of commandsRead(line)) {
    if (words[0] !== 'cd') {
      if (dirs.length > 0) ran.push({ words, piped, dirs });
      continue;
    }
    const [to = '~', ...more] = words.slice(words[1] === '--' ? 2 : 1);
    if (more.length > 0 || /^-|^~[^/]|[$*?[{]/.test(to)) dirs = [];
    else if (/^[/~]/.test(to)) dirs = [pathAt(to, cwd, home)];
    else if (dirs.length > 0) dirs = [...new Set([pathAt(to, dirs[0] as string, home), ...(dirs.length > 1 || dirs[0] === cwd ? [cwd] : [])])];
  }
  return ran;
}

/** Where `path`, as a command run in `dir` spells it, is. */
export function pathAt(path: string, dir: string, home: string): string {
  return path === '~' || path.startsWith('~/') ? join(home, path.slice(1)) : resolve(dir, path);
}

/** The commands of a line, or none when a quote is left open: a comment's apostrophe opens one. */
function commandsRead(line: string): ReturnType<typeof commandsOf> {
  try {
    return commandsOf(line);
  } catch {
    return [];
  }
}
