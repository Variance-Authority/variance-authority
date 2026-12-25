import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { OTHER, TOTAL, branchedAt, landed, mainlineAt } from './mainline-ahead.fixture.js';
import { git, selectedIn } from './mainline-fixture.js';
import { npmLock } from './select-install-fixture.js';

/**
 * A branch cut past the record its mainline published. The commits between the
 * two charge tests of their own, and a test they charge that nothing on the
 * branch can reach is the mainline's to run: its result would be the same on
 * the branch as on the mainline.
 */

let home: string;
const cwd = process.cwd();

beforeEach(async () => {
  home = await mkdtemp(join(tmpdir(), 'variance-mainline-owned-'));
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', join(home, 'ci-cache'));
});

afterEach(async () => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
  await rm(home, { recursive: true, force: true });
});

const mainline = (recorded?: Parameters<typeof mainlineAt>[1]) => mainlineAt(home, recorded);
const branched = (origin: string, file: string, source: string | undefined) => branchedAt(home, origin, file, source);

const CHEAPER = { 'src/total.ts': TOTAL.replace('0.9', '0.8') };
const DEARER = OTHER.replace('+ 1', '+ 2');

describe('`variance select` on a branch cut past the record its mainline published', () => {
  it('leaves a test only the mainline\'s commits reach to the mainline, and says how many and between which commits', async () => {
    const ci = await mainline();
    await landed(ci.dir, CHEAPER);
    const clone = await branched(ci.origin, 'src/other.ts', DEARER);

    const here = await selectedIn(clone);

    // Plain output is what to skip.
    expect(here.out).toBe('test/total.test.ts\n');
    const base = await git(clone, 'merge-base', 'HEAD', 'origin/main');
    expect(here.err).toContain(`1 test file is left to the mainline, whose commits from ${ci.recorded.slice(0, 12)} to ${base.slice(0, 12)}`);
  });

  it('runs a test the mainline\'s commits reach when the mainline connected it to what the branch changes', async () => {
    const ci = await mainline();
    await landed(ci.dir, { 'src/total.ts': "import { other } from './other';\nexport const total = (price: number): number => other(price) * 0.9;\n" });
    const clone = await branched(ci.origin, 'src/other.ts', DEARER);

    expect((await selectedIn(clone)).out).toBe('');
  });

  it('runs a test whose configuration the mainline moved onto a setup file the branch changes', async () => {
    // The configuration names its setup file by string, so no import connects the two.
    const ci = await mainline({ files: { 'vitest.config.ts': 'export default {};\n' }, preconditions: ['vitest.config.ts'] });
    await landed(ci.dir, {
      'vitest.config.ts': "export default { test: { setupFiles: ['./test/setup.ts'] } };\n",
      'test/setup.ts': 'export const seed = 1;\n',
    });
    const clone = await branched(ci.origin, 'test/setup.ts', 'export const seed = 2;\n');

    expect((await selectedIn(clone)).out).not.toContain('test/total.test.ts');
  });

  it('runs a test whose setup file imports what the branch changes', async () => {
    const setup = "import './seed';\n";
    const ci = await mainline({ files: { 'test/setup.ts': setup, 'test/seed.ts': 'export const seed = 1;\n' }, preconditions: ['test/setup.ts'] });
    await landed(ci.dir, CHEAPER);
    const clone = await branched(ci.origin, 'test/seed.ts', 'export const seed = 2;\n');

    expect((await selectedIn(clone)).out).not.toContain('test/total.test.ts');
  });

  it('runs a test when the mainline changed a file whose computed load may reach what the branch changes', async () => {
    const loads = (rate: string) => `export async function total(name: string): Promise<number> {\n  return (await import(\`./\${name}\`)).run(${rate});\n}\n`;
    const ci = await mainline({ total: loads('0.9'), files: { 'src/x.ts': 'export const run = (price: number) => price;\n' } });
    await landed(ci.dir, { 'src/total.ts': loads('0.8') });
    const clone = await branched(ci.origin, 'src/x.ts', 'export const run = (price: number) => price * 2;\n');

    expect((await selectedIn(clone)).out).not.toContain('test/total.test.ts');
  });

  const LOADS = 'export const load = async (name: string) => (await import(`./${name}`)).run;\n';
  const RUN = 'export const run = (price: number) => price;\n\n\n\nexport const big = (price: number) => price;\n';
  const BIG = `${RUN.slice(0, -2)} * 2;\n`;
  const DECLARED = `/// <depends path="./w.ts" />\n${LOADS}`;
  const PASSES = "import { target } from './target';\nexport const load = () => import(`./${NAME}`);\n";
  const PASSED_ON = "import { load } from './load';\nexport const total = async (price: number) => (await load()).run(price);\n";
  const loading = (name: string) => `import { load } from './load';\nexport const total = async (price: number) => (await load('${name}'))(price);\n`;

  it.each([
    [
      'the mainline changed a test that loads a path built at run time',
      { files: { 'src/x.ts': RUN } },
      { 'test/total.test.ts': "it('totals', () => import(`../src/${'x'}`));\n" },
    ],
    [
      'the mainline added a module that loads a path built at run time',
      { files: { 'src/x.ts': RUN } },
      { 'src/load.ts': LOADS, 'src/total.ts': loading('x') },
    ],
    [
      'the mainline changed the value a path built at run time is read from',
      {
        total: "import { target } from './target';\nexport const total = async (price: number) => (await import(`./${target}`)).run(price);\n",
        files: { 'src/x.ts': RUN },
        entered: { 'src/target.ts': "export const target = 'w';\n" },
      },
      { 'src/target.ts': "export const target = 'x';\n" },
    ],
    [
      'the mainline changed that value, and a module the record holds no run of passes it to the load',
      { total: PASSED_ON, files: { 'src/x.ts': RUN, 'src/target.ts': "export const target = 'w';\n", 'src/load.ts': PASSES.replace('NAME', 'target') } },
      { 'src/target.ts': "export const target = 'x';\n" },
    ],
    [
      'the mainline changed the function that builds the path, and the record holds no run of it or of the load',
      { total: PASSED_ON, files: { 'src/x.ts': RUN, 'src/target.ts': "export function target(): string {\n  return 'w';\n}\n", 'src/load.ts': PASSES.replace('NAME', 'target()') } },
      { 'src/target.ts': "export function target(): string {\n  return 'x';\n}\n" },
    ],
    [
      'the mainline changed a global that a module the record holds no run of builds the path from',
      { total: PASSED_ON, files: { 'src/x.ts': RUN, 'src/target.ts': "globalThis.name = 'w';\n", 'src/load.ts': PASSES.replace('{ target } from ', '').replace('NAME', 'globalThis.name') } },
      { 'src/target.ts': "globalThis.name = 'x';\n" },
    ],
    [
      'the mainline gave a module the test loads a function that loads a path built at run time',
      { total: "import { rate } from './load';\nexport const total = (price: number) => price * rate;\n", files: { 'src/x.ts': RUN }, entered: { 'src/load.ts': 'export const rate = 1;\n' } },
      { 'src/load.ts': `export const rate = 1;\n${LOADS}`, 'src/total.ts': loading('x') },
    ],
    [
      'the test ran the file the branch changes, through a load the mainline left alone, and not the function changed',
      { total: loading('x'), files: { 'src/load.ts': LOADS }, entered: { 'src/x.ts': RUN } },
      { 'src/total.ts': loading('x').replace('(price);', '(price * 10);') },
    ],
    [
      'the mainline made a module the test loads by a path built at run time import the file the branch changes',
      { total: loading('y'), files: { 'src/load.ts': LOADS, 'src/x.ts': RUN }, entered: { 'src/y.ts': RUN } },
      { 'src/y.ts': "import { big } from './x';\nexport const run = (price: number) => big(price);\n" },
    ],
    [
      'the mainline gave a module the test had not run a load of a path built at run time, and made the test import it',
      { files: { 'src/x.ts': RUN, 'src/load.ts': 'export const rate = 1;\n' } },
      { 'src/load.ts': `export const rate = 1;\n${LOADS}`, 'src/total.ts': loading('x') },
    ],
    [
      'the mainline did so through a module it left alone',
      { files: { 'src/x.ts': RUN, 'src/load.ts': 'export const rate = 1;\n', 'src/mid.ts': "export * from './load';\n" } },
      { 'src/load.ts': `export const rate = 1;\n${LOADS}`, 'src/total.ts': loading('x').replace('./load', './mid') },
    ],
    [
      'the mainline added a component no reader here opens, which imports it',
      { files: { 'src/x.ts': RUN } },
      { 'src/view.vue': "<script setup>\nimport { big } from './x';\n</script>\n", 'src/total.ts': `import './view.vue';\n${TOTAL}` },
    ],
    [
      'the module the mainline added declares one of the two paths it builds at run time',
      { files: { 'src/w.ts': RUN, 'src/x.ts': RUN } },
      { 'src/load.ts': `/// <depends path="./w.ts" />\n${LOADS}${LOADS.replace('load', 'other')}`, 'src/total.ts': loading('x') },
    ],
    [
      'the mainline changed the load a test ran, in a module that declares one of its two paths',
      { total: loading('y'), files: { 'src/w.ts': RUN, 'src/x.ts': RUN, 'src/y.ts': RUN }, entered: { 'src/load.ts': DECLARED } },
      { 'src/load.ts': DECLARED.replace('.run;', '.big;') },
    ],
  ])('runs a test the mainline\'s commits reach when %s', async (_why, recorded, moved) => {
    const ci = await mainline(recorded);
    await landed(ci.dir, moved);
    const clone = await branched(ci.origin, 'src/x.ts', BIG);

    expect((await selectedIn(clone)).out).not.toContain('test/total.test.ts');
  });

  it('runs a test the mainline\'s commits reach when the branch changes a component imported by one the mainline added', async () => {
    const ci = await mainline({ files: { 'src/inner.vue': '<template>1</template>\n' } });
    await landed(ci.dir, { 'src/view.vue': "<script setup>\nimport Inner from './inner.vue';\n</script>\n", 'src/total.ts': `import './view.vue';\n${TOTAL}` });
    const clone = await branched(ci.origin, 'src/inner.vue', '<template>2</template>\n');

    expect((await selectedIn(clone)).out).not.toContain('test/total.test.ts');
  });

  it('leaves a test to the mainline when the load that reaches the mainline\'s change declares its path, in a module the mainline left alone', async () => {
    const ci = await mainline({ total: loading('w'), files: { 'src/x.ts': RUN }, entered: { 'src/load.ts': DECLARED, 'src/w.ts': 'export const rate = 1;\nexport const run = (price: number) => price * rate;\n' } });
    await landed(ci.dir, { 'src/w.ts': 'export const rate = 2;\nexport const run = (price: number) => price * rate;\n' });
    const clone = await branched(ci.origin, 'src/x.ts', BIG);

    expect((await selectedIn(clone)).out).toContain('test/total.test.ts\n');
  });

  it('leaves a test to the mainline when a module it does not import passes the changed value to a load of a path built at run time', async () => {
    const ci = await mainline({
      total: "import { target } from './target';\nexport const total = (price: number) => `${price} ${target}`;\n",
      files: { 'src/x.ts': RUN, 'src/target.ts': "export const target = 'w';\n", 'src/load.ts': PASSES.replace('NAME', 'target') },
    });
    await landed(ci.dir, { 'src/target.ts': "export const target = 'x';\n" });
    const clone = await branched(ci.origin, 'src/x.ts', BIG);

    expect((await selectedIn(clone)).out).toContain('test/total.test.ts\n');
  });

  it('leaves a test to the mainline when it ran a file with a load of a path built at run time, and the mainline changed another part of it', async () => {
    const both = (rate: string) => `${LOADS}\n\n\nexport function tax(price: number): number {\n  return price * ${rate};\n}\n`;
    const ci = await mainline({ total: loading('y'), files: { 'src/x.ts': RUN, 'src/y.ts': RUN }, entered: { 'src/load.ts': both('0.1') } });
    await landed(ci.dir, { 'src/load.ts': both('0.2'), 'src/total.ts': `${loading('y')}// Dearer.\n` });
    const clone = await branched(ci.origin, 'src/x.ts', BIG);

    expect((await selectedIn(clone)).out).toContain('test/total.test.ts\n');
  });

  it('leaves a test to the mainline when the load that may reach the branch\'s change is in a part the test had not run, of a file it had', async () => {
    // The record says the test entered the file, not that it never ran this part, so the push to the mainline is what runs it.
    const both = (path: string) => `${LOADS}\n\n\nexport const other = async () => (await import(${path})).run;\n`;
    const ci = await mainline({ total: loading('y'), files: { 'src/x.ts': RUN, 'src/y.ts': RUN }, entered: { 'src/load.ts': both("'./y'") } });
    await landed(ci.dir, {
      'src/load.ts': both("`./${'x'}`"),
      'src/total.ts': "import { other } from './load';\nexport const total = async (price: number) => (await other())(price);\n",
    });
    const clone = await branched(ci.origin, 'src/x.ts', BIG);

    expect((await selectedIn(clone)).out).toContain('test/total.test.ts\n');
  });

  it('leaves nothing to the mainline when the branch deletes a code file, which the graph then does not hold', async () => {
    const ci = await mainline({ files: { 'src/gone.ts': 'export const gone = 1;\n' } });
    await landed(ci.dir, CHEAPER);
    const clone = await branched(ci.origin, 'src/gone.ts', undefined);

    expect((await selectedIn(clone)).out).not.toContain('test/total.test.ts');
  });

  it.each(['seed.sh', 'budget.json', 'check.yml'])('leaves a test to the mainline when no test reads the %s the branch changes beside its code', async (file) => {
    const ci = await mainline({ files: { [file]: '{ "a": 1 }\n' } });
    await landed(ci.dir, CHEAPER);
    const clone = await branched(ci.origin, 'src/other.ts', DEARER);
    await writeFile(join(clone, file), '{ "a": 2 }\n');

    expect((await selectedIn(clone)).out).toBe('test/total.test.ts\n');
  });

  it.each([
    ['the record holds', { entered: { 'src/rates.json': '{ "a": 1 }\n' } }],
    ['a test declares as a precondition', { files: { 'src/rates.json': '{ "a": 1 }\n' }, preconditions: ['src/rates.json'] }],
    ['the suite declares in `before`', { files: { 'src/rates.json': '{ "a": 1 }\n' }, before: ['src/rates.json'] }],
    ['the test\'s module imports', { total: `import './rates.json';\n${TOTAL}`, files: { 'src/rates.json': '{ "a": 1 }\n' } }, { 'src/total.ts': `import './rates.json';\n${CHEAPER['src/total.ts']}` }],
  ])('runs a test the mainline\'s commits reach when the branch changes a data file %s', async (_why, recorded, moved = CHEAPER) => {
    const ci = await mainline(recorded);
    await landed(ci.dir, moved);
    const clone = await branched(ci.origin, 'src/rates.json', '{ "a": 2 }\n');

    expect((await selectedIn(clone)).out).not.toContain('test/total.test.ts');
  });

  it('leaves nothing to the mainline when the branch undoes what the mainline did to a file the suite rests on', async () => {
    // From the record the setup file has not moved, and the mainline's own run has the setup this branch took back.
    const seed = 'export const seed = 1;\n';
    const ci = await mainline({ before: ['test/setup.ts'], files: { 'test/setup.ts': seed } });
    await landed(ci.dir, { ...CHEAPER, 'test/setup.ts': 'export const seed = 2;\n' });
    const clone = await branched(ci.origin, 'test/setup.ts', seed);

    expect((await selectedIn(clone)).out).not.toContain('test/total.test.ts');
  });

  it.each([
    ['package-lock.json', npmLock('1.3.0'), npmLock('1.4.0')],
    ['package.json', '{ "dependencies": { "a": "1.3.0" } }\n', '{ "dependencies": { "a": "1.4.0" } }\n'],
  ])('leaves nothing to the mainline when the branch undoes what the mainline did to %s', async (file, before, after) => {
    const ci = await mainline({ files: { 'package-lock.json': npmLock('1.3.0'), [file]: before } });
    await landed(ci.dir, { ...CHEAPER, [file]: after });
    const clone = await branched(ci.origin, file, before);

    expect((await selectedIn(clone)).out).not.toContain('test/total.test.ts');
  });

  it('leaves nothing to the mainline when the branch changes a package.json a module imports, which the graph holds', async () => {
    const at = (version: string) => `{ "dependencies": { "a": "${version}" } }\n`;
    const ci = await mainline({ files: { 'package-lock.json': npmLock('1.3.0'), 'package.json': at('1.3.0'), 'src/version.ts': "import '../package.json';\n" } });
    await landed(ci.dir, { ...CHEAPER, 'package.json': at('1.4.0') });
    const clone = await branched(ci.origin, 'package.json', at('1.3.0'));

    expect((await selectedIn(clone)).out).not.toContain('test/total.test.ts');
  });
});
