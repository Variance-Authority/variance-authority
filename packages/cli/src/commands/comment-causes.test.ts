import { describe, expect, it } from 'vitest';
import type { ObservationRecord } from '@variance-authority/report';
import { renderComment } from './comment.js';
import type { CliRunReport } from './run-report.js';

const ROOT = 'https://img.test/run/';

/** One changed subject, where each of `components` is a cause. Pixels fall in the order given, so the docket ranks them so. */
function changed(subject: string, components: readonly string[], pixels = 100): ObservationRecord {
  return {
    subject,
    verdict: 'changed',
    because: 'differs',
    changedPixels: pixels,
    regions: components.map((component, index) => ({
      x: 4, y: 4, width: 16, height: 16, pixels: pixels - index, component, file: `src/${component}.tsx:1`, cause: true,
    })),
    images: { change: `${subject}.change.png` },
  };
}

function bodyOf(observations: readonly ObservationRecord[], imageRoot: string | null = ROOT): string {
  const report: CliRunReport = {
    runVersion: 1,
    at: '2027-01-01T10:00:00.000Z',
    identity: { renderer: 'playwright-chromium', engine: 'chromium@151', platform: 'linux/x64', deviceScaleFactor: 1, fonts: [] },
    retention: 'durable',
    observations,
    notObserved: [],
  };
  return renderComment({ project: 'case', report, runUrl: 'https://ci.test/1', ...(imageRoot === null ? {} : { imageRoot }) });
}

/** One subject and one cause each, the largest first. */
function causes(total: number): readonly ObservationRecord[] {
  return Array.from({ length: total }, (_, index) => changed(`s${index + 1}`, [`C${index + 1}`], 900 - index * 10));
}

/** What a reader sees of the causes, in order: each name and each picture, before and inside the fold. */
function read(body: string): { readonly open: readonly string[]; readonly fold: readonly string[] } {
  const marks = (text: string) =>
    [...text.matchAll(/\*\*`(C\d+)`\*\*|\/(\w+)\.change\.png/g)].map(([, name, picture]) => name ?? picture!);
  const at = body.indexOf('<details>');
  return { open: marks(body.slice(0, at)), fold: marks(body.slice(at)) };
}

describe('the causes a comment shows without expanding anything', () => {
  it('shows one cause as its line, its picture and the link, and counts nothing', () => {
    const body = bodyOf(causes(1));

    expect(body.slice(0, body.indexOf('<details>'))).toBe(
      [
        '<!-- variance-authority: pr-docket v2 project=case -->',
        '## Visual variance in project `case` — 1 subject(s) need review',
        'Cause: **`C1`** at `src/C1.tsx:1`',
        '<img src="https://img.test/run/s1.change.png" alt="s1: before beside after, the change marked">',
        '[Full report and images](https://ci.test/1)',
        '',
      ].join('\n\n'),
    );
    expect(read(body).fold).toEqual(['C1']);
  });

  it('shows each of a few causes with its own picture, and pictures none of them again', () => {
    const body = bodyOf(causes(3));

    expect(read(body)).toEqual({ open: ['C1', 's1', 'C2', 's2', 'C3', 's3'], fold: ['C1', 'C2', 'C3'] });
    expect(body).toContain('Cause: **`C2`** at `src/C2.tsx:1`');
    expect(body).not.toContain('more cause');
    expect(body.indexOf('s3.change.png')).toBeLessThan(body.indexOf('[Full report and images]'));
  });

  it('shows the first three of too many, counts the rest in the open, and pictures those in the fold', () => {
    const body = bodyOf(causes(12));

    expect(read(body).open).toEqual(['C1', 's1', 'C2', 's2', 'C3', 's3']);
    expect(body.slice(0, body.indexOf('<details>'))).toContain(
      '\n\n9 more cause(s)\n\n',
    );
    expect(body.match(/more cause/g)).toHaveLength(1);
    expect(read(body).fold.slice(0, 5)).toEqual(['C1', 'C2', 'C3', 'C4', 's4']);
    expect(read(body).fold.at(-1)).toBe('s12');
  });

  it('names each cause of one subject and pictures the subject once', () => {
    expect(read(bodyOf([changed('page', ['C1', 'C2', 'C3'])]))).toEqual({
      open: ['C1', 'page', 'C2', 'C3'],
      fold: ['C1', 'C2', 'C3'],
    });
  });

  it('pictures a cause, open or folded, with a subject that has an image', () => {
    const imageless = (subject: string, component: string, pixels: number): ObservationRecord => {
      const { images: _none, ...rest } = changed(subject, [component], pixels);
      return rest;
    };
    const body = bodyOf([
      imageless('a', 'C1', 900), changed('b', ['C1'], 890),
      changed('s2', ['C2'], 700), changed('t2', ['C2'], 690),
      changed('s3', ['C3'], 500), changed('t3', ['C3'], 490),
      imageless('c', 'C4', 90), changed('d', ['C4'], 80),
    ]);

    expect(read(body)).toEqual({ open: ['C1', 'b', 'C2', 's2', 'C3', 's3'], fold: ['C1', 'C2', 'C3', 'C4', 'd'] });
  });

  it('names the causes when no image was published', () => {
    const body = bodyOf(causes(4), null);

    expect(read(body).open).toEqual(['C1', 'C2', 'C3']);
    expect(body).toContain('\n\n1 more cause\n\n');
  });

  it('keeps an entry no cause was named for out of the open, and counts it', () => {
    const [first, second] = causes(2);
    const ranked = { ...second!, regions: second!.regions.map((region) => ({ ...region, cause: false })) };
    const body = bodyOf([first!, ranked]);

    expect(read(body)).toEqual({ open: ['C1', 's1'], fold: ['C1', 'C2', 's2'] });
    expect(body).toContain('\n\n1 more cause\n\n');
  });
});
