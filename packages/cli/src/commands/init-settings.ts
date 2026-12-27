// compass: variance-authority.report.agent-surface
import { isRecord } from '../config-values.js';
import { ANSWERED } from './hook-call.js';
import { eolOf, markOf, OLDER, type Edited } from './init-agents-md.js';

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
/** Where the entry stands in the settings. */
const LIST = ['hooks', EVENT];
const COMMAND = 'npx --no-install variance hook';
const EDITED = 'its `variance hook` entry was edited by hand';
const OURS = ' # variance init';
const MARK = / # variance init ([0-3]) ([0-9a-f]+)$/;

interface Group { readonly matcher?: string; readonly hooks: readonly { readonly type: string; readonly command: string }[] }

const groupWith = (command: string): Group => ({ matcher: ANSWERED.tools.join('|'), hooks: [{ type: 'command', command }] });
const hookMark = (): string => markOf(JSON.stringify(groupWith(COMMAND)));
const markedGroup = (made: number): Group => groupWith(`${COMMAND} # variance init ${made} ${hookMark()}`);

export function withHook(before: string | undefined): Edited {
  if (before === undefined) return { edits: [{ whole: `${JSON.stringify({ hooks: { [EVENT]: [markedGroup(3)] } }, null, 2)}\n` }] };
  const read = readSettings(before);
  if ('left' in read) return read;
  if (read.edited) return { left: EDITED };
  if (read.ours.length > 0) return read.ours.every((one) => one.mark === hookMark()) ? { edits: [] } : { left: OLDER };
  if (read.foreign) return { left: 'a `variance hook` this command did not add is already in it' };
  return { edits: [{ put: markedGroup(read.missing), into: LIST, eol: eolOf(before) }] };
}

export function withoutHook(before: string | undefined): Edited {
  if (before === undefined) return { edits: [] };
  const read = readSettings(before);
  if ('left' in read) return before.includes(OURS) ? read : { edits: [] };
  if (read.edited) return { left: EDITED };
  if (read.alone) return { edits: [{ whole: undefined }] };
  // A hook somebody else turned on is nothing of ours to take out. A merge can
  // leave the entry in twice, and each one taken moves the next up by one.
  return { edits: read.ours.map(({ index, made }, gone) => ({ take: index - gone, from: LIST, made })) };
}

/** An entry this command added, as it wrote it. */
interface Entry { readonly made: number; readonly index: number; readonly mark: string }

interface Settings {
  /** How many of the containers around an entry are not there: `1` the event's list, `2` `hooks` too. */
  readonly missing: 0 | 1 | 2;
  readonly ours: readonly Entry[];
  /** Whether an entry with this command's mark reads otherwise than it was written. */
  readonly edited: boolean;
  /** Whether the file was made for the entries it holds, and holds nothing else. */
  readonly alone: boolean;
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
  // The text is compared, and not the value: a key written twice is in the text alone.
  const bareText = (json: string): string => json.replace(/\s/g, '');
  const entries = ours.map(({ index }) => (hooks[EVENT] as readonly unknown[])[index]);
  const alone = ours.at(-1)?.made === 3 && bareText(text) === bareText(JSON.stringify({ hooks: { [EVENT]: entries } }));
  return { missing: !('hooks' in settings) ? 2 : EVENT in hooks ? 0 : 1, ours, edited, foreign, alone };
}

function commandsOf(group: unknown): readonly string[] {
  const hooks = isRecord(group) ? group['hooks'] : undefined;
  return (Array.isArray(hooks) ? hooks : []).flatMap((hook) => (isRecord(hook) && typeof hook['command'] === 'string' ? [hook['command']] : []));
}
