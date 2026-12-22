import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { caseIndexOf } from '@variance-authority/sense/cases';
import { decodeExecutionIndex } from '@variance-authority/sense/execution';
import { afterAll, describe, expect, it } from 'vitest';
import { BROWSER_AVAILABLE, removeRuns } from './runs.fixture.js';
import { at, runWith, stories } from './story.fixture.js';

// A real Playwright run over an application that opens windows of its own,
// recorded through `withTestSelection`. A run with one failing case rejects.

if (!BROWSER_AVAILABLE) {
  console.warn('\npackages/playwright-test windows: skipped.\n  no browser — npx playwright install chromium\n');
}

afterAll(removeRuns);

describe.runIf(BROWSER_AVAILABLE)('a Playwright case whose page opens a window', () => {
  it('passes with what the window ran in its record, and is whole unless the window lost a document', async () => {
    const directory = await runWith({ VARIANCE_AUTHORITY_STORY: '1', FIXTURE_WINDOWS: '1' });
    const told = resolve(directory, 'coverage.stories');
    const cases = await Promise.all((await readdir(told)).map(async (name) => stories.decodeStory(await readFile(resolve(told, name)))));
    const index = decodeExecutionIndex((await caseIndexOf(resolve(directory, 'coverage.bin')))!);
    const { blocks } = index.modules.find(({ file }) => file === at('src/shop.js'))!;
    /** The functions of `src/shop.js` the record holds for the case. */
    const ran = (name: string) => {
      const test = index.tests.findIndex((entry) => entry.name === name);
      return ['choose', 'pay'].filter((each) => blocks.some((block) => block.name === each && block.crossings.some((crossing) => crossing.test === test)));
    };

    expect(Object.fromEntries(cases.map(({ name, lost }) => [name, { ran: ran(name), lost }]))).toEqual({
      'pays in a window a link opened': { ran: ['pay'], lost: false },
      'pays in a window a script opened': { ran: ['pay'], lost: false },
      'pays in a window whose address redirects': { ran: ['pay'], lost: false },
      'pays in a window whose document the next one took over from': { ran: ['choose', 'pay'], lost: false },
      'pays in a window whose document another origin replaced': { ran: ['choose', 'pay'], lost: true },
    });
  }, 120_000);
});
