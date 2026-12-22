// compass: variance-authority.reach
/**
 * The values section of `variance grow --function` as text: under each
 * function, every parameter, and each value no parameter holds that a guard
 * reads, a call's or a local's, with the classes its cases handed, returned or
 * held there, then the classes none did that a guard tells apart, grouped by
 * the guard and its line, in the order `ranked` gives them, each with the
 * fast-check arbitrary that generates it where there is one; then the parts of
 * its tests no noted value needed; then the states and moves its calls made,
 * and those none did. Over an area with no change named, only what none handed.
 */

import { codeUnitOrder } from '@variance-authority/core/segment';
import { plural } from '@variance-authority/help/tools';
import { STORY_VARIABLE } from '@variance-authority/sense/story';
import type { FunctionStates, FunctionValues, UnneededParts } from '@variance-authority/sense/grow';

export function valuesText(values: readonly FunctionValues[]): readonly string[] {
  // A function no story reached says so on a line of its own; the heading names what only a story can say.
  const lines = values.some((one) => one.stories > 0)
    ? ['Values: what each case\'s story says the function was handed and its guarded calls returned, and what none did that a guard tells apart.']
    : [];
  const indent = lines.length === 0 ? '' : '  ';
  for (const one of values) {
    const head = `${indent}${one.file}:${one.startLine} ${one.name}`;
    if (one.generator === true) {
      lines.push(`${head}: a generator, whose calls the story tap hands nothing of`);
      continue;
    }
    if (one.stories === 0) {
      const names = [...new Set(one.params.map((param) => param.name))];
      const run = one.record === undefined || one.record.length === 0
        ? 'no case of the record ran it, so no story can say'
        : `run ${one.record.join(', ')} with ${STORY_VARIABLE}=1 to record one`;
      lines.push(`${head}: ${names.length === 0 ? '' : `${names.join(', ')} `}unread: no story says what it was handed; ${run}`);
      continue;
    }
    lines.push(`${head}, ${plural(one.stories, 'story', 'stories')}`);
    if (one.guardsUnread !== undefined) lines.push(`    guards not read: ${one.guardsUnread}`);
    if (one.incomplete !== undefined) {
      lines.push(`    ${plural(one.incomplete, 'story', 'stories')} kept only part of what was recorded: a class handed, a state reached or a move made in what ${one.incomplete === 1 ? 'it' : 'they'} dropped is not listed`);
    }
    for (const param of one.params) {
      const handed = param.handed.map((kind) => `${kind.class} ×${kind.cases}`).join(', ');
      const unnoted = param.unnoted === undefined ? '' : `; ${plural(param.unnoted, 'case', 'cases')} noted ${/^[^.[]+/u.exec(param.name)![0]} and not ${param.name}, so no class is named as not handed`;
      // A local no call returned into once is said with what it held where the guard read it; a call, with what it returned.
      const verb = param.site === undefined ? 'handed' : param.local === true && param.returned === undefined ? 'held' : 'returned';
      const name = param.returned === undefined ? param.name : `${param.name} = ${param.returned}`;
      lines.push(`    ${name}: ${handed === '' ? `no story noted it${unnoted}` : `${verb} ${handed}${unnoted}`}`);
      for (const kind of param.handed) {
        if (kind.nearest === undefined) continue;
        const { file, hops } = kind.nearest;
        if (kind.farther !== undefined) {
          const nearer = kind.farther;
          lines.push(`      ${kind.class} was handed only farther away by ${file} (${plural(hops, 'hop', 'hops')}). ${nearer.file} covers guard line ${nearer.line} (${plural(nearer.hops, 'hop', 'hops')})`);
        } else {
          const where = kind.noNearer !== undefined ? `; no nearer recorded file covers guard line ${kind.noNearer}`
            : kind.reachUnknown === true ? '; nearer reach or handed values are unknown' : '';
          lines.push(`      ${kind.class}, nearest measured handing file: ${file} (${plural(hops, 'hop', 'hops')})${where}`);
        }
      }
      for (const [said, classes] of grouped(param.unhanded, verb)) lines.push(`      ${said}: ${classes.join('; ')}`);
    }
    if (one.parts !== undefined) lines.push(...partsText(one.parts));
    if (one.states !== undefined) lines.push(...statesText(one.states));
  }
  return lines;
}

