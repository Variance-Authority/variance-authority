import { describe, expect, it } from 'vitest';
import type { Place, Route } from '@variance-authority/sense/story';
import { formatStory } from './story.js';

const LIMIT = 5000;

const step = (file: string, name: string, line: number) => ({
  token: { place: { file, name, kind: 'function' as Place['kind'], at: `${file}#${name}/entry`, startLine: line, endLine: line }, entered: 1, arms: [] },
});

const route = (steps: Route['route'], said: readonly string[] = []): Route => ({
  file: 'src/cart.test.ts',
  name: 'cart > removes the last item',
  before: [],
  route: steps,
  files: [...new Set(steps.flatMap((each) => ('token' in each && each.token !== undefined && 'place' in each.token ? [each.token.place.file] : [])))],
  unresolved: [],
  untaken: [],
  untaped: 0,
  interleaved: 0,
  ...(said.length === 0 ? {} : { opening: { before: said, route: said } }),
});

/** As long a line as a story keeps. */
const line = (at: number) => `${at} `.padEnd(240, 'x');

const inOneFile = (count: number) => Array.from({ length: count }, (_, at) => step('src/a.ts', `part${at}`, at + 1));

describe('the length of a story', () => {
  it('counts the header and the key, so fewer lines said before the first step are listed and the route stays', () => {
    const steps = inOneFile(100);
    const quiet = formatStory({ route: route(steps) }, 'text');
    expect(quiet).toContain('  key  step   one function');
    expect(quiet.length).toBeLessThan(LIMIT);

    const said = formatStory({ route: route(steps, Array.from({ length: 5 }, (_, at) => line(at))) }, 'text');

    expect(said.length).toBeLessThan(LIMIT);
    expect(said).toContain('    » and 2 more lines\n');
    expect(said.includes('  100  part99  ')).toBe(true);
  });

  it('counts the key, so a route that fits only without it is drawn coarser', () => {
    const texts = Array.from({ length: 14 }, (_, at) => formatStory({ route: route(inOneFile(100 + at * 10)) }, 'text'));

    expect(Math.max(...texts.map((text) => text.length))).toBeLessThan(LIMIT);
    expect(texts[0]!.includes('  drawn by ')).toBe(false);
    expect(texts.at(-1)!.includes('  drawn by ')).toBe(true);
  });

  it('says how long the whole answer would be one level down', () => {
    const twice = route([...inOneFile(100), ...inOneFile(100)]);
    const size = /by every step it would be (\d+) characters/u.exec(formatStory({ route: twice }, 'text'));
    expect(Number(size?.[1])).toBe(formatStory({ route: twice, zoom: { whole: true } }, 'text').length);
  });

  it('draws the steps asked for with --around, whatever was said before the first step', () => {
    const handed = Array.from({ length: 5 }, (_, at) => `handed ${line(at)}`.slice(0, 240));
    const loud = route(inOneFile(1000), [...Array.from({ length: 5 }, (_, at) => line(at)), ...handed]);
    const text = formatStory({ route: loud, zoom: { around: 500 } }, 'text');

    expect(text.length).toBeLessThan(LIMIT);
    for (const at of [497, 500, 503]) expect(text).toMatch(new RegExp(`^ +${at} +part${at - 1} `, 'mu'));
    expect(text).toMatch(/ {4}» and \d+ more lines\n/u);
  });

  it('cuts the files when no level fits, and counts those it left out', () => {
    const steps = Array.from({ length: 400 }, (_, at) => step(`src/feature/part${at}.ts`, 'run', 1));
    const text = formatStory({ route: route(steps) }, 'text');

    expect(text.length).toBeLessThan(LIMIT);
    const shown = text.split('\n').filter((row) => row.startsWith('  src/feature/')).length;
    expect(shown).toBeGreaterThan(100);
    expect(text).toContain(`\n  … and ${400 - shown} more files\n`);
  });

  it('cuts the packages when no level fits, and counts those it left out', () => {
    const steps = Array.from({ length: 200 }, (_, at) => step(`packages/part${at}/index.ts`, 'run', 1));
    const packages = Object.fromEntries(steps.map(({ token }, at) => [token.place.file, `@acme/part${at}`]));
    const text = formatStory({ route: route(steps), packages }, 'text');

    expect(text.length).toBeLessThan(LIMIT);
    const shown = text.split('\n').filter((row) => row.startsWith('  @acme/')).length;
    expect(shown).toBeGreaterThan(50);
    expect(text).toContain(`\n  … and ${200 - shown} more packages\n`);
  });

  it('keeps the only file when the name of the test is as long as the limit, and counts none left out', () => {
    const name = 'n'.repeat(LIMIT);
    const text = formatStory({ route: { ...route(inOneFile(3)), name } }, 'text');

    expect(text).toContain(name);
    expect(text).toMatch(/^ {2}src\/a\.ts +steps 1-3$/mu);
    expect(text).not.toContain('… and');
  });

  it('says the test ran no instrumented code when its route has no step', () => {
    expect(formatStory({ route: route([]) }, 'text')).toContain('\n\n  the test ran no instrumented code\n');
  });

  it('prints every step with --whole, at any length, with the lines said before the first one', () => {
    const said = Array.from({ length: 5 }, (_, at) => line(at));
    const text = formatStory({ route: route(inOneFile(400), said), zoom: { whole: true } }, 'text');

    expect(text.length).toBeGreaterThan(LIMIT);
    expect(text).toContain('part399');
    expect(text).not.toContain('more');
    expect(text).toContain(`» ${line(4)}\n`);
  });
});
