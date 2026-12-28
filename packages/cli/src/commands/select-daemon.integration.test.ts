/// <depends path="../bin.ts" />
/// <depends path="./daemon-run.ts" />
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digestString } from '@variance-authority/core/format';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { expect, it, vi } from 'vitest';

const manifest = new URL('../../package.json', import.meta.url);
const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { variance: string } };
const native = fileURLToPath(new URL(bin.variance, manifest));
const node = [process.execPath, fileURLToPath(new URL('../../dist/bin.js', import.meta.url))] as const;

it.skipIf(process.platform === 'win32').each([['native', [native]], ['Node', node]] as const)(
  '%s selection stages only the fresh paths the daemon returns from outside the checkout', async (_, program) => {
    const temp = realpathSync(mkdtempSync(join(tmpdir(), 'variance-select-daemon-')));
    const root = join(temp, 'checkout');
    const cache = join(temp, 'cache');
    const trace = join(temp, 'git.jsonl');
    const env = { ...process.env, CI: 'false', VARIANCE_AUTHORITY_CACHE: cache, WATCHMAN_SOCK: join(temp, 'no-watchman') };
    const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
    const select = (traced: boolean) => spawnSync(program[0], [...program.slice(1), 'select', '--suite', 'unit', '--format', 'json'], {
      cwd: root,
      encoding: 'utf8',
      env: traced ? { ...env, GIT_TRACE2_EVENT: trace } : env,
      timeout: 30_000,
    });
    const put = (path: string, text: string): void => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
    const source = 'export function first() {\n  return 1;\n}\nexport function second() {\n  return 2;\n}\n';
    const file = 'src/widget.ts';
    const tests = ['test/first.test.ts', 'test/second.test.ts'];
    let stop = async (): Promise<void> => {};
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
    try {
      put('variance.config.json', JSON.stringify({ suites: { unit: { kind: 'unit' } } }));
      put(file, source);
      for (const test of tests) put(test, "import '../src/widget.js';\n");
      git('init', '-qb', 'main');
      git('add', '-A');
      git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'one');
      const commit = git('rev-parse', 'HEAD');
      const journal = testCoverageFile(root, { suite: 'unit' });
      mkdirSync(dirname(journal), { recursive: true });
      await writeTestCoverage(journal, {
        version: 3, instrumentation: INSTRUMENTATION_ID, commit,
        tests: tests.map((name) => ({ file: name, complete: true, preconditions: [] })),
        modules: [{
          file, instrumented: true, sourceDigest: digestString(source),
          blocks: [
            { ordinal: 0, kind: 'module', name: file, path: 'module', startLine: 1, endLine: 6, source: true, digest: digestString(file), testFiles: tests },
            { ordinal: 1, kind: 'function', name: 'first', path: 'first', startLine: 1, endLine: 3, source: true, digest: digestString('first'), testFiles: [tests[0]!] },
            { ordinal: 2, kind: 'function', name: 'second', path: 'second', startLine: 4, endLine: 6, source: true, digest: digestString('second'), testFiles: [tests[1]!] },
          ],
        }],
      });
      const daemon = spawn(native, ['daemon'], { cwd: root, env });
      let log = '';
      for (const stream of [daemon.stdout, daemon.stderr]) stream.setEncoding('utf8').on('data', (text: string) => { log += text; });
      stop = async () => {
        if (daemon.exitCode !== null || daemon.signalCode !== null) return;
        const ended = new Promise((resolve) => { daemon.once('exit', resolve); });
        daemon.kill();
        await ended;
      };
      await vi.waitFor(() => expect(log).toContain('update 1: done'), { timeout: 30_000 });

      put(file, source.replace('return 1;', 'return 9;'));
      const accelerated = select(true);
      expect(accelerated.status, accelerated.stderr).toBe(0);
      expect(JSON.parse(accelerated.stdout)).toMatchObject({ ground: 'read', skip: [tests[1]] });
      const events = readFileSync(trace, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { event: string; argv?: string[] });
      const adds = events.flatMap(({ event, argv }) => event === 'start' && argv?.includes('add') ? [argv] : []);
      expect(adds).toEqual([expect.arrayContaining(['add', '--pathspec-from-file', '--pathspec-file-nul'])]);
      await stop();
      expect(select(false).stdout).toBe(accelerated.stdout);
    } finally {
      await stop();
      vi.unstubAllEnvs();
      rmSync(temp, { recursive: true, force: true });
    }
  }, 45_000,
);
