// compass: variance-authority.report.agent-surface

/**
 * A shell command read for what the hook answers: each program it runs, and
 * where that program stood.
 */

import { existsSync } from 'node:fs';
import { isAbsolute, join, resolve } from 'node:path';
import { commandsOf } from '@variance-authority/core/words';

/** One word of a command, and what the shell puts in place of a part of it. */
export type Word = ReturnType<typeof commandsOf>[number]['words'][number];

/** One command of a line, and the directories it may have run in, the likelier first: `undefined` for one the line does not say. */
export interface Ran {
  readonly words: readonly Word[];
  /** Whether another command's output is piped into it. */
  readonly piped: boolean;
  readonly dirs: readonly (string | undefined)[];
}

/**
 * The commands of `line`, or none when a `cd` in it does not say where it leads
 * or it cannot be split. The host reports the directory as the line left it, or
 * as it was when the host puts it back, so a relative `cd` is read both ways.
 * What ran before a `cd` ran in a directory nobody reports, unless an earlier
 * one named its directory from the root or the home. A `cd` in a pipeline, or
 * on a line that sends a command to the background, may have run in a shell of
 * its own, so it says nothing of the rest.
 */
export function ranBy(line: string, cwd: string, home: string): readonly Ran[] {
  let ran: Ran[] = [];
  let dirs: readonly [string, ...string[]] = [cwd];
  // Whether a `cd` has named its directory from the root or the home, so what follows it is not read from `cwd`.
  let anchored = false;
  const commands = commandsRead(line);
  const background = commands.some((command) => command.background);
  for (const [index, { words, piped }] of commands.entries()) {
    if (!words.some(({ text }) => /^(?:cd|pushd|popd)$/.test(text))) {
      ran.push({ words, piped, dirs });
      continue;
    }
    if (background || piped || commands[index + 1]?.piped) return [];
    const [to = { text: '~', home: true }, ...more]: readonly Word[] = words.slice(words[1]?.text === '--' ? 2 : 1);
    const at = words[0]?.text !== 'cd' || more.length > 0 || to.text.startsWith('-') ? undefined : pathAt(to, dirs[0], home);
    if (at === undefined) return [];
    if (!anchored) ran = ran.map((before) => ({ ...before, dirs: [undefined] }));
    anchored ||= to.home === true || isAbsolute(to.text);
    dirs = anchored || at === cwd ? [at] : [at, cwd];
  }
  return ran;
}

/**
 * Where the one file or folder `word` names is, for a command run in `dir`.
 * Nothing when the shell writes a part of it, for another user's home, or for a
 * relative path when `dir` is not known. A shell takes a pattern that matches
 * nothing as it is written, so `app/[slug]` names the folder of that name.
 */
export function pathAt(word: Word, dir: string | undefined, home: string): string | undefined {
  if (word.variable || (word.home && /^~[^/]/.test(word.text))) return undefined;
  if (dir === undefined && !word.home && !isAbsolute(word.text)) return undefined;
  const at = word.home ? join(home, word.text.slice(1)) : resolve(dir ?? '/', word.text);
  return word.glob === undefined || existsSync(at) ? at : undefined;
}

/** The folder everything `word` matches is under: the path itself, or what stands above its first glob. */
export function folderAt(word: Word, dir: string | undefined, home: string): string | undefined {
  const { glob, ...named } = word;
  return pathAt(glob === undefined ? word : { ...named, text: word.text.slice(0, glob).replace(/[^/]*$/, '') }, dir, home);
}

/** The commands of a line, or none when it cannot be split: a comment's apostrophe opens a quote. */
function commandsRead(line: string): ReturnType<typeof commandsOf> {
  try {
    return commandsOf(line);
  } catch {
    return [];
  }
}
