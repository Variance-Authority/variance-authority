import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { digestString } from '@variance-authority/core/format';
import { INSTRUMENTATION_ID } from '@variance-authority/sense/instrument';
import { testCoverageFile } from '@variance-authority/sense/record-location';
import { writeTestCoverage } from '@variance-authority/sense/coverage';
import { expect, it } from 'vitest';
import { checkout } from './ask-packages.fixture.js';
import { commands, legs } from './select-native.fixture.js';

const two = 'export function first() {\n  return 1;\n}\nexport function second() {\n  return 2;\n}\n';
const body = { 'src/a.ts': two.replace('return 1;', 'return 9;') };
const [a, b] = ['test/a.test.ts', 'test/b.test.ts'];
/** A lockfile in which `outer` depends on `inner`, at `version`. */
const lock = (version: string) => `# yarn lockfile v1\n\n\ninner@^1.0.0:\n  version "${version}"\n\nouter@^1.0.0:\n  version "1.0.0"\n  dependencies:\n    inner "^1.0.0"\n`;
/** `a` reaches `src/a.ts` through a module between them. */
const far = { [a]: "import '../src/mid.js';\n", 'src/mid.ts': "export * from './a.js';\n" };
/** `a` reaches `src/part.ts` through a pattern alone. */
const globs = { [a]: "import '../src/parts.js';\n", 'src/parts.ts': "export const parts = import.meta.glob('./part.*');\n", 'src/part.ts': two };
const [kinds, copy, viaBuild] = ['lib/src/kinds.ts', 'lib/dist/kinds.js', 'test/built.test.ts'];
/** A source the record holds under the name of its built copy, which git does not. */
const built = { [kinds]: two, 'lib/package.json': '{"name":"lib"}', 'lib/tsconfig.json': '{"compilerOptions":{"outDir":"./dist","rootDir":"./src"}}', '.gitignore': 'dist\n', [viaBuild]: `import '../${copy}';\n` };
const leg = (range: string) => ['--at-distance', range];
const importsOuter = { 'yarn.lock': lock('1.0.0'), [b]: "import 'outer';\nimport '../src/b.js';\n" };
const rate = { 'src/rate.json': '{"rate":1}\n' };
const dearer = { 'src/rate.json': '{"rate":2}\n' };
/** Test `b` declares the rate, which nothing imports. */
const declares = { ...rate, [b]: '/// <depends path="../src/rate.json" />\nimport \'../src/b.js\';\n' };
/** Test `b` declares a module nothing imports, which loads another. */
const loads = { 'src/told.ts': "import './deep.js';\n", 'src/deep.ts': two, [b]: '/// <depends path="../src/told.ts" />\nimport \'../src/b.js\';\n' };
/** A helper test `b` imports declares the rate. */
const helped = { ...rate, 'test/help.ts': '/// <depends path="../src/rate.json" />\nexport {};\n', [b]: "import './help.js';\nimport '../src/b.js';\n" };
/** Test `b` declares the file test `a` entered. */
const entered = { [b]: '/// <depends path="../src/a.ts" />\nimport \'../src/b.js\';\n' };
/** A file of a kind no reader here parses, which a plugin compiled and the record measured. */
const viewed = { 'src/view.vue': two, [a]: "import '../src/a.js';\nimport '../src/view.vue';\n" };
interface Case {
  /** The files the checkout wrote, or took away where the text is `null`. */
  readonly edit: Readonly<Record<string, string | null>>;
  /** What the commit holds beside, or in place of, the files every case has. */
  readonly base?: Readonly<Record<string, string>>;
  /** The file the checkout made executable, after its edits. */
  readonly mode?: string;
  readonly skip: readonly string[];
  readonly suite?: Readonly<Record<string, unknown>>;
  readonly config?: Readonly<Record<string, unknown>>;
  readonly args?: readonly string[];
  readonly from?: string;
  readonly stood?: boolean | 'lost';
  /** What the runs record says of the runs of `b` and `a`, beside the files each finished. */
  readonly runs?: { readonly b?: object; readonly a?: object; readonly files?: readonly string[] };
  /** What the later of the two commits added. */
  readonly late?: Readonly<Record<string, string>>;
  /** `src/a.ts` holds a branch in `first` that no test entered. */
  readonly branch?: boolean;
  /** The record never saw `b` finish. */
  readonly partial?: boolean;
  /** The cache cannot be written, as in a sandbox: what it holds is the index of the commit, or none. */
  readonly sealed?: 'older' | 'none';
  /** The checkout holds a repository with no commit here, which git refuses to write into a tree. */
  readonly nested?: string;
  readonly unrecorded?: boolean;
  /** What the record names as its commit where it is not the one it was made at, or `none`. */
  readonly named?: string;
  /** The runs record beside it is this text. */
  readonly torn?: string;
  readonly broken?: 'text' | 'set';
  /** What the lock beside the index holds: whose turn it is to finish the index. */
  readonly lock?: string;
  /** The probes the record was cut under, where they are not this build's. */
  readonly probes?: string;
  /** The built copy was recorded with functions of its own. */
  readonly copied?: boolean;
  /** The changed files the answer says nothing records. */
  readonly unread?: readonly string[];
  /** What the mainline committed after the record, which the checkout has under its own edit. */
  readonly mainline?: Readonly<Record<string, string>>;
}
const added = { ...body, 'pnpm-lock.yaml': "lockfileVersion: '9.0'\n" };
const job = { kind: 'job' };
const theirs = { 'src/b.ts': two.replace('return 1;', 'return 8;') };
const cases: Readonly<Record<string, Case>> = {
  'a function body is edited': { edit: body, skip: [b] },
  'a file is made executable': { edit: {}, mode: 'src/a.ts', skip: [b] },
  'a file is edited and made executable': { edit: body, mode: 'src/a.ts', skip: [b] },
  'a binary file is added beside an edit': { edit: { ...body, 'one.bin': '\0one' }, skip: [b] },
  'a binary file is edited beside an edit': { base: { 'one.bin': '\0one' }, edit: { ...body, 'one.bin': '\0two' }, skip: [b] },
  'a binary file is removed beside an edit': { base: { 'one.bin': '\0one' }, edit: { ...body, 'one.bin': null }, skip: [b] },
  'a test file is edited': { edit: { ...body, [b]: "import '../src/b.js';\nvoid 1;\n" }, skip: [] },
  'a document is edited beside a module': { edit: { ...body, 'README.md': 'two\n' }, skip: [b] },
  'a source file is added': { edit: { ...body, 'src/new.ts': 'export const added = 1;\n' }, skip: [b] },
  'a lockfile is edited': { edit: { ...body, 'yarn.lock': '# two\n' }, skip: [b] },
  'a manifest is edited': { edit: { ...body, 'package.json': '{"private":true,"dependencies":{"left":"1.0.0"}}' }, skip: [b] },
  'a package a test imports is resolved differently': { base: importsOuter, edit: { ...body, 'yarn.lock': lock('1.0.1') }, skip: [] },
  'a package a `before` file imports is resolved differently': { base: importsOuter, edit: { ...body, 'yarn.lock': lock('1.0.1') }, skip: [], suite: { before: [b] } },
  'a package a `before` file imports is resolved differently and nothing is recorded': { base: importsOuter, edit: { ...body, 'yarn.lock': lock('1.0.1') }, skip: [], suite: { before: [b] }, unrecorded: true },
  'a manifest beside a `before` file moves what it exports': {
    base: { 'src/package.json': '{"exports":"./one.js"}' }, edit: { 'src/package.json': '{"exports":"./two.js"}' }, skip: [], suite: { before: ['src/b.ts'] },
  },
  'a lockfile was committed after one of the two commits': { edit: body, skip: [b], late: { 'pnpm-lock.yaml': added['pnpm-lock.yaml'] }, stood: true, unread: ['late.txt'] },
  'a package no file imports is resolved differently': { base: { 'yarn.lock': lock('1.0.0') }, edit: { ...body, 'yarn.lock': lock('1.0.1') }, skip: [b] },
  'the install moved since each of two commits': { base: importsOuter, edit: { ...body, 'yarn.lock': lock('1.0.1') }, skip: [], stood: true },
  'a lockfile is added': { edit: { ...body, 'pnpm-lock.yaml': "lockfileVersion: '9.0'\n" }, skip: [b] },
  'a lockfile is added since each of two commits': { edit: { ...body, 'pnpm-lock.yaml': "lockfileVersion: '9.0'\n" }, skip: [b], stood: true },
  'what a package exports is edited': {
    base: { 'pkg/package.json': '{"exports":"./one.js"}', 'pkg/index.ts': two },
    edit: { ...body, 'pkg/package.json': '{"exports":"./two.js"}' }, skip: [b],
  },
  'what an empty package exports is edited': {
    base: { 'pkg/package.json': '{"exports":"./one.js"}' }, edit: { ...body, 'pkg/package.json': '{"exports":"./two.js"}' }, skip: [b],
  },
  'a test last ran at a commit git no longer holds': { edit: { 'src/b.ts': two.replace('return 2;', 'return 9;') }, skip: [a], stood: 'lost' },
  'a test last ran at a lost commit and nothing it imports moved': { edit: body, skip: [b], stood: 'lost' },
  'a test last ran at a lost commit and `before` moved': { edit: { 'src/a.ts': two.replace('return 1;', 'return 9;'), 'yarn.lock': '# two\n' }, skip: [], suite: { before: ['src/a.ts'] }, stood: 'lost' },
  'a test last ran at a lost commit and the install moved': { base: importsOuter, edit: { 'yarn.lock': lock('1.0.1') }, skip: [a], stood: 'lost' },
  'a test last ran at a lost commit and the install cannot be compared': { edit: added, skip: [b], stood: 'lost' },
  'a job whose test last ran at a lost commit': { edit: body, skip: [], suite: job, stood: 'lost' },
  'a leg asks for a test that last ran at a lost commit': { edit: { 'src/b.ts': two.replace('return 2;', 'return 9;') }, skip: [a], args: leg('0-1'), stood: 'lost' },
  'the tests last ran at two commits and `before` moved': { edit: { 'src/a.ts': two.replace('return 1;', 'return 9;') }, skip: [], suite: { before: ['src/a.ts'] }, stood: true },
  'the mainline moved past a lost commit a test last ran at': { edit: { 'src/b.ts': two.replace('return 2;', 'return 9;') }, skip: [a], mainline: theirs, stood: 'lost' },
  'a test last ran over edits at the earlier commit': { edit: body, skip: [b], stood: true, runs: { b: { dirtyTexts: { 'src/b.ts': 'x' } } } },
  'a test that last ran over edits imports what is edited': { edit: { 'src/b.ts': two.replace('return 2;', 'return 9;') }, skip: [a], stood: true, runs: { b: { dirtyTexts: { 'src/b.ts': 'x' } } } },
  'a test last ran over edits at the commit the record names': { edit: body, skip: [b], stood: true, runs: { a: { dirtyTexts: { 'src/a.ts': 'x' } } } },
  'every test last ran over edits': { edit: body, skip: [b], stood: true, runs: { a: { dirtyTexts: { 'src/a.ts': 'x' } }, b: { dirtyTexts: { 'src/b.ts': null } } } },
  'a run names only the texts it measured': { edit: body, skip: [b], stood: true, runs: { a: { dirtyTexts: undefined, texts: {} } } },
  'a run says nothing of its texts': { edit: body, skip: [b], stood: true, runs: { a: { dirtyTexts: undefined }, b: { dirtyTexts: undefined } } },
  'a run kept the install it had': { edit: body, skip: [b], stood: true, runs: { a: { installed: { 'yarn.lock': 'x' } }, b: { installed: { 'yarn.lock': 'x' } } } },
  'a case ran alone over edits': { edit: body, skip: [b], stood: true, runs: { a: { partly: [b], dirtyTexts: { 'src/b.ts': 'x' } } } },
  'an older build listed the landed tests alone': { edit: body, skip: [b], stood: true, runs: { files: [a, b] } },
  'the commit the record names is gone': { edit: body, skip: [b], named: 'b'.repeat(40) },
  'a leg asks a record whose commit is gone': { edit: body, skip: [b], args: leg('0-1'), named: 'b'.repeat(40) },
  'the commit is gone and `before` moved': { edit: body, skip: [], suite: { before: ['src/a.ts'] }, named: 'b'.repeat(40) },
  'a job whose record names a commit that is gone': { edit: body, skip: [], suite: job, named: 'b'.repeat(40) },
  'the record names no commit': { edit: body, skip: [b], named: 'none' },
  'the runs record is not JSON': { edit: body, skip: [b], torn: '{' },
  'the tests last ran at two commits': { edit: body, skip: [b], stood: true },
  'the record was cut under the probes of an earlier build': { edit: body, skip: [b], probes: 'sense:instrument/presence-v5' },
  'the command runs in a subdirectory': { edit: body, skip: [b], from: 'src' },
  'git cannot write a nested repository beside an edit': { edit: body, skip: [b], nested: 'vendor/empty' },
  'the source index cannot be written': { edit: body, skip: [b], sealed: 'older' },
  'the source index cannot be written and an import was added': { edit: { ...body, [b]: "import '../src/a.js';\n" }, skip: [], sealed: 'older' },
  'the source index cannot be written and an unrecorded file is edited': { edit: { 'late.txt': 'two\n' }, skip: [a, b], sealed: 'older' },
  'the source index was never written and cannot be': { edit: body, skip: [b], sealed: 'none' },
  'nothing is recorded and the source index cannot be written': { edit: body, skip: [b], sealed: 'older', unrecorded: true },
  'the source index is shared': { edit: body, skip: [b], config: { share: { sourceIndex: true } } },
  'a file a test declares is edited': { base: declares, edit: dearer, skip: [a] },
  'a file a test declares is ignored and edited': { base: declares, edit: dearer, skip: [a], suite: { ignore: ['src/*.json'] } },
  'an ignored file a test declares was committed since its run': { base: declares, late: dearer, edit: body, stood: true, skip: [], suite: { ignore: ['src/*.json'] } },
  'a module a declared file loads is edited': { base: loads, edit: { 'src/deep.ts': body['src/a.ts'] }, skip: [a] },
  'a module a declared file loads is ignored and edited': { base: loads, edit: { 'src/deep.ts': body['src/a.ts'] }, skip: [a], suite: { ignore: ['src/deep.ts'] } },
  'a helper a test imports declares the edited file': { base: helped, edit: dearer, skip: [a] },
  'a helper declares the edited file, in a suite that reads no imports': { base: helped, edit: dearer, skip: [a, b], suite: { relations: false } },
  'a declared file is edited, in a suite that reads no imports': { base: declares, edit: dearer, skip: [a], suite: { relations: false } },
  'a file one test entered is declared by another': { base: entered, edit: body, skip: [] },
  'a file one test entered is declared by another and ignored': { base: entered, edit: body, skip: [a], suite: { ignore: ['src/a.ts'] } },
  'a measured file of a kind nothing here reads is edited': { base: viewed, edit: { 'src/view.vue': body['src/a.ts'] }, skip: [b] },
  'a measured file of a kind nothing here reads is edited where no test ran, and its importers run': { base: viewed, edit: { 'src/view.vue': two.replace('return 2;', 'return 8;') }, skip: [b] },
  'the suite ignores a file': { edit: body, skip: [b], suite: { ignore: ['README.md'] } },
  'an edited file is one the suite ignores': { edit: { ...body, 'README.md': 'two\n', 'late.txt': 'two\n' }, skip: [b], suite: { ignore: ['*.{md,txt}', '!late.txt'] } },
  'the suite is read by symbol': { edit: body, skip: [b], suite: { precision: 'symbol' } },
  'the suite is read by function': { edit: body, skip: [b], suite: { precision: 'function-use' }, branch: true },
  'a leg is asked by distance': { edit: body, skip: [b], args: leg('1') },
  'a leg holds only the edited tests': { edit: { ...body, [b]: "import '../src/b.js';\nvoid 1;\n" }, skip: [a], args: leg('0') },
  'a leg starts past every test the change entered': { edit: body, skip: [a, b], args: leg('2-') },
  'a leg holds a test two imports away': { base: far, edit: body, skip: [b], args: leg('2-') },
  'a leg ends before a test two imports away': { base: far, edit: body, skip: [a, b], args: leg('0-1') },
  'a leg is asked of a test no run recorded': { edit: { ...body, 'test/new.test.ts': "import '../src/a.js';\n" }, skip: [b, 'test/new.test.ts'], args: leg('1') },
  'a leg holds a test no run recorded': { edit: { ...body, 'test/new.test.ts': "import '../src/a.js';\n" }, skip: [a, b], args: leg('0') },
  'a leg reaches a test nobody saw whole': { edit: { 'src/b.ts': two.replace('return 2;', 'return 9;') }, skip: [a], args: leg('1'), partial: true },
  'a leg leaves a test nobody saw whole for the open leg': { edit: body, skip: [b], args: leg('0-1'), partial: true },
  'an open leg takes a test nobody saw whole': { edit: body, skip: [a], args: leg('2-'), partial: true },
  'a later leg holds a test that last ran before HEAD': { edit: { ...body, 'src/b.ts': two.replace('return 1;', 'return 9;') }, skip: [a], args: leg('2-'), stood: true },
  'a leg is asked where every test runs': { edit: { ...body, 'late.txt': 'two\n' }, skip: [], suite: { before: ['late.txt'] }, args: leg('1') },
  'a leg is asked where no record was kept': { edit: body, skip: [b], args: leg('1'), unrecorded: true },
  'an install a job cannot compare': { edit: added, skip: [], suite: job },
  'an install a job cannot compare since either of two commits': { edit: added, skip: [], suite: job, stood: true },
  'a job reads a moved package': { base: importsOuter, edit: { ...body, 'yarn.lock': lock('1.0.1') }, skip: [], suite: job },
  'an install that cannot be compared moved with what the suite rests on': { edit: { ...added, 'late.txt': 'three\n' }, skip: [], suite: { before: ['late.txt'] } },
  'an install a job cannot compare moved with what the job rests on': { edit: { ...added, 'late.txt': 'three\n' }, skip: [], suite: { ...job, before: ['late.txt'] } },
  'a manifest is edited where no record was kept': { edit: { ...body, 'package.json': '{"private":true,"dependencies":{"left":"1.0.0"}}' }, skip: [b], unrecorded: true },
  'a package is resolved differently where no record was kept': { base: importsOuter, edit: { ...body, 'yarn.lock': lock('1.0.1') }, skip: [], unrecorded: true },
  'a lockfile is added where no record was kept': { edit: added, skip: [b], unrecorded: true },
  'the mainline moved past the record': { edit: body, skip: [b], mainline: theirs },
  'the mainline moved a package past the record': { base: importsOuter, edit: body, skip: [b], mainline: { ...theirs, 'yarn.lock': lock('1.0.1') } },
  'the checkout moved a package past its mainline': { base: importsOuter, edit: { ...body, 'yarn.lock': lock('1.0.1') }, skip: [], mainline: theirs },
  'both sides moved a package': { base: importsOuter, edit: { 'yarn.lock': lock('1.0.2') }, skip: [a], mainline: { ...theirs, 'yarn.lock': lock('1.0.1') } },
  'the checkout added a lockfile past its mainline': { edit: added, skip: [b], mainline: theirs },
  'a job added a lockfile past its mainline': { edit: added, skip: [], suite: job, mainline: theirs },
  'the mainline added a lockfile a job cannot compare': { edit: body, skip: [b], suite: job, mainline: { ...theirs, 'pnpm-lock.yaml': "lockfileVersion: '9.0'\n" } },
  'the record is not one a build wrote': { edit: body, skip: [b], broken: 'text' },
  'the record holds a set of tests nobody can read': { edit: body, skip: [b], broken: 'set' },
  'the lock beside the index cannot be read': { edit: body, skip: [b], lock: '{' },
  'the record it was given is not there': { edit: body, skip: [b], args: ['--execution', 'absent.bin'], unrecorded: true },
  'nothing is recorded and an ignored setup file is edited': { edit: { 'src/b.ts': two.replace('return 1;', 'return 9;') }, skip: [a], suite: { before: ['src/b.ts'], ignore: ['src/b.ts'] }, unrecorded: true },
  'a file a pattern loads is removed': { base: globs, edit: { 'src/part.ts': null }, skip: [b] },
  'a source recorded under its built name is edited': { base: built, edit: { [kinds]: two.replace('return 1;', 'return 9;') }, skip: [a, b] },
  // The record's lines are the copy's own, so an edit to the source's lines names none of them.
  'a built copy holds functions of its own': { base: built, edit: { [kinds]: two.replace('return 2;', 'return 9;') }, skip: [a, b], copied: true },
  'a source recorded under its built name is removed': { base: built, edit: { [kinds]: null }, skip: [a, b] },
  'the mainline moved past two commits tests last ran at': { edit: body, skip: [b], mainline: theirs, stood: true },
};

