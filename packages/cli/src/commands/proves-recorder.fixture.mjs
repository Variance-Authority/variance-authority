// A command for `proves.integration.test.ts` to run: the stand-in for a test runner that records.
//
//   node proves-recorder.fixture.mjs --name <test name> [--also <test name> <check file>]... [--file <test file>] [--suite <suite>] [--exit <code>] [--unbroken-only] [--unfinished] <check file> [args...]
//
// It runs the check file, then records into the cache the environment names
// how that run went, for the test `--file` names (the check file when it does
// not): the test stopped when the check exited non-zero, and it entered the
// regions among the ones `PROVES_REGIONS` declares (`{ "src/x.mjs": ["name
// path", ...] }`) whose function V8 saw called, or whose module it saw loaded
// when it names no such function, and for a callback the one starting on its line. A module the run did not load has no row.
// The command exits with `--exit` when given, so a test can part the exit code
// from what its record says, and with `--unbroken-only` records only a run that
// read every declared file as the checkout's commit holds it, and with
// `--unfinished` records the file's run as one that did not finish, as a
// runner does for a file some of whose tests it did not run. It records each
// test's one attempt as a runner does: how it ended and, when the check died on
// an uncaught error, its name, its message and the first frame inside the checkout.
// With `--case-only-suite`, it also leaves a sibling record with cases and no coverage.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const take = (flag) => {
  const at = args.indexOf(flag);
  return at === -1 ? undefined : args.splice(at, 2)[1];
};
// Each `--also` is one more test of the same file, its check run in a process of its own after the first, so a file can hold tests that enter different regions.
const also = [];
for (let at = args.indexOf('--also'); at !== -1; at = args.indexOf('--also')) {
  const [, name, check] = args.splice(at, 3);
  also.push({ name, check, rest: [] });
}
const name = take('--name');
const exit = take('--exit');
const suite = take('--suite');
const caseOnlySuite = take('--case-only-suite');
const unbrokenAt = args.indexOf('--unbroken-only');
const unbrokenOnly = unbrokenAt !== -1;
if (unbrokenOnly) args.splice(unbrokenAt, 1);
const unfinishedAt = args.indexOf('--unfinished');
const complete = unfinishedAt === -1;
if (!complete) args.splice(unfinishedAt, 1);
const asFile = take('--file');
const [check, ...rest] = args;
const testFile = asFile ?? check;
const root = process.cwd();

/** One check run with V8's coverage on: how it ended, its one attempt as the case `id`, and what V8 saw of each script it ran. */
function ranCase({ check, rest }, id) {
  const coverage = mkdtempSync(join(tmpdir(), 'va-proves-v8-'));
  const ran = spawnSync(process.execPath, [check, ...rest], { stdio: ['ignore', 2, 'pipe'], encoding: 'utf8', maxBuffer: Infinity, env: { ...process.env, NODE_V8_COVERAGE: coverage } });
  process.stderr.write(ran.stderr);
  const stopped = ran.status !== 0;

  // Node prints an uncaught error as `Name: message`, whose message can run over lines, then its stack.
  const failure = /^(?<name>\w*Error)\b[^:\n]*: (?<message>.*)$(?<stack>[^]*)/mu.exec(ran.stderr);
  const frame = [...(failure?.groups.stack.match(/^ +at .*$/gmu) ?? []).join('\n').matchAll(/(file:\/\/[^\s)]+):(\d+):\d+/gu)]
    .map(([, url, line]) => `${relative(root, fileURLToPath(url))}:${line}`)
    .find((path) => !path.startsWith('..') && !path.split('/').includes('node_modules'));
  const attempt = { case: id, attempt: 1, ended: stopped ? 'failed' : 'passed', ...(stopped && failure ? { message: failure.groups.message, error: failure.groups.name } : {}), ...(stopped && frame ? { frame } : {}) };

  // What V8 saw of each script the check ran: the functions it named, and whether each was called.
  const seen = new Map();
  for (const entry of readdirSync(coverage)) {
    for (const { url, functions } of JSON.parse(readFileSync(join(coverage, entry), 'utf8')).result) {
      if (url.startsWith('file:') && functions.some(({ ranges }) => ranges.some(({ count }) => count > 0))) {
        const module = relative(root, fileURLToPath(url));
        const text = readFileSync(join(root, module), 'utf8');
        const lineAt = (offset) => text.slice(0, offset).split('\n').length;
        seen.set(module, {
          named: new Map(functions.map(({ functionName, ranges }) => [functionName, ranges[0].count > 0])),
          // The callbacks V8 names nothing, by the line each starts on.
          anonymous: new Map(functions.filter(({ functionName }) => functionName === '').map(({ ranges }) => [lineAt(ranges[0].startOffset), ranges[0].count > 0])),
        });
      }
    }
  }
  return { status: ran.status, stopped, attempt, seen };
}

