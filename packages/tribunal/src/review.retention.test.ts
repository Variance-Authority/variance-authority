import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it, onTestFinished } from 'vitest';
import { replaying } from '../../../tools/tla-plan-replaying.js';
import { CANDIDATE, IDENTITY, POSTED, ingest } from './__fixtures__/review.js';
import { createDirectoryBucket } from './node/bucket.js';
import { openDatabase } from './node/database.js';
import { createReviewStore } from './review.js';
import { createBucketStore } from './store.js';
import cases from './retained-approval.cases.json' with { type: 'json' };

function answerOf(found: { readonly comparable: boolean } | null) {
  if (found === null) return 'absent';
  return found.comparable ? 'comparable' : 'incomparable';
}

/**
 * TLA+ contract: tools/tla-test-plans/evidence/RetainedApproval.tla
 * Reopen the real stores and ask for the approved render and its neighbors.
 */
it.each(cases)('keeps approval and its candidate $name', async (plan) => {
  const { build, approvedSubject, otherSubject, paintedScale, buildScale, expire, expected } = replaying(plan);
  const root = await mkdtemp(join(tmpdir(), 'variance-retained-approval-'));
  onTestFinished(() => rm(root, { force: true, recursive: true }));
  const dbPath = join(root, 'review.sqlite');
  const bucketPath = join(root, 'images');
  const project = 'todomvc';
  const reviewer = 'marina';
  const machine = { ...IDENTITY, deviceScaleFactor: buildScale };
  const painted = { ...IDENTITY, deviceScaleFactor: paintedScale };
  const input = ingest({ build });
  const image = input.images?.[approvedSubject]?.after;
  if (image === undefined) throw new Error(`The comparison fixture has no candidate for ${approvedSubject}`);
  const db = await openDatabase(dbPath);
  try {
    const review = createReviewStore({
      db, bucket: await createDirectoryBucket(bucketPath), project, now: () => new Date(POSTED),
    });
    await review.ingest({
      ...input,
      report: { ...input.report, identity: machine },
      images: {
        ...input.images,
        [approvedSubject]: { ...input.images?.[approvedSubject], after: { ...image, identity: painted } },
      },
    });
    const comparison = await review.build(build);
    expect(comparison?.subjects).toEqual(expect.arrayContaining([
      expect.objectContaining({ subject: approvedSubject, verdict: 'changed' }),
      expect.objectContaining({ subject: otherSubject, verdict: 'unchanged' }),
    ]));
    await review.decide({ build, subject: approvedSubject, decision: 'approved', by: reviewer });
  } finally {
    db.close();
  }

  const reloaded = await openDatabase(dbPath);
  try {
    const options = { db: reloaded, bucket: await createDirectoryBucket(bucketPath), project };
    const review = createReviewStore({ ...options, now: () => new Date('2026-07-01T12:00:00.000Z') });
    if (expire) await review.sweep(7);
    expect((await review.build(build)) !== null).toBe(expected.buildPresent);

    const baselines = createBucketStore(options);
    const key = { subject: approvedSubject };
    const found = await baselines.find(key, painted);
    expect(answerOf(found)).toBe(expected.painted);
    expect(found).toMatchObject({
      storedUnder: painted,
      raster: { identity: painted, documentDigest: image.documentDigest, bytes: CANDIDATE },
    });
    const onBuildRenderer = await baselines.find(key, machine);
    expect(answerOf(onBuildRenderer)).toBe(expected.buildRenderer);
    expect(onBuildRenderer).toMatchObject({ storedUnder: painted });
    expect(await baselines.find({ subject: otherSubject }, painted)).toBeNull();

    expect(await review.decisions({ build, subject: approvedSubject })).toEqual([
      { build, subject: approvedSubject, decision: 'approved', by: reviewer, at: POSTED },
    ]);
    expect(await review.decisions({ build, subject: otherSubject })).toEqual(
      expected.otherDecision === 'absent' ? [] : [expect.objectContaining({ decision: expected.otherDecision })],
    );
  } finally {
    reloaded.close();
  }
});
