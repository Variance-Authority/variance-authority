import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach } from 'vitest';
import { replays } from '../../../../tools/tla-replay.js';
import cases from './accepted-difference.cases.json' with { type: 'json' };
import { jobsIn, pull, push } from './carry-accepted.fixture.js';

let home: string;
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-accepted-difference-'));
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

replays('$name', cases, async ({ subject, before, accepted, now, draws }) => {
  const job = jobsIn(home);
  // The second subject never changes: main always has a store, whether or not it holds the first.
  const drawn = (picture: string) => ({ 'fixture:steady': '0', ...(picture === 'none' ? {} : { [subject]: picture }) });

  await job(push(1), drawn(before), true);
  await job(pull(3, 2), drawn(accepted), true);
  if (now === 'none') job.evict('refs/heads/main');
  await job(push(3), drawn(now), true);

  const { report } = await job(pull(3, 4), drawn(draws));
  const { verdict, signals } = report.observations.find((one) => one.subject === subject)!;
  return { verdict: signals?.accepted !== undefined ? 'accepted' : verdict };
});
