import { execFileSync } from 'node:child_process';
import { mkdtempSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

/** The folder of this case. */
export const CASE = fileURLToPath(new URL('..', import.meta.url));

export type Mode = 'development' | 'production';

/**
 * Compile the fixture and bundle it once for each mode, into a new folder that
 * the caller removes.
 *
 * Compiled by Angular's own compiler, because the names, files and lines the
 * case reads are ones it writes, and only it says when it leaves them out.
 */
export async function buildFixture(): Promise<string> {
  const built = mkdtempSync(join(tmpdir(), 'variance-angular-'));
  symlinkSync(join(CASE, 'node_modules'), join(built, 'node_modules'), 'dir');
  execFileSync(
    process.execPath,
    [
      join(CASE, 'node_modules/@angular/compiler-cli/bundles/src/bin/ngc.js'),
      '--project', join(CASE, 'fixture/tsconfig.json'),
      '--outDir', join(built, 'compiled'),
    ],
    { stdio: 'pipe' },
  );
  await Promise.all(
    (['development', 'production'] as const).map((mode) =>
      build({
        entryPoints: [join(built, 'compiled/main.js')],
        outdir: join(built, mode),
        bundle: true,
        splitting: true,
        format: 'esm',
        nodePaths: [join(CASE, 'node_modules'), join(CASE, '../../node_modules')],
        logLevel: 'error',
        // What Angular's build sets for production, where it also minifies.
        ...(mode === 'production' ? { minify: true, define: { ngDevMode: 'false' } } : {}),
      }),
    ),
  );
  return built;
}