const cases = [{ name, check, rest }, ...also].map((each, at) => {
  const id = String.fromCharCode(97 + at);
  return { ...each, id, ...ranCase(each, id) };
});
const status = cases.find((each) => each.status !== 0)?.status ?? 0;

const wasEntered = (seen, module, row) => {
  const functions = seen.get(module);
  if (functions === undefined) return false;
  // A callback is entered when the function that starts on its line was called, and by its enclosing function when none does.
  if (row.name.includes('/') && functions.anonymous.has(row.startLine)) return functions.anonymous.get(row.startLine);
  return functions.named.get(row.name.split('/')[0]) ?? true;
};
const seenBy = (file) => cases.some(({ seen }) => seen.has(file));

const declared = JSON.parse(process.env.PROVES_REGIONS ?? '{}');
const committed = (file) => spawnSync('git', ['show', `HEAD:${file}`], { cwd: root, encoding: 'utf8' }).stdout;
const asCommitted = () => Object.keys(declared).filter(seenBy).every((file) => readFileSync(join(root, file), 'utf8') === committed(file));
if (unbrokenOnly && !asCommitted()) process.exit(exit === undefined ? status ?? 1 : Number(exit));
const { instrumentationId } = await import(process.env.PROVES_SENSE_INSTRUMENT);
const { encodeAsSetExecutionIndex, landCases, recordOfCases, sourceCut, testCoverageFile, withCaseSections, writeTestCoverage } = await import(process.env.PROVES_SENSE_TEST_SELECTION);
const tests = cases.map(({ id, name, stopped }) => ({ id, file: testFile, name, stopped }));
const modules = Object.entries(declared).filter(([file]) => seenBy(file)).map(([file, regions]) => {
  const cut = sourceCut(readFileSync(join(root, file), 'utf8'), join(root, file), 'presence');
  return { file, sourceDigest: cut.sourceDigest, rows: cut.rows.map((row) => ({ row, entered: regions.includes(`${row.name} ${row.path}`) ? cases.flatMap(({ seen }, at) => (wasEntered(seen, file, row) ? [at] : [])) : [] })) };
});
const none = 0xffffffff;
const at = testCoverageFile(root, { suite });
mkdirSync(dirname(at), { recursive: true });
await writeTestCoverage(at, {
  version: 3,
  instrumentation: instrumentationId('presence'),
  commit: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim(),
  // Each file the run ran under, by the digest of its text, as a runner names them: the test's own file first, then each check.
  tests: [{ file: testFile, complete, preconditions: [...new Set([testFile, ...cases.map(({ check }) => check)])].map((file) => ({ name: file, digest: sourceCut(readFileSync(join(root, file), 'utf8'), join(root, file), 'presence').sourceDigest })) }],
  modules: modules.map(({ file, sourceDigest, rows }) => ({
    file,
    sourceDigest,
    instrumented: true,
    blocks: rows.map(({ row, entered }) => ({ ...row, testFiles: entered.length === 0 ? [] : [testFile] })),
  })),
});
const shard = join(mkdtempSync(join(tmpdir(), 'va-proves-shard-')), 'run.bin');
writeFileSync(shard, withCaseSections(readFileSync(at), { index: encodeAsSetExecutionIndex({
  tests,
  modules: modules.map(({ file, rows }) => ({
    file,
    blocks: rows.map(({ row: { kind, name, path, startLine, endLine, source }, entered }) => ({ kind, name, path, startLine, endLine, source, crossings: entered.map((test) => ({ test, distance: 0 })) })),
  })),
}, modules.map(({ rows }) => Uint32Array.from(rows, ({ row }) => row.owner ?? none))) }));
const { sections } = await landCases(at, {}, root, [{ path: shard, coverage: { tests: [{ file: testFile, complete }], attempts: cases.map(({ attempt }) => attempt) } }]);
writeFileSync(at, withCaseSections(readFileSync(at), sections));
if (caseOnlySuite !== undefined) {
  const sibling = testCoverageFile(root, { suite: caseOnlySuite });
  mkdirSync(dirname(sibling), { recursive: true });
  writeFileSync(sibling, recordOfCases({ index: encodeAsSetExecutionIndex({ tests, modules: [] }) }));
}
process.exit(exit === undefined ? status ?? 1 : Number(exit));
