/// <depends path="../bin.ts" />
/// <depends path="./daemon-run.ts" />
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digestString } from '@variance-authority/core/format';
import { writeTestCoverage, type TestCoverage } from '@variance-authority/sense/coverage';
import { landRun } from '@variance-authority/sense/landing';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { expect, it, vi } from 'vitest';

const manifest = new URL('../../package.json', import.meta.url);
const { bin } = JSON.parse(readFileSync(manifest, 'utf8')) as { bin: { variance: string } };
const native = fileURLToPath(new URL(bin.variance, manifest));
const node = [process.execPath, fileURLToPath(new URL('../../dist/bin.js', import.meta.url))] as const;

it.skipIf(process.platform === 'win32').each([['native', [native], false], ['Node', node, false], ['Node after a local pass', node, false], ['Node when live bytes return to a local pass', node, false], ['Node without Git source reads', node, false], ['Node with an unreadable graph', node, false], ['Node with Git text normalization', node, false], ['native with a different Git view', [native], true], ['native with an edit before staging', [native], false], ['Node as the daemon stops', node, false]] as const)(
  '%s selection uses the tree the daemon stages outside the checkout', async (profile, program, differentGit) => {
    const temp = realpathSync(mkdtempSync(join(tmpdir(), 'variance-select-daemon-')));
    const root = join(temp, 'checkout');
    const cache = join(temp, 'cache');
    const trace = join(temp, 'git.jsonl');
    const hostTrace = join(temp, 'host-git.jsonl');
    const tools = join(temp, 'bin');
    const armed = join(temp, 'late-edit');
    const stopping = profile === 'Node as the daemon stops';
    const restoresPass = profile === 'Node when live bytes return to a local pass';
    const locallyPassed = profile === 'Node after a local pass' || restoresPass;
    const normalizes = profile === 'Node with Git text normalization';
    const noGit = profile === 'Node without Git source reads';
    const unreadable = profile === 'Node with an unreadable graph';
    const env = { ...process.env, CI: 'false', VARIANCE_AUTHORITY_CACHE: cache, WATCHMAN_SOCK: join(temp, 'no-watchman'),
      ...(profile === 'native with an edit before staging' || stopping || unreadable || restoresPass ? { PATH: `${tools}:${process.env.PATH}` } : {}) };
    const shell = (word: string): string => "'" + word.replaceAll("'", "'\\''") + "'";
    const git = (...args: string[]): string => execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();
    const select = (traced: boolean, complete = false) => spawnSync(program[0], [...program.slice(1), 'select', '--suite', 'unit', '--format', 'json', ...(noGit ? ['--no-git'] : [])], {
      cwd: root,
      encoding: 'utf8',
      env: { ...env, GIT_SSH_COMMAND: 'false', ...(traced ? { GIT_TRACE2_EVENT: trace, VARIANCE_AUTHORITY_INDEX_STAGES: '1' } : {}),
        ...(complete ? { GIT_INDEX_FILE: join(root, '.git/index') } : {}) },
      timeout: 30_000,
    });
    const put = (path: string, text: string): void => { mkdirSync(dirname(join(root, path)), { recursive: true }); writeFileSync(join(root, path), text); };
    const source = 'export function first() {\n  return 1;\n}\nexport function second() {\n  return 2;\n}\n';
    const file = 'src/widget.ts';
    const tests = ['test/first.test.ts', 'test/second.test.ts'];
    let stop = async (): Promise<void> => {};
    const start = async (daemonEnv: NodeJS.ProcessEnv, ready: string) => {
      const daemon = spawn(native, ['daemon'], { cwd: root, env: { ...daemonEnv, GIT_TRACE2_EVENT: hostTrace } });
      let log = '';
      for (const stream of [daemon.stdout, daemon.stderr]) stream.setEncoding('utf8').on('data', (text: string) => { log += text; });
      stop = async () => {
        if (daemon.exitCode !== null || daemon.signalCode !== null) return;
        const ended = new Promise((resolve) => { daemon.once('exit', resolve); });
        daemon.kill();
        await ended;
      };
      await vi.waitFor(() => expect(log).toContain(ready), { timeout: 30_000 });
    };
    vi.stubEnv('VARIANCE_AUTHORITY_CACHE', cache);
    try {
      put('variance.config.json', JSON.stringify({ suites: { unit: { kind: 'unit' } } }));
      put(file, source);
      if (normalizes) put('.gitattributes', 'src/*.ts text eol=lf\n');
      for (const test of tests) put(test, "import '../src/widget.js';\n");
      git('init', '-qb', 'main');
      git('add', '-A');
      git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'one');
      const commit = git('rev-parse', 'HEAD');
      const journal = testCoverageFile(root, { suite: 'unit' });
      mkdirSync(dirname(journal), { recursive: true });
      const coverage: TestCoverage = {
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
      };
      await writeTestCoverage(journal, coverage);
      const daemonConfig = join(temp, 'daemon-git-config');
      const excludes = join(temp, 'excludes');
      if (differentGit) {
        writeFileSync(excludes, 'src/new.ts\n');
        writeFileSync(daemonConfig, `[core]\n excludesFile = ${excludes}\n`);
      }
      if (profile === 'native with an edit before staging') {
        mkdirSync(tools);
        const realGit = execFileSync('/usr/bin/which', ['git'], { encoding: 'utf8' }).trim();
        writeFileSync(join(tools, 'git'), `#!/bin/sh
first_command() {
  while [ "$1" = -c ]; do shift 2; done
  [ "$1" = add ]
}
if [ "$2" = core.hooksPath=/dev/null ] && first_command "$@" && [ -f ${shell(armed)} ]; then
  mv ${shell(armed)} ${shell(join(root, file))} || exit
fi
exec ${shell(realGit)} "$@"
`, { mode: 0o700 });
        await start(env, 'update 1: done');
        writeFileSync(armed, source.replace('return 1;', 'return 9;'));
        const accelerated = select(false);
        const complete = select(false, true);
        expect(accelerated.status, accelerated.stderr).toBe(0);
        expect(complete.status, complete.stderr).toBe(0);
        expect(JSON.parse(complete.stdout)).toMatchObject({ ground: 'read', skip: [tests[1]] });
        expect(JSON.parse(accelerated.stdout)).toMatchObject({ ground: 'read', skip: [tests[1]] });
        return;
      }
      if (unreadable) {
        mkdirSync(tools);
        const realGit = execFileSync('/usr/bin/which', ['git'], { encoding: 'utf8' }).trim();
        writeFileSync(join(tools, 'git'), `#!/bin/sh
case "$GIT_ALTERNATE_OBJECT_DIRECTORIES" in
  *prepared-worktree-*)
    for arg in "$@"; do
      if [ "$arg" = diff-tree ]; then
        capture=${'$'}{GIT_ALTERNATE_OBJECT_DIRECTORIES%%:*}
        rm -f "${'$'}{capture%/objects}/sources.bin"
        break
      fi
    done
    ;;
esac
exec ${shell(realGit)} "$@"
`, { mode: 0o700 });
      }
      if (restoresPass) {
        mkdirSync(tools);
        const realGit = execFileSync('/usr/bin/which', ['git'], { encoding: 'utf8' }).trim();
        writeFileSync(join(tools, 'git'), `#!/bin/sh
case "$GIT_ALTERNATE_OBJECT_DIRECTORIES" in
  *prepared-worktree-*)
    for arg in "$@"; do
      if [ "$arg" = diff-tree ] && [ -f ${shell(armed)} ]; then
        mv ${shell(armed)} ${shell(join(root, file))} || exit
        break
      fi
    done
    ;;
esac
exec ${shell(realGit)} "$@"
`, { mode: 0o700 });
      }
      if (stopping) {
        mkdirSync(tools);
        const realGit = execFileSync('/usr/bin/which', ['git'], { encoding: 'utf8' }).trim();
        const reading = join(temp, 'reading');
        const release = join(temp, 'release');
        writeFileSync(join(tools, 'git'), `#!/bin/sh
case "$GIT_ALTERNATE_OBJECT_DIRECTORIES" in
  *prepared-worktree-*)
    for arg in "$@"; do
      if [ "$arg" = diff-tree ]; then
        printf '%s' "$GIT_ALTERNATE_OBJECT_DIRECTORIES" > ${shell(reading)}
        while [ ! -f ${shell(release)} ]; do sleep 0.02; done
        break
      fi
    done
    ;;
esac
exec ${shell(realGit)} "$@"
`, { mode: 0o700 });
        await start(env, 'update 1: done');
        put(file, source.replace('return 1;', 'return 9;'));
        const selecting = spawn(program[0], [...program.slice(1), 'select', '--suite', 'unit', '--format', 'json'], { cwd: root, env });
        let stdout = '';
        selecting.stdout.setEncoding('utf8').on('data', (text: string) => { stdout += text; });
        const ended = new Promise((resolve) => { selecting.once('close', resolve); });
        try {
          await vi.waitFor(() => expect(existsSync(reading)).toBe(true), { timeout: 20_000 });
          await stop();
        } finally {
          writeFileSync(release, '');
        }
        expect(await ended).toBe(0);
        expect(JSON.parse(stdout)).toMatchObject({ ground: 'read', skip: [tests[1]] });
        expect(existsSync(dirname(readFileSync(reading, 'utf8').split(delimiter)[0]!))).toBe(false);
        return;
      }
      await start(differentGit ? { ...env, GIT_CONFIG_GLOBAL: daemonConfig } : env, 'update 1: done');

      const edited = source.replace('return 1;', 'return 9;');
      put(file, edited);
      if (locallyPassed) {
        const [module] = coverage.modules;
        await landRun(journal, {
          ...coverage, tests: [coverage.tests[0]!],
          modules: [{ ...module!, sourceDigest: digestString(edited), blocks: module!.blocks.map((block) => ({
            ...block,
            digest: block.path === 'first' ? digestString('first changed') : block.digest,
            testFiles: block.testFiles.filter((test) => test === tests[0]),
          })) }],
        }, root);
      }
      if (restoresPass) {
        writeFileSync(armed, edited);
        put(file, source.replace('return 1;', 'return 11;'));
      }
      if (differentGit) put('src/new.ts', 'export const added = 1;\n');
      const accelerated = select(true);
      expect(accelerated.status, accelerated.stderr).toBe(0);
      expect(JSON.parse(accelerated.stdout)).toMatchObject({ ground: 'read', skip: locallyPassed && !restoresPass ? tests : [tests[1]] });
      const events = readFileSync(trace, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { event: string; argv?: string[] });
      const adds = events.flatMap(({ event, argv }) => event === 'start' && argv?.includes('add') ? [argv] : []);
      expect(adds).toEqual(differentGit || normalizes || noGit || unreadable ? [expect.arrayContaining(['add', '-A'])] : []);
      if (!differentGit) {
        if (normalizes || unreadable) expect(accelerated.stderr).toContain('variance stage listing:');
        else if (!noGit) expect(accelerated.stderr).not.toContain('variance stage listing:');
        const hostEvents = readFileSync(hostTrace, 'utf8').trim().split('\n').map((line) => JSON.parse(line) as { event: string; argv?: string[] });
        const hostAdds = hostEvents.flatMap(({ event, argv }) => event === 'start' && argv?.includes('add') ? [argv] : []);
        expect(hostAdds).toEqual(noGit ? [] : [expect.arrayContaining(['add', '-A'])]);
      }
      await stop();
      if (!restoresPass) expect(select(false).stdout).toBe(accelerated.stdout);

      if (profile !== 'native') return;
      await start(env, 'Keeping the index');
      const sameAsComplete = (): void => {
        const viaDaemon = select(false);
        const complete = select(false, true);
        expect(viaDaemon.status, viaDaemon.stderr).toBe(0);
        expect(complete.status, complete.stderr).toBe(0);
        expect(viaDaemon.stdout).toBe(complete.stdout);
      };
      put(file, source);
      rmSync(trace);
      const clean = select(true);
      expect(clean.status, clean.stderr).toBe(0);
      expect(readFileSync(trace, 'utf8')).not.toContain('"add","-A"');
      put('test/new.test.ts', "import '../src/widget.js';\n");
      sameAsComplete();
      rmSync(join(root, file));
      sameAsComplete();
      git('switch', '-qc', 'replace-dependency');
      put('src/replacement.ts', source);
      git('add', '-A');
      git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', 'commit', '-qm', 'replace dependency');
      sameAsComplete();
    } finally {
      await stop();
      vi.unstubAllEnvs();
      rmSync(temp, { recursive: true, force: true });
    }
  }, 45_000,
);
