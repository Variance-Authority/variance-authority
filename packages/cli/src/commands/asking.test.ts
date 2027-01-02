import { describe, expect, it } from 'vitest';
import { HELP_TOOLS, intersection, search, symbol } from '@variance-authority/help/tools';
import { COSTS_TOOLS, REVIEW_TOOLS, TOOLS, VANTAGE_TOOLS, toolByName, vantageToolByName, verbOf } from '@variance-authority/mcp/tools';
import { QUESTIONS, argumentsOf, inputFor, questionFor, takes } from './asking.js';

/**
 * The catalogue is derived, and this is the claim that it stays derived.
 *
 * Each of these would pass against a hand-written table on the day it was
 * written. What they are here for is the day after a tool is added: a table
 * would still pass its own tests while the command line quietly answered one
 * fewer question than the connection does.
 */

describe('the question a tool answers', () => {
  it('is the tool’s name with the transport taken out of it', () => {
    expect(verbOf(toolByName('variance_trace_component')!)).toBe('trace-component');
    expect(verbOf(vantageToolByName('variance_run_signals')!)).toBe('run-signals');
    // The workspace API server has its own namespace on the wire, and the
    // question drops that one too: a reader types `search`, not `docs_search`.
    expect(verbOf(search)).toBe('search');
  });

  it('exists for every tool in all five sets, and for nothing else', () => {
    const named = new Set([...TOOLS, ...VANTAGE_TOOLS, ...HELP_TOOLS, ...COSTS_TOOLS, ...REVIEW_TOOLS].map(verbOf));

    expect(new Set(QUESTIONS.map((question) => verbOf(question.tool)))).toEqual(named);
  });

  it('carries the tool that answers it, per subject', () => {
    // The routing check and the answering call are the same lookup, so a question
    // cannot be sent to a subject nothing can answer it about.
    expect(questionFor('summary').live).toBeUndefined();
    expect(questionFor('run-signals').report).toBeUndefined();
    expect(questionFor('diff').report).toBeDefined();
    expect(questionFor('diff').live).toBeDefined();
    // A source question is about the checkout and nothing else: no report to
    // read it from, no watcher to reach, so neither arm can be handed it.
    expect(questionFor('search').source).toBe(search);
    expect(questionFor('search').report).toBeUndefined();
    // Costs are read from the times a run kept, the mainline's by default, and
    // not from the report a reader has open.
    expect(questionFor('costs').costs).toBe(COSTS_TOOLS[0]);
    expect(questionFor('decisions').review).toBe(REVIEW_TOOLS[0]);
    expect(questionFor('concerns').review).toBe(REVIEW_TOOLS[1]);
    expect(questionFor('costs').report).toBeUndefined();
    expect(questionFor('search').live).toBeUndefined();
    expect(questionFor('locate').source).toBeUndefined();
  });

  it('refuses a name nobody has, and names the nearest one somebody does', () => {
    expect(() => questionFor('run-signal')).toThrow('`run-signal` is not a question');
    expect(() => questionFor('run-signal')).toThrow('run-signals');
  });
});

describe('what a question takes', () => {
  it('is read off the tool’s schema rather than declared beside it', () => {
    expect(argumentsOf(toolByName('variance_describe')!)).toEqual([
      { flag: '--subject', property: 'subject', placeholder: '<id>', required: true, kind: 'text' },
      { flag: '--element', property: 'element', placeholder: '<value>', required: false, kind: 'text' },
      { flag: '--limit', property: 'limit', placeholder: '<n>', required: false, kind: 'number' },
      { flag: '--offset', property: 'offset', placeholder: '<n>', required: false, kind: 'number' },
    ]);
  });

  it('marks a required argument required and an optional one optional', () => {
    expect(takes(toolByName('variance_describe')!)).toBe('  --subject <id> [--element <value>] [--limit <n>] [--offset <n>]');
    expect(takes(symbol)).toBe('  --name <name>[,...] [--package <name>] [--from <path>] [--line <file>:<line>] [--limit <n>]');
    expect(takes(vantageToolByName('variance_test_signals')!)).toBe('  --test <id>');
    expect(takes(vantageToolByName('variance_run_signals')!)).toContain('[--state <state>]');
  });

  it('spells whole questions as quoted words, never behind a flag', () => {
    expect(takes(intersection)).toBe("  '<question>' '<question>'... [--limit <n>] [--offset <n>]");
  });

  it('says nothing after a question that takes nothing', () => {
    expect(takes(toolByName('variance_summary')!)).toBe('');
    expect(takes(vantageToolByName('variance_self')!)).toBe('');
  });

  it('reads a list and a number as themselves', () => {
    const listed = argumentsOf(toolByName('variance_changelog')!).find(
      (argument) => argument.property === 'subjects',
    );
    const counted = argumentsOf(vantageToolByName('variance_run_signals')!).find(
      (argument) => argument.property === 'limit',
    );

    expect(listed?.kind).toBe('list');
    expect(counted?.kind).toBe('number');
  });

  it('splits the names `symbol` is asked about as it splits any list', () => {
    expect(inputFor(symbol, { name: 'baseToLocal, localToRemote' }, () => undefined)).toEqual({ name: ['baseToLocal', 'localToRemote'] });
  });

  it('hands a start point over whole: a comma is part of a path', () => {
    expect(inputFor(symbol, { name: 'baseToLocal', from: 'src/a,b.ts' }, () => undefined)).toMatchObject({ from: 'src/a,b.ts' });
  });

  it('spells a true-or-false argument as a bare flag', () => {
    const ran = vantageToolByName('variance_ran')!;

    expect(argumentsOf(ran).find((argument) => argument.property === 'story')?.kind).toBe('switch');
    expect(takes(ran)).toContain('[--story]');
    expect(takes(ran)).not.toContain('--story <');
  });
});

describe('an argument a question does not take', () => {
  it('is named as the flag it is typed as, not as the property it is read into', () => {
    const lines: string[] = [];
    const input = inputFor(toolByName('variance_summary')!, { leftOf: 'a', changedFile: 'b' }, (line) => lines.push(line));

    expect(input).toEqual({});
    expect(lines[0]).toMatch(/^`--left-of` is not an argument `variance ask summary` takes/);
    expect(lines[1]).toMatch(/^`--changed-file` is not an argument/);
  });
});
