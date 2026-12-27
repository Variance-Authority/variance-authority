// compass: variance-authority.report.agent-surface
/** What `variance init --agent` changes, leaves and says, from the files as they were read. */
import { posix } from 'node:path';
import { EXIT_CLEAN, EXIT_OPERATOR, OperatorError, type ExitCode } from '../exit.js';
import type { ParsedInit } from '../init-args.js';
import type { Edit } from './text-edit.js';
import type { Change, Held } from './project-file.js';
import { withGuide, withoutGuide, type Edited } from './init-agents-md.js';
import { withHook, withoutHook } from './init-settings.js';

export interface Left { readonly path: string; readonly why: string }

/** One file to edit. */
export interface Planned { readonly path: string; readonly before: string | undefined; readonly edits: readonly Edit[] }

export interface Plan {
  readonly changes: readonly Planned[];
  readonly left: readonly Left[];
  /** What a person has to add for Claude Code to read `AGENTS.md`; empty where that is nothing. */
  readonly note: string;
}

/** The checkout, as far as an install asks about it. */
export interface Project {
  readonly isHome: boolean;
  readonly hasCli: boolean;
  /** The files at `CHANGED`, in that order. */
  readonly files: readonly Held[];
  /** The files at `READ_FIRST`, in that order. */
  readonly readFirst: readonly Held[];
}

/** How the question was settled: `given`, `refused`, only to `print`, or `nobody` to ask. */
export type Answer = 'given' | 'refused' | 'print' | 'nobody';

const GUIDE = 'AGENTS.md';
const EDITS: Readonly<Record<string, readonly [put: (before: string | undefined) => Edited, take: (before: string | undefined) => Edited]>> = {
  [GUIDE]: [withGuide, withoutGuide],
  '.claude/settings.json': [withHook, withoutHook],
};
export const CHANGED: readonly string[] = Object.keys(EDITS);
/** Where Claude Code looks for a project's instructions before `AGENTS.md`. */
export const READ_FIRST: readonly string[] = ['CLAUDE.md', '.claude/CLAUDE.md', 'CLAUDE.local.md'];

/** What an install, or its removal, changes in the project. */
export function planInit({ isHome, hasCli, files, readFirst }: Project, remove: boolean): Plan {
  if (isHome) throw new OperatorError('`init` sets up one project, and this is your home directory, whose agent settings apply to every project');
  // The hook it turns on runs an installed CLI, and downloads none.
  if (!remove && !hasCli) throw new OperatorError('`init` turns on a hook that runs the installed CLI, and there is none in this checkout or above it: install @variance-authority/cli here first');
  const changes: Planned[] = [];
  const left: Left[] = [];
  for (const file of files) {
    const planned = planFile(file, remove);
    if (planned === undefined) continue;
    if ('why' in planned) left.push(planned);
    else changes.push(planned);
  }
  return { changes, left, note: remove ? '' : importLine(files.find(({ path }) => path === GUIDE)!, readFirst) };
}

function planFile(file: Held, remove: boolean): Planned | Left | undefined {
  const { path } = file;
  if ('unread' in file) return { path, why: file.unread };
  const edited = EDITS[path]![remove ? 1 : 0](file.text);
  if ('left' in edited) return { path, why: edited.left };
  if (edited.edits.length === 0) return undefined;
  const why = file.fixed ?? (file.text?.includes('\0') === true ? 'it holds a NUL byte, so its change cannot be shown' : undefined);
  return why === undefined ? { path, before: file.text, edits: edited.edits } : { path, why };
}

function importLine(guide: Held, readFirst: readonly Held[]): string {
  const read = readFirst.flatMap((file) => 'text' in file && file.text !== undefined ? [{ path: file.path, text: file.text, real: file.real }] : []);
  if (read.some(({ path, text, real }) => ('real' in guide && real === guide.real) || importsGuide(path, text))) return '';
  for (const file of readFirst) if ('unread' in file) return `Could not tell whether Claude Code will read AGENTS.md here: ${file.unread}\n`;
  const [first] = read;
  return first === undefined ? '' : `Claude Code does not read AGENTS.md beside ${first.path}: add the line \`@${posix.relative(posix.dirname(first.path), 'AGENTS.md')}\` to ${first.path}\n`;
}

/** Whether the file at `path` imports the root's `AGENTS.md`; an import is read from the folder of the file that holds it. */
function importsGuide(path: string, text: string): boolean {
  return [...text.matchAll(/@(\S*?AGENTS\.md)\b/g)].some(([, named]) => posix.join(posix.dirname(path), named!) === 'AGENTS.md');
}

/** How the question is settled before it is put to anybody, or that it is to be asked. */
export function settled({ changes }: Plan, approval: ParsedInit['approval'], canAsk: boolean): Answer | 'ask' {
  if (changes.length === 0) return 'print';
  if (approval !== 'ask') return approval;
  return canAsk ? 'ask' : 'nobody';
}

/** What a person's reply means: a yes, or anything else. */
export const answerOf = (reply: string): Answer => (/^y(es)?$/i.test(reply.trim()) ? 'given' : 'refused');

/** The changes to write under `answer`. */
export const approved = (changes: readonly Change[], answer: Answer): readonly Change[] => (answer === 'given' ? changes : []);

/** The line above a change's own lines. */
export function heading({ path, before, after }: Change): string {
  return `${path}${before === undefined ? ' (new file)' : after === undefined ? ' (deleted)' : ''}\n`;
}

export const leftLine = ({ path, why }: Left): string => `Left ${path}: ${why}.\n`;

/** The last line, the stream it goes to and the exit code, once the question was settled and `failed` were approved and not written. */
export function ending({ changes, left }: Plan, answer: Answer, failed: readonly Left[], remove: ParsedInit['remove']): { readonly to: 'out' | 'err'; readonly text: string; readonly code: ExitCode } {
  const to = answer === 'nobody' ? 'err' : 'out';
  if (changes.length === 0) return { to, text: left.length === 0 ? 'Nothing to change.\n' : 'Nothing else to change.\n', code: EXIT_CLEAN };
  if (answer === 'print') return { to, text: '', code: EXIT_CLEAN };
  if (answer === 'nobody') return { to, text: 'Nothing was written: there is no terminal to ask at. Run it again with --yes to make these changes.\n', code: EXIT_OPERATOR };
  if (answer === 'refused') return { to, text: 'Nothing was written.\n', code: EXIT_CLEAN };
  // A file named in the plan was left on purpose; a change that was approved and not made is a failure.
  const code = failed.length === 0 ? EXIT_CLEAN : EXIT_OPERATOR;
  if (failed.length === changes.length) return { to, text: 'Nothing was written.\n', code };
  const kept = left.length + failed.length === 0 ? '' : ', except for what was left';
  return { to, text: `${remove ? 'Removed' : 'Done'}${kept}. Start a new agent session for it to take effect.\n`, code };
}
