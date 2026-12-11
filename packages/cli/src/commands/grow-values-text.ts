// compass: variance-authority.reach
/**
 * The values section of `variance grow --function` as text: under each
 * function, every parameter with the classes its cases handed, then the
 * classes none handed that a guard tells apart, grouped by the guard and its
 * line, one sent where no handed value went before a conflation; then each
 * value no parameter holds that a guard reads, a call's or a local's, with
 * what it returned or held where the guard read it, read the same way;
 * then the states its calls reached by those guards, and those none reached,
 * and the moves a mounted component made between the reached ones, and those
 * none made.
 */

import { plural } from '@variance-authority/help/tools';
import { STORY_VARIABLE } from '@variance-authority/sense/story';
import type { FunctionStates, FunctionValues } from '@variance-authority/sense/test-selection';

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
    // A value its guards read alike on several lines is one row, with its lines, and the guards of each below it.
    const rows = new Map<string, { name: string; said: string; sites: string[]; under: string[] }>();
    for (const param of one.params) {
      const handed = param.handed.map((kind) => `${kind.class} ×${kind.cases}`).join(', ');
      const unnoted = param.unnoted === undefined ? '' : `; ${plural(param.unnoted, 'case', 'cases')} noted ${/^[^.[]+/u.exec(param.name)![0]} and not ${param.name}, so no class is named as not handed`;
      // A local no call returned into once is said with what it held where the guard read it; a call, with what it returned.
      const verb = param.site === undefined ? 'handed' : param.returned === undefined && !param.name.includes('(') ? 'held' : 'returned';
      const name = param.returned === undefined ? param.name : `${param.name} = ${param.returned}`;
      const said = handed === '' ? `no story noted it${unnoted}` : `${verb} ${handed}${unnoted}`;
      const key = param.site === undefined ? `${rows.size}` : `${name}\0${said}`;
      const row = rows.get(key) ?? rows.set(key, { name, said, sites: [], under: [] }).get(key)!;
      if (param.site !== undefined) row.sites.push(param.site.slice(param.site.lastIndexOf('@') + 1));
      for (const [group, classes] of grouped(param.unhanded, verb)) row.under.push(`      ${group}: ${classes.join(', ')}`);
    }
    for (const { name, said, sites, under } of rows.values()) {
      lines.push(`    ${name}${sites.length > 1 ? `, at lines ${sites.join(', ')}` : ''}: ${said}`, ...new Set(under));
    }
    if (one.states !== undefined) lines.push(...statesText(one.states));
  }
  return lines;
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
  if (!('made' in moves)) return ['      moves between them unread: no two of them are shown for a known component instance'];
  const { made, missing, unmade, undecided, unread } = moves;
  return [
    ...made.map((move) => `      moved from ${said(move.from)} to ${said(move.to)}: ${move.cases.map((one) => one.name).join(', ')}`),
    ...missing.map((move) => `      no case moved from ${said(move.from)} to ${said(move.to)}`),
    ...(unmade > missing.length ? [`      and ${plural(unmade - missing.length, 'more move', 'more moves')} no case made; --limit widens it`] : []),
    ...(undecided === 0 ? [] : [`      ${plural(undecided, 'more move', 'more moves')} unread: the stories do not show whether a case made ${undecided === 1 ? 'it' : 'them'}`]),
    ...(unread === 0 ? [] : [`      moves of ${plural(unread, 'call', 'calls')} unread: no component instance is known for ${unread === 1 ? 'it' : 'them'}`]),
  ];
}

/** The unhanded classes by the guard that tells them apart, in their order. */
function grouped(unhanded: FunctionValues['params'][number]['unhanded'], verb: 'handed' | 'returned' | 'held'): ReadonlyMap<string, string[]> {
  const groups = new Map<string, string[]>();
  for (const one of unhanded) {
    const said = one.tier === 1
      ? `not ${verb}, sent where no ${verb} value went at line ${one.line} (${one.guard})`
      : `not ${verb}, read as the ${verb} ${one.conflated} at line ${one.line} (${one.guard})`;
    (groups.get(said) ?? groups.set(said, []).get(said)!).push(one.class);
  }
  return groups;
}
