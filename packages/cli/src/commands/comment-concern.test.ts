import { describe, expect, it } from 'vitest';
import type { RenderIdentity } from '@variance-authority/core/format';
import type { ObservationRecord, ReachReport } from '@variance-authority/report';
import { renderComment } from './comment.js';
import type { CliRunReport } from './run-report.js';

const IDENTITY: RenderIdentity = {
  renderer: 'playwright-chromium',
  engine: 'chromium@151',
  platform: 'linux/x64',
  deviceScaleFactor: 1,
  fonts: ['ui-sans-serif/400/normal/sha256-case-system-stack'],
};

const HEADING = '### No import path from the edited files';

function changed(subject: string, component: string): ObservationRecord {
  return {
    subject,
    verdict: 'changed',
    because: '86 pixel(s) differ across 1 region(s)',
    changedPixels: 86,
    regions: [{ x: 4, y: 4, width: 16, height: 16, pixels: 86, component, file: `src/${component}.tsx:12`, cause: true }],
    images: { change: `${component}.change.png` },
  };
}

const button = changed('story:button--primary', 'Button');
const clock = changed('story:clock--noon', 'Clock');
/** With `button`, as many causes as the comment pictures in the open, so a change after them is pictured only by its concern. */
const opened = [button, changed('story:input--empty', 'Input'), changed('story:link--plain', 'Link')];

/** A diff of `tokens.css` that reaches `Button` and nothing `Clock` is made of. */
const walked: ReachReport = {
  against: 'origin/main',
  changed: ['src/tokens.css'],
  components: [{ component: 'Button', trail: ['src/tokens.css', 'src/Button.tsx', 'Button'] }],
  subjects: {
    'story:button--primary': {
      reached: true,
      through: ['Button'],
      trail: ['src/tokens.css', 'src/Button.tsx', 'Button'],
      because: 'this diff reaches Button, which its baseline records among 1 component',
    },
    'story:clock--noon': {
      reached: false,
      through: [],
      because: 'its baseline records 1 component and this diff reaches none of them',
    },
  },
};

function bodyOf(observations: readonly ObservationRecord[], reach?: ReachReport, imageRoot?: string): string {
  const report: CliRunReport = {
    runVersion: 1,
    at: '2027-01-01T00:38:09.543Z',
    identity: IDENTITY,
    retention: 'durable',
    observations,
    notObserved: [],
    ...(reach === undefined ? {} : { reach }),
  };
  return renderComment({ project: 'storybook-case', report, ...(imageRoot === undefined ? {} : { imageRoot }) });
}

