import { isAbsolute, relative, resolve, sep } from 'node:path';
import picomatch from 'picomatch';

/** The default test glob of Vitest and of Rstest, the same in every major these seams support. */
const TEST_INCLUDE = ['**/*.{test,spec}.?(c|m)[jt]s?(x)'];

/**
 * Which files a runner's configuration runs as tests: its `include` globs,
 * under `dir` resolved against the configuration's root, as the runner's own
 * search reads them, never one under `node_modules`. A file above that
 * directory is one only for a glob that climbs to it (`../../test/*.ts`) or an
 * absolute one.
 */
export function testFilesAt(
  configRoot: string,
  dir: string | undefined,
  include: readonly string[] = TEST_INCLUDE,
): (file: string) => boolean {
  const under = resolve(configRoot, dir ?? '.');
  const matching = (globs: readonly string[]) => (globs.length > 0 ? picomatch([...globs], { dot: true }) : () => false);
  const relatives = include.filter((glob) => !isAbsolute(glob));
  const inside = matching(relatives);
  const above = matching(relatives.filter((glob) => /^(?:\.\/)*\.\.\//.test(glob)));
  const anywhere = matching(include.filter((glob) => isAbsolute(glob)));
  return (file) => {
    const path = relative(under, file).split(sep).join('/');
    if (path.split('/').includes('node_modules')) return false;
    return (path.startsWith('../') ? above : inside)(path) || anywhere(file.split(sep).join('/'));
  };
}