/** How many parts of one test are named before the rest are counted: a long list is one fact. */
const NAMED_PARTS = 6;

/** A line for each test, or step several share, that no noted value needed whole. */
function partsText(parts: readonly UnneededParts[]): readonly string[] {
  return parts.map(({ name, line, spelled, unneeded, computed, secondYes, unreadable }) => {
    const shared = unneeded[0] === spelled;
    const said = [
      ...(unneeded.length === 0 ? [] : [shared
        ? `no noted value needs it; computed, would answer differently without it: ${named(computed)}`
        : `no noted value needs ${named(unneeded)}; computed, would answer differently without: ${computed.join() === unneeded.join() ? 'the same' : named(computed)}`]),
      ...(secondYes === undefined ? [] : [`every yes came from one value, so no case tells the test from === that value; computed second yes: ${secondYes}`]),
      ...(unreadable === 0 ? [] : [`${unreadable} noted ${unreadable === 1 ? 'value' : 'values'} not read whole`]),
    ];
    return `    line ${line}, ${spelled}${shared ? ` of ${name}` : ''}: ${said.join('; ')}`;
  });
}

const named = (all: readonly string[]): string => all.slice(0, NAMED_PARTS).join(', ') + (all.length > NAMED_PARTS ? ` and ${all.length - NAMED_PARTS} more` : '');

/**
 * The area's functions, in file and line order: no more than `limit` of those with a class none handed, each with
 * only those classes and their arbitraries, then a count of the rest, and apart from them those whose guards were not read, the
 * generators, those no story reached with the test files that record them, and those no case ran.
 */
export function areaValuesText(values: readonly FunctionValues[], limit: number): readonly string[] {
  const generators = values.filter((one) => one.generator === true).length;
  const read = values.filter((one) => one.stories > 0 && one.guardsUnread === undefined);
  const blind = values.filter((one) => one.stories > 0 && one.guardsUnread !== undefined).length;
  const missed = read.filter((one) => one.params.some((param) => param.unhanded.length > 0));
  const unread = values.filter((one) => one.stories === 0 && one.generator !== true);
  const recorded = unread.filter((one) => (one.record ?? []).length > 0);
  const lines: string[] = [];
  if (read.length > 0) {
    lines.push(`${missed.length} of ${plural(read.length, 'function')} ${missed.length === 1 ? 'was' : 'were'} not handed a value a guard tells apart.`);
    for (const one of missed.slice(0, limit)) {
      const part = one.incomplete === undefined ? '' : `, ${one.incomplete} kept only part of what was recorded, so a class in what ${one.incomplete === 1 ? 'it' : 'they'} dropped is not listed`;
      lines.push(`  ${one.file}:${one.startLine} ${one.name}, ${plural(one.stories, 'story', 'stories')}${part}`);
      for (const param of one.params) {
        const verb = param.returned === undefined ? 'handed' : 'returned';
        const name = param.returned === undefined ? param.name : `${param.name} = ${param.returned}`;
        for (const [said, classes] of grouped(param.unhanded, verb)) lines.push(`    ${name}: ${said}: ${classes.join('; ')}`);
      }
    }
    if (missed.length > limit) lines.push(`${plural(missed.length - limit, 'more function')} not handed one; --limit widens it, and --format json lists every one.`);
    const told = read.length - missed.length;
    if (told > 0) lines.push(`${plural(told, missed.length === 0 ? 'function' : 'more function')} whose guards tell apart nothing no case handed.`);
  }
  if (blind > 0) lines.push(`${plural(blind, 'function')} whose guards were not read, so no class is named as not handed; --format json says why.`);
  if (generators > 0) lines.push(`${plural(generators, 'generator')}, whose calls the story tap hands nothing of.`);
  if (recorded.length > 0) {
    const files = [...new Set(recorded.flatMap((one) => one.record ?? []))].sort(codeUnitOrder);
    const more = files.length > limit ? ` and ${plural(files.length - limit, 'more test file')}` : '';
    lines.push(`${plural(recorded.length, 'function')} unread, as no story says what ${recorded.length === 1 ? 'it was' : 'they were'} handed: run ${files.slice(0, limit).join(', ')}${more} with ${STORY_VARIABLE}=1 to record them.`);
  }
  const unrun = unread.length - recorded.length;
  if (unrun > 0) lines.push(`${plural(unrun, 'function')} no case of the record ran, so no story can say.`);
  // The first sentence is the section's heading; the rest sit under it, as the functions listed do.
  return lines.map((line, at) => (at === 0 ? `Values: ${line}` : line.startsWith('  ') ? line : `  ${line}`));
}

