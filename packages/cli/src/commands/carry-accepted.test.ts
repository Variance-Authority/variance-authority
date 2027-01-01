import { mkdir, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { carryPlan } from './carry.js';
import { acceptedLayer, acceptedPairs } from './carry-accepted.js';
import { configIn, jobsIn, pull, push } from './carry-accepted.fixture.js';
import { formatReport } from './report.js';
import { documentFor, painter } from './run-fixture.js';

const A = 'fixture:a';
const B = 'fixture:b';

let home: string;
let job: ReturnType<typeof jobsIn>;
beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-carry-accepted-'));
  job = jobsIn(home);
});
afterEach(async () => {
  await rm(home, { recursive: true, force: true });
});

const said = async (...args: Parameters<typeof job>) => {
  const { report } = await job(...args);
  return Object.fromEntries(report.observations.map(({ subject, verdict }) => [subject, verdict]));
};
const because = async (...args: Parameters<typeof job>) => (await job(...args)).report.observations[0]!.because;

describe('a difference accepted on a pull request', () => {
  it('is green on the next run, and every other subject is compared with the newest baseline', async () => {
    await job(push(1), { [A]: '0', [B]: '0' }, true);
    expect(await said(pull(3, 2), { [A]: '1', [B]: '0' }, true)).toEqual({ [A]: 'changed', [B]: 'unchanged' });
    await job(push(3), { [A]: '0', [B]: '1' }, true);

    const { report } = await job(pull(3, 4), { [A]: '1', [B]: '1' });
    expect(report.observations.map(({ verdict }) => verdict)).toEqual(['ignored', 'unchanged']);
    expect(report.observations[0]).toMatchObject({
      because: 'the difference from the baseline was accepted on this pull request',
      signals: { accepted: 'changed' },
      images: { before: expect.any(String), diff: expect.any(String) },
    });
  });

  it('is held beside an accept made later', async () => {
    await job(push(1), { [A]: '0', [B]: '0' }, true);
    await job(pull(3, 2), { [A]: '1', [B]: '0' }, true);
    expect(await said(pull(3, 3), { [A]: '1', [B]: '1' }, true)).toEqual({ [A]: 'ignored', [B]: 'changed' });
    expect(await said(pull(3, 4), { [A]: '1', [B]: '1' })).toEqual({ [A]: 'ignored', [B]: 'ignored' });
  });

  it('writes no baseline', async () => {
    await job(push(1), { [A]: '0' }, true);
    const stored = async (at: Awaited<ReturnType<typeof job>>, subject: string) =>
      (await at.store.find({ subject }, painter().identity))?.raster.bytes;
    const before = await stored(await job(pull(3, 2), { [A]: '0', [B]: '1' }), A);

    const after = await job(pull(3, 3), { [A]: '1', [B]: '1' }, true);
    expect(after.report.observations.map(({ verdict }) => verdict)).toEqual(['changed', 'new']);
    expect(before).toBeDefined();
    expect(await stored(after, A)).toBe(before);
    expect(await stored(after, B)).toBeUndefined();
  });

  it('holds when the base changed another part of the picture', async () => {
    await job(push(1), { [A]: '0.0.0.0' }, true);
    await job(pull(3, 2), { [A]: '0.0.0.1' }, true);
    await job(push(3), { [A]: '1.0.0.0' }, true);

    expect(await said(pull(3, 4), { [A]: '1.0.0.1' })).toEqual({ [A]: 'ignored' });
  });
});

describe('a difference nobody accepted', () => {
  beforeEach(async () => {
    await job(push(1), { [A]: '0.0.0.0', [B]: '0.0.0.0' }, true);
    await job(pull(3, 2), { [A]: '2.0.0.0', [B]: '2.0.0.0' }, true);
  });

  it('is asked about when the base changed the accepted part', async () => {
    await job(push(3), { [A]: '1.0.0.0', [B]: '0.0.0.0' }, true);
    const { report } = await job(pull(3, 4), { [A]: '2.0.0.0', [B]: '2.0.0.0' });

    expect(report.observations[0]!.verdict).toBe('changed');
    const printed = formatReport({ report, format: 'text' });
    expect(printed).toContain('asked about again because the baseline has changed since, in a place this difference covers');
    expect(printed).toContain('1 differ from the baseline as accepted on this pull request: fixture:b\n');
  });

  it('is asked about when another part is drawn differently', async () => {
    const asked = await because(pull(3, 3), { [A]: '2.0.0.1' });
    expect(asked).toContain('asked about again because the subject is now drawn differently');
  });

  it('is asked about when the accepted part is drawn differently', async () => {
    expect(await said(pull(3, 3), { [A]: '3.0.0.0' })).toEqual({ [A]: 'changed' });
  });

  it('is asked about once: accepting it settles it', async () => {
    await job(push(3), { [A]: '1.0.0.0' }, true);
    expect(await said(pull(3, 4), { [A]: '2.0.0.0' }, true)).toEqual({ [A]: 'changed' });
    expect(await said(pull(3, 5), { [A]: '2.0.0.0' })).toEqual({ [A]: 'ignored' });
  });

  it('is asked about on another pull request', async () => {
    expect(await said(pull(4, 3), { [A]: '2.0.0.0' })).toEqual({ [A]: 'changed' });
  });
});

