// compass: variance-authority.reach
/**
 * `variance grow` over a folder or a test as text or JSON: one line per function,
 * longest first, with its counts and no score, then how many were left out,
 * then what the answer has not read and the command that reads each. The JSON
 * holds the same rows, cut at the same limit, so neither form grows with the
 * folder.
 */

import { plural } from '@variance-authority/help/tools';
import { STORY_VARIABLE } from '@variance-authority/sense/story';
import type { ScopeFunction } from '@variance-authority/sense/test-selection';
import { GRADES } from '../grades.js';
import type { ScopedGrow as Scoped } from './grow.js';

export function formatScope(answer: Scoped, format: 'text' | 'json'): string {
  const { read, refused, scope } = answer;
  if (format === 'json') return `${JSON.stringify({ read, refused, ...scope }, undefined, 2)}\n`;
  return `${scopeText(answer).join('\n')}\n`;
}

function scopeText({ read, refused, scope }: Scoped): readonly string[] {
  const { functions, total, unstoried, unproved, cases, grades } = scope;
  const lines = [`Read the record${read.length === 1 ? '' : 's'} of ${read.join(', ')}. Lines are as recorded.`, ''];
  const where = 'under' in scope ? `under ${scope.under.join(', ')}` : `${plural(cases?.read ?? 0, 'case')} of ${scope.enteredBy} entered`;
  lines.push(grades.counts.some((count) => count > 0) ? `Grade ${where}: ${grades.median}, by the median of the level below. ${countsOf(grades.counts)}, a file's own top-level code counting as one function.` : `Grade ${where}: no function to grade.`);
  for (const one of grades.scopes) lines.push(`  ${one.level} ${one.path}: ${one.median}; ${countsOf(one.counts)}`);
  if (grades.below > grades.scopes.length) lines.push(`  and ${plural(grades.below - grades.scopes.length, 'more scope')} below it; --limit widens it.`);
  lines.push('', `Functions ${where}, longest first: ${functions.length} of ${total}.`);
  for (const one of functions) lines.push(`  ${one.file}:${one.startLine}-${one.endLine} ${one.name}, ${plural(one.lines, 'line')}: ${one.grade}, ${nextOf(one)}; ${reachOf(one)}; ${inputsOf(one)}; ${strengthOf(one)}`);
  if (total > functions.length) lines.push(`${plural(total - functions.length, 'more function')}; a narrower folder lists them.`);
  const stories: string[] = [];
  if (unstoried.functions > 0) {
    const more = unstoried.files > unstoried.record.length ? ` and ${plural(unstoried.files - unstoried.record.length, 'more test file')}` : '';
    stories.push(`${plural(unstoried.functions, 'function')} no story says what ${unstoried.functions === 1 ? 'it was' : 'they were'} handed: run ${unstoried.record.join(', ')}${more} with ${STORY_VARIABLE}=1 to record them.`);
  }
  if (unstoried.unrun > 0) stories.push(`${plural(unstoried.unrun, 'function')} no case of the record ran, so no story can say.`);
  if (stories.length > 0) lines.push('', ...stories.map((line, at) => (at === 0 ? `Not read: ${line}` : `  ${line}`)));
  if (unproved.files > 0 || unproved.unrun > 0) {
    lines.push('');
    if (unproved.files > 0) {
      lines.push(`Not read: ${plural(unproved.files, 'file')} no \`proves\` verdict judged:`);
      for (const { file, test } of unproved.judge) lines.push(`  variance proves --file ${test} --source ${file} -- <command>`);
      if (unproved.files > unproved.judge.length) lines.push(`  and ${plural(unproved.files - unproved.judge.length, 'more file')}; --limit widens it.`);
    }
    if (unproved.unrun > 0) lines.push(`${unproved.files > 0 ? '  ' : 'Not read: '}${plural(unproved.unrun, 'file')} no case runs, so no \`proves\` can judge ${unproved.unrun === 1 ? 'it' : 'them'}.`);
  }
  if (cases !== undefined && cases.stoppedCases > 0) {
    const more = cases.stoppedCases > cases.stopped.length ? ` and ${cases.stoppedCases - cases.stopped.length} more` : '';
    lines.push('', `Not read: ${plural(cases.stoppedCases, 'case')} stopped before ${cases.stoppedCases === 1 ? 'it' : 'they'} finished, so the record holds ${cases.stoppedCases === 1 ? 'its run' : 'their runs'} only up to there: ${cases.stopped.join(', ')}${more}.`);
  }
  for (const one of refused) lines.push('', `Not read: ${one.suite}: ${one.reason}`);
  return lines;
}

function reachOf({ reach }: ScopeFunction): string {
  if (reach === undefined) return 'reach not read';
  const counts = `${plural(reach.own, 'own case')}${reach.foreign === 0 ? '' : `, ${plural(reach.foreign, 'case')} of other packages`}`;
  return reach.kind === 'unknown' ? `${counts}, reach unknown` : counts;
}

function inputsOf({ inputs }: ScopeFunction): string {
  if (inputs?.generator === true) return 'a generator';
  // A function `valuesRead` said nothing of, as one with no parameter no story reached, is not one a story is missing for.
  if (inputs === undefined) return 'values not read';
  if (inputs.stories === 0) return 'no story';
  const stories = plural(inputs.stories, 'story', 'stories');
  return inputs.unhanded === undefined ? `${stories}, guards not read` : `${stories}, ${plural(inputs.unhanded, 'class', 'classes')} not handed`;
}

function strengthOf({ strength }: ScopeFunction): string {
  return strength === undefined ? 'no verdict' : `${strength.survived} of ${plural(strength.breaks, 'break')} survived`;
}

/** The grades that hold a function, lowest first: `F 3, C 2`. */
function countsOf(counts: readonly number[]): string {
  const held = counts.flatMap((count, at) => (count === 0 ? [] : [`${GRADES[at]} ${count}`]));
  return held.length === 0 ? 'no function' : held.join(', ');
}

/** The one requirement that stands between a function and the next grade, with the lines no case entered. */
function nextOf({ next, missing }: ScopeFunction): string {
  const lines = missing.map((one) => (one.startLine === one.endLine ? `${one.startLine}` : `${one.startLine}-${one.endLine}`)).join(', ');
  if (next === 'enter') return 'next: a case that enters it';
  if (next === 'half') return `next: a case that enters half of it; not entered: ${lines}`;
  if (next === 'every') return `next: a case that enters every region; not entered: ${lines}`;
  return 'next: breaks a kept `proves` verdict caught';
}
