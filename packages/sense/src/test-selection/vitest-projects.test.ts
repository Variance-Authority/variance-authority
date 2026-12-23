import { mkdir, mkdtemp, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filtersProjects, resolvedProjects, vitestProjects, writtenProjects } from './vitest-projects.js';

const names = (test: object) => vitestProjects({ root: '/repo', test }, '/').map(({ name }) => name);

describe('the projects a Vitest configuration runs as', () => {
  it.each([
    ['its name', { name: 'mobile' }, ['mobile']],
    ['the label of a coloured name', { name: { label: 'mobile', color: 'red' } }, ['mobile']],
    ['an empty name where it has none', {}, ['']],
    ['each browser of its own, and never the project itself', { name: 'ui', browser: { enabled: true, instances: [{ name: 'ui (chromium)' }, { name: 'ui (firefox)' }] } }, ['ui (chromium)', 'ui (firefox)']],
    ['the project and the browser, where a browser has no name', { name: 'ui', browser: { enabled: true, instances: [{ browser: 'chromium' }, { browser: 'firefox', name: 'fox' }] } }, ['ui (chromium)', 'fox']],
    ['the browser alone, where the project has no name either', { browser: { enabled: true, instances: [{ browser: 'chromium' }] } }, ['chromium']],
    ['nothing where it only lists projects', { projects: ['packages/*'] }, []],
    ['nothing where it lists projects and a browser they may take over', { projects: ['packages/*'], browser: { enabled: true, instances: [{ browser: 'chromium' }] } }, []],
  ])('are named by %s', (_, test, expected) => {
    expect(names(test)).toEqual(expected);
  });

  it('are none yet where Vitest may still name the project after its directory', () => {
    const written = (test: object) => writtenProjects({ root: '/repo', test }, '/').map(({ name }) => name);
    const instances = [{ browser: 'chromium' }, { browser: 'firefox', name: 'fox' }];
    expect([written({}), written({ browser: { enabled: true, instances } }), written({ name: 'ui', browser: { enabled: true, instances } })]).toEqual([[], ['fox'], ['ui (chromium)', 'fox']]);
  });

  it('keep a browser --browser took out of the configuration since', () => {
    const config = { root: '/repo', test: { browser: { enabled: true, instances: [{ browser: 'chromium' }, { browser: 'webkit' }] } } };
    const projects = resolvedProjects(config, '/');
    config.test.browser.instances = [{ browser: 'chromium' }];
    expect(projects().map(({ name }) => name)).toEqual(['chromium', 'webkit']);
  });

  it('take what they include, a source only where it holds tests, and nothing they exclude', async () => {
    const root = await mkdtemp(resolve(tmpdir(), 'variance-vitest-projects-'));
    await mkdir(resolve(root, 'src'));
    await Promise.all([writeFile(resolve(root, 'src/a.ts'), 'if (import.meta.vitest) {}\n'), writeFile(resolve(root, 'src/none.ts'), '')]);
    const [project] = vitestProjects({ root, test: { name: 'mobile', include: ['test/*.ts'], includeSource: ['src/*.ts'], exclude: ['**/slow.ts'] } }, '/');
    expect(['test/a.ts', 'src/a.ts', 'src/none.ts', 'test/slow.ts', 'other/a.ts'].map((file) => project?.takes(resolve(root, file)))).toEqual([true, true, false, false, false]);
  });

  it('take no file where they only check types', () => {
    const takes = (only: boolean) => vitestProjects({ root: '/repo', test: { name: 'types', include: ['test/*.ts'], typecheck: { enabled: true, only } } }, '/').map((project) => project.takes('/repo/test/a.ts'));
    expect([takes(true), takes(false)]).toEqual([[false], [true]]);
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
    ['by --browser in Vitest 5', { config: { project: [], cliOptions: { browser: { name: 'chromium' } } } }, true],
    ['by --browser in Vitest 4', { config: { project: [] }, _cliOptions: { browser: { name: 'chromium' } } }, true],
    ['by nothing, whatever else it says of the browser', { config: { project: [], cliOptions: { browser: { headless: true } } } }, false],
    ['by nothing', { config: { project: [], cliOptions: {} }, configOverride: {} }, false],
  ])('is told %s', (_, run, expected) => {
    expect(filtersProjects(run)).toBe(expected);
  });
});
