// compass: variance-authority.report.agent-surface
import { existsSync, lstatSync, readFileSync, statSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { physical } from '@variance-authority/sense/checkout';
import { checkoutPath } from '@variance-authority/sense/checkout-path';
import { messageOf } from '../config-values.js';
import { OperatorError } from '../exit.js';
import { withGuide, withoutGuide, type Edited } from './init-agents-md.js';
import { withHook, withoutHook } from './init-settings.js';

/** One file an install or a removal changes; `undefined` is a file that is not there. */
export interface Change {
  /** From the root of the checkout, as every path here. */
  readonly path: string;
  readonly before: string | undefined;
  readonly after: string | undefined;
}

export interface Left { readonly path: string; readonly why: string }

export interface Plan {
  readonly changes: readonly Change[];
  readonly left: readonly Left[];
}

const FILES: readonly (readonly [string, (before: string | undefined) => Edited, (before: string | undefined) => Edited])[] = [
  ['AGENTS.md', withGuide, withoutGuide],
  ['.claude/settings.json', withHook, withoutHook],
];
const INSTALLED = 'node_modules/@variance-authority/cli/package.json';

/** What an install, or its removal, would change under `root`. It writes nothing. */
export function planInit(root: string, remove: boolean): Plan {
  if (physical(root) === physical(homedir())) throw new OperatorError('`init` sets up one project, and this is your home directory, whose agent settings apply to every project');
  // The hook it turns on runs the CLI this checkout has, and downloads none.
  if (!remove && !existsSync(join(root, INSTALLED))) throw new OperatorError('`init` turns on a hook that runs the CLI installed in this checkout, and there is none: install @variance-authority/cli here first');
  const changes: Change[] = [];
  const left: Left[] = [];
  for (const [path, put, take] of FILES) {
    try {
      const before = heldAt(root, path);
      const edited = (remove ? take : put)(before);
      const why = 'left' in edited ? edited.left : edited.text === before ? undefined : unwritable(root, path, before);
      if (why !== undefined) left.push({ path, why });
      else if ('text' in edited && edited.text !== before) changes.push({ path, before, after: edited.text });
    } catch (error) {
      left.push({ path, why: messageOf(error) });
    }
  }
  return { changes, left };
}

/** The file beside which Claude Code does not read `AGENTS.md`, and the line that makes it; absent where it reads it. */
export function importNeeded(root: string): { readonly path: string; readonly line: string } | undefined {
  const guide = physical(join(root, 'AGENTS.md'));
  const read = ['CLAUDE.md', '.claude/CLAUDE.md', 'CLAUDE.local.md'].filter((path) => statSync(join(root, path), { throwIfNoEntry: false })?.isFile() === true);
  if (read.some((path) => physical(join(root, path)) === guide || /@\S*AGENTS\.md/.test(heldAt(root, path)!))) return undefined;
  return read[0] === undefined ? undefined : { path: read[0], line: `@${relative(dirname(read[0]), 'AGENTS.md')}` };
}

/** The text of the file at `path`, as it stands now. */
export function heldAt(root: string, path: string): string | undefined {
  const at = join(root, path);
  return existsSync(at) ? readFileSync(at, 'utf8') : undefined;
}

/** Why the file at `path`, which reads as `before`, cannot be shown, or be written without touching something else. */
export function unwritable(root: string, path: string, before: string | undefined): string | undefined {
  const at = join(root, path);
  if (leadsNowhere(root, at) || 'outside' in checkoutPath(physical(root), physical(at))) return 'it leads outside this checkout, or nowhere';
  if (before?.includes('\0') === true) return 'it holds a NUL byte, so its change cannot be shown';
  return before !== undefined && !readFileSync(at).equals(Buffer.from(before)) ? 'it is not UTF-8' : undefined;
}

/** Whether a link on the way from `root` to `at` points at nothing, which leaves no place to compare. */
function leadsNowhere(root: string, at: string): boolean {
  if (at === root) return false;
  return (!existsSync(at) && lstatSync(at, { throwIfNoEntry: false }) !== undefined) || leadsNowhere(root, dirname(at));
}
