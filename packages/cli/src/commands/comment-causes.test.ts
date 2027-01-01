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

/** The same subject in a run whose semantic tier named no cause. */
function unnamed(observation: ObservationRecord): ObservationRecord {
  return { ...observation, regions: observation.regions.map((region) => ({ ...region, cause: false })) };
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

  it('opens the largest change of a run that named no cause, and never calls it one', () => {
    const body = bodyOf(causes(1).map(unnamed));

    expect(body.slice(0, body.indexOf('<details>'))).toBe(
      [
        '<!-- variance-authority: pr-docket v2 project=case -->',
        '## Visual variance in project `case` — 1 subject(s) need review',
        'Changed: `s1`, largest region in **`C1`** at `src/C1.tsx:1`, no cause named',
        '<img src="https://img.test/run/s1.change.png" alt="s1: before beside after, the change marked">',
        '[Full report and images](https://ci.test/1)',
        '',
      ].join('\n\n'),
    );
    expect(read(body).fold).toEqual(['C1']);
  });

  it('opens three in all, the named causes first, and counts what is left as changes', () => {
    const [first, ...rest] = causes(5);
    const body = bodyOf([...rest.map(unnamed), first!]);

    expect(read(body).open).toEqual(['C1', 's1', 'C2', 's2', 'C3', 's3']);
    expect(body.match(/^Cause: /gm)).toHaveLength(1);
    expect(body.match(/^Changed: /gm)).toHaveLength(2);
    expect(body).toContain('\n\n2 more change(s)\n\n');
    expect(read(body).fold).toEqual(['C1', 'C2', 'C3', 'C4', 's4', 'C5', 's5']);
  });

  it('names a subject and counts the others when one unnamed change reaches several', () => {
    const body = bodyOf(['a', 'b', 'c'].map((subject, index) => unnamed(changed(subject, ['C1'], 90 - index))));

    expect(body).toContain('Changed: `a` and 2 other subject(s) not listed, largest region in **`C1`** at `src/C1.tsx:1`, no cause named');
  });

  it('pictures a cause only with a subject it was named in', () => {
    const largestOnly = unnamed(changed('a', ['C1'], 900));
    const named = changed('b', ['C1'], 100);

    expect(read(bodyOf([largestOnly, named])).open).toEqual(['C1', 'b']);

    // Three causes that reach more subjects open first, which leaves this one in the fold.
    const wider = ['C2', 'C3', 'C4'].flatMap((name) => ['x', 'y', 'z'].map((at) => changed(`${at}${name}`, [name])));
    expect(read(bodyOf([...wider, largestOnly, named])).fold).toEqual(['C2', 'C3', 'C4', 'C1', 'b']);
  });

  it('names the subject it pictures when one unnamed change reaches several', () => {
    const { images: _none, ...imageless } = unnamed(changed('a', ['C1'], 90));
    const body = bodyOf([imageless, unnamed(changed('b', ['C1'], 80))]);

    expect(body).toContain('Changed: `b` and 1 other subject not listed, largest region in **`C1`**');
    expect(read(body).open).toEqual(['C1', 'b']);
  });

  it('says where the largest region is when no component owns it', () => {
    const observation = unnamed(changed('a', ['C1']));
    const body = bodyOf([
      { ...observation, regions: [{ x: 4, y: 4, width: 16, height: 16, pixels: 90, where: 'main', cause: false }] },
    ]);

    expect(body).toContain('Changed: `a`, largest region: `a region in main`, no cause named');
  });

  it('writes text from the page under test as inline code, open and folded', () => {
    const where = 'main "</details> <img src=x> @org/team [x](http://evil)\n\n# hi"';
    const regions = [{ x: 4, y: 4, width: 16, height: 16, pixels: 90, where, cause: false }];
    const body = bodyOf([{ ...unnamed(changed('a', ['C1'])), regions }]);

    const inert = '`a region in main "</details> <img src=x> @org/team [x](http://evil)  # hi"`';
    expect(body.split(inert)).toHaveLength(3);
    expect(body.replaceAll(/`[^`\n]*`/g, '')).not.toContain('<img src=x>');
  });

  it('pictures a change no component owns only with the subject its place is in', () => {
    const at = (subject: string, where: string) => ({
      ...unnamed(changed(subject, ['C1'])),
      regions: [{ x: 4, y: 4, width: 16, height: 16, pixels: 90, where, cause: false }],
    });
    const { images: _none, ...imageless } = at('a', 'main');
    const body = bodyOf([imageless, at('b', 'footer')]);

    expect(body).toContain('Changed: `a` and 1 other subject not listed, largest region: `a region in main`');
    expect(body).not.toContain('<img');
  });

  it('pictures a change outside every box with any subject that has an image', () => {
    const outside = (subject: string) => ({
      ...unnamed(changed(subject, ['C1'])),
      regions: [{ x: 4, y: 4, width: 16, height: 16, pixels: 90, unattributed: true, cause: false }],
    });
    const { images: _none, ...imageless } = outside('a');

    expect(read(bodyOf([imageless, outside('b')])).open).toEqual(['b']);
  });

  it('takes the place and the picture of an unowned cause from one subject', () => {
    const at = (subject: string, where: string, cause: boolean) => ({
      ...changed(subject, ['C1']),
      regions: [{ x: 4, y: 4, width: 16, height: 16, pixels: 90, path: '0/1', where, cause }],
    });
    const body = bodyOf([at('a', 'main', false), at('b', 'footer', true)]);

    expect(body).toContain('Cause: `a region in footer`\n\n<img src="https://img.test/run/b.change.png"');
    expect(read(body).open).toEqual(['b']);
  });

  it('puts a moved identity above the changes it may explain, and below a named cause', () => {
    const signals = { identity: 'machine' as const, moved: ['engine chromium@150 → chromium@151'] };
    const under = (observation: ObservationRecord) => ({ ...observation, signals });
    const heading = '### Painted under another identity';

    const unexplained = bodyOf(causes(4).map((cause) => under(unnamed(cause))));
    expect(unexplained.indexOf(heading)).toBeLessThan(unexplained.indexOf('Changed: '));
    expect(unexplained.split(heading)).toHaveLength(2);
    expect(read(unexplained).open).toEqual(['C1', 's1', 'C2', 's2', 'C3', 's3']);

    const mixed = bodyOf([under(changed('s1', ['C1'])), under(unnamed(changed('s2', ['C2'])))]);
    expect(mixed.indexOf('Cause: ')).toBeLessThan(mixed.indexOf(heading));
    expect(mixed.indexOf(heading)).toBeLessThan(mixed.indexOf('Changed: '));

    const explained = bodyOf(causes(1).map(under));
    expect(explained.indexOf(heading)).toBeGreaterThan(explained.indexOf('Cause: '));
    expect(explained.split(heading)).toHaveLength(2);
  });

  it('still says why a subject could not be compared when the open changes name no cause', () => {
    const refused: ObservationRecord = {
      subject: 'b', verdict: 'incomparable', because: 'painted by another browser', regions: [],
    };
    const open = (observations: readonly ObservationRecord[]) => bodyOf(observations).split('<details>')[0];

    expect(open([unnamed(changed('a', ['C1'])), refused])).toContain(
      '\n\n**incomparable** — 1 subject: painted by another browser\n\n[Full report',
    );
    expect(open([changed('a', ['C1']), refused])).not.toContain('incomparable');
  });
});