/** The concern's own block, up to the next heading or the fold. */
function concernOf(body: string): string {
  const at = body.indexOf(HEADING);
  return at < 0 ? '' : body.slice(at + HEADING.length).split(/\n\n(?:###|<details>)/)[0]!;
}

describe('a change the pull request does not reach', () => {
  it('names the ref the edited files were read against, which need not be the base of the pull request', () => {
    const body = bodyOf([button, clock], { ...walked, against: 'v1.2.0' });

    expect(concernOf(body)).toContain('since `v1.2.0`');
    expect(body).not.toContain('this pull request');
  });

  it('is raised as a concern with its picture, and the reached change beside it is not', () => {
    const concern = concernOf(bodyOf([...opened, clock], walked, 'https://img.test/run'));

    expect(concern).toContain('`story:clock--noon`');
    expect(concern).toContain('https://img.test/run/Clock.change.png');
    expect(concern).not.toContain('story:button--primary');
  });

  it('stands above the fold, where the decision to accept is made', () => {
    const body = bodyOf([button, clock], walked);

    expect(body).toContain(HEADING);
    expect(body.indexOf(HEADING)).toBeLessThan(body.indexOf('<details>'));
  });

  it.each([['first', [clock]], ['second', [button, clock]]])('is named without its picture when its cause is the %s in the open', (_, observations) => {
    const body = bodyOf(observations, walked, 'https://img.test/run');

    expect(concernOf(body)).toContain('`story:clock--noon`');
    expect(concernOf(body)).not.toContain('<img ');
    expect(body.match(/Clock\.change\.png/g)).toHaveLength(1);
  });

  it('is pictured once, though the docket also lists its cause', () => {
    const body = bodyOf([...opened, clock], walked, 'https://img.test/run');

    expect(body).toContain('**`Clock`**');
    expect(body.match(/Clock\.change\.png/g)).toHaveLength(1);
  });

  it('puts each picture under the name of its subject, and gives no slot to one without', () => {
    const many = Array.from({ length: 5 }, (_, index) => changed(`story:clock--${index}`, `Clock${index}`));
    const { images: _, ...bare } = many[1]!;
    const subjects = Object.fromEntries(many.map(({ subject }) => [subject, walked.subjects!['story:clock--noon']!]));
    const body = bodyOf([...opened, many[0]!, bare, ...many.slice(2)], { ...walked, subjects }, 'https://img.test/run');

    expect(concernOf(body).match(/story:clock--\d(?=`)|Clock\d\.change/g)).toEqual([
      'story:clock--0', 'Clock0.change',
      'story:clock--1',
      'story:clock--2', 'Clock2.change',
      'story:clock--3', 'Clock3.change',
      'story:clock--4',
    ]);
  });

  it('shows a few pictures, names the rest, and counts what it does not name', () => {
    const many = Array.from({ length: 25 }, (_, index) => changed(`story:clock--${index}`, 'Clock'));
    const subjects = Object.fromEntries(many.map(({ subject }) => [subject, walked.subjects!['story:clock--noon']!]));
    const concern = concernOf(bodyOf([button, ...many], { ...walked, subjects }, 'https://img.test/run'));

    expect(concern.match(/<img /g)).toHaveLength(3);
    expect(concern).toContain('`story:clock--19`');
    expect(concern).not.toContain('`story:clock--20`');
    expect(concern).toContain('5 more in the run report');
  });

  it('is not raised for a subject whose baseline recorded no components, which the walk cannot answer for', () => {
    const { 'story:button--primary': known } = walked.subjects!;

    expect(bodyOf([button, clock], { ...walked, subjects: { 'story:button--primary': known! } })).not.toContain(HEADING);
  });

  it('is not raised for a subject that disagreed with itself', () => {
    const unsettled: ObservationRecord = {
      ...clock,
      unstable: { components: [{ name: 'Clock' }], bands: ['content'], because: 'two readings in a row differ' },
    };
    const body = bodyOf([button, unsettled], walked);

    expect(body).toContain('### Unstable');
    expect(body).not.toContain(HEADING);
  });

  it('is not raised for a subject painted under another renderer, which that line explains', () => {
    const upgraded: ObservationRecord = {
      ...clock,
      signals: { identity: 'recipe', moved: ['engine chromium@150 → chromium@151'] },
    };
    const body = bodyOf([button, upgraded], walked);

    expect(body).toContain('### Painted under another identity');
    expect(body).not.toContain(HEADING);
  });
});

describe('a diff whose reach is not known', () => {
  const refused: ReachReport = {
    against: 'origin/main',
    changed: ['src/icon.svg'],
    components: [],
    whole: 'src/icon.svg is under the scanned roots and not in the file graph',
  };

  it('says the changes were not checked, and why, and raises nothing', () => {
    const body = bodyOf([clock], refused);

    expect(body).toContain('not checked');
    expect(body).toContain(refused.whole);
    expect(body).toContain('since `origin/main`');
    expect(body).not.toContain(HEADING);
  });

  it('says nothing when the one change is explained without it', () => {
    const upgraded: ObservationRecord = { ...clock, signals: { identity: 'recipe', moved: ['engine a → b'] } };

    expect(bodyOf([upgraded], refused)).not.toContain('not checked');
  });

  it('reads as it did when the run never walked the diff', () => {
    const body = bodyOf([clock]);

    expect(body).not.toContain(HEADING);
    expect(body).not.toContain('not checked');
  });
});
