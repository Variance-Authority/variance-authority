import { describe, expect, it } from 'vitest';
import { vitestProjects } from './vitest-projects.js';

const names = (test: object, named = true) => vitestProjects({ root: '/repo', test }, '/', named).map(({ name }) => name);

describe('the projects a Vitest configuration runs as', () => {
  it.each([
    ['its name', { name: 'mobile' }, ['mobile']],
    ['the label of a coloured name', { name: { label: 'mobile', color: 'red' } }, ['mobile']],
    ['an empty name once Vitest left it without one', {}, ['']],
    ['each browser of its own, and never the project itself', { name: 'ui', browser: { enabled: true, instances: [{ name: 'ui (chromium)' }, { name: 'ui (firefox)' }] } }, ['ui (chromium)', 'ui (firefox)']],
    ['nothing where it only lists projects', { projects: ['packages/*'] }, []],
  ])('are named by %s', (_, test, expected) => {
    expect(names(test)).toEqual(expected);
  });

  it('are none before Vitest names one whose configuration does not', () => {
    expect(names({}, false)).toEqual([]);
  });

  it('take what they include, in source or not, and nothing they exclude', () => {
    const [project] = vitestProjects({ root: '/repo', test: { name: 'mobile', include: ['test/*.ts'], includeSource: ['src/*.ts'], exclude: ['**/slow.ts'] } }, '/', true);
    expect(['test/a.ts', 'src/a.ts', 'test/slow.ts', 'other/a.ts'].map((file) => project?.takes(`/repo/${file}`))).toEqual([true, true, false, false]);
  });

  it.each(['../../test/*.ts', './../../test/*.ts', '/repo/test/*.ts'])('take a file above their root that %s reaches', (include) => {
    const [project] = vitestProjects({ root: '/repo/pk/a', test: { name: 'a', include: [include, '**/*.case.ts'] } }, '/', true);
    expect(['/repo/test/a.ts', '/repo/pk/a/b.case.ts', '/repo/pk/b/b.case.ts', '/repo/pk/test/a.ts'].map((file) => project?.takes(file))).toEqual([true, true, false, false]);
  });
});
