// compass: variance-authority.reach.crossings
/**
 * `variance coverage --deferrable-imports`: the imports only a file's top level
 * uses, the one bringing in the most code first, each with the lines that hold it.
 *
 * What a static import does, and what the sizes leave out, is printed under
 * every answer, an empty one included.
 */

import { firstNames } from '@variance-authority/help/tools';
import type { DeferrableImport, DeferrableImports } from '@variance-authority/sense/coverage-count';
import { cell, grouped, inFiles, notRead, table } from './coverage-summary.js';

/** How many uses an import's row names. */
const NAMED_USES = 5;

const TITLE = 'imports only the top level uses';
const NOTHING = 'no import was found that only the top level of its file uses and that alone brings code in';
const SMALLER = 'smaller ones are not named: `--from <dir>` asks about one directory';
const RUNS = 'a static import runs what it imports when the file loads, whatever uses it: import it lazily, and move the use into a function';
const LEFT_OUT = 'not counted: code that another static import loads too or that waits behind an `import()`, installed packages, and what a test file imports itself; code a setup file loads too is counted; an import that adds no code by itself has no row';

export function deferrableImportsLines(answer: DeferrableImports | undefined): readonly string[] {
  if (answer === undefined) return [];
  const { imports, more } = answer;
  return [
    ...(imports.length === 0 ? [NOTHING] : [
      `${TITLE}: ${inFiles(imports)}`,
      ...table([['  import', 'lines', 'test files', 'used at'], ...imports.map((one) => [`  ${edge(one)}`, ...sizes(one), uses(one)])]),
    ]),
    ...(more ? [`  ${SMALLER}`] : []),
    `  ${RUNS}`,
    `  ${LEFT_OUT}`,
    ...unreadLines(answer),
  ];
}

export function deferrableImportsMarkdown(answer: DeferrableImports | undefined): readonly string[] {
  if (answer === undefined) return [];
  const { imports, more } = answer;
  const under = [RUNS, LEFT_OUT, ...unreadLines(answer)].flatMap((line) => ['', line]);
  if (imports.length === 0) return ['', NOTHING, ...under];
  return [
    '', '<details><summary>Imports only the top level uses</summary>',
    '', `**${TITLE}**: ${inFiles(imports)}`, '', '| Import | Lines | Test files | Used at |', '|---|--:|--:|---|',
    ...imports.map((one) => `| ${cell(edge(one))} | ${sizes(one).join(' | ')} | ${cell(uses(one))} |`),
    ...(more ? ['', SMALLER] : []),
    ...under, '', '</details>',
  ];
}

function edge({ file, imported }: DeferrableImport): string {
  return `${file} -> ${imported}`;
}

function sizes({ lines, testFiles }: DeferrableImport): readonly string[] {
  return [lines, testFiles].map(grouped);
}

function uses({ uses: all }: DeferrableImport): string {
  return firstNames(all.map(({ name, line }) => `${name} ${line}`), NAMED_USES);
}

function unreadLines({ unread }: DeferrableImports): readonly string[] {
  return notRead(unread, 'what holds their imports');
}
