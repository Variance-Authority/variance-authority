/**
 * `docs_orient` reads known locations: declarations from the source index,
 * same-file condition initializers from the checkout through Sense, and calls
 * from recorded journeys. With no files it reads the prepared code map.
 * Nothing executes the code being read.
 */

// compass: variance-authority.report.agent-surface

import type { Tool } from '@variance-authority/mcp/tools';
import { countOf, spellingOf } from '@variance-authority/mcp/tools';
import { basename } from 'node:path';
import { codeMapPage, codeRoles } from '@variance-authority/sense/code-map';
import { journeysAround, type JourneysAsk } from '@variance-authority/sense/journeys';
import { orientAround, recordedCases } from '@variance-authority/sense/orient';
import { scopeDirectory } from '@variance-authority/sense/packages';
import { formatCodeMapPage, noCodeMap, unfoldedCodeMap } from './code-map-format.js';
import { formatRoles } from './roles-format.js';
import { packWithin } from './orient-budget.js';
import { budgetAsks } from './orient-budget-read.js';
import { formatOrientation, type OrientReading } from './orient-format.js';

/** Other packages shown per side, and names shown per package. */
const LIMITS = { rows: 5, names: 4 } as const;
/** Case titles shown per file. */
const TITLES = 3;
/** Lines of top-level declarations and their members shown per file; the rest are counted. */
const DECLARED_LINES = 40;
/** Whole-answer token budget for source at concrete lines, unless overridden. */
const SOURCE_TOKENS = 2000;
/** Loose ends, routes and pages of one layout listed by a roles answer; the rest are counted. */
const ROLES_LISTED = 30;