/** The states under their guards, each reached one with its cases, then each one none reached with the case nearest it. */
function statesText({ axes, reached, missing, unreached, moves }: FunctionStates): readonly string[] {
  const said = (outcomes: FunctionStates['reached'][number]['outcomes']): string => outcomes.map((went) => went ?? 'unread').join(', ');
  return [
    `    states, by ${axes.map((axis) => `${axis.guard} (line ${axis.line})`).join(', ')}:`,
    ...reached.map((state) => `      reached ${said(state.outcomes)}: ${state.cases.map((one) => one.name).join(', ')}`),
    ...missing.map((state) => `      not reached ${said(state.outcomes)}: like ${state.like.name}, but ${state.but.map((one) => `${one.name}=${one.value}`).join(', ')}`),
    ...(unreached > missing.length ? [`      and ${unreached - missing.length} more not reached; --limit widens it`] : []),
    ...(moves === undefined ? [] : movesText(moves, said)),
  ];
}

/** The moves made, each with its cases, then those no case made, then the calls no move is read of. */
function movesText(moves: NonNullable<FunctionStates['moves']>, said: (outcomes: FunctionStates['reached'][number]['outcomes']) => string): readonly string[] {
  if (!('made' in moves)) return ['      moves between them unread: no two of them are shown for a known component instance or object'];
  const { made, missing, unmade, undecided, unread } = moves;
  return [
    ...made.map((move) => `      moved from ${said(move.from)} to ${said(move.to)}: ${move.cases.map((one) => one.name).join(', ')}`),
    ...missing.map((move) => `      no case moved from ${said(move.from)} to ${said(move.to)}`),
    ...(unmade > missing.length ? [`      and ${plural(unmade - missing.length, 'more move', 'more moves')} no case made; --limit widens it`] : []),
    ...(undecided === 0 ? [] : [`      ${plural(undecided, 'more move', 'more moves')} unread: the stories do not show whether a case made ${undecided === 1 ? 'it' : 'them'}`]),
    ...(unread === 0 ? [] : [`      moves of ${plural(unread, 'call', 'calls')} unread: no component instance, nor object a guard reads below, is known for ${unread === 1 ? 'it' : 'them'}`]),
  ];
}

/** The unhanded classes by the guard that tells them apart, in their order. */
function grouped(unhanded: FunctionValues['params'][number]['unhanded'], verb: 'handed' | 'returned' | 'held'): ReadonlyMap<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const one of unhanded) {
    const said = one.unordered === true
      ? `not ${verb}, unordered at line ${one.line} (${one.guard})`
      : one.empty === true
      ? `not ${verb}, empty at line ${one.line} (${one.guard})`
      : one.tier === 1
      ? `not ${verb}, sent where no ${verb} value went at line ${one.line} (${one.guard})`
      : `not ${verb}, read as the ${verb} ${one.conflated} at line ${one.line} (${one.guard})`;
    (groups.get(said) ?? groups.set(said, []).get(said)!).push(one.arbitrary === undefined ? one.class : `${one.class} = ${one.arbitrary}`);
  }
  return groups;
}
