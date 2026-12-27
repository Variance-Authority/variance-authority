// compass: variance-authority.report.agent-surface
/**
 * `variance init --agent`: set this checkout up for a coding agent.
 *
 * It adds the source questions to `AGENTS.md`, and turns `variance hook` on in
 * the project's Claude Code settings.
 * Every change is printed before it is made, is made only with `--yes`, and is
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
import { CHANGED, READ_FIRST, ending, heading, leftLine, planInit, toWrite } from './init-plan.js';

/** What `npx --no-install variance`, the hook's command, runs: the first one from the checkout upward. */
const INSTALLED = join('node_modules', '.bin', 'variance');

export async function runInit(
  { remove, yes }: ParsedInit,
  streams: { out(text: string): void; err(text: string): void },
  cwd: string = process.cwd(),
): Promise<ExitCode> {
  const root = repositoryRoot(cwd);
  const held = (path: string): Held => heldAt(root, path);
  const plan = planInit({
    isHome: physical(root) === physical(homedir()),
    hasCli: nearest(root, INSTALLED) !== undefined,
    files: CHANGED.map(held),
    ofUser: CHANGED.map((path) => physical(join(homedir(), path))),
    readFirst: READ_FIRST.map(held),
  }, remove);
  const changes = plan.changes.map(({ path, before, edits }) => ({ path, before, after: edited(before, edits) }));
  streams.out([...changes.map(shown), ...plan.left.map(leftLine), plan.note].join(''));

  const { text, code } = ending(plan, replaceEach(root, toWrite(changes, yes)), { remove, yes });
  streams.out(text);
  return code;
}

/** A change as the lines it takes out and puts in, under its path. */
function shown(change: Change): string {
  return `${heading(change)}${diffTexts(change.before ?? '', change.after ?? '')}\n`;
}
