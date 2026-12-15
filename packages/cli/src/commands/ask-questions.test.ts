import { describe, expect, it } from 'vitest';
import { HELP_TOOLS, orient, RECORDED } from '@variance-authority/help/tools';
import { GIT_READERS } from './ask-source.js';
import { COSTS_TOOLS, REVIEW_TOOLS, TOOLS, VANTAGE_TOOLS, toolByName, verbOf } from '@variance-authority/mcp/tools';
import { questions } from './ask-questions.js';
import { takes } from './asking.js';

const ASKED = [...TOOLS, ...VANTAGE_TOOLS, ...HELP_TOOLS, ...COSTS_TOOLS, ...REVIEW_TOOLS];

/**
 * Bare `variance ask` is the list an agent picks a question from, and the
 * install check: a question's whole description is what an MCP client reads at
 * `tools/list`, so the list carries only enough of it to choose by.
 */
describe('the list of questions', () => {
  it('prints at most two lines per question: what it takes, then the first sentence of what it answers', () => {
    const lines = questions().split('\n');
    const entries = lines.filter((line) => line !== '' && !/^[A-Z ]+$/.test(line));
    const signatures = new Set(ASKED.map((tool) => `${verbOf(tool)}${takes(tool)}`));
    const prose = entries.filter((line) => line.startsWith('    '));

    expect(entries.filter((line) => signatures.has(line))).toHaveLength(ASKED.length);
    expect(prose.length).toBeLessThanOrEqual(ASKED.length);
    for (const [at, line] of lines.entries()) {
      if (signatures.has(line)) expect(lines[at + 2]?.startsWith('    ')).toBe(false);
    }
    const summary = lines.indexOf('summary');
    expect(lines[summary + 1]).toBe(
      '    What the last visual run found: counts by verdict, then one line per subject that needs attention, then which subjects were not observed at all.',
    );
    expect(signatures).toContain(lines[summary + 2]);
  });

  it('ends a first sentence where the next opens with a tool name, quoted as code', () => {
    const lines = questions().split('\n');
    const claims = lines.findIndex((line) => line.startsWith('test-claims'));
    expect(lines[claims + 1]).toMatch(/its pieces and wholes\.$/);
  });

  it('leaves the rest of each description to the MCP tool it mirrors, and says so', () => {
    expect(toolByName('variance_summary')!.description).toContain('Start here.');
    expect(questions()).not.toContain('Start here.');
    expect(questions()).toContain('`tools/list`');
  });
});

/** The questions listed under one heading, in the order they are printed. */
function listed(heading: string): readonly string[] {
  const lines = questions().split('\n');
  const from = lines.indexOf(heading);
  const rest = lines.slice(from + 1).join('\n').split(/^[A-Z ]+$/m)[0]!;

  return rest.split('\n').flatMap((line) => /^([a-z][a-z-]*)(?: |$)/.exec(line)?.[1] ?? []);
}

describe('the questions', () => {
  it('offers every tool an MCP client is offered, and invents none', () => {
    // The whole claim of this command: an agent that cannot host a server is not
    // holding a smaller product. A tool added to either MCP set and not to this
    // list would make that false silently, in the one direction nobody checks.
    expect(listed('ABOUT THE LAST RUN')).toEqual(TOOLS.map(verbOf));
    expect(listed('ABOUT A SUITE THAT IS STILL RUNNING')).toEqual(VANTAGE_TOOLS.map(verbOf));
    const workspaceQuestions = [
      ...listed('ABOUT THE WORKSPACE SOURCE'),
      ...listed('ABOUT RECORDED TESTS'),
      ...listed('ABOUT CHANGES IN GIT'),
    ];
    expect(workspaceQuestions.sort()).toEqual(HELP_TOOLS.map(verbOf).sort());
  });

  it('lists workspace questions with the evidence they need', () => {
    // Each section is read from the set dispatch answers from, so a recorded or Git
    // question is listed under the evidence it reads, never left to the source.
    const recorded = RECORDED.filter((tool) => tool.name !== orient.name).map(verbOf);
    expect(listed('ABOUT RECORDED TESTS')).toEqual(recorded);
    const git = HELP_TOOLS.filter((tool) => Object.hasOwn(GIT_READERS, tool.name)).map(verbOf);
    expect(git).toHaveLength(Object.keys(GIT_READERS).length);
    expect(listed('ABOUT CHANGES IN GIT')).toEqual(git);
    expect(listed('ABOUT THE WORKSPACE SOURCE')).toEqual(HELP_TOOLS.map(verbOf).filter((verb) =>
      !recorded.includes(verb) && !git.includes(verb)));
    expect(questions()).toContain('Recorded test questions read what a supported runner recorded.');
    expect(questions()).toContain('Git questions read the checkout and its history.');
    expect(questions()).toContain('`grep --test` needs a recording.');
  });

  it('lists the question that is both under both, because it answers about both', () => {
    // `diff` is one function over either subject. Printing it once would make a
    // reader in the half it was left out of believe it cannot be asked there.
    expect(listed('ABOUT THE LAST RUN')).toContain('diff');
    expect(listed('ABOUT A SUITE THAT IS STILL RUNNING')).toContain('diff');
    expect(questions()).toContain('`diff --at` also needs `variance.config.json`.');
  });

  it('names each question after its tool, without the transport in the name', () => {
    expect(verbOf(toolByName('variance_trace_component')!)).toBe('trace-component');
  });

  it('answers without a report, because nothing about a run decides what may be asked', () => {
    expect(questions()).toContain('summary');
  });
});
