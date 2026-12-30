import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { expect } from 'vitest';
import * as steps from '../../../../tools/variance-action-review-steps.js';
import { distinct, replays } from '../../../../tools/tla-replay.js';
import { outputOf, reviewProject, runners, type Runner } from './review-action.fixture.js';
import { git } from './review-fixture.js';
import cases from './__fixtures__/review-action-selection.cases.json' with { type: 'json' };

// Test plan: tools/tla-test-plans/review-action-selection.json

replays('Vitest selects for $event with $restored recording', cases, (question) => reviewed(runners.Vitest, question));
replays('Jest selects for $event with $restored recording', cases, (question) => reviewed(runners.Jest, question));

async function reviewed(runner: Runner, { event, restored }: (typeof cases)[number]['question']) {
  const project = await reviewProject(steps, runner);
  const { root } = project;
  const saved = restored === 'mainline' ? await project.recordMainline() : '';

  // A pull request's checkout fetches its base, which is what it changed from when no record is restored.
  if (event === 'pull_request') {
    git(root, ['update-ref', 'refs/remotes/origin/main', 'HEAD']);
    git(root, ['checkout', '-qb', 'change']);
  }
  await writeFile(join(root, `src/affected.${runner.extension}`), runner.source(2));
  git(root, ['commit', '-qam', 'change the affected source']);

  const host = {
    ...project.mainline, GITHUB_EVENT_NAME: event, GITHUB_RUN_ID: '2', GITHUB_SHA: git(root, ['rev-parse', 'HEAD']),
    ...(event === 'pull_request' ? { GITHUB_REF: 'refs/pull/1/merge', GITHUB_BASE_REF: 'main' } : {}),
  };
  const restore = await project.restored(host, saved);
  const given = { 'steps.carry.outputs.pushed-key': outputOf(restore, 'pushed-key') };

  const take = await project.step("set the mainline's record aside", host, given);
  expect(take.status, take.stderr).toBe(0);
  if (restored === 'mainline') {
    expect(outputOf(take.output, 'against-unit'), 'carry kept the mainline record for review').not.toBe('');
  }
  const { status, stderr, output } = await project.step('run the tests', host, given);
  expect(status, stderr).toBe(0);
  expect(outputOf(output, 'exit-code'), stderr).toBe('0');
  return {
    files: distinct([...await project.ran()]),
    outcome: stderr.includes('selected 1 of 2') ? 'selected' : 'full',
  };
}
