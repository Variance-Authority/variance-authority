import { firstSentence, HELP_TOOLS, orient, RECORDED } from '@variance-authority/help/tools';
import { COSTS_TOOLS, REVIEW_TOOLS, TOOLS, VANTAGE_TOOLS, verbOf } from '@variance-authority/mcp/tools';
import { VANTAGE_VARIABLE } from '@variance-authority/vantage';
import { GIT_READERS } from './ask-source.js';
import { takes, type Asked } from './asking.js';

/**
 * The questions, split by what each needs: a run's report, a live watcher, a
 * source index, a test recording, Git, the share's times or the review
 * deployment. Each section keeps the order its set chose. Each entry prints
 * what the question takes and the first sentence of its MCP description.
 */
export function questions(): string {
  const recordedTests = RECORDED.filter((tool) => tool.name !== orient.name);
  const gitQuestions = HELP_TOOLS.filter((tool) => Object.hasOwn(GIT_READERS, tool.name));
  const sourceQuestions = HELP_TOOLS.filter((tool) =>
    !recordedTests.some((recorded) => recorded.name === tool.name) &&
    !gitQuestions.some((git) => git.name === tool.name),
  );
  return [
    'Ask about source, changes in Git, recorded tests, a live suite, or visual review.',
    '',
    'ABOUT THE LAST RUN',
    '',
    ...TOOLS.flatMap(entry),
    '',
    'ABOUT A SUITE THAT IS STILL RUNNING',
    '',
    ...VANTAGE_TOOLS.flatMap(entry),
    '',
    'ABOUT THE WORKSPACE SOURCE',
    '',
    ...sourceQuestions.flatMap(entry),
    '',
    'ABOUT RECORDED TESTS',
    '',
    ...recordedTests.flatMap(entry),
    '',
    'ABOUT CHANGES IN GIT',
    '',
    ...gitQuestions.flatMap(entry),
    '',
    'ABOUT WHAT THE SUITE COSTS',
    '',
    ...COSTS_TOOLS.flatMap(entry),
    '',
    'ABOUT WHAT REVIEW DECIDED AND SUSPECTS',
    '',
    ...REVIEW_TOOLS.flatMap(entry),
    '',
    'Each question\'s whole description is its MCP tool\'s, as `variance serve` sends it at `tools/list`.',
    'The report is the configured one unless report paths are named.',
    'With no configured report on disk, it is read from the share: your branch\'s line, then the mainline\'s.',
    '`--config` and sharded reports work as they do on `variance report`.',
    `Live questions need \`--at <address>\`, which defaults to \`${VANTAGE_VARIABLE}\`;`,
    '`variance watch` starts a watcher and prints both.',
    '`diff --at` also needs `variance.config.json`.',
    'Source questions read the index `variance index` published for the working directory, and need no config: after an edit, run `variance index`, then ask.',
    '`orient` and `search` can include recorded cases. `grep --test` needs a recording.',
    '`intersection` uses the evidence required by the questions it combines.',
    'Recorded test questions read what a supported runner recorded. Run the suite with recording enabled.',
    'Git questions read the checkout and its history. `concurrent` uses a mainline ref and asks the `gh` or `glab` that owns the host of the mainline\'s remote about its open pull or merge requests.',
    'Costs are the mainline\'s, read from the share, unless report paths are named.',
    'Decisions and concerns are read from the review deployment with the share token, which never decides.',
    '',
  ].join('\n');
}

/** Two lines: what the question takes, and the first sentence of its description. */
function entry(tool: Asked): readonly string[] {
  return [`${verbOf(tool)}${takes(tool)}`, `    ${firstSentence(tool.description)}`];
}
