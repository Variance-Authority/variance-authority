// compass: variance-authority.report.agent-surface
import { shortDigest } from '../short-digest.js';
import type { Edit } from './text-edit.js';

/**
 * The block `variance init --agent` keeps in `AGENTS.md`.
 *
 * Its first marker carries a digest of the words between the markers, so a
 * block that was edited since is known, and is the editor's; a formatter that
 * only moves its line breaks is no editor. `new` says the file
 * was made for the block, and `eol` that its last line was ended for it: a
 * removal takes those too, where nothing was written after them.
 */

/** What to change in a file, nothing where `edits` is empty, or why it is left alone. */
export type Edited = { readonly edits: readonly Edit[] } | { readonly left: string };

/** `docs/agent-workspace-api.md` shows these words, and a test holds the two together. */
export const AGENT_GUIDE = `## Finding your way in the code

After an edit, run \`npm exec -- variance index --wait\`. Use
\`npm exec -- variance ask uses --name <name>\` for importers,
\`npm exec -- variance ask symbol --name <name>\` for declarations, and
\`npm exec -- variance ask search --query <words>\` to find a name by what it does.
Use \`npm exec -- variance ask classify --query '<the task text>'\` to find names
and files on a package map. Use \`rg\` for YAML, JSON, Markdown and shell files too. An empty
source result says nothing about a file the index did not read. The
\`variance-authority\` skill lists the file types the index reads.
`;

const BLOCK = /<!-- variance init (?:(new|eol) )?([0-9a-f]+) -->\r?\n([^]*?)<!-- end variance init -->(?:\r?\n|$)/;
/** Why an install leaves what another version of this command wrote. */
export const OLDER = 'what an older version of this command added is in it; run this with --remove, then without, to renew it';
const MARKER = /<!-- (?:end )?variance init\b/g;

/** The short digest a block or a hook is known by. */
export function markOf(text: string): string {
  return shortDigest(text, 12);
}

/** The line end `text` uses. */
export const eolOf = (text: string): string => (text.includes('\r\n') ? '\r\n' : '\n');

const guideMark = (guide: string): string => markOf(guide.trim().split(/\s+/).join(' '));

export function withGuide(before: string | undefined): Edited {
  const found = before === undefined ? undefined : blockIn(before);
  if (found !== undefined) return 'left' in found ? found : found.mark === guideMark(AGENT_GUIDE) ? { edits: [] } : { left: OLDER };
  const [title] = AGENT_GUIDE.split('\n', 1);
  if (before?.split(/\r?\n/).includes(title!) === true) return { left: `it already has a "${title!}" section this command did not add` };
  const eol = eolOf(before ?? '');
  const open = before !== undefined && before !== '' && !before.endsWith('\n');
  const made = before === undefined ? 'new ' : open ? 'eol ' : '';
  const block = `<!-- variance init ${made}${guideMark(AGENT_GUIDE)} -->\n${AGENT_GUIDE}<!-- end variance init -->\n`;
  return { edits: [{ whole: `${before ?? ''}${open ? eol : ''}${block.replaceAll('\n', eol)}` }] };
}

export function withoutGuide(before: string | undefined): Edited {
  const found = before === undefined ? undefined : blockIn(before);
  if (before === undefined || found === undefined) return { edits: [] };
  if ('left' in found) return found;
  const [above, below] = [before.slice(0, found.start), before.slice(found.end)];
  if (found.made === 'new' && above + below === '') return { edits: [{ whole: undefined }] };
  // The line end an install put in is the one its block uses: a lone CR before it was there.
  const eol = eolOf(before.slice(found.start, found.end));
  return { edits: [{ whole: found.made === 'eol' && below === '' && above.endsWith(eol) ? above.slice(0, -eol.length) : above + below }] };
}

function blockIn(text: string): { readonly start: number; readonly end: number; readonly made: string | undefined; readonly mark: string } | { readonly left: string } | undefined {
  const markers = text.match(MARKER)?.length ?? 0;
  if (markers === 0) return undefined;
  const found = BLOCK.exec(text);
  if (found === null || markers !== 2) return { left: 'the markers of its variance block were edited' };
  return guideMark(found[3]!) === found[2]
    ? { start: found.index, end: found.index + found[0].length, made: found[1], mark: found[2]! }
    : { left: 'its variance block was edited by hand' };
}
