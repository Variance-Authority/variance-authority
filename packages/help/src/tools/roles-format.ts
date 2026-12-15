/**
 * What each file under a directory is for, said from the roles the addon read.
 *
 * Apart from the tool for the reason `code-map-format.ts` is: the wording is a
 * pure function of the answer. One line counts the four roles; the roots that
 * reach the directory follow, each with who declared it, and a declared
 * pattern that starts at no file; then the loose ends,
 * each with its folder and the files that import it, and how to settle one.
 */

// compass: variance-authority.report.agent-surface

import type { CodeRoles } from '@variance-authority/sense';
import { STALE_MAP } from './code-map-format.js';
import { plural } from './format.js';

/** Roots shown, most files first; the rest are counted. */
export const ROOTS_SHOWN = 12;
/** Importers shown per loose end; the rest are counted. */
const IMPORTERS_SHOWN = 3;

/** The answer as `variance ask orient --roles` prints it; `directory` is `''` for the whole checkout. */
export function formatRoles(answer: CodeRoles, directory: string): string {
  const where = directory === '' ? 'the checkout' : directory;
  const lines = [`# ${plural(answer.files, 'counted file')} under ${where}: ${answer.counts.map(({ role, files }) => (role === 'loose end' ? plural(files, role) : `${files} ${role}`)).join(', ')}`];
  for (const asked of answer.asked) {
    const role = asked.role ?? 'not counted by the code map';
    lines.push(`${asked.path}: ${role}${asked.roots.length === 0 ? '' : `, reached from ${asked.roots.join(', ')}`}`);
  }
  if (answer.roots.length > 0) {
    lines.push('', 'Roots (manifest: its package.json; config: `entrypoints`; graph: what its own package never imports), by files reached here:');
    // A pattern that starts at no file is named past the cut, so a mistyped declaration shows.
    const reaching = answer.roots.filter((root) => root.starts > 0);
    lines.push(...reaching.slice(0, ROOTS_SHOWN).map((root) => `- ${root.name} (${root.from}): ${root.files} from ${plural(root.starts, 'start')}`));
    if (reaching.length > ROOTS_SHOWN) lines.push(`- ${reaching.length - ROOTS_SHOWN} more roots`);
    lines.push(...answer.roots.filter((root) => root.starts === 0).map((root) => `- ${root.name} (${root.from}): starts at no file: it matches none, or only tests`));
  }
  if (answer.loose > 0) {
    lines.push(
      '',
      `Loose ends — no root or test reaches them; declare a root in \`entrypoints\` of the root config, or delete the file:`,
      ...answer.looseEnds.map((end) => `- ${end.path} (in ${end.folder === '' ? 'the root' : end.folder}${importedBy(end.importers)})`),
    );
    const rest = answer.loose - answer.looseEnds.length;
    if (rest > 0) lines.push(`${rest} more not shown; ask a folder inside this one to narrow.`);
  }
  if (!answer.current) lines.push('', STALE_MAP);
  return lines.join('\n');
}

function importedBy(importers: readonly string[]): string {
  if (importers.length === 0) return '; nothing imports it';
  const more = importers.length > IMPORTERS_SHOWN ? ` and ${importers.length - IMPORTERS_SHOWN} more` : '';
  return `; imported by ${importers.slice(0, IMPORTERS_SHOWN).join(', ')}${more}`;
}
