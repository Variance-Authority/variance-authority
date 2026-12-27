// compass: variance-authority.report.agent-surface
/**
 * `variance init --agent`: set this checkout up for a coding agent.
 *
 * It adds the source questions to `AGENTS.md`, and turns `variance hook` on in
 * the project's Claude Code settings.
 * Every change is printed before it is made, is made only on approval, and is
 * marked, so that `--remove` takes out that and nothing else.
 */
import { homedir } from 'node:os';
import { join } from 'node:path';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { diffTexts } from '@variance-authority/sense/change';
import { physical } from '@variance-authority/sense/checkout';
import { nearest } from '../direct-call.js';
import type { ExitCode } from '../exit.js';
import type { ParsedInit } from '../init-args.js';
import { edited } from './text-edit.js';
import { heldAt, replaceEach, type Change, type Held } from './project-file.js';
import { CHANGED, READ_FIRST, answerOf, approved, ending, heading, leftLine, planInit, settled } from './init-plan.js';
import { asker } from './terminal.js';

export interface Asking {
  readonly cwd: string;
  /** Puts the question to a person and returns the reply; absent where there is none. */
  readonly ask?: ((question: string) => Promise<string>) | undefined;
}

/** What `npx --no-install variance`, the hook's command, runs: the first one from the checkout upward. */
const INSTALLED = join('node_modules', '.bin', 'variance');

export async function runInit(
  { remove, approval }: ParsedInit,
  streams: { out(text: string): void; err(text: string): void },
  { cwd, ask }: Asking = { cwd: process.cwd(), ask: asker() },
): Promise<ExitCode> {
  const root = repositoryRoot(cwd);
  const held = (path: string): Held => heldAt(root, path);
  const plan = planInit({
    isHome: physical(root) === physical(homedir()), hasCli: nearest(root, INSTALLED) !== undefined, files: CHANGED.map(held), readFirst: READ_FIRST.map(held),
  }, remove);
  const changes = plan.changes.map(({ path, before, edits }) => ({ path, before, after: edited(before, edits) }));
  streams.out([...changes.map(shown), ...plan.left.map(leftLine), plan.note].join(''));

  const known = settled(plan, approval, ask !== undefined);
  const answer = known === 'ask' ? answerOf(await ask!(`Make these changes in ${root}? [y/N] `)) : known;
  const failed = replaceEach(root, approved(changes, answer));
  streams.out(failed.map(leftLine).join(''));

  const { to, text, code } = ending(plan, answer, failed, remove);
  streams[to](text);
  return code;
}

/** A change as the lines it takes out and puts in, under its path. */
function shown(change: Change): string {
  return `${heading(change)}${diffTexts(change.before ?? '', change.after ?? '')}\n`;
}
