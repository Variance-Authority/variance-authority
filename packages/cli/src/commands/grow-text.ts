// compass: variance-authority.reach
/**
 * `variance grow` as text or JSON. The text lists unguarded regions first,
 * ranked, then the regions to read with their own tests, and ends on one line
 * of counts, so the same record always prints the same bytes.
 */

import type { Grow, GrowKind, GrowRegion } from './grow.js';

const KINDS: readonly GrowKind[] = ['to-read', 'foreign-only', 'loaded-only', 'unknown', 'unreached'];

/** Say the answer as asked. */
export function formatGrow(answer: Grow, format: 'text' | 'json'): string {
  if (format === 'json') return `${JSON.stringify({ ...answer, counts: countsOf(answer) }, undefined, 2)}\n`;
  return `${growText(answer).join('\n')}\n`;
}

function growText(answer: Grow): readonly string[] {
  const lines = [`Read the record${answer.read.length === 1 ? '' : 's'} of ${answer.read.join(', ')}. Lines are as recorded.`];
  if (answer.unguarded.length === 0) lines.push('', 'unguarded: none');
  else {
    lines.push(
      '',
      'Unguarded: no test in the region\'s own package runs it.',
      'red: write a test that fails before the change. pin: write a test that passes now and keeps what the region does.',
    );
    for (const region of answer.unguarded) {
      const named = `${region.kind} ${region.region}${region.name === '' ? '' : ` ${region.name}`}`;
      lines.push(`  ${region.id} ${place(region)} ${named}${standing(region)}${region.move === 'none' ? '' : `, ${region.move}`}`, `    ${said(region)}`);
    }
  }
  if (answer.toRead.length > 0) {
    lines.push(
      '',
      'To read: a test in the region\'s own package runs it.',
      'The record shows that the test ran the region, not that it checks what the region does. Read the test to decide.',
    );
    for (const region of answer.toRead) lines.push(`  ${where(region)}${branchesOf(region)}: ${(region.tests ?? []).join(' ')}`);
  }
  if (answer.tests.length > 0) {
    lines.push('', 'Tests:');
    for (const test of answer.tests) lines.push(`  ${test.ref} ${test.file}${test.line === undefined ? '' : `:${test.line}`} ${test.name}`, `    ${test.story}`);
  }
  if (answer.unrecorded.length > 0) {
    lines.push('', `Not in any record read: ${answer.unrecorded.join(', ')}. Nothing is known of them, which is not the same as no test running them.`);
  }
  for (const refused of answer.refused) lines.push('', `Not read: ${refused.suite}: ${refused.reason}`);
  const counts = countsOf(answer);
  const named = KINDS.filter((kind) => counts[kind] > 0).map((kind) => `${kind === 'to-read' ? 'to read' : kind} ${counts[kind]}`);
  lines.push('', `regions ${counts.regions}${named.length === 0 ? '' : `: ${named.join(', ')}`}`);
  return lines;
}

function where(region: GrowRegion): string {
  const name = region.region === 'function' ? region.name : region.name === '' ? `(${region.region})` : `${region.name} (${region.region})`;
  return `${place(region)} ${name}${standing(region)}`;
}

function place(region: GrowRegion): string {
  return `${region.file}:${region.startLine === region.endLine ? `${region.startLine}` : `${region.startLine}-${region.endLine}`}`;
}

function standing(region: GrowRegion): string {
  return `, package ${region.package}, ${region.role}`;
}

function branchesOf(region: GrowRegion): string {
  return region.branches === 0 ? '' : `, ${plural(region.branches, 'part')} inside`;
}

/** What the record says of an unguarded region, in words. */
function said(region: GrowRegion): string {
  const branches = region.branches === 0 ? '' : `; ${plural(region.branches, 'part')} inside`;
  switch (region.kind) {
    case 'foreign-only':
      return `run only by ${plural(region.foreign.cases, 'case')} in ${plural(region.foreign.files, 'test file')} of other packages${branches}`;
    case 'loaded-only':
      return `run only while its module loaded, never called by a case${branches}`;
    case 'unknown':
      return `the record cannot say whether a case ran it: ${String(region.reach)}${branches}`;
    default:
      return `no case runs it${branches}`;
  }
}

function countsOf(answer: Grow): { readonly regions: number } & Readonly<Record<GrowKind, number>> {
  const all: readonly GrowRegion[] = [...answer.unguarded, ...answer.toRead];
  return { regions: all.length, ...Object.fromEntries(KINDS.map((kind) => [kind, all.filter((region) => region.kind === kind).length])) } as { readonly regions: number } & Record<GrowKind, number>;
}

function plural(n: number, noun: string): string {
  return `${n} ${noun}${n === 1 ? '' : 's'}`;
}
