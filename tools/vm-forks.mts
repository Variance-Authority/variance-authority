import { execFileSync } from 'node:child_process';
import { withTestSelection } from '@variance-authority/sense/vitest';
import picomatch from 'picomatch';
import type { slice } from '../vitest.config.mts';

const ROOT = import.meta.dirname.replace(/[/\\]tools$/, '');

/** What a test file says when it cannot run in a context of its own, and why. */
const ALONE = [
  // A jsdom context has none of Node's web globals, such as `ReadableStream`.
  '@vitest-environment jsdom',
  // Vitest refuses it in a context.
  'registerHooks',
  // Playwright's test loader refuses a second load in one process.
  '@playwright/test', 'playwright/lib/',
  // Rolldown's native binding refuses an array or a pattern made in a context.
  "(from|import\\() ?'(vite|rolldown)(/[a-z]+)?'",
  // A context keeps a `require` cache of its own.
  'createRequire\\(import\\.meta\\.url\\)\\.cache',
];

/** Files whose assertions compare a value the process made with one made in the context, which `toEqual` calls unequal. */
const COMPARED = ['packages/cli/src/commands/shard-fold.tla.test.ts', 'packages/sense/src/story/format.test.ts'];

/**
 * A slice on `vmForks`, recorded: a context per file in a reused process, so
 * Vitest keeps compiled code from one file to the next.
 *
 * The files {@link ALONE} and {@link COMPARED} name stay on `forks`.
 *
 * A measurement of CI time only.
 */
export function onVmForks(config: ReturnType<typeof slice>, selection: Parameters<typeof withTestSelection>[1]) {
  const { include, exclude, maxWorkers, minWorkers, setupFiles } = config.test;
  const ours = picomatch(include, { ignore: exclude, dot: true });
  const files = (...args: string[]) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).split('\n');
  const alone = [...new Set([
    ...files('grep', '-l', '-E', ALONE.join('|')),
    ...files('ls-files', 'packages/playwright-test'),
    ...COMPARED,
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
