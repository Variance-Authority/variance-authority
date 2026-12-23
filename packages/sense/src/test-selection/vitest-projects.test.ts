import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filtersProjects, vitestProjects } from './vitest-projects.js';

const names = (test: object) => vitestProjects({ root: '/repo', test }, '/').map(({ name }) => name);

describe('the projects a Vitest configuration runs as', () => {
  it.each([
    ['its name', { name: 'mobile' }, ['mobile']],
    ['the label of a coloured name', { name: { label: 'mobile', color: 'red' } }, ['mobile']],
    ['an empty name where it has none', {}, ['']],
    ['each browser of its own, and never the project itself', { name: 'ui', browser: { enabled: true, instances: [{ name: 'ui (chromium)' }, { name: 'ui (firefox)' }] } }, ['ui (chromium)', 'ui (firefox)']],
    ['nothing where it only lists projects', { projects: ['packages/*'] }, []],
  ])('are named by %s', (_, test, expected) => {
    expect(names(test)).toEqual(expected);
  });

  it('take what they include, a source only where it holds tests, and nothing they exclude', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-vitest-projects-'));
    await mkdir(resolve(root, 'src'));
    await Promise.all([writeFile(resolve(root, 'src/a.ts'), 'if (import.meta.vitest) {}\n'), writeFile(resolve(root, 'src/none.ts'), '')]);
    const [project] = vitestProjects({ root, test: { name: 'mobile', include: ['test/*.ts'], includeSource: ['src/*.ts'], exclude: ['**/slow.ts'] } }, '/');
    expect(['test/a.ts', 'src/a.ts', 'src/none.ts', 'test/slow.ts', 'other/a.ts'].map((file) => project?.takes(resolve(root, file)))).toEqual([true, true, false, false, false]);
  });

  it.each(['../../test/*.ts', './../../test/*.ts', '/repo/test/*.ts'])('take a file above their root that %s reaches', (include) => {
    const [project] = vitestProjects({ root: '/repo/pk/a', test: { name: 'a', include: [include, '**/*.case.ts'] } }, '/');
    expect(['/repo/test/a.ts', '/repo/pk/a/b.case.ts', '/repo/pk/b/b.case.ts', '/repo/pk/test/a.ts'].map((file) => project?.takes(file))).toEqual([true, true, false, false]);
  });
});

describe('a run told which projects to take', () => {
  it.each([
    ['by --project', { config: { project: ['mobile'] } }, true],
    ["by watch mode's w in Vitest 5", { config: { project: [], cliOptions: { project: 'mobile' } } }, true],
    ["by watch mode's w in Vitest 4", { config: { project: [] }, configOverride: { project: ['mobile'] } }, true],
    ['by nothing', { config: { project: [], cliOptions: {} }, configOverride: {} }, false],
  ])('is told %s', (_, run, expected) => {
    expect(filtersProjects(run)).toBe(expected);
  });
});
