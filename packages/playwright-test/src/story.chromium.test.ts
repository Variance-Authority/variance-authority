import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { moduleId } from '@variance-authority/sense/journal';
import { caseIndexOf } from '@variance-authority/sense/cases';
import { decodeExecutionIndex } from '@variance-authority/sense/execution';
import { openSetColumns } from '@variance-authority/sense/record';
import { afterAll, describe, expect, it } from 'vitest';
// A case's lines are read by sense's selection, which publishes no reader of
// them, so this reads them the way it does.
import { lineAt, linesOf } from '../../sense/src/test-selection/case-lines.js';
import storyFrames from '../../sense/src/instrument/story-frames.cjs';
import { BROWSER_AVAILABLE, removeRuns } from './runs.fixture.js';
import { at, fixture, runWith, stories, type Story } from './story.fixture.js';

// A real Playwright run over a page an instrumented build serves, recorded
// through `withTestSelection` with `VARIANCE_AUTHORITY_STORY=1`. What a retried
// case leaves of each attempt is `story-attempts.chromium.test.ts`.

if (!BROWSER_AVAILABLE) {
  console.warn('\npackages/playwright-test story: skipped.\n  no browser — npx playwright install chromium\n');
}

afterAll(removeRuns);

/** The stories one run with stories on wrote, by case name; one run serves every case below. */
let written: Promise<{ readonly directory: string; readonly byName: ReadonlyMap<string, Story> }> | undefined;
function storiesWritten() {
  written ??= (async () => {
    const directory = await runWith({ VARIANCE_AUTHORITY_STORY: '1' });
    const files = await readdir(resolve(directory, 'coverage.stories'));
    const decoded = await Promise.all(
      files.map(async (name) => stories.decodeStory(await readFile(resolve(directory, 'coverage.stories', name)))),
    );
    return { directory, byName: new Map(decoded.map((story) => [story.name, story])) };
  })();
  return written;
}

