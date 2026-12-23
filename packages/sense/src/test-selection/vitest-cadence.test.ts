import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { withTestSelection, type TestSelectionOptions } from './vitest.js';

type Transform = { handler(code: string, id: string): { code: string } | null };

const TEST = "import { it } from 'vitest';\nit('adds', () => {\n  expect(1 + 1).toBe(2);\n});\n";

describe('a test file is cut at each statement of its tests, unless the run turns cuts off', () => {
  let root: string;
  beforeEach(async () => {
    root = await mkdtemp(resolve(tmpdir(), 'variance-cadence-'));
  });
  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  function transform(test: { root?: string; include?: string[]; includeSource?: string[]; exclude?: string[]; dir?: string } = {}, options: Partial<TestSelectionOptions> = {}): Transform {
    const configured = withTestSelection({ test }, { root, coverageFile: resolve(root, 'coverage.bin'), ...options });
    return (configured.plugins as unknown as Array<{ transform: Transform }>)[0]!.transform;
  }

  it('cuts a file the project counts as a test by default', () => {
    expect(transform().handler(TEST, resolve(root, 'src/add.test.ts'))!.code).toContain('  __vaC(3);expect(1 + 1)');
  });

  it('leaves a test file as it is when `cadence` is off', () => {
    expect(transform({}, { cadence: false }).handler(TEST, resolve(root, 'src/add.test.ts'))).toBeNull();
  });

  it('leaves a test file as it is under the `loads` recipe, which probes nothing a cut could be read against', () => {
    expect(transform({}, { mode: 'loads' }).handler(TEST, resolve(root, 'src/add.test.ts'))).toBeNull();
  });

  it('leaves a module built from a test file, such as its `?raw` text, uncut', () => {
    expect(transform().handler(TEST, `${resolve(root, 'src/add.test.ts')}?raw`)?.code ?? '').not.toContain('__vaC');
  });

  it('counts what `test.include` names as a test, under `test.dir`, and nothing else', () => {
    const cuts = transform({ dir: 'spec', include: ['**/*.check.js'] });
    expect(cuts.handler(TEST, resolve(root, 'spec/add.check.js'))!.code).toContain('__vaC(3);');
    expect(cuts.handler(TEST, resolve(root, 'src/add.test.ts'))).toBeNull();
  });

  it('reads `test.include` under `test.root`, and cuts nothing `test.exclude` names', () => {
    const cuts = transform({ root: resolve(root, 'pk'), include: ['spec/*.js'], exclude: ['spec/slow.js'] });
    expect(cuts.handler(TEST, resolve(root, 'pk/spec/add.js'))!.code).toContain('__vaC(3);');
    expect(cuts.handler(TEST, resolve(root, 'pk/spec/slow.js'))).toBeNull();
    expect(cuts.handler(TEST, resolve(root, 'spec/add.js'))).toBeNull();
  });

  it('cuts a source `test.includeSource` names only where it holds tests of its own', async () => {
    const own = `if (import.meta.vitest) {\n  const { it, expect } = import.meta.vitest;\n  it('adds', () => {\n    expect(1 + 1).toBe(2);\n  });\n}\n`;
    await Promise.all([writeFile(resolve(root, 'own.js'), own), writeFile(resolve(root, 'none.js'), TEST)]);
    const cuts = transform({ includeSource: ['*.js'] });
    expect(cuts.handler(own, resolve(root, 'own.js'))!.code).toContain('__vaC(4);');
    expect(cuts.handler(TEST, resolve(root, 'none.js'))).toBeNull();
  });
});
