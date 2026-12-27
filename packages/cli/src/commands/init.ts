// compass: variance-authority.report.agent-surface
/**
 * `variance init --agent`: set this checkout up for a coding agent.
 *
 * It adds the source questions to `AGENTS.md`, and turns `variance hook` on in
 * the project's Claude Code settings.
 * Every change is printed before it is made, is made only on approval, and is
 * marked, so that `--remove` takes out that and nothing else.
 */
import { lstatSync, mkdirSync, readdirSync, rmSync, rmdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { diffTexts } from '@variance-authority/sense/change';
import { messageOf } from '../config-values.js';
import { EXIT_CLEAN, EXIT_OPERATOR, type ExitCode } from '../exit.js';
import type { ParsedInit } from '../init-args.js';
import { heldAt, importNeeded, planInit, unwritable, type Change, type Left } from './init-plan.js';

export interface Asking {
  readonly cwd: string;
  /** Puts the question to a person; absent where there is none. */
  readonly ask?: ((question: string) => Promise<boolean>) | undefined;
}

export async function runInit(
  parsed: ParsedInit,
  streams: { out(text: string): void; err(text: string): void },
  { cwd, ask }: Asking = { cwd: process.cwd(), ask: process.stdin.isTTY && process.stdout.isTTY ? atTerminal : undefined },
): Promise<ExitCode> {
  const root = repositoryRoot(cwd);
  const { changes, left } = planInit(root, parsed.remove);
  for (const change of changes) streams.out(`${shown(change)}\n`);
  for (const one of left) streams.out(leftLine(one));
  if (!parsed.remove) streams.out(importLine(root));
  if (changes.length === 0) {
    streams.out(left.length === 0 ? 'Nothing to change.\n' : 'Nothing else to change.\n');
    return EXIT_CLEAN;
  }
  if (parsed.approval === 'print') return EXIT_CLEAN;
  if (parsed.approval === 'ask') {
    if (ask === undefined) {
      streams.err('Nothing was written: there is no terminal to ask at. Run it again with --yes to make these changes.\n');
      return EXIT_OPERATOR;
    }
    if (!(await ask(`Make these changes in ${root}? [y/N] `))) {
      streams.out('Nothing was written.\n');
      return EXIT_CLEAN;
    }
  }

  let written = 0;
  for (const change of changes) {
    try {
      // What was approved is a change to the bytes that were shown.
      if (heldAt(root, change.path) !== change.before) throw new Error('it changed after it was shown');
      const why = unwritable(root, change.path, change.before);
      if (why !== undefined) throw new Error(why);
      apply(root, change);
      written += 1;
    } catch (error) {
      streams.out(leftLine({ path: change.path, why: messageOf(error) }));
    }
  }
  const kept = left.length + changes.length - written === 0 ? '' : ', except for what was left';
  streams.out(written === 0 ? 'Nothing was written.\n' : `${parsed.remove ? 'Removed' : 'Done'}${kept}. Start a new agent session for it to take effect.\n`);
  // A file named in the plan was left on purpose; a change that was approved and not made is a failure.
  return written === changes.length ? EXIT_CLEAN : EXIT_OPERATOR;
}

const leftLine = ({ path, why }: Left): string => `Left ${path}: ${why}.\n`;

/** What a person has to add for Claude Code to read `AGENTS.md`; empty where that is nothing. */
function importLine(root: string): string {
  try {
    const needed = importNeeded(root);
    return needed === undefined ? '' : `Claude Code does not read AGENTS.md beside ${needed.path}: add the line \`${needed.line}\` to ${needed.path}\n`;
  } catch (error) {
    return `Could not tell whether Claude Code will read AGENTS.md here: ${messageOf(error)}\n`;
  }
}

function apply(root: string, { path, after }: Change): void {
  const at = join(root, path);
  if (after !== undefined) {
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, after);
    return;
  }
  rmSync(at);
  // An install made the folders it needed, and one with nothing in it is of no use to anybody else.
  for (let folder = dirname(at); folder !== root && lstatSync(folder).isDirectory() && readdirSync(folder).length === 0; folder = dirname(folder)) rmdirSync(folder);
}

/** A change as the lines it takes out and puts in, under its path. */
function shown({ path, before, after }: Change): string {
  return `${path}${before === undefined ? ' (new file)' : after === undefined ? ' (deleted)' : ''}\n${diffTexts(before ?? '', after ?? '')}`;
}

async function atTerminal(question: string): Promise<boolean> {
  const reader = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return /^y(es)?$/i.test((await reader.question(question)).trim());
  } catch (error) {
    // Ctrl-C and Ctrl-D end the question without an answer.
    if (error instanceof Error && error.name === 'AbortError') return false;
    throw error;
  } finally {
    reader.close();
  }
}