/** Each visit of `story` as the function of `src/shop.js` its region is in, a repeat folded. */
async function routeOf(directory: string, story: Story): Promise<string[]> {
  const index = decodeExecutionIndex((await caseIndexOf(resolve(directory, 'coverage.bin')))!);
  const blocks = index.modules.find((entry) => entry.file === at('src/shop.js'))!.blocks;
  const source = (await readFile(resolve(fixture, 'src/shop.js'), 'utf8')).split('\n');
  const placeOf = (block: (typeof blocks)[number]): string =>
    block.kind === 'module'
      ? 'top level'
      : source.slice(0, block.startLine).findLast((text) => text.startsWith('function '))!.split(/[ (]/)[1]!;
  const route = [...story.visits].map((visit) => placeOf(blocks[visit & 0x7fffffff]!));
  return route.filter((place, step) => place !== route[step - 1]);
}

/**
 * What `story` told, in order: each statement's line where it began, by the
 * name the spec's comment gives it, and what the page printed and its regions were
 * handed, where it happened. A line counts the notes said before it, as a
 * route reads it. What the browser reported of its frames is left out unless
 * `frames` asks for it: when a paint is reported is the browser's to say.
 */
async function toldIn(spec: string, story: Story, frames = false): Promise<string[]> {
  const text = (await readFile(resolve(fixture, 'tests', spec), 'utf8')).split('\n');
  // A statement is a line of code that ends in a comment, not a comment line.
  const named = new Map(
    text.flatMap((line, index) => {
      const statement = /^\s*[^/\s].*\/\/ (.+)$/.exec(line)?.[1];
      return statement === undefined ? [] : [[index + 1, statement] as const];
    }),
  );
  return [
    ...story.lines.map(([, number, said]) => [said, 0, `test line ${named.get(number) ?? number}`] as const),
    ...story.notes.map(([, note], index) => [index, 1, note] as const),
  ]
    .filter(([, kind, told]) => kind === 0 || frames || !storyFrames.fromFrames(told))
    .sort((a, b) => a[0] - b[0] || a[1] - b[1])
    .map(([, , told]) => told);
}

describe.runIf(BROWSER_AVAILABLE)('a Playwright case run in a page', () => {
  it('writes its story, in the order the page went, at the spec line each statement is on', async () => {
    const { directory, byName } = await storiesWritten();
    const story = byName.get('pays for what it chose')!;

    expect({ file: story.file, name: story.name, stopped: story.stopped }).toEqual({
      file: at('tests/shop.spec.ts'),
      name: 'pays for what it chose',
      stopped: false,
    });
    const shop = moduleId(at('src/shop.js'), await readFile(resolve(fixture, 'src/shop.js'), 'utf8'));
    expect(story.rows.map(([id]) => id)).toEqual([shop]);
    expect(await routeOf(directory, story)).toEqual(['top level', 'open', 'choose', 'pay']);
    expect(story.lines.every(([, , , hook]) => hook === undefined)).toBe(true);
    expect(await toldIn('shop.spec.ts', story)).toEqual([
      'test line opens',
      'holds open=ref1 function open, choose=ref2 function choose, pay=ref3 function pay',
      'test line looks',
      "gave open='open'",
      'test line chooses',
      "handed item='tea'",
      'console.log chose tea',
      "gave choose='tea'",
      // What the spec prints in Node is said where the spec was.
      'test line says',
      'console.log chose in the spec',
      'test line pays',
      'handed amount=20',
      "gave pay='card'",
      'test line checks',
    ]);
  }, 120_000);

  it('writes the story of a page in a context the spec made itself', async () => {
    const { directory, byName } = await storiesWritten();
    const story = byName.get('pays in a context it made');

    expect({ file: story?.file, stopped: story?.stopped }).toEqual({ file: at('tests/own-context.spec.ts'), stopped: false });
    expect(await routeOf(directory, story!)).toEqual(['top level', 'choose', 'pay']);
    expect(await toldIn('own-context.spec.ts', story!)).toEqual([
      'test line opens',
      'holds open=ref1 function open, choose=ref2 function choose, pay=ref3 function pay',
      'test line chooses',
      "handed item='tea'",
      'console.log chose tea',
      "gave choose='tea'",
      'test line pays',
      'handed amount=20',
      "gave pay='card'",
      'test line closes',
    ]);
  }, 120_000);

  it('keeps what a document ran under the statement that replaced it', async () => {
    const { directory, byName } = await storiesWritten();
    const story = byName.get('pays after the page it chose on was replaced')!;

    expect({ file: story.file, stopped: story.stopped }).toEqual({ file: at('tests/navigates.spec.ts'), stopped: false });
    // The second document runs the module from its top level again.
    expect(await routeOf(directory, story)).toEqual(['top level', 'choose', 'top level', 'pay']);
    // When the document's response ends is the browser's to say, so its request
    // is not read here: the case below reads requests on lines that wait for them.
    const requests = /^(sent |still out |GET \/)/;
    expect((await toldIn('navigates.spec.ts', story)).filter((told) => !requests.test(told))).toEqual([
      'test line opens',
      'holds open=ref1 function open, choose=ref2 function choose, pay=ref3 function pay',
      'test line leaves',
      "handed item='jam'",
      'console.log chose jam',
      "gave choose='jam'",
      'page navigated http://shop.test/checkout',
      'holds open=ref1 function open, choose=ref2 function choose, pay=ref3 function pay',
      'test line pays',
      'handed amount=20',
      "gave pay='card'",
    ]);
  }, 120_000);

  it('names a reload the page made itself on the statement it happened during', async () => {
    const { byName } = await storiesWritten();
    const story = byName.get('reads across a reload the page made itself')!;

    const requests = /^(sent |still out |GET \/)/;
    expect((await toldIn('reloads-itself.spec.ts', story)).filter((told) => !requests.test(told))).toEqual([
      'test line opens',
      'holds open=ref1 function open, choose=ref2 function choose, pay=ref3 function pay',
      'test line chooses',
      "handed item='tea'",
      'console.log chose tea',
      "gave choose='tea'",
      'test line restarts',
      'console.log server connection lost',
      'test line reads',
      'console.log reloading now',
      'page reloaded http://reloading.test/',
      'holds open=ref1 function open, choose=ref2 function choose, pay=ref3 function pay',
      'test line says',
      'console.log lost: Error: page.evaluate: Execution context was destroyed, most likely because of a navigation.',
      'test line pays',
      'handed amount=20',
      "gave pay='card'",
    ]);
  }, 120_000);

  it('notes what a statement changed on the page on its line, and nothing for one that read it or for a hook', async () => {
    const { byName } = await storiesWritten();
    const story = byName.get('changes the page it chose on')!;

    expect(story.stopped).toBe(false);
    expect(await toldIn('changes.spec.ts', story)).toEqual([
      'test line opens',
      'holds open=ref1 function open, choose=ref2 function choose, pay=ref3 function pay',
      'test line adds',
      'dom + p id="added" "Added"',
      'page +1 −0 nodes, 0 attributes, 0 text',
      // The line that read the page did nothing a story tells, so it is not told.
      'test line adds again',
    ]);
  }, 120_000);

  it('notes nothing for a cleanup declared in another file, and what the line before it changed', async () => {
    const { byName } = await storiesWritten();
    const story = byName.get('changes the page before a cleanup declared in another file')!;

    expect(story.stopped).toBe(false);
    expect(await toldIn('changes-imported.spec.ts', story)).toEqual([
      'test line opens',
      'holds open=ref1 function open, choose=ref2 function choose, pay=ref3 function pay',
      'test line adds',
      'dom + p id="added" "Added"',
      // The cleanup's own click is no line of the spec's.
      'page +1 −0 nodes, 0 attributes, 0 text',
    ]);
  }, 120_000);

  it('notes what a line sent, what came back on it and what was still out at its end, by method and path alone', async () => {
    const { byName } = await storiesWritten();
    const story = byName.get('saves an order while its price is still out')!;

    expect(story.stopped).toBe(false);
    const told = await toldIn('requests.spec.ts', story);
    expect(told).toEqual([
      'test line opens',
      'holds open=ref1 function open, choose=ref2 function choose, pay=ref3 function pay',
      'test line saves',
      'sent POST /api/order, GET /api/price, GET /api/stock',
      'still out POST /api/order, GET /api/price, GET /api/stock',
      'test line answers the order',
      'POST /api/order 201',
      'still out GET /api/price, GET /api/stock',
      // The line that checks moved no request, and ends with two still out.
      'test line checks',
      'still out GET /api/price, GET /api/stock',
      'test line loses the stock',
      'GET /api/stock failed',
      'still out GET /api/price',
      'test line answers the price',
      'GET /api/price 200',
    ]);
    // The price was asked for with a token in its query, which no note carries.
    expect(told.filter((note) => note.includes('token'))).toEqual([]);
  }, 120_000);

  it('names on the last line what was still out when the test ended', async () => {
    const { byName } = await storiesWritten();
    const story = byName.get('ends while its order is still out')!;

    expect((await toldIn('requests.spec.ts', story)).slice(-3)).toEqual(['test line answers the stock', 'GET /api/stock 200', 'still out POST /api/order']);
  }, 120_000);

  it('notes what the browser painted, held and moved after the step it followed', async () => {
    const { byName } = await storiesWritten();
    const story = byName.get('paints, holds a frame and moves its layout')!;

    expect(story.stopped).toBe(false);
    // Each line runs two statements, an act and a wait for the browser's report
    // of it, so it is cut twice; which cut a report lands after is the
    // browser's to say. A duration and a score are too: read as their shape.
    const lines = (told: string[]) => told.filter((note) => note.startsWith('test line '));
    const told = (await toldIn('frames.spec.ts', story, true))
      // A line's second cut is not told again.
      .filter((note, index, all) => !note.startsWith('test line ') || lines(all.slice(0, index)).at(-1) !== note)
      .map((note) => note.replace(/^held a frame \(\d+ ms\)$/, 'held a frame (N ms)').replace(/^layout moved 0\.\d\d$/, 'layout moved 0.NN'));
    expect(told.slice(0, -2)).toEqual([
      'test line opens',
      'holds open=ref1 function open, choose=ref2 function choose, pay=ref3 function pay',
      'first paint',
      'largest paint: h1.title',
      'test line holds',
      "handed item='cake'",
      'console.log chose cake',
      "gave choose='cake'",
      'held a frame (N ms)',
      'test line pushes',
      'dom + div',
    ]);
    // The cut after the click says the count, and the browser delivers the report before it or after.
    expect(told.slice(-2).sort()).toEqual(['layout moved 0.NN', 'page +1 −0 nodes, 0 attributes, 0 text']);
  }, 120_000);

  it('records what a replaced document entered at the statement that replaced it', async () => {
    const { directory } = await storiesWritten();
    const cases = (await caseIndexOf(resolve(directory, 'coverage.bin')))!;
    const index = decodeExecutionIndex(cases);
    const test = index.tests.findIndex((entry) => entry.id === `${at('tests/navigates.spec.ts')} > pays after the page it chose on was replaced`);
    const lines = linesOf(openSetColumns(cases)!.testLines, test);
    const module = index.modules.findIndex((entry) => entry.file === at('src/shop.js'));
    const source = (await readFile(resolve(fixture, 'src/shop.js'), 'utf8')).split('\n');
    const spec = (await readFile(resolve(fixture, 'tests/navigates.spec.ts'), 'utf8')).split('\n');
    const named = (statement: string) => spec.findIndex((text) => text.endsWith(`// ${statement}`)) + 1;
    const reached = (name: string) => {
      const line = source.findIndex((text) => text.startsWith(`function ${name}(`)) + 1;
      const blocks = index.modules[module]!.blocks;
      const block = blocks.findLastIndex((entry) => entry.startLine <= line && line <= entry.endLine);
      if (!blocks[block]!.crossings.some((crossing) => crossing.test === test)) return 'not crossed';
      return lines === undefined ? undefined : lineAt(lines, module, block);
    };

    expect({ choose: reached('choose'), pay: reached('pay') }).toEqual({ choose: { line: named('leaves'), ambient: false }, pay: { line: named('pays'), ambient: false } });
  }, 120_000);

  it('writes none when the run did not ask', async () => {
    const directory = await runWith({});
    expect(existsSync(resolve(directory, 'coverage.stories'))).toBe(false);
  }, 120_000);
});
