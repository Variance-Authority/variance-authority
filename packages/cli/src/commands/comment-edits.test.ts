import { describe, expect, it } from 'vitest';
import type { RenderIdentity } from '@variance-authority/core/format';
import type { ObservationRecord, ReachReport } from '@variance-authority/report';
import { commentMarker } from './comment-marker.js';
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
  };
}

function editsOf(observations: readonly ObservationRecord[], reach?: ReachReport, imageRoot = 'https://host.test/raw/abc'): EditComments {
  const report: CliRunReport = {
    runVersion: 1,
    at: '2027-01-01T00:38:09.543Z',
    identity: IDENTITY,
    retention: 'durable',
    observations,
    notObserved: [],
    ...(reach === undefined ? {} : { reach }),
  };
  return editCommentsOf({ project: 'storybook-case', report, imageRoot });
}

const TOKENS = ['src/tokens.css', 'src/Button.tsx', 'Button'];
const button = changed('story:button--primary', 'Button');

describe('the comments for the edited files', () => {
  it('names the component, its subjects and the chain from the edit, over the picture', () => {
    const { comments } = editsOf([button, changed('story:button--ghost', 'Button')], walked([TOKENS]));

    expect(comments.map(({ path }) => path)).toEqual(['src/tokens.css']);
    const [{ body, marker }] = comments as [EditComments['comments'][number]];
    expect(body.startsWith(`${marker}\n`)).toBe(true);
    expect(body).toContain('<img src="https://host.test/raw/abc/images/Button.change.png"');
    expect(body).toContain('`Button` changed in 2 subject(s)');
    expect(body).toContain('`src/tokens.css` → `src/Button.tsx` → `Button`');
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

  it('writes the three largest files and leaves a fourth to the conversation', () => {
    const sizes = { One: 1, Two: 2, Three: 3, Four: 4 };
    const observations = Object.entries(sizes).flatMap(([name, many]) =>
      Array.from({ length: many }, (_, at) => changed(`story:${name}--${at}`, name)),
    );
    const edits = editsOf(observations, walked(Object.keys(sizes).map((name) => [`src/${name}.tsx`, name])));

    expect(edits.comments.map(({ path }) => path)).toEqual(['src/Four.tsx', 'src/Three.tsx', 'src/Two.tsx']);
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
    expect(edits.gone).toContain('No longer seen');
  });

  it('marks each comment for its project and file, apart from the docket', () => {
    const { comments, family } = editsOf([button], walked([TOKENS]));

    expect(comments[0]!.marker).toBe(`${family}src%2Ftokens%2Ecss -->`);
    expect(family).toContain('project=storybook-case ');
    expect(comments[0]!.body).not.toContain(commentMarker('storybook-case'));
  });

  it('carries no picture when the images were published nowhere', () => {
    const { comments } = editCommentsOf({
      project: 'p',
      report: { runVersion: 1, at: '', identity: IDENTITY, retention: 'durable', observations: [button], notObserved: [], reach: walked([TOKENS]) },
    });

    expect(comments[0]!.body).not.toContain('<img');
  });
});
