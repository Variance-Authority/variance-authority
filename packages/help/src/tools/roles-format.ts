/**
 * What each file under a directory is for, said from the roles the addon read.
 *
 * Apart from the tool for the reason `code-map-format.ts` is: the wording is a
 * pure function of the answer. One line counts the four roles; the roots that
 * reach the directory follow, each with who declared it, and a declared
 * pattern that starts at no file; then the routes a framework's file
 * convention gives, each with its layouts, or a route table, each with its
 * line; then the loose ends, each with its
 * folder and the files that import it, and how to settle one.
 */

// compass: variance-authority.report.agent-surface

import type { CodeRoles, CodeRoute } from '@variance-authority/sense/code-map';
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
    lines.push(...asked.routes.map((route) => `  route ${routeOf(route)}; read from the ${route.declared == null ? `${route.convention} file convention` : `route table, ${route.declared}`}`));
    if (asked.serves > asked.routes.length) lines.push(`  and ${plural(asked.serves - asked.routes.length, 'more route')}`);
    if (asked.wraps > 0) {
      const more = asked.wraps - asked.wrapped.length;
      lines.push(`  layout of ${plural(asked.wraps, 'page')}: ${asked.wrapped.map((page) => addressOf(page)).join('; ')}${more > 0 ? ` and ${more} more` : ''}`);
    }
  }
  if (answer.roots.length > 0) {
    lines.push('', 'Roots (manifest: its package.json; config: `entrypoints`; graph: what its own package never imports), by files reached here:');
    // A pattern that starts at no file is named past the cut, so a mistyped declaration shows.
    const reaching = answer.roots.filter((root) => root.starts > 0);
    lines.push(...reaching.slice(0, ROOTS_SHOWN).map((root) => `- ${root.name} (${root.from}): ${root.files} from ${plural(root.starts, 'start')}`));
    if (reaching.length > ROOTS_SHOWN) lines.push(`- ${reaching.length - ROOTS_SHOWN} more roots`);
    lines.push(...answer.roots.filter((root) => root.starts === 0).map((root) => `- ${root.name} (${root.from}): starts at no file: it matches none, or only tests`));
  }
  if (answer.routed > 0) {
    const from = [...sourcesOf(answer.routes.filter((route) => route.declared == null), 'file convention'), ...sourcesOf(answer.routes.filter((route) => route.declared != null), 'route table')];
    lines.push('', `Routes, read from ${from.join(' and ')} (\`conventions\` in the root config turns one off):`);
    lines.push(...answer.routes.map((route) => `- ${routeOf(route)}: ${route.path}${route.layouts.length === 0 ? '' : `, in ${route.layouts.join(', ')}`}${route.declared == null ? '' : `, declared at ${route.declared}`}`));
    const rest = answer.routed - answer.routes.length;
    if (rest > 0) lines.push(`${rest} more not shown; ask a folder inside this one to narrow.`);
  }
  if (answer.unrouted > 0) {
    const rest = answer.unrouted - answer.unread.length;
    lines.push('', `Not read as routes, because the path does not follow the file convention: ${answer.unread.join(', ')}${rest > 0 ? ` and ${rest} more` : ''}`);
  }
  if (answer.undeclared > 0) {
    lines.push('', 'Not read from a route table:');
    lines.push(...answer.unreadRoutes.map((route) => `- ${route.path}:${route.line}: ${route.address == null ? '' : `${route.address}, `}${route.why}`));
    const rest = answer.undeclared - answer.unreadRoutes.length;
    if (rest > 0) lines.push(`${rest} more not shown; ask a folder inside this one to narrow.`);
  }
  if (answer.loose > 0) {
    lines.push(
      '',
      answer.looseServed === 0
        ? 'Loose ends — no root or test reaches them; declare a root in `entrypoints` of the root config, or delete the file:'
        : `Loose ends — no root or test reaches them, but the framework loads ${answer.looseServed} of them for a route, with all they import. Declare those in \`entrypoints\` of the root config, then ask again before deleting any:`,
      ...answer.looseEnds.map((end) => `- ${end.path} (in ${end.folder === '' ? 'the root' : end.folder}${importedBy(end.importers)}${end.served ? '; loaded for a route' : ''})`),
    );
    const rest = answer.loose - answer.looseEnds.length;
    if (rest > 0) lines.push(`${rest} more not shown; ask a folder inside this one to narrow.`);
  }
  if (!answer.current) lines.push('', STALE_MAP);
  return lines.join('\n');
}

/** Where `routes` were read, `kind` being what carries them: none when there are none. */
function sourcesOf(routes: readonly CodeRoute[], kind: string): readonly string[] {
  const conventions = [...new Set(routes.map((route) => route.convention))];
  return conventions.length === 0 ? [] : [`the ${conventions.join(', ')} ${kind}`];
}

function addressOf(route: CodeRoute): string {
  return `${route.address}${route.slot == null ? '' : ` in slot @${route.slot}`}${route.intercepts ? ', intercepting' : ''}`;
}

function routeOf(route: CodeRoute): string {
  return `${addressOf(route)} (${route.kind})`;
}

function importedBy(importers: readonly string[]): string {
  if (importers.length === 0) return '; nothing imports it';
  const more = importers.length > IMPORTERS_SHOWN ? ` and ${importers.length - IMPORTERS_SHOWN} more` : '';
  return `; imported by ${importers.slice(0, IMPORTERS_SHOWN).join(', ')}${more}`;
}
