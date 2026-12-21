/**
 * The `docs_test_composition` answer about a whole test file, or a folder, as
 * text: the tests that ran the same regions together, each group told by where
 * it parts from what most of the file's tests ran.
 *
 * The recording's reader cuts the lists, and every cut is counted here.
 */

// compass: variance-authority.report.agent-surface

import type { JourneyPart, TestGroup, TestGroups } from '@variance-authority/sense/journeys';
import { plural } from './format.js';
import { regionPlace } from './test-composition-format.js';

/** The groups of a file or a folder as text, `ask` spelling the question about one file; a refusal is not formatted. */
export function formatTestGroups(answer: TestGroups, ask: (file: string) => string): string {
  return (answer.folder ? folder(answer, ask) : file(answer)).join('\n');
}

function file(answer: TestGroups): string[] {
  const { path, tests, idle, grouped, groups, shared } = answer;
  if (grouped === 0) return [`${path}: ${plural(tests, 'test')}, and none ran a recorded region.`];
  const ran = tests - idle;
  const those = idle === 0 ? 'the tests' : `the ${ran} that ran recorded code`;
  const lines = [
    `${path}: ${plural(tests, 'test')}${idle === 0 ? '' : `, ${ran} of which ran recorded code,`} in ${plural(grouped, 'group')}. The tests of a group ran exactly the same regions.`,
    'Inputs and assertions were not compared: a group of several is a candidate for one parameterised test, not a set of duplicates.',
    '',
  ];
  if (shared === undefined || shared === null || shared.regions === 0) {
    lines.push(`Shared part: no region was run by more than half of ${those}.`);
  } else {
    lines.push(`Shared part, run by more than half of ${those} (${plural(shared.regions, 'region')}):`, ...places(shared));
  }
  for (const group of groups) lines.push('', ...told(group));
  if (grouped > groups.length) lines.push('', `and ${plural(grouped - groups.length, 'more group')}`);
  if (idle > 0) lines.push('', `${plural(idle, 'test')} ran no recorded region, and ${idle === 1 ? 'is' : 'are'} in no group.`);
  return lines;
}

/** One group: its tests, then where it parts from the shared part. */
function told(group: TestGroup): string[] {
  const { beyond, without } = group;
  const lines = [`${plural(group.tests, 'test')}, ${plural(group.regions, 'region')}${group.tests === 1 ? '' : ' each'}:`, ...cut(group.names, group.tests)];
  if (beyond.regions === 0 && without.regions === 0) return [...lines, 'runs the shared part and nothing else'];
  if (beyond.regions > 0) lines.push(`beyond the shared part (${plural(beyond.regions, 'region')}):`, ...places(beyond));
  if (without.regions > 0) lines.push(`does not run, of the shared part (${plural(without.regions, 'region')}):`, ...places(without));
  return lines;
}

function folder(answer: TestGroups, ask: (file: string) => string): string[] {
  const { path, tests, idle, declared, files } = answer;
  const [first] = files;
  return [
    `${path}: ${plural(tests, 'test')} in ${plural(declared, 'test file')}, the file with the largest group first. The tests of a group ran exactly the same regions; inputs and assertions were not compared.`,
    ...cut(files.map((held) => `${held.file}  ${plural(held.tests, 'test')}, ${plural(held.groups, 'group')}, largest ${held.largest}`), declared),
    ...(idle > 0 ? [`${plural(idle, 'test')} ran no recorded region, and ${idle === 1 ? 'is' : 'are'} in no group.`] : []),
    ...(first === undefined || first.largest < 2 ? [] : ['', `Next: ${ask(first.file)}`]),
  ];
}

function places(part: JourneyPart): string[] {
  return cut(part.named.map((place) => regionPlace(place.file, place)), part.places);
}

/** The rows the reader kept, and how many of `total` it did not. */
function cut(rows: readonly string[], total: number): string[] {
  return [...rows.map((row) => `  ${row}`), ...(total > rows.length ? [`  and ${total - rows.length} more`] : [])];
}
