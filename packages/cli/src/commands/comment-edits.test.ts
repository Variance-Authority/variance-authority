import { describe, expect, it } from 'vitest';
import type { RenderIdentity } from '@variance-authority/core/format';
import type { ObservationRecord, ReachReport } from '@variance-authority/report';
import { commentMarker } from './comment-marker.js';
import { docketOf } from './docket.js';
import { editCommentsOf, type EditComments } from './comment-edits.js';
import type { CliRunReport } from './run-report.js';

const IDENTITY: RenderIdentity = {
  renderer: 'playwright-chromium',
  engine: 'chromium@151',
  platform: 'linux/x64',
  deviceScaleFactor: 1,
  fonts: ['ui-sans-serif/400/normal/sha256-case-system-stack'],
};

function changed(subject: string, component: string, over: Partial<ObservationRecord> = {}): ObservationRecord {
  return {
    subject,
    verdict: 'changed',
    because: '86 pixel(s) differ across 1 region(s)',
    changedPixels: 86,
    regions: [{ x: 4, y: 4, width: 16, height: 16, pixels: 86, component, file: `src/${component}.tsx:12`, cause: true }],
    images: { change: `images/${component}.change.png` },
    ...over,
  };
}

/** A walk that leads to each component by the chain given, for subjects that render all of them. */
function walked(trails: readonly (readonly string[])[]): ReachReport {
  return {
    against: 'origin/main',
    changed: [...new Set(trails.map(([edit]) => edit!))],
    components: trails.map((trail) => ({ component: trail.at(-1)!, trail })),
    subjects: {},
    directory: '',
  };
}

function reportOf(observations: readonly ObservationRecord[], reach?: ReachReport): CliRunReport {
  return {
    runVersion: 1,
    at: '2027-01-01T00:38:09.543Z',
    identity: IDENTITY,
    retention: 'durable',
    observations,
    notObserved: [],
    ...(reach === undefined ? {} : { reach }),
  };
}

function editsOf(observations: readonly ObservationRecord[], reach?: ReachReport): EditComments {
  return editCommentsOf({ project: 'storybook-case', report: reportOf(observations, reach), imageRoot: 'https://host.test/raw/abc', diff: '' });
}

const TOKENS = ['src/tokens.css', 'src/Button.tsx', 'Button'];
const button = changed('story:button--primary', 'Button');

