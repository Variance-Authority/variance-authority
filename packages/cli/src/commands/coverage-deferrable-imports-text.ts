// compass: variance-authority.reach.crossings
/**
 * `variance coverage --deferrable-imports`: the imports only a file's top level
 * uses, the one bringing in the most code first, each with the lines that hold it.
 *
 * What a static import does, and what the sizes leave out, is printed under
 * every answer, an empty one included.
 */

import type { DeferrableImport, DeferrableImports } from '@variance-authority/sense/coverage-count';
import { cell, grouped, inFiles, moreInJson, notRead, table } from './coverage-summary.js';

/** How many imports are named; the JSON has every one. */
const NAMED_IMPORTS = 20;
/** How many uses an import's row names. */
const NAMED_USES = 5;

const TITLE = 'imports only the top level uses';
const NOTHING = 'no import was found that only the top level of its file uses and that alone brings code in';
const RUNS = 'a static import runs what it imports when the file loads, whatever uses it: import it lazily, and move the use into a function';
const LEFT_OUT = 'not counted: code that another import or a setup file loads too, and installed packages';

export function deferrableImportsLines(answer: DeferrableImports | undefined): readonly string[] {
  if (answer === undefined) return [];
  const { imports } = answer;
  return [
    ...(imports.length === 0 ? [NOTHING] : [
      `${TITLE}: ${inFiles(imports)}`,
      ...table([['  import', 'lines', 'modules', 'test files', 'used at'], ...imports.slice(0, NAMED_IMPORTS).map((one) => [`  ${edge(one)}`, ...sizes(one), uses(one)])]),
    ]),
    ...(imports.length > NAMED_IMPORTS ? [`  ${moreInJson(imports, NAMED_IMPORTS)}`] : []),
    `  ${RUNS}`,
    `  ${LEFT_OUT}`,
    ...unreadLines(answer),
  ];
}

export function deferrableImportsMarkdown(answer: DeferrableImports | undefined): readonly string[] {
  if (answer === undefined) return [];
  const { imports } = answer;
  const under = [RUNS, LEFT_OUT, ...unreadLines(answer)].flatMap((line) => ['', line]);
  if (imports.length === 0) return ['', NOTHING, ...under];
  return [
    '', '<details><summary>Imports only the top level uses</summary>',
    '', `**${TITLE}**: ${inFiles(imports)}`, '', '| Import | Lines | Modules | Test files | Used at |', '|---|--:|--:|--:|---|',
    ...imports.slice(0, NAMED_IMPORTS).map((one) => `| ${cell(edge(one))} | ${sizes(one).join(' | ')} | ${cell(uses(one))} |`),
    ...(imports.length > NAMED_IMPORTS ? ['', moreInJson(imports, NAMED_IMPORTS)] : []),
    ...under, '', '</details>',
  ];
}

function edge({ file, imported }: DeferrableImport): string {
  return `${file} -> ${imported}`;
}

function sizes({ lines, modules, testFiles }: DeferrableImport): readonly string[] {
  return [lines, modules, testFiles].map(grouped);
}

function uses({ uses: all }: DeferrableImport): string {
  const named = all.slice(0, NAMED_USES).map(({ name, line }) => `${name} ${line}`).join(', ');
  return all.length > NAMED_USES ? `${named} and ${grouped(all.length - NAMED_USES)} more` : named;
}

function unreadLines({ unread }: DeferrableImports): readonly string[] {
  return notRead(unread, 'what holds their imports');
}
