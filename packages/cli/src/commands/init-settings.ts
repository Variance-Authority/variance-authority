// compass: variance-authority.report.agent-surface
import { isRecord } from '../config-values.js';
import { ANSWERED } from './hook-call.js';
import { eolOf, markOf, OLDER, type Edited } from './init-agents-md.js';
import { cut, put, spanOf, under, type Span } from './json-spans.js';

/**
 * The entry `variance init --agent` keeps in `.claude/settings.json`.
 *
 * JSON has no comments, and the host may refuse a field it does not know, so the
 * mark is a shell comment that ends the hook's own command. It says how many of
 * the containers around the entry were made for it (`0` none, `1` the event's
 * list, `2` `hooks`, `3` the file) so a removal takes those too, and holds a
 * digest of the entry, so an edited one is known.
 */
const EVENT = ANSWERED.event;
const COMMAND = 'npx --no-install variance hook';
const EDITED = 'its `variance hook` entry was edited by hand';
const OURS = ' # variance init';
const MARK = / # variance init ([0-3]) ([0-9a-f]+)$/;

interface Group { readonly matcher?: string; readonly hooks: readonly { readonly type: string; readonly command: string }[] }

const groupWith = (command: string): Group => ({ matcher: ANSWERED.tools.join('|'), hooks: [{ type: 'command', command }] });
const hookMark = (): string => markOf(JSON.stringify(groupWith(COMMAND)));
const markedGroup = (made: number): Group => groupWith(`${COMMAND} # variance init ${made} ${hookMark()}`);

export function withHook(before: string | undefined): Edited {
  if (before === undefined) return { text: `${JSON.stringify({ hooks: { [EVENT]: [markedGroup(3)] } }, null, 2)}\n` };
  const read = readSettings(before);
  if ('left' in read) return read;
  if (read.edited) return { left: EDITED };
  if (read.ours.length > 0) return read.ours.every((one) => one.mark === hookMark()) ? { text: before } : { left: OLDER };
  return read.foreign ? { left: 'a `variance hook` this command did not add is already in it' } : { text: added(before, read.span) };
}

export function withoutHook(before: string | undefined): Edited {
  if (before === undefined) return { text: before };
  const read = readSettings(before);
  if ('left' in read) return before.includes(OURS) ? read : { text: before };
  if (read.edited) return { left: EDITED };
  // A hook somebody else turned on is nothing of ours to take out.
  const [first] = read.ours;
  // A merge can leave the entry in twice, and each cut moves the places of the rest.
  return first === undefined ? { text: before } : withoutHook(withoutEntry(before, read.span, first));
}

/** `before` without `entry`, and without the containers made for it that hold nothing else now. */
function withoutEntry(before: string, span: Span, { made, index }: Entry): string | undefined {
  let text = cut(before, under(under(span, 'hooks')!, EVENT)!, index);
  for (const [holds, key] of [[1, EVENT], [2, 'hooks']] as const) {
    const root = spanOf(text);
    const holder = holds === 1 ? under(root, 'hooks')! : root;
    const at = holder.items.map((item) => item.key).lastIndexOf(key);
    if (made < holds || holder.items[at]!.value.items.length > 0) return text;
    text = cut(text, holder, at);
  }
  return made === 3 && spanOf(text).items.length === 0 ? undefined : text;
}

/** The settings with the entry first in the outermost container already there. */
function added(before: string, root: Span): string {
  const hooks = under(root, 'hooks');
  const event = hooks && under(hooks, EVENT);
  const line = (depth: number): string => `${eolOf(before)}${unitOf(before).repeat(depth)}`;
  if (event !== undefined) return put(before, event, printed(before, markedGroup(0), 3), line(3));
  if (hooks !== undefined) return put(before, hooks, `"${EVENT}": ${printed(before, [markedGroup(1)], 2)}`, line(2));
  return put(before, root, `"hooks": ${printed(before, { [EVENT]: [markedGroup(2)] }, 1)}`, line(1));
}

/** An entry this command added, as it wrote it. */
interface Entry { readonly made: number; readonly index: number; readonly mark: string }

interface Settings {
  readonly span: Span;
  readonly ours: readonly Entry[];
  /** Whether an entry with this command's mark reads otherwise than it was written. */
  readonly edited: boolean;
  /** Whether a `variance hook` without the mark is there. */
  readonly foreign: boolean;
}

/** Every entry that runs `variance hook`, or why the settings cannot take one. */
function readSettings(text: string): Settings | { readonly left: string } {
  let settings: unknown;
  try {
    settings = JSON.parse(text);
  } catch {
    return { left: 'it is not JSON this command can read' };
  }
  if (!isRecord(settings)) return { left: 'it does not hold an object' };
  const hooks = settings['hooks'] ?? (('hooks' in settings) ? null : {});
  if (!isRecord(hooks)) return { left: 'its `hooks` is not an object' };
  if (EVENT in hooks && !Array.isArray(hooks[EVENT])) return { left: `its \`hooks.${EVENT}\` is not a list` };
  const ours: Entry[] = [];
  let [edited, foreign] = [false, false];
  for (const [event, groups] of Object.entries(hooks)) {
    for (const [index, group] of (Array.isArray(groups) ? groups : []).entries()) {
      const commands = commandsOf(group);
      const command = commands.find((one) => one.includes(OURS));
      if (command === undefined) {
        foreign ||= commands.some((one) => /\bvariance hook\b/.test(one));
        continue;
      }
      const [mark, made, digest] = MARK.exec(command) ?? [''];
      const bare = JSON.stringify(group).replace(JSON.stringify(command), JSON.stringify(command.slice(0, command.length - mark.length)));
      if (event === EVENT && markOf(bare) === digest) ours.push({ made: Number(made), index, mark: digest });
      else edited = true;
    }
  }
  return { span: spanOf(text), ours, edited, foreign };
}

function commandsOf(group: unknown): readonly string[] {
  const hooks = isRecord(group) ? group['hooks'] : undefined;
  return (Array.isArray(hooks) ? hooks : []).flatMap((hook) => (isRecord(hook) && typeof hook['command'] === 'string' ? [hook['command']] : []));
}

/** `value` as the file would print it at `depth`: its own indent and line ends. */
function printed(text: string, value: unknown, depth: number): string {
  return JSON.stringify(value, null, unitOf(text)).replaceAll('\n', `${eolOf(text)}${unitOf(text).repeat(depth)}`);
}

const unitOf = (text: string): string => /^\s*\{\r?\n([ \t]+)"/.exec(text)?.[1] ?? '  ';
