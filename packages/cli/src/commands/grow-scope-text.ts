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
import { quoted } from '../direct-call.js';
import type { ScopedGrow as Scoped } from './grow.js';

export function formatScope(answer: Scoped, format: 'text' | 'json'): string {
  const { read, refused, scope } = answer;
  if (format === 'json') return `${JSON.stringify({ read, refused, ...scope }, undefined, 2)}\n`;
  return `${scopeText(answer).join('\n')}\n`;
}

function scopeText({ root, read, refused, scope }: Scoped): readonly string[] {
  const { functions, total, unstoried, unproved, cases, grades, leftOut, steps } = scope;
  const lines = [`Read the record${read.length === 1 ? '' : 's'} of ${read.join(', ')}. Lines are as recorded.`, ''];
  if (steps !== undefined) {
    lines.push(`Recorded steps by current asked breaks — ${steps.held} held, ${steps.gap} with a gap, ${steps.unknown} unknown.`,
      'A call or its order needs its own break to be judged.', '');
  }
  const where = 'under' in scope ? `under ${scope.under.join(', ')}` : `${plural(cases?.read ?? 0, 'case')} of ${scope.enteredBy} entered`;
  lines.push(grades.median !== undefined ? `Grade ${where}: ${gradeOf(grades.median, grades.provisional)}, by the median of the level below. ${countsOf(grades.counts)}, a file's own top-level code counting as one function.` : `Grade ${where}: no function to grade.`);
  for (const one of grades.scopes) {
    const colour = one.colour === undefined
      ? (one.level === 'module' || one.level === 'package') && grades.rolesRead !== undefined ? ' (colour unknown)' : ''
      : ` (${one.colour}, ${one.colourFrom})`;
    lines.push(`  ${one.level} ${one.path}: ${gradeOf(one.median, one.provisional)}; ${countsOf(one.counts)}${colour}`);
  }
  if (grades.rolesRead === false) lines.push('Code roles unavailable. Run `variance index` to publish them.');
  if (grades.fixHistoryComplete === false) lines.push('Fix history is incomplete. Some scope colours are unknown.');
  if (grades.ignored !== undefined) lines.push(`${plural(grades.ignored, 'recorded file')} that git ignores ${grades.ignored === 1 ? 'is' : 'are'} not graded.`);
  if (grades.ignoredRead === false) lines.push('Git did not say of every recorded file whether it ignores it. Built files may be graded.');
  if (leftOut !== undefined) lines.push(`A comment leaves ${plural(leftOut, 'function')} out of the recording: no grade or count here says whether a case runs ${leftOut === 1 ? 'it' : 'them'}. \`variance grow --file <file>\` names the lines.`);
  if (grades.below > grades.scopes.length) lines.push(`  and ${plural(grades.below - grades.scopes.length, 'more scope')} below it; --limit widens it.`);
  lines.push('', `Functions ${where}, longest first: ${functions.length} of ${total}.`);
  for (const one of functions) {
    const grade = gradeOf(one.grade ?? 'ungraded', one.provisional);
    const next = one.next === undefined ? '' : `, ${nextOf(one)}`;
    const flexible = one.flexible ? ' (flexible)' : '';
    const step = one.step === undefined ? '' : `; step ${one.step.state === 'gap' ? 'has a gap' : one.step.state}`;
    lines.push(`  ${one.file}:${one.startLine}-${one.endLine} ${one.name}, ${plural(one.lines, 'line')}: ${grade}${next}${flexible}; ${reachOf(one)}; ${inputsOf(one)}; ${strengthOf(one)}${step}`);
    if (one.step?.state === 'gap') {
      lines.push('    Recorded candidates for the gap');
      for (const { suite, file } of one.step.candidates) lines.push(`      ${suite ?? 'suite unknown'} · ${file}`);
      if (one.step.moreCandidates !== undefined) lines.push(`      and ${plural(one.step.moreCandidates, 'more suite and file pair')}; --limit widens it.`);
    }
    lines.push(...breaksOf(one, root));
  }
  if (total > functions.length) lines.push(steps === undefined ? `${plural(total - functions.length, 'more function')}; a narrower folder lists them.` : `${plural(total - functions.length, 'more step')} counted above.`);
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
      for (const { file, test } of unproved.judge) lines.push(`  ${provesCommand(root, test, file)}`);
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

function gradeOf(grade: string, provisional: true | undefined): string {
  return provisional ? grade + ' (provisional)' : grade;
}

function reachOf({ reach }: ScopeFunction): string {
  if (reach === undefined) return 'reach not read';
  const counts = `${plural(reach.own, 'own case')}${reach.foreign === 0 ? '' : `, ${plural(reach.foreign, 'case')} of other packages`}`;
  return reach.kind === 'unknown' ? `${counts}, reach unknown` : counts;
}

function inputsOf({ inputs }: ScopeFunction): string {
  if (inputs?.generator === true) return 'a generator';
  // A function `readGrowValues` said nothing of, as one with no parameter no story reached, is not one a story is missing for.
  if (inputs === undefined) return 'values not read';
  if (inputs.stories === 0) return 'no story';
  const stories = plural(inputs.stories, 'story', 'stories');
  return inputs.unhanded === undefined ? `${stories}, guards not read` : `${stories}, ${plural(inputs.unhanded, 'class', 'classes')} not handed`;
}

function strengthOf({ strength }: ScopeFunction): string {
  return strength === undefined ? 'no verdict' : `${strength.survived} of ${plural(strength.breaks, 'break')} survived`;
}

function breaksOf({ breaks, file, name, moreBreaks }: ScopeFunction, root: string): string[] {
  if (breaks === undefined) return [];
  const lines: string[] = [];
  let offeredReplay = false;
  for (const { operator, change, lines: [start, end], state, layers, region, differentCuts } of breaks) {
    const place = start === end ? `line ${start}` : `lines ${start}-${end}`;
    const edit = change === undefined ? '' : ` ${change.text} at offset ${change.start}`;
    lines.push(`    ${operator}${edit} in ${region} at ${place} — ${state}`);
    if (differentCuts) lines.push('      The recordings place this region in different versions of the file.');
    for (const layer of layers) {
      const noticed = layer.noticingFiles === undefined ? 'exposure unknown' : `${plural(layer.noticingFiles, 'noticing file')}${layer.complete ? '' : ' so far'}`;
      lines.push(`      ${layer.kind ?? 'kind unknown'}: ${noticed}, ${plural(layer.reachingFiles, 'reaching file')}`);
      for (const test of layer.proven) lines.push(`        proven by ${test.file}: ${test.name}`);
      if (layer.moreProven > 0) lines.push(`        and ${plural(layer.moreProven, 'more case')}; --limit widens it.`);
      for (const test of layer.missing ?? []) {
        const why = test.conditionUnknown ? ' (condition reach unknown)' : test.conflicting ? ' (kept verdicts disagree)' : '';
        lines.push(`        ${test.suite ?? 'suite unknown'} · ${test.file}: ${test.name}${why}`);
        if (test.duplicateName) lines.push('          More than one case in this file has that name.');
        const { replay } = test;
        if (replay === undefined) continue;
        offeredReplay = true;
        if (replay.scope === 'file') lines.push('          Ask the whole file to judge this case.');
        lines.push(`          ${provesCommand(root, test.file, file, name, replay.scope === 'case' ? replay.name : undefined)}`);
      }
      if (layer.moreMissing !== undefined && layer.moreMissing > 0) lines.push(`        and ${plural(layer.moreMissing, 'more case')}; --limit widens it.`);
    }
  }
  if (offeredReplay) {
    lines.push('    If this case is recorded by more than one suite, use a checkout whose record holds one suite for it.');
  }
  if (moreBreaks !== undefined) lines.push(`    and ${plural(moreBreaks, 'more break')}; --limit widens break detail.`);
  return lines;
}

/** A replay runs from the checkout whose evidence the answer read. */
function provesCommand(root: string, test: string, source: string, functionName?: string, caseName?: string): string {
  const args = ['--file', test];
  if (caseName !== undefined) args.push('--name', caseName);
  args.push('--source', source);
  if (functionName !== undefined) args.push('--function', functionName);
  return `(cd ${quoted(root)} && variance proves ${args.map(quoted).join(' ')} -- <command>)`;
}

/** The grades that hold a function, lowest first: `F 3, C 2`. */
function countsOf(counts: readonly number[]): string {
  const held = counts.flatMap((count, at) => (count === 0 ? [] : [`${GRADES[at]} ${count}`]));
  return held.length === 0 ? 'no function' : held.join(', ');
}

/** The one requirement that stands between a function and the next grade, with the lines no case entered. */
function nextOf({ next, missing }: ScopeFunction): string {
  const lines = (missing ?? []).map((one) => (one.startLine === one.endLine ? `${one.startLine}` : `${one.startLine}-${one.endLine}`)).join(', ');
  if (next === 'enter') return 'next: a case that enters it';
  if (next === 'half') return `next: a case that enters half of it; not entered: ${lines}`;
  if (next === 'every') return `next: a case that enters every region; not entered: ${lines}`;
  return 'next: breaks a kept `proves` verdict caught';
}
