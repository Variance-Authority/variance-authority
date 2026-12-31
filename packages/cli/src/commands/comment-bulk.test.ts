import { describe, expect, it } from 'vitest';
import type { ObservationRecord } from '@variance-authority/report';
import { bulkBlocks } from './comment-blocks.js';
import { DEFAULT_LIMITS, renderComment } from './comment.js';
import type { CliRunReport } from './run-report.js';

const SHAPE = 'v1:brand-accent';

function changed(subject: string, fingerprint?: string): ObservationRecord {
  return {
    subject,
    verdict: 'changed',
    because: '40 pixel(s) differ across 1 region(s)',
    changedPixels: 40,
    regions: [
      {
        x: 0,
        y: 0,
        width: 8,
        height: 5,
        pixels: 40,
        cause: true,
        ...(fingerprint !== undefined ? { component: 'Button', fingerprint } : {}),
      },
    ],
    images: { after: 'images/after.png' },
  };
}

function reportOf(observations: readonly ObservationRecord[]): CliRunReport {
  return {
    runVersion: 1,
    at: '2026-08-01T10:00:00.000Z',
    identity: {
      renderer: 'playwright-chromium',
      engine: 'chromium@131',
      platform: 'linux/x64',
      deviceScaleFactor: 1,
      fonts: [],
    },
    retention: 'ephemeral',
    observations,
    notObserved: [],
  };
}

describe('bulkBlocks', () => {
  it('names what the run read, not its retention, for a subject no shape could group', () => {
    const body = bulkBlocks(
      reportOf([
        changed('story:primary', SHAPE),
        changed('story:secondary', SHAPE),
        changed('story:unread'),
      ]),
      DEFAULT_LIMITS,
      false,
    ).join('\n');

    // An ephemeral run whose collector gave a snapshot has shapes, and this one
    // grouped two subjects under one. The third has none because no region of it
    // was fingerprinted, which is about the markup the run read for it.
    expect(body).toContain('3 changed subject(s) are 1 distinct change(s)');
    expect(body).toContain(
      'No difference shape for 1 changed subject: the run read no markup there, or only the ' +
        'accessibility tree changed',
    );
    expect(body).not.toContain('without a document');
  });

  it('offers the bulk accept only beside a link to the report', () => {
    // `accept` reads the run's files, which a reviewer on a pull request does
    // not have. That one decision covers both subjects is said either way.
    const report = reportOf([changed('story:primary', SHAPE), changed('story:secondary', SHAPE)]);
    const unlinked = renderComment({ report, project: 'shop' });
    expect(unlinked).toContain('Settles 2 subject(s)');
    expect(unlinked).not.toContain('variance accept');

    const linked = renderComment({ report, project: 'shop', runUrl: 'https://example.invalid/page' });
    expect(linked).toContain(`variance accept --shape ${SHAPE}`);
  });

  it.each([
    ['did not reproduce by itself', { alone: { reproduced: false, because: 'it follows another subject' } }],
    ['read two ways', { unstable: { because: 'two readings disagreed', components: [], bands: [] } }],
  ])('does not offer a shape in two subjects when each %s', (_, over) => {
    const refused = ['story:primary', 'story:secondary'].map((subject) => ({ ...changed(subject, SHAPE), ...over }));
    const kept = { ...changed('story:kept', SHAPE) };
    const comment = (observations: readonly ObservationRecord[]): string =>
      renderComment({ report: reportOf(observations), project: 'shop', runUrl: 'https://example.invalid/page' });

    for (const observations of [refused, [...refused, kept]]) {
      expect(comment(observations)).not.toContain('Settles');
      expect(comment(observations)).not.toContain('accept --shape');
    }

    const beside = comment([...refused, kept, changed('story:also-kept', SHAPE)]);
    expect(beside).toContain('Settles 2 subject(s)');
    expect(beside).toContain(`variance accept --shape ${SHAPE}`);
    expect(beside).toContain('It also appears in 2 subject(s) where `accept` would refuse the change.');
  });

  it('says why each subject it does not settle stays for review', () => {
    const cut = { ...changed('story:c', SHAPE), truncated: { regions: 3, pixels: 40 } };
    const mixed = {
      ...changed('story:d', SHAPE),
      regions: [...changed('story:d', SHAPE).regions, ...changed('story:d', 'v1:other').regions],
    };
    const settled = [changed('story:a', SHAPE), changed('story:b', SHAPE)];
    const said = (...rest: readonly ObservationRecord[]): string =>
      bulkBlocks(reportOf([...settled, ...rest]), DEFAULT_LIMITS, true).join('\n');

    const moved = 'It also appears in 1 subject where something else also moved.';
    const unrecorded = 'It also appears in 1 subject where the run did not record every region.';

    expect(said(cut)).toContain('Settles 2 subject(s)');
    expect(said(cut)).toContain(unrecorded);
    expect(said(cut)).not.toContain('something else also moved');
    expect(said(mixed)).toContain(moved);
    expect(said(mixed)).not.toContain('did not record');
    expect(said(cut, mixed)).toContain(moved);
    expect(said(cut, mixed)).toContain(unrecorded);
  });
});