/** The files as they were said, each once, in the order said. */
export function filesOf(input: Readonly<Record<string, unknown>>): readonly string[] {
  const said = input['files'];
  const listed = typeof said === 'string' ? [said] : Array.isArray(said) ? said : [];
  const files = listed
    .filter((file): file is string => typeof file === 'string')
    .map((file) => file.trim().replace(/^\.\//u, ''))
    .filter((file) => file !== '');
  return [...new Set(files)];
}

/** Each file as said, split at a trailing `:<line>` or `:<first>-<last>` into the path and the lines it names. */
export function placesOf(files: readonly string[]): readonly { readonly said: string; readonly file: string; readonly lines?: { readonly start: number; readonly end: number } }[] {
  return files.map((said) => {
    const at = /^(.+):(\d+)(?:-(\d+))?$/u.exec(said);
    if (at === null) return { said, file: said };
    const start = Number(at[2]);
    return { said, file: at[1]!, lines: { start, end: at[3] === undefined ? start : Number(at[3]) } };
  });
}

/** Each file as said, split at a trailing `:<line>` into the path and the line asked about. */
export function asksOf(files: readonly string[]): readonly JourneysAsk[] {
  return placesOf(files).map(({ said, file, lines }) =>
    lines === undefined || lines.start !== lines.end ? { file: said } : { file, line: lines.start });
}

/**
 * Typed over nothing, like `docs_grep`: it reads no workspace value. The
 * checkout is the one the host names on the call, as `invocation.root`; with
 * none named it refuses, because the process's working directory is where the
 * host was launched and not necessarily the checkout it serves.
 */
export const orient: Tool<unknown> = {
  name: 'docs_orient',
  description: 'Read source and condition dependencies at known lines; otherwise read file structure or the code map. Uses the source index and latest recording.',
  inputSchema: {
    type: 'object',
    properties: {
      files: {
        type: 'array',
        items: { type: 'string' },
        description:
          'Git paths, optionally followed by :line.',
      },
      area: {
        type: 'string',
        description: 'Code-map area id, such as 4.1.',
      },
      declarations: {
        type: 'boolean',
        description: 'Structural map with every external dependency declaration.',
      },
      budget: {
        anyOf: [{ type: 'integer', minimum: 1 }, { type: 'string', enum: ['none'] }],
        description: 'Source tokens: 2000 by default, none for uncut output. Line-only requests.',
      },
      roles: {
        type: 'string',
        description: 'Folder (. for all): files as production, test, support or loose end, roots, routes, loose ends; with files, theirs.',
      },
    },
    additionalProperties: false,
  },

  run: (_subject, input, invocation) => {
    const said = filesOf(input);
    const asks = asksOf(said);
    const files = [...new Set(asks.map((ask) => ask.file))];
    const area = typeof input['area'] === 'string' ? input['area'].trim() : undefined;
    const root = invocation?.root;
    if (root === undefined) {
      throw new Error('`orient` reads what a checkout published, and this host named no checkout to read');
    }
    const declarations = input['declarations'] === true;
    if (typeof input['roles'] === 'string') {
      if (area !== undefined || declarations || input['budget'] !== undefined) {
        throw new Error('`roles` reads what each file under a folder is for, and takes only `files`; ask `area`, `declarations` or `budget` apart.');
      }
      return rolesOf(root, input['roles'], files);
    }
    if (said.length === 0) {
      if (input['budget'] !== undefined) throw new Error('`--budget` packs the text around lines given with `--files`, as `<path>:<line>`; a code-map page has no line to pack.');
      if (declarations) throw new Error('`--declarations` needs `--files`; a code-map page has no external dependency declarations.');
      return mapPage(root, area === '' ? undefined : area);
    }
    if (area !== undefined) {
      throw new Error(
        '`orient` reads either the graph around some files or one page of the code map, and was given both; ' +
          'ask with `files` alone, or with `area` alone.',
      );
    }
    const budget = input['budget'] === 'none' ? null : countOf(input, 'budget', 'tokens', spellingOf(invocation)) ?? SOURCE_TOKENS;
    const lines = asks.flatMap((ask) => (ask.line == null ? [] : [{ file: ask.file, line: ask.line }]));
    if (input['budget'] !== undefined) {
      const unlined = said.filter((_, at) => asks[at]!.line == null);
      if (unlined.length > 0) throw new Error(`\`--budget\` packs the text around a line, so each file is given as \`<path>:<line>\`, and ${unlined.map((file) => `\`${file}\``).join(', ')} names none`);
      if (declarations) throw new Error('`--budget` limits source at lines; `--declarations` requests a structural map. Ask with one of them.');
    }
    if (lines.length === asks.length && !declarations) {
      const { lines: held } = orientAround(root, files, LIMITS, { rows: 0, names: 0 }, 0, lines);
      const journeys = journeysOf(root, asks);
      const asked = asks.map((ask, at) => ({ said: said[at]!, file: ask.file, line: ask.line! }));
      return packWithin(budgetAsks(root, asked, held ?? [], journeys.journeys ?? journeys.journeysUnread ?? []), budget);
    }
    const { packages: around, external, declarations: declared, lines: held } = orientAround(root, files, LIMITS, { rows: 8, names: 3 }, DECLARED_LINES, lines);
    return formatOrientation({
      asks,
      declarations,
      around,
      ...(held === undefined ? {} : { lines: held }),
      ...(declared === undefined ? {} : { declared }),
      external: { ...external, declarationsQuestion: spellingOf(invocation).question(orient, { files: said, declarations: true }) },
      recorded: recordedCases(root, files, TITLES),
      ...journeysOf(root, asks),
    });
  },
};

/** The journeys part, or why it could not be read; the rest of the answer stands either way. */
function journeysOf(root: string, asks: readonly JourneysAsk[]): Pick<OrientReading, 'journeys' | 'journeysUnread'> {
  try {
    return { journeys: journeysAround(root, asks) };
  } catch (error) {
    return { journeysUnread: error instanceof Error ? error.message : String(error) };
  }
}

/** What each file under `folder` is for, or why no roles are kept. */
function rolesOf(root: string, folder: string, files: readonly string[]): string {
  const from = scopeDirectory(folder);
  const answer = codeRoles(root, { from, files, limit: ROLES_LISTED });
  if (answer === undefined) {
    return `No roles are kept beside the source index of ${root}: \`variance index\` derives them in a checkout git lists.`;
  }
  return formatRoles(answer, from);
}

/** One page of the code map, or why there is none to print. */
function mapPage(root: string, area: string | undefined): string {
  const { index, answer } = codeMapPage(root, area);
  const files = 'With files in hand, `files` reads the graph around them.';
  if (answer === undefined) {
    return `${noCodeMap(index)} ${files}`;
  }
  const { layers, page } = answer;
  if (layers === undefined || layers === null) {
    return `${unfoldedCodeMap(index, answer.unmade ?? undefined)} ${files}`;
  }
  if (page === undefined || page === null) {
    throw new Error(`the code map has no area \`${area ?? ''}\`; the top page, asked with no \`area\`, lists the areas`);
  }
  return formatCodeMapPage({ current: answer.current, layers, page }, basename(root));
}
