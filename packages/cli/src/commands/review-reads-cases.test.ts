import { realpathSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import * as selection from '@variance-authority/sense/test-selection';
import { readFlags } from '../args.js';
import { parseReviewArgs } from '../review-args.js';
import { flagsFor, synopsisFor } from '../usage.js';
import { testCoverageFile } from '@variance-authority/sense/test-selection';
import { AFTER, DISCOUNTS, LEAD_LINES, ROUNDS, block, changed, recordTotal } from './review-fixture.js';
import { formatReview } from './review-text.js';
import { review } from './review.js';

// `ci-info` decides CI once, when it loads, so the module is cut: these questions are asked outside CI.
vi.mock('ci-info', () => ({ isCI: false }));
// Stood in for to count the whole decodes a review asks for; every answer is the real one.
vi.mock('@variance-authority/sense/test-selection', async (original) => {
  const actual = await original<typeof selection>();
  return { ...actual, decodeExecutionIndex: vi.fn(actual.decodeExecutionIndex) };
});

const lock = (version: string): string =>
  `# yarn lockfile v1\n\n\nleft-pad@^1.0.0:\n  version "${version}"\n  resolved "https://example.test/left-pad.tgz#${version}"\n  integrity sha512-${version}\n`;

/** The review fixture, with `src/total.ts` importing `left-pad`, which the lockfile bumps. */
async function bumped(others: Readonly<Record<string, readonly [string, string]>> = {}) {
  const fixture = await changed({
    tree: `import 'left-pad';\n${AFTER}`,
    lines: LEAD_LINES,
    others: { ...others, 'yarn.lock': [lock('1.0.0'), lock('1.1.0')] },
  });
  // The install is read from the repository git names, which is the temporary directory through its symlinks.
  return { ...fixture, root: realpathSync(fixture.root) };
}

function parse(argv: readonly string[]) {
  return parseReviewArgs(readFlags(argv, 'review', flagsFor('review'), synopsisFor('review')));
}

describe('what a review reads of the case indexes it compares', () => {
  const cwd = process.cwd();
  afterEach(() => {
    process.chdir(cwd);
    vi.clearAllMocks();
  });

  it('names the cases each test file gained against the base, and the tests a bumped package reaches', async () => {
    const { root, first, against } = await bumped();

    const answer = await review(parse(['--since', first, '--against', against, '--root', root]));

    expect(answer.files.map(({ file, holdsCases, cases }) => [file, holdsCases ?? false, cases])).toEqual([
      ['config.json', false, undefined],
      ['src/total.ts', false, undefined],
      ['test/total.test.ts', true, { added: ['rounds'], removed: [] }],
      ['yarn.lock', false, undefined],
    ]);
    expect(answer.packages).toEqual([
      { name: 'left-pad', imported: [{ chain: ['left-pad'], importers: ['src/total.ts'] }], files: 1, tests: ['test/total.test.ts'] },
    ]);
    expect(answer.motion?.moved?.counts).toEqual({ lost: 0, hidden: 0, thinned: 0, gained: 0 });
    const text = formatReview(answer, 'text');
    expect(text).toContain('Cases: 1 added, 0 removed, in 1 test file.');
    expect(text).toContain('left-pad');
  });

  it('names the tests of a module that declares it runs a file the bump reaches', async () => {
    // `src/runner.ts` imports nothing of `src/total.ts`: it spawns it, and says so. The record saw
    // `test/runner.test.ts` enter `src/runner.ts` and nothing of `src/total.ts`.
    const runner = '/// <depends path="./total.ts" />\nexport function run(): void {}\n';
    const { root, first, against } = await bumped({ 'src/runner.ts': [runner, runner] });
    const runs = { id: 'test/runner.test.ts > runs', file: 'test/runner.test.ts', name: 'runs', stopped: false };
    await recordTotal(testCoverageFile(root), {
      commit: first,
      text: `import 'left-pad';\n${AFTER}`,
      lines: LEAD_LINES,
      tests: [{ file: 'test/total.test.ts', complete: true, preconditions: [] }, { file: 'test/runner.test.ts', complete: true, preconditions: [] }],
      entered: { applyDiscount: ['test/total.test.ts'], round: [] },
      index: {
        tests: [DISCOUNTS, ROUNDS, runs],
        modules: [
          { file: 'src/runner.ts', blocks: [block('run', 2, 2, [2])] },
          { file: 'src/total.ts', blocks: [block('applyDiscount', ...LEAD_LINES.applyDiscount, [0]), block('round', ...LEAD_LINES.round, [])] },
        ],
      },
    });

    const answer = await review(parse(['--since', first, '--against', against, '--root', root]), { motion: false });

    expect(answer.packages?.[0]?.tests).toEqual(['test/runner.test.ts', 'test/total.test.ts']);
  });

  it('decodes no case index whole when it compares no motion', async () => {
    const { root, first, against } = await bumped();

    await review(parse(['--since', first, '--against', against, '--root', root]), { motion: false });

    expect(vi.mocked(selection.decodeExecutionIndex)).not.toHaveBeenCalled();
  });
});
