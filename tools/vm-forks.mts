import { execFileSync } from 'node:child_process';
import { withTestSelection } from '@variance-authority/sense/vitest';
import picomatch from 'picomatch';
import type { slice } from '../vitest.config.mts';

const ROOT = import.meta.dirname.replace(/[/\\]tools$/, '');

/**
 * A slice on `vmForks`, recorded: a context per file in a reused process, so
 * Vitest keeps compiled code from one file to the next.
 *
 * Three kinds of file stay on `forks`. Playwright's test loader refuses a second
 * load in one process, Vitest refuses `registerHooks` in a context, and a jsdom
 * context has none of Node's web globals, such as `ReadableStream`.
 *
 * A measurement of CI time only.
 */
export function onVmForks(config: ReturnType<typeof slice>, selection: Parameters<typeof withTestSelection>[1]) {
  const { include, exclude, maxWorkers, minWorkers, setupFiles } = config.test;
  const ours = picomatch(include, { ignore: exclude, dot: true });
  const files = (...args: string[]) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).split('\n');
  const alone = [...new Set([
    ...files('grep', '-l', '-E', '@vitest-environment jsdom|registerHooks|@playwright/test|playwright/lib/'),
    ...files('ls-files', 'packages/playwright-test'),
  ])].filter((file) => file && ours(file));
  const project = (test: object) => withTestSelection({ ...config, test: { ...config.test, ...test } }, selection);
  return withTestSelection({
    test: {
      ...(maxWorkers === undefined ? {} : { maxWorkers, minWorkers }),
      projects: [
        project({ name: 'vm', pool: 'vmForks', exclude: [...exclude, ...alone], setupFiles: ['tools/vm-context-builtins.ts', ...setupFiles] }),
        project({ name: 'forks', include: alone }),
      ],
    },
  }, selection);
}