it.each(Object.keys(cases))('answers with Node absent from PATH where %s', async (name) => {
  const { edit, mode, base, skip, suite, config, args = [], from, stood, runs, late = {}, branch, partial, unrecorded, copied, unread, probes = INSTRUMENTATION_ID, mainline, sealed, named, torn, broken, lock, nested } = cases[name]!;
  const previous = process.cwd();
  const cache = process.env['VARIANCE_AUTHORITY_CACHE']!;
  const root = checkout({
    'variance.config.json': JSON.stringify({ suites: { unit: { kind: 'unit', ...suite } }, ...config }),
    'src/a.ts': two, 'src/b.ts': two, 'README.md': 'one\n', 'yarn.lock': '# one\n', 'late.txt': 'one\n',
    [a]: "import '../src/a.js';\n", [b]: "import '../src/b.js';\n", ...base,
  });
  try {
    const git = (...said: string[]) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.test', ...said], { encoding: 'utf8', stdio: 'pipe' }).trim();
    const earlier = git('rev-parse', 'HEAD');
    if (stood !== undefined) { for (const [file, text] of Object.entries({ 'late.txt': 'two\n', ...late })) writeFileSync(join(root, file), text); git('add', '-A'); git('commit', '-qm', 'late'); }
    const commit = git('rev-parse', 'HEAD');
    const journal = testCoverageFile(root, { suite: 'unit' });
    mkdirSync(dirname(journal), { recursive: true });
    if (unrecorded !== true) await writeTestCoverage(journal, {
      version: 3, instrumentation: probes, ...(named === 'none' ? {} : { commit: named ?? commit }),
      tests: [a, b, ...(kinds in (base ?? {}) ? [viaBuild] : [])].map((file) => ({ file, complete: partial !== true || file !== b, preconditions: [] })),
      modules: [['src/a.ts', a], ['src/b.ts', b], ...(base === far ? [['src/mid.ts', a]] : base === globs ? [['src/parts.ts', a]] : base === viewed ? [['src/view.vue', a]] : kinds in (base ?? {}) ? [[copy, viaBuild]] : [])].map(([file, test]) => ({
        file: file!, instrumented: true, sourceDigest: digestString(two), blocks: file === copy && copied !== true ? [{ ordinal: 0, kind: 'module' as const, name: '', path: 'module', startLine: 1, endLine: 1, source: true, digest: digestString(copy), testFiles: [viaBuild] }] : [
          { ordinal: 0, kind: 'module', name: file!, path: 'module', startLine: 1, endLine: 6, source: true, digest: digestString(file!), testFiles: [test!] },
          { ordinal: 1, kind: 'function', name: 'first', path: 'first', startLine: 1, endLine: 3, source: true, digest: digestString('first'), testFiles: [test!] },
          { ordinal: 2, kind: 'function', name: 'second', path: 'second', startLine: 4, endLine: 6, source: true, digest: digestString('second'), testFiles: [] },
          ...(branch === true ? [{ ordinal: 3, owner: 1, kind: 'branch' as const, name: 'if', path: 'first/if', startLine: 2, endLine: 2, source: true, digest: digestString('if'), testFiles: [] }] : []),
        ],
      })),
    });
    if (kinds in (base ?? {})) { mkdirSync(join(root, dirname(copy))); writeFileSync(join(root, copy), 'export {};\n'); }
    const ran = (files: readonly string[]) => ({ files, dirtyTexts: {} });
    if (stood !== undefined) writeFileSync(journal.replace(/\.bin$/u, '.runs.json'), JSON.stringify({ commit, standing: [{ commit: stood === 'lost' ? `${'0'.repeat(39)}1` : earlier, ...ran([b]), ...runs?.b }], landings: [{ ...ran([a]), ...runs?.a }], files: runs?.files }));
    if (broken !== undefined) writeFileSync(journal, broken === 'text' ? 'not a record' : withoutASet(readFileSync(journal)));
    if (torn !== undefined) writeFileSync(journal.replace(/\.bin$/u, '.runs.json'), torn);
    if (lock !== undefined) writeFileSync(join(dirname(dirname(dirname(journal))), 'source-index.bin.follow-ups'), lock);
    if (mainline !== undefined) {
      for (const [file, text] of Object.entries(mainline)) writeFileSync(join(root, file), text);
      git('add', '--', ...Object.keys(mainline));
      git('commit', '-qm', 'theirs');
      git('update-ref', 'refs/remotes/origin/main', 'HEAD');
      git('symbolic-ref', 'refs/remotes/origin/HEAD', 'refs/remotes/origin/main');
      git('switch', '-qc', 'topic');
    }
    if (sealed === 'older') execFileSync(process.execPath, [fileURLToPath(new URL('../../dist/bin.js', import.meta.url)), 'select', '--suite', 'unit'], { cwd: root, stdio: 'pipe' });
    for (const [file, text] of Object.entries(edit)) if (text === null) rmSync(join(root, file)); else writeFileSync(join(root, file), text);
    if (mode !== undefined) chmodSync(join(root, mode), 0o755);
    if (nested !== undefined) git('init', '--quiet', nested);
    const { native, byNode } = commands(root, 'false', from);
    if (sealed !== undefined) execFileSync('chmod', ['-R', 'a-w', cache]);
    legs(root, args);
    for (const format of ['json', 'plain']) {
      const asked = ['select', '--suite', 'unit', '--format', format, ...args];
      const actual = native(asked);
      if (unread !== undefined && format === 'json') expect((JSON.parse(actual.stdout) as { unread: unknown }).unread).toEqual(unread);
      const expected = byNode(asked);
      expect(expected.status, expected.stderr).toBe(0);
      if (format === 'json') expect((JSON.parse(expected.stdout) as { skip: unknown }).skip).toEqual(skip);
      expect([actual.status, actual.stdout, actual.stderr]).toEqual([expected.status, expected.stdout, expected.stderr]);
    }
  } finally {
    process.chdir(previous);
    if (sealed !== undefined) execFileSync('chmod', ['-R', 'u+w', cache]);
    rmSync(root, { recursive: true, force: true });
  }
});

/** `record` with the first set of tests it stores spelled in a way no build writes. */
function withoutASet(record: Buffer): Buffer {
  const start = 4 + record.readUInt32LE(0);
  const { sections } = JSON.parse(record.toString('utf8', 4, start).replace(/\0+$/u, '')) as { sections: readonly { name: string; offset: number }[] };
  record[start + sections.find(({ name }) => name === 'sets.blob')!.offset] = 0xff;
  return record;
}
