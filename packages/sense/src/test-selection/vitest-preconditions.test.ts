import { mkdtemp, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { UserConfig } from 'vitest/config';
import { decodeTestCoverage } from './format.js';
import { withTestSelection } from './vitest.js';

interface Resolved {
  readonly configFile: string | undefined;
  readonly configFileDependencies: readonly string[];
  readonly root?: string;
  readonly test?: { readonly setupFiles?: readonly string[] };
}

interface Seam {
  readonly plugin: {
    configResolved(config: Resolved): void;
    configureVitest?(context: object): void;
    transform?: { handler(code: string, file: string): { code: string } | null };
  };
  /** Vite resolves the configuration, Vitest takes the project into the run, and the run starts with a file of it. */
  readonly resolved: (config: Resolved, globalSetup?: readonly string[], participates?: boolean) => void;
  readonly finish: () => Promise<readonly string[]>;
}

let root: string;

beforeEach(async () => {
  root = await mkdtemp(resolve(tmpdir(), 'variance-vitest-preconditions-'));
  for (const file of ['case.test.ts', 'setup.ts', 'vitest.config.ts', 'shared.ts']) {
    await writeFile(resolve(root, file), `// ${file}\n`, 'utf8');
  }
  // A run whose test files instrumented nothing says so, and nothing here
  // instruments: the preconditions are the whole of what is asked.
  vi.spyOn(console, 'warn').mockImplementation(() => {});
});

afterEach(async () => {
  vi.restoreAllMocks();
  await rm(root, { recursive: true, force: true });
});

/** The seam's own setup shim, which it writes under the root for every run. */
function setupShim(): string[] {
  return readdirSync(resolve(root, '.variance-authority'))
    .filter((name) => name.startsWith('test-selection-setup-'))
    .map((name) => resolve(root, '.variance-authority', name));
}

/** Configure the seam, and read back the preconditions its recorded run lists. */
function seam(config: UserConfig, probeSetupInputs = false): Seam {
  const coverageFile = resolve(root, 'coverage.bin');
  const configured = withTestSelection(config, { root, coverageFile, include: () => probeSetupInputs, placement: 'before-transforms' });
  const reporter = (configured.test!.reporters as unknown as Array<{
    onFinished(files: readonly unknown[]): Promise<void>;
  }>).at(-1)!;
  const plugin = (configured.plugins as unknown as Array<Seam['plugin'] & { name: string }>).find(({ name }) => name === 'variance-authority:test-selection' || name === 'variance-authority:test-selection-config')!;
  return {
    plugin,
    resolved: (config, globalSetup = [], participates = true) => {
      plugin.configResolved(config);
      const project = { config: { globalSetup } };
      const reporters: Array<{ onTestRunStart(specifications: readonly object[]): void }> = [];
      plugin.configureVitest?.({ vitest: { config: { reporters, project: [] }, projects: [] }, project });
      for (const pushed of reporters) pushed.onTestRunStart(participates ? [{ project }] : []);
    },
    finish: async () => {
      await reporter.onFinished([{ filepath: resolve(root, 'case.test.ts'), tasks: [] }]);
      const [test] = decodeTestCoverage(await readFile(coverageFile)).tests;
      return test!.preconditions.map((precondition) => precondition.name).sort();
    },
  };
}

/** Keep the controller's collector apart from the one recording the test. */
function inController(run: () => void): void {
  vi.stubGlobal('__VA__', undefined);
  try {
    run();
  } finally {
    vi.unstubAllGlobals();
  }
}

describe('the configuration a Vitest run rests on', () => {
  it('is the config file Vite loaded and the local modules it bundled, beside the setup files', async () => {
    const { resolved, finish } = seam({ test: { setupFiles: ['./setup.ts'] } });

    // Read from the resolved config, where the seam's own shim sits first and
    // is no precondition of anybody's, and a package is no file of the project's.
    resolved({
      configFile: resolve(root, 'vitest.config.ts'),
      configFileDependencies: [resolve(root, 'vitest.config.ts'), resolve(root, 'shared.ts')],
      root,
      test: { setupFiles: [...setupShim(), './setup.ts', 'dotenv/config'] },
    });

    expect(await finish()).toEqual(['case.test.ts', 'setup.ts', 'shared.ts', 'vitest.config.ts']);
  });

  it('records a dependency first loaded by global setup as a precondition', async () => {
    const { plugin, resolved, finish } = seam({}, true);
    const setup = resolve(root, 'setup.ts');
    const input = resolve(root, 'shared.ts');
    const code = 'const setupValue = () => 1; setupValue();\n';
    await writeFile(input, code, 'utf8');
    inController(() => {
      resolved({ configFile: undefined, configFileDependencies: [] }, [setup, resolve(root, 'missing.ts')]);
      const dependency = plugin.transform?.handler(code, input);
      if (dependency === null || dependency === undefined) throw new Error('global setup input was not probed');
      new Function(dependency.code)();
    });

    expect(await finish()).toEqual(['case.test.ts', 'setup.ts', 'shared.ts']);
  });

  it('leaves a module global setup loads from outside the checkout out of the preconditions', async ({ onTestFinished }) => {
    const { plugin, resolved, finish } = seam({}, true);
    const outside = await mkdtemp(resolve(tmpdir(), 'variance-vitest-outside-'));
    onTestFinished(() => rm(outside, { recursive: true, force: true }));
    const input = resolve(outside, 'shared.ts');
    const code = 'const setupValue = () => 1; setupValue();\n';
    await writeFile(input, code, 'utf8');
    inController(() => {
      resolved({ configFile: undefined, configFileDependencies: [] }, [resolve(root, 'setup.ts')]);
      const dependency = plugin.transform?.handler(code, input);
      if (dependency !== null && dependency !== undefined) new Function(dependency.code)();
    });

    expect(await finish()).toEqual(['case.test.ts', 'setup.ts']);
  });

  it("leaves a project with no specifications out of the run's preconditions", async () => {
    const { resolved, finish } = seam({});
    inController(() => resolved({
      configFile: resolve(root, 'vitest.config.ts'),
      configFileDependencies: [resolve(root, 'shared.ts')],
      root,
      test: { setupFiles: ['./setup.ts'] },
    }, [resolve(root, 'setup.ts')], false));

    expect(await finish()).toEqual(['case.test.ts']);
  });

  it('is one file of the checkout when the runner names it through a link to the checkout', async ({ onTestFinished }) => {
    const { resolved, finish } = seam({});
    const linked = `${root}-linked`;
    await symlink(root, linked, 'dir');
    onTestFinished(() => rm(linked));

    resolved({
      configFile: resolve(linked, 'vitest.config.ts'),
      configFileDependencies: [resolve(root, 'vitest.config.ts'), resolve(linked, 'shared.ts')],
    });

    expect(await finish()).toEqual(['case.test.ts', 'shared.ts', 'vitest.config.ts']);
  });

  it('is the file that lists the projects, declared by a plugin that transforms nothing', async () => {
    const { plugin, resolved, finish } = seam({ test: { projects: ['packages/*'] } } as unknown as UserConfig);

    resolved({ configFile: resolve(root, 'vitest.config.ts'), configFileDependencies: [] });

    expect(plugin.transform).toBeUndefined();
    expect(await finish()).toEqual(['case.test.ts', 'vitest.config.ts']);
  });

  it('names no file when the configuration was handed over inline', async () => {
    const { resolved, finish } = seam({});

    resolved({ configFile: undefined, configFileDependencies: [] });

    expect(await finish()).toEqual(['case.test.ts']);
  });
});