describe('a place that drifts on both sides, less than the comparison reports', () => {
  it('is asked about once the two drifts together are reported, beside an accepted one', async () => {
    await job(push(1), { [A]: '4.0.0' }, true);
    await job(pull(3, 2), { [A]: '4.1.0' }, true);
    await job(push(3), { [A]: '5.0.1' }, true);

    expect(await said(pull(4, 4), { [A]: '6.0.1' })).toEqual({ [A]: 'changed' });
    expect(await said(pull(3, 5), { [A]: '6.1.1' })).toEqual({ [A]: 'changed' });
  });
});

describe('an accepted picture of another size', () => {
  it('holds until the base changes the subject anywhere', async () => {
    await job(push(1), { [A]: '0.0.0' }, true);
    await job(pull(3, 2), { [A]: '0.0.0.0' }, true);
    expect(await said(pull(3, 3), { [A]: '0.0.0.0' })).toEqual({ [A]: 'ignored' });

    await job(push(4), { [A]: '1.0.0' }, true);
    expect(await said(pull(3, 5), { [A]: '1.0.0.0' })).toEqual({ [A]: 'changed' });
  });
});

describe('an accepted subject the base had no baseline for', () => {
  it('holds until the base stores one that differs', async () => {
    await job(push(1), { [B]: '0' }, true);
    await job(pull(3, 2), { [A]: '1', [B]: '0' }, true);
    expect(await said(pull(3, 3), { [A]: '1', [B]: '0' })).toEqual({ [A]: 'ignored', [B]: 'unchanged' });

    await job(push(4), { [A]: '2', [B]: '0' }, true);
    expect(await because(pull(3, 5), { [A]: '1' })).toContain('it had no baseline then and has one now');
  });

  it('is asked about when the base has a baseline again, whatever an earlier accept was given over', async () => {
    await job(push(1), { [A]: '0.0' }, true);
    await job(pull(3, 2), { [A]: '1.0' }, true);
    job.evict('refs/heads/main');
    expect(await said(pull(3, 3), { [A]: '2.0' }, true)).toEqual({ [A]: 'new' });

    await job(push(4), { [A]: '0.0' }, true);
    expect(await because(pull(3, 5), { [A]: '2.0' })).toContain('it had no baseline then and has one now');
  });
});

describe('where a pull request keeps what it accepted', () => {
  it('keeps nothing apart where a commit carries the baselines, or off a pull request', () => {
    const cached = configIn('/r');
    expect(acceptedLayer(cached, pull(3, 1))).toBe('/r/accepted/test/pr-3');
    expect(acceptedLayer(cached, push(1))).toBeUndefined();
    expect(acceptedLayer({ ...cached, baselines: { kind: 'directory', root: '/r/baselines' } }, pull(3, 1))).toBeUndefined();
  });

  it('is one record for each decision, replaced whole, and one that cannot be read accepts nothing', async () => {
    const config = configIn(home);
    const pairs = acceptedPairs(config, pull(3, 1))!;
    const { identity } = await painter().render(documentFor(A, '<i></i>'));
    const picture = (bytes: string) => ({ documentDigest: bytes, identity, missingFonts: [], bytes, width: 1, height: 1 });
    await pairs.keep({ subject: A }, picture('before'), picture('after'));
    await pairs.keep({ subject: A, file: 'moved.tsx' }, undefined, picture('later'));

    expect(await pairs.find({ subject: A }, identity)).toEqual({ after: picture('later') });
    expect(await pairs.find({ subject: A, label: 'wide' }, identity)).toBeUndefined();
    const layer = acceptedLayer(config, pull(3, 1))!;
    const [record, ...others] = await readdir(layer);
    expect(others).toEqual([]);
    for (const text of ['{"before":null,', 'null', '[]', '{}']) {
      await writeFile(join(layer, record!), text);
      expect(await pairs.find({ subject: A }, identity)).toBeUndefined();
    }
    // A disk that refuses is no answer about the accept, so the run stops on it.
    await rm(join(layer, record!));
    await mkdir(join(layer, record!));
    await expect(pairs.find({ subject: A }, identity)).rejects.toThrow('EISDIR');
  });

  it('says so when a host names no run to keep the accepts under', () => {
    const { run: _run, ...unnumbered } = pull(3, 1);
    const plan = carryPlan({ direction: 'save', root: '/r', config: configIn('/r'), run: unnumbered, mainlines: { names: ['main'] } });

    expect(plan.cached).toEqual([]);
    expect(plan.notes).toContain('accepted is not saved: the host named no run to key it by');
  });
});
