import { describe, expect, it } from 'vitest';
import { CHANGED, reportHtml, reportOf, seen } from './report-html-fixture.js';

const MIXED = {
  ...CHANGED,
  subject: 'story:mixed',
  regions: [CHANGED.regions[0]!, { ...CHANGED.regions[0]!, fingerprint: 'v1:00000000000000000000000000000000' }],
};

function printed(observations: readonly (typeof CHANGED)[], held: readonly string[], subjects = ['story:toggle', 'story:mixed', 'story:list']): string {
  return seen(
    reportHtml(
      reportOf({
        stabilization: ['freeze-clock', 'pin-animations'],
        observations,
        composition: {
          subjects,
          components: [],
          echoes: [],
          divergences: [],
          movements: [
            {
              subject: 'story:toggle',
              component: 'Toggle',
              bands: [],
              cause: 'unexplained',
              because: 'no file, token or ancestor explains it',
              alsoIn: [],
              held,
            },
          ],
        },
      }),
    ),
  );
}

describe('the labels somebody reads when they open the page for the first time', () => {
  const page = printed([CHANGED, MIXED], ['story:list', 'story:grid']);

  it.each([
    ['how many subjects one accept settles', '1 of 2 subjects can be accepted with this change'],
    ['what the list of changes is ordered by', 'each different change once, the one that accepts the most subjects first'],
    ['how the page was steadied before the picture', 'steps taken to steady the page 2'],
    ['what the three pictures in a row are', 'before · diff · after'],
    ['where the composition looks for a component', '3 subjects searched for each component in this run'],
    ['where the same component did not move', 'did not move in 2 other subjects'],
  ])('say %s', (_, words) => {
    expect(page).toContain(words);
  });

  it.each(['held still', 'trio', 'joined at one commit', ' held '])('no longer say "%s"', (words) => {
    expect(page).not.toContain(words);
  });

  it('count one subject as one', () => {
    const one = printed([CHANGED], ['story:list'], ['story:toggle']);

    expect(one).toContain('1 of 1 subject can be accepted with this change');
    expect(one).toContain('did not move in 1 other subject ');
    expect(one).toContain('1 subject searched for each component in this run');
  });
});
