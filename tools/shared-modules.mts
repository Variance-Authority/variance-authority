import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { relative } from 'node:path';
import { withTestSelection } from '@variance-authority/sense/vitest';
import { isolator } from '@variance-authority/isolator/vite';
import picomatch from 'picomatch';
import type { slice } from '../vitest.config.mts';

const ROOT = import.meta.dirname.replace(/[/\\]tools$/, '');

/**
 * A slice with `isolate: false` and the isolator, recorded, in the two projects
 * the isolator README names. A file that mocks, renders into a DOM or loads
 * Playwright's test loader keeps a worker of its own, for the reasons
 * `shared-modules.config.mts` gives.
 *
 * A measurement of CI time only: a record made on shared modules credits a
 * module to the first file that loaded it, so nothing may select from it.
 */
export function onSharedModules(config: ReturnType<typeof slice>, selection: Parameters<typeof withTestSelection>[1]) {
  const { include, exclude, maxWorkers, minWorkers } = config.test;
  const ours = picomatch(include, { ignore: exclude, dot: true });
  const alone = execFileSync(
    'git',
    ['grep', '-l', '-E', "@vitest-environment jsdom|vi\\.(doM|m)ock\\(|playwright/lib/common'"],
    { cwd: ROOT, encoding: 'utf8' },
  ).split('\n').filter((file) => file && ours(file));
  const project = (test: object) => withTestSelection({ ...config, test: { ...config.test, ...test } }, selection);
  const shared = {
    ...config,
    // Sense's generated runner loads before it installs the probes' root, and rewritten it would
    // import the isolator's runtime, which is probed. A module a test writes to the
    // temporary directory cannot resolve that runtime.
    plugins: [...(config.plugins ?? []), isolator({ exclude: ['tools/**', '.variance-authority/**', `${relative(ROOT, tmpdir())}/**`] })],
    test: {
      ...config.test,
      name: 'shared',
      isolate: false,
      exclude: [...exclude, ...alone],
      setupFiles: ['tools/modules-per-file.ts', ...config.test.setupFiles],
      // In order: the recording's setup installs the probes' root, and the isolator's modules are probed.
      sequence: { setupFiles: 'list' as const },
    },
  };
  return withTestSelection({
    test: {
      ...(maxWorkers === undefined ? {} : { maxWorkers, minWorkers }),
      projects: [withTestSelection(shared, selection), project({ name: 'isolated', include: alone })],
    },
  }, selection);
}
