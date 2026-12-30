import { readFileSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import * as steps from '../../../../tools/variance-action-review-steps.js';
import { trialReport } from './trial-report.js';
import { outputOf, reviewProject, runners, type Runner } from './review-action.fixture.js';
import { git } from './review-fixture.js';

/** The suite names its runner config in `before`. The project's `other` test also reads the text of `src/affected`, which no record holds: the one kind of read a selection misses. */
const readsText = (runner: Runner) => ({
  'variance.config.json': `${JSON.stringify({ suites: { unit: { kind: 'unit', carry: 'actions-cache', before: [runner.config] } } })}\n`,
  [`test/other.test.${runner.extension}`]: runner.readText + runner.test('other')
    + `it('other', () => {\n  expect(value()).toBeGreaterThan(0);\n  expect(readFileSync('src/affected.${runner.extension}', 'utf8')).not.toContain('return 7;');\n});\n`,
});

describe.each(Object.entries(runners))('a selection trial under %s', (_name, runner) => {
  it('runs every test on each pull request, keeps what selection would have run, and names the failure it would have missed', { timeout: 120_000 }, async () => {
    const project = await reviewProject(steps, runner, readsText(runner));
    const { root, scratch } = project;
    const saved = await project.recordMainline();
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    const test = (name: string) => `test/${name}.test.${runner.extension}`;

    const command = `"$NODE" "$RUNNER_PROGRAM" ${runner.args} "$RUNNER_REPORT"`;
    const pull = async (number: number, value: number, config?: string, crash?: number) => {
      git(root, ['checkout', '-qfB', `change-${number}`, 'origin/main']);
      await rm(project.cache, { recursive: true, force: true });
      await writeFile(join(root, `src/affected.${runner.extension}`), runner.source(value));
      if (config !== undefined) await writeFile(join(root, runner.config), config);
      git(root, ['commit', '-qam', `change ${number}`]);
      await writeFile(project.eventPath, JSON.stringify({ repository: { default_branch: 'main' }, pull_request: { number } }));
      const host = {
        ...project.mainline, GITHUB_EVENT_NAME: 'pull_request', GITHUB_RUN_ID: String(number), GITHUB_SHA: git(root, ['rev-parse', 'HEAD']),
        GITHUB_REF: `refs/pull/${number}/merge`, GITHUB_BASE_REF: 'main',
      };
      const review = join(scratch, `review-${number}`);
      await mkdir(review);
      await writeFile(join(review, 'review.md'), 'the review\n');
      const given = {
        'inputs.test': `variance trial run --suite unit -- ${crash === undefined ? command : `sh -c '${command}; exit ${crash}'`}`,
        'steps.carry.outputs.review': review,
        'steps.carry.outputs.pushed-key': outputOf(await project.restored(host, saved), 'pushed-key'),
      };
      const tested = await project.step('run the tests', host, given);
      expect(tested.status, tested.stderr).toBe(0);
      expect([...await project.ran()].sort(), `pull request ${number} ran the whole suite`).toEqual(['affected', 'other']);
      const row = outputOf(tested.output, 'trial');
      expect(row, tested.stderr).not.toBe('');
      const kept = await project.step('say what selection would have run', host, { ...given, 'steps.test.outputs.trial-line': outputOf(tested.output, 'trial-line') });
      expect(kept.status, kept.stderr).toBe(0);
      const at = join(scratch, `row-${number}.json`);
      await writeFile(at, await readFile(row, 'utf8'));
      return { at, exit: outputOf(tested.output, 'exit-code'), row: JSON.parse(readFileSync(at, 'utf8')), comment: await readFile(join(review, 'review.md'), 'utf8') };
    };

    const narrowed = await pull(1, 2);
    expect(narrowed.exit).toBe('0');
    expect(narrowed.row).toMatchObject({ pull: 1, selection: { skip: [test('other')], selected: [{ test: test('affected') }] }, failed: [] });
    expect(Object.keys(narrowed.row.ran)).toEqual([test('affected'), test('other')]);
    expect(narrowed.comment).toMatch(/^the review\n\nSelection trial: .*1 of 2 test files.*\n$/u);

    const caught = await pull(2, 0);
    expect(caught.exit).not.toBe('0');
    expect(caught.row).toMatchObject({ selection: { skip: [test('other')] }, failed: [{ file: test('affected'), cases: ['affected'] }] });

    const missed = await pull(3, 7);
    expect(missed.exit).not.toBe('0');
    expect(missed.row).toMatchObject({ selection: { skip: [test('other')] }, failed: [{ file: test('other'), cases: ['other'] }] });
    expect(missed.comment).toContain(test('other'));

    const whole = await pull(4, 2, `${readFileSync(join(root, runner.config), 'utf8')}\n// changed\n`);
    expect(whole.row.selection.skip).toEqual([]);
    expect(whole.comment).toContain('would have run the whole suite');

    const crashed = await pull(5, 2, undefined, 3);
    expect(crashed.exit).toBe('3');
    expect(crashed.row).toMatchObject({ unread: expect.stringContaining('exit code 3') });
    expect(crashed.row).not.toHaveProperty('failed');
    expect(crashed.comment).toContain('this run is not counted');

    const report = trialReport(await Promise.all([narrowed, caught, missed, whole].map(async ({ at }) => JSON.parse(await readFile(at, 'utf8')))));
    expect(report).toContain('4 pull requests');
    expect(report).toContain('1 of 4 fell back');
    expect(report).toMatch(new RegExp(`missed.*#3.*${test('other')}.*status change`, 'iu'));
    expect(report).toMatch(new RegExp(`would have run.*#2.*${test('affected')}`, 'iu'));
    expect(report).toContain('variance trial run');
  });
});
