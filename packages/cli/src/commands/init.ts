// compass: variance-authority.report.agent-surface
/**
 * `variance init --agent`: set this checkout up for a coding agent.
 *
 * It adds the source questions to `AGENTS.md`, and turns `variance hook` on in
 * the project's Claude Code settings.
 * Every change is printed before it is made, is made only on approval, and is
 * marked, so that `--remove` takes out that and nothing else.
 */
import { existsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { repositoryRoot } from '@variance-authority/sense/cache-root';
import { diffTexts } from '@variance-authority/sense/change';
import { physical } from '@variance-authority/sense/checkout';
import type { ExitCode } from '../exit.js';
import type { ParsedInit } from '../init-args.js';
import { heldAt, replaceAt, type Change, type Held } from './project-file.js';
import { CHANGED, READ_FIRST, ending, importLine, leftLine, planInit, type Answer } from './init-plan.js';

export interface Asking {
  readonly cwd: string;
  /** Puts the question to a person; absent where there is none. */
  readonly ask?: ((question: string) => Promise<boolean>) | undefined;
}

/** What `npx --no-install variance`, the hook's command, runs. */
const INSTALLED = 'node_modules/.bin/variance';

export async function runInit(
  { remove, approval }: ParsedInit,
  streams: { out(text: string): void; err(text: string): void },
  { cwd, ask }: Asking = { cwd: process.cwd(), ask: process.stdin.isTTY && process.stdout.isTTY ? atTerminal : undefined },
): Promise<ExitCode> {
  const root = repositoryRoot(cwd);
  const held = (path: string): Held => heldAt(root, path);
  const plan = planInit({ isHome: physical(root) === physical(homedir()), hasCli: existsSync(join(root, INSTALLED)), files: CHANGED.map(held) }, remove);
  streams.out([...plan.changes.map(shown), ...plan.left.map(leftLine), remove ? '' : importLine(held('AGENTS.md'), READ_FIRST.map(held))].join(''));

  const answer = plan.changes.length === 0 ? 'print' : await answered(approval, ask, `Make these changes in ${root}? [y/N] `);
  const failed = (answer === 'given' ? plan.changes : []).flatMap((change) => {
    const why = replaceAt(root, change);
    return why === undefined ? [] : [{ path: change.path, why }];
  });
  streams.out(failed.map(leftLine).join(''));

  const { text, code } = ending(plan, answer, failed, remove);
  (answer === 'nobody' ? streams.err : streams.out)(text);
  return code;
}

async function answered(approval: ParsedInit['approval'], ask: Asking['ask'], question: string): Promise<Answer> {
  if (approval !== 'ask') return approval;
  if (ask === undefined) return 'nobody';
  return (await ask(question)) ? 'given' : 'refused';
}

/** A change as the lines it takes out and puts in, under its path. */
function shown({ path, before, after }: Change): string {
  return `${path}${before === undefined ? ' (new file)' : after === undefined ? ' (deleted)' : ''}\n${diffTexts(before ?? '', after ?? '')}\n`;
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
