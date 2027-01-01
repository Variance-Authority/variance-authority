import type { RenderIdentity } from '@variance-authority/core/format';
import type { ReachReport, SubjectReach } from '@variance-authority/report';
import { describe, expect, it } from 'vitest';
import { mergeReports, type Shard } from './merge.js';

const IDENTITY: RenderIdentity = {
  renderer: 'playwright-chromium',
  engine: 'chromium@151',
  platform: 'linux/x64',
  deviceScaleFactor: 1,
  fonts: [],
};

const REACHED: SubjectReach = { reached: true, through: ['Button'], trail: ['src/tokens.css', 'Button'], because: 'reached' };
const UNREACHED: SubjectReach = { reached: false, through: [], because: 'this diff reaches none of them' };

const WALKED: ReachReport = {
  against: 'origin/main',
  changed: ['src/tokens.css'],
  components: [{ component: 'Button', trail: ['src/tokens.css', 'Button'] }],
};

function shard(path: string, reach?: ReachReport): Shard {
  return {
    path,
    report: {
      runVersion: 1,
      at: '2027-01-01T10:00:00.000Z',
      identity: IDENTITY,
      retention: 'durable',
      observations: [],
      notObserved: [],
      ...(reach === undefined ? {} : { reach }),
    },
  };
}

const button = shard('shard-1.json', { ...WALKED, subjects: { 'story:button': REACHED } });
const clock = shard('shard-2.json', { ...WALKED, subjects: { 'story:clock': UNREACHED } });

describe('what the diff reaches, across shards', () => {
  it('holds the answer each shard gave for its own subjects', () => {
    expect(mergeReports([button, clock]).reach).toEqual({
      ...WALKED,
      subjects: { 'story:button': REACHED, 'story:clock': UNREACHED },
    });
  });

  it('is a refusal when one shard could not walk the diff', () => {
    const refused = shard('shard-2.json', { ...WALKED, components: [], whole: 'src/icon.svg is not in the file graph' });

    expect(mergeReports([button, refused]).reach).toEqual({
      ...WALKED,
      components: [],
      whole: 'src/icon.svg is not in the file graph',
    });
  });

  it.each([
    ['another diff', shard('shard-2.json', { ...WALKED, changed: ['src/Clock.tsx'], subjects: {} })],
    ['another ref', shard('shard-2.json', { ...WALKED, against: 'main', subjects: {} })],
    ['no diff', shard('shard-2.json')],
  ])('is a refusal naming the shard that walked %s', (_, other) => {
    for (const shards of [[button, other], [other, button]]) {
      const { reach } = mergeReports(shards);

      expect(reach?.subjects).toBeUndefined();
      expect(reach?.whole).toContain('shard-2.json');
    }
  });

  it('is absent when no shard walked a diff', () => {
    expect(mergeReports([shard('shard-1.json'), shard('shard-2.json')])).not.toHaveProperty('reach');
  });
});