describe('the comments for the edited files', () => {
  it('names the component, its subjects and the chain from the edit, over the picture', () => {
    const { comments, marker } = editsOf([button, changed('story:button--ghost', 'Button')], walked([TOKENS]));

    expect(comments.map(({ path }) => path)).toEqual(['src/tokens.css']);
    const [{ body }] = comments as [EditComments['comments'][number]];
    expect(body.startsWith(`${marker}\n`)).toBe(true);
    expect(body).toContain('<img src="https://host.test/raw/abc/images/Button.change.png"');
    expect(body).toContain('`Button` changed in 2 subject(s)');
    expect(body).toContain('`src/tokens.css` → `src/Button.tsx` → `Button`');
  });

  it('counts the subjects the conversation names the component in', () => {
    const region = button.regions[0]!;
    // Nothing named a cause here, so the docket holds it under Button by area alone.
    const largest = changed('story:button--wide', 'Button', { regions: [{ ...region, cause: false }] });
    const report = reportOf([button, largest], walked([TOKENS]));
    const [cause] = docketOf(report).causes;
    const { comments } = editCommentsOf({ project: 'storybook-case', report, imageRoot: 'https://host.test/raw/abc', diff: '' });

    expect(cause).toMatchObject({ label: 'Button', subjects: [button.subject, largest.subject], namedIn: [button.subject] });
    expect(comments[0]!.body).toContain('`Button` changed in 1 subject:');
  });

  it('puts two components reached from one file in one comment, with one picture', () => {
    const { comments } = editsOf(
      [button, changed('story:card--plain', 'Card')],
      walked([TOKENS, ['src/tokens.css', 'src/Card.tsx', 'Card']]),
    );

    expect(comments).toHaveLength(1);
    expect(comments[0]!.body).toContain('`Button` changed');
    expect(comments[0]!.body).toContain('`Card` changed');
    expect(comments[0]!.body.match(/<img/g)).toHaveLength(1);
  });

  it('pictures a subject two edited files reach in the comment of each', () => {
    const region = button.regions[0]!;
    const both = changed('story:form--login', 'Button', {
      regions: [region, { ...region, x: 40, component: 'Card', file: 'src/Card.tsx:12' }],
    });
    const { comments } = editsOf([both], walked([['src/Button.tsx', 'Button'], ['src/Card.tsx', 'Card']]));

    expect(comments.map(({ path }) => path).sort()).toEqual(['src/Button.tsx', 'src/Card.tsx']);
    for (const { body } of comments) expect(body).toContain('images/Button.change.png');
  });

  it('writes every file, the largest first, and how many of them a pull request may hold', () => {
    const sizes = { One: 1, Two: 2, Three: 3, Four: 4 };
    const observations = Object.entries(sizes).flatMap(([name, many]) =>
      Array.from({ length: many }, (_, at) => changed(`story:${name}--${at}`, name)),
    );
    const edits = editsOf(observations, walked(Object.keys(sizes).map((name) => [`src/${name}.tsx`, name])));

    expect(edits.comments.map(({ path }) => path)).toEqual(['src/Four.tsx', 'src/Three.tsx', 'src/Two.tsx', 'src/One.tsx']);
    expect(edits.most).toBe(3);
    expect(edits.gone).toContain('conversation holds the whole list');
  });

  it('never calls the edit the cause, since another edit may reach the component too', () => {
    const { comments } = editsOf([button], walked([TOKENS]));

    expect(comments[0]!.body).toContain('This edit reaches');
    expect(comments[0]!.body).not.toMatch(/caus/i);
  });

  it.each([
    ['has no walk', undefined],
    ['holds a walk that refused', { against: 'origin/main', changed: ['a.svg'], components: [], whole: 'a.svg is not in the graph' }],
  ])('is empty when the report %s, and does not say an earlier change is gone', (_, reach) => {
    const edits = editsOf([button], reach);

    expect(edits.comments).toEqual([]);
    expect(edits.gone).toContain('did not check');
  });

  it('leaves out what the walk does not explain', () => {
    const region = button.regions[0]!;
    const unexplained: readonly ObservationRecord[] = [
      // Read twice with nothing changed between, and it disagreed with itself.
      changed('story:button--spinner', 'Button', {
        unstable: { components: [{ name: 'Button' }], bands: ['content'], because: 'two readings in a row differ' },
      }),
      // Its component was guessed from the largest region.
      changed('story:button--guessed', 'Button', { regions: [{ ...region, cause: false }] }),
      // Painted under another renderer.
      changed('story:button--moved', 'Button', {
        signals: { identity: 'recipe', moved: ['engine chromium@150 → chromium@151'] },
      }),
      // No chain leads to its component.
      changed('story:clock--noon', 'Clock'),
    ];

    const edits = editsOf(unexplained, walked([TOKENS]));

    expect(edits.comments).toEqual([]);
    // One of them is unstable, so a later run may not say that the change went away.
    expect(edits.gone).toContain('or was not compared');
  });

  describe('given the diff of the pull request', () => {
    const at = (path: string, ...lines: readonly string[]) => [`--- a/${path}`, `+++ b/${path}`, ...lines].join('\n');
    const placed = (diff: string) =>
      editCommentsOf({ project: 'p', report: reportOf([button], walked([TOKENS])), imageRoot: 'https://host.test/raw', diff }).comments[0]!;

    it.each([
      ['the lines it wrote', ['@@ -10,2 +10,3 @@', '-a', '+b', '+c', ' same'], { side: 'new', start: 10, end: 11 }],
      ['the lines it removed, when it wrote none', ['@@ -3,3 +3 @@', ' same', '-a', '-b'], { side: 'old', start: 4, end: 5 }],
    ])('puts the comment on %s, when the file has one changed block', (_, lines, on) => {
      expect(placed(at('src/tokens.css', ...lines)).on).toEqual(on);
    });

    it.each([
      ['below', 'src/a.css', 'apps/shop/src/a.css'],
      ['beside', '../theme/a.css', 'apps/theme/a.css'],
    ])('finds a file %s the run\'s directory under the name it has from the top of the repository', (_, walk, path) => {
      const report = reportOf([button], { ...walked([[walk, 'Button']]), directory: 'apps/shop' });
      const diff = at(path, '@@ -1 +1 @@', '-a', '+b');
      const { comments } = editCommentsOf({ project: 'p', report, imageRoot: 'https://host.test/raw', diff });

      expect(comments).toMatchObject([{ path, on: { side: 'new', start: 1, end: 1 } }]);
    });

    it('comments on no file when the run did not record where it stood in the repository', () => {
      const { directory: _, ...reach } = walked([TOKENS]);

      expect(editsOf([button], reach).comments).toEqual([]);
    });

    it.each([
      ['it has two changed blocks', at('src/tokens.css', '@@ -1,3 +1,2 @@', '-a', '+b', ' same', '-c')],
      ['the diff shows no lines of it', at('src/Card.tsx', '@@ -1 +1 @@', '-a', '+b')],
    ])('names no line of the file when %s', (_, diff) => {
      expect(placed(diff)).not.toHaveProperty('on');
    });
  });

  it('marks every body for its project, apart from the docket', () => {
    const { comments, gone, marker } = editsOf([button], walked([TOKENS]));

    expect(marker).toContain('project=storybook-case ');
    expect(gone.startsWith(`${marker}\n`)).toBe(true);
    expect(comments[0]!.body).not.toContain(commentMarker('storybook-case'));
  });

  it('leaves out a file with no picture to show, and does not say its change is gone', () => {
    const unpictured = changed('story:clock--noon', 'Clock', { images: {} });
    const walk = walked([TOKENS, ['src/Clock.tsx', 'Clock']]);

    expect(editsOf([button, unpictured], walk).comments.map(({ path }) => path)).toEqual(['src/tokens.css']);
    expect(editsOf([unpictured], walk).gone).toContain('had no picture');
    // Nothing was published, so no subject has one.
    expect(editCommentsOf({ project: 'p', report: reportOf([button], walk), diff: '' }).comments).toEqual([]);
  });
});
