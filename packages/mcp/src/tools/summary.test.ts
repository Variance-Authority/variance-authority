import { describe, expect, it } from 'vitest';
import type { RunReport } from '@variance-authority/report';
import { toolByName } from '../tools.js';

/** A run where three subjects share one reason and a fourth has its own. */
const because = 'the baseline and this run were painted on the same machine under different recipes';

const REPORT: RunReport = {
  runVersion: 1,
  at: '2026-08-01T10:00:00.000Z',
  identity: {
    renderer: 'playwright-chromium',
    engine: 'chromium@131.0.0',
    platform: 'darwin/arm64',
    deviceScaleFactor: 1,
    fonts: [],
  },
  retention: 'durable',
  observations: [
    ...['a', 'b', 'c'].map((name) => ({
      subject: `page/${name}`,
      verdict: 'changed' as const,
      because,
      changedPixels: 0,
      regions: [],
    })),
    {
      subject: 'page/alone',
      verdict: 'changed',
      because: 'a baseline exists under another machine',
      changedPixels: 0,
      regions: [],
    },
  ],
};

describe('the summary', () => {
  it('states a reason many subjects share once, with a count, and still names each subject', () => {
    // An upgrade that moves the identity key changes every subject
    // for one reason. Printed per subject, a 4,705-subject run said the same
    // two-identity sentence 4,697 times, and a reader looking for what to do
    // had to notice it was one sentence. Said once, the count and the remedy
    // are the first thing under the verdict counts.
    const text = toolByName('variance_summary')!.run(REPORT, {}) as string;

    expect(text.split(because).length - 1).toBe(1);
    expect(text).toContain(`[changed] 3 subjects: ${because}`);
    for (const name of ['a', 'b', 'c']) expect(text).toContain(`    page/${name}`);
    // A reason only one subject has stays on that subject's line.
    expect(text).toContain('[changed] page/alone: a baseline exists under another machine');
  });

  const pictured = (name: string) => ({
    record: `images/${name}.after.json`,
    before: `images/${name}.before.webp`,
    after: `images/${name}.after.png`,
    diff: `images/${name}.diff.png`,
    change: `images/${name}.change.png`,
  });
  const paths = (name: string) =>
    `change=images/${name}.change.png diff=images/${name}.diff.png before=images/${name}.before.webp`;
  const summaryOf = (observations: RunReport['observations']) =>
    (toolByName('variance_summary')!.run({ ...REPORT, observations }, {}) as string).split('\n');

  it('names the change sheet, the diff and the before image under each changed subject', () => {
    const [a, b, , alone] = REPORT.observations;
    const lines = summaryOf([
      { ...a!, images: pictured('a') },
      { ...b!, images: pictured('b') },
      { ...alone!, images: pictured('alone') },
    ]);

    // Two subjects share the reason, and each still has its own pictures.
    const shared = lines.indexOf(`[changed] 2 subjects: ${because}`);
    expect(lines.slice(shared, shared + 7)).toEqual([
      `[changed] 2 subjects: ${because}`,
      '    page/a',
      `      ${paths('a')}`,
      '    page/b',
      `      ${paths('b')}`,
      '[changed] page/alone: a baseline exists under another machine',
      `    ${paths('alone')}`,
    ]);
  });

  it('names only the images a changed subject has, and adds no line when it has none to compare', () => {
    const alone = REPORT.observations[3]!;
    const { change, ...uncut } = pictured('alone');
    void change;
    const line = '[changed] page/alone: a baseline exists under another machine';

    const without = summaryOf([{ ...alone, images: uncut }]);
    expect(without[without.indexOf(line) + 1]).toBe(
      '    diff=images/alone.diff.png before=images/alone.before.webp',
    );
    const bare = summaryOf([{ ...alone, images: { after: 'images/alone.after.png' } }]);
    expect(bare[bare.indexOf(line) + 1]).toBe('');
  });

  it('says that accepting a new subject sets its starting point, once', () => {
    const none = 'no baseline under this renderer; nothing to compare against';
    const fresh = (name: string) => ({
      subject: `page/${name}`,
      verdict: 'new' as const,
      because: none,
      regions: [],
      images: { after: `images/${name}.after.png` },
    });
    const starts = 'Accepting sets the starting point';

    expect(summaryOf([fresh('a')])).toContain(`[new] page/a: ${none}. ${starts}`);
    const text = summaryOf([fresh('a'), fresh('b')]).join('\n');
    expect(text).toContain(`[new] 2 subjects: ${none}. ${starts}\n    page/a\n    page/b`);
    expect(text.split(starts).length - 1).toBe(1);
  });

  it('does not say accepting sets a starting point where accept would refuse the subject', () => {
    const fresh = { subject: 'page/a', verdict: 'new' as const, because: 'no baseline', regions: [] };
    expect(summaryOf([fresh])).toContain('[new] page/a: no baseline');
  });
});

it('names the differences a person accepted on this pull request, and explains one as theirs', () => {
  const report: RunReport = {
    ...REPORT,
    observations: ['a', 'b'].map((name) => ({
      subject: `page/${name}`, verdict: 'ignored', because, changedPixels: 4, regions: [], signals: { document: 'changed', accepted: 'changed' },
    })),
  };

  expect(toolByName('variance_summary')!.run(report, {})).toContain('2 differ from the baseline as accepted on this pull request: page/a, page/b');
  expect(toolByName('variance_explain_verdict')!.run(report, { subject: 'page/a' })).toContain('a person already accepted that');
});

it('explains an accepted new subject without naming a baseline it never had', () => {
  const report: RunReport = {
    ...REPORT,
    observations: [{ subject: 'page/a', verdict: 'ignored', because, regions: [], signals: { accepted: 'new' } }],
  };

  expect(toolByName('variance_explain_verdict')!.run(report, { subject: 'page/a' })).toBe(
    'page/a has no baseline yet, and a person already accepted it on this pull request.',
  );
});
