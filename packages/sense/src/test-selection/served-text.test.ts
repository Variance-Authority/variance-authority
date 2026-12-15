/**
 * What a build reads below Node takes from a `variance janus` run: the served
 * text of a file, and a refusal naming a file the checkout added. Both run in
 * the process that builds, so they are called here as that process calls them.
 */

import { afterEach, describe, expect, it, vi } from 'vitest';
import rstestLoader from './rstest-loader.js';
import { refuseAddedFound } from './served-text.js';

const KEY = Symbol.for('variance-authority.janus.served');
const found = vi.fn();

function serving(texts: Readonly<Record<string, string>>): void {
  (globalThis as Record<symbol, unknown>)[KEY] = { text: (file: string) => texts[file], peek: (file: string) => texts[file], found };
}

afterEach(() => {
  delete (globalThis as Record<symbol, unknown>)[KEY];
  found.mockReset();
});

/** The one hook the plugin taps, holding the handler it gave. */
function compiler() {
  let resolved: ((data: { createData?: { resource?: string } }) => void) | undefined;
  const factory = { hooks: { afterResolve: { tap: (_name: string, handler: typeof resolved) => void (resolved = handler) } } };
  return { hooks: { normalModuleFactory: { tap: (_name: string, handler: (made: typeof factory) => void) => handler(factory) } }, resolve: (data: { createData?: { resource?: string } }) => resolved!(data) };
}

describe('refuseAddedFound', () => {
  it('leaves a configuration as it was where no run serves a text', () => {
    const config = { plugins: ['own'], cache: true, experiments: { cache: { type: 'persistent' } } };

    refuseAddedFound(config);

    expect(config).toEqual({ plugins: ['own'], cache: true, experiments: { cache: { type: 'persistent' } } });
  });

  it('turns the build cache off and tells the run each module Rspack resolved, by its file, where a run serves one', () => {
    serving({});
    const config: { plugins?: unknown[]; cache?: unknown; experiments?: { cache?: unknown } } = { plugins: ['own'], cache: true, experiments: { cache: { type: 'persistent' } } };

    refuseAddedFound(config);
    const made = compiler();
    (config.plugins![1] as { apply: (compiler: unknown) => void }).apply(made);
    made.resolve({ createData: { resource: '/repo/src/data.json?raw' } });
    made.resolve({ createData: {} });
    made.resolve({});

    expect([config.plugins![0], config.cache, config.experiments?.cache]).toEqual(['own', false, false]);
    expect(found.mock.calls).toEqual([['/repo/src/data.json']]);
  });
});

describe('the Rstest selection loader', () => {
  it('builds the text a run serves, and marks the module not cacheable, where no selection runs', () => {
    serving({ '/repo/src/value.js': 'export const value = 2;\n' });
    const cacheable = vi.fn();
    let built: string | undefined;

    rstestLoader.call({ resourcePath: '/repo/src/value.js?x', cacheable, getOptions: () => ({ coverageFile: '/nowhere/coverage.bin' }), callback: (error: Error | null, code?: string) => void (error === null ? (built = code) : expect.unreachable(error.message)) } as never, 'export const value = 1;\n');

    expect([built, cacheable.mock.calls]).toEqual(['export const value = 2;\n', [[false]]]);
  });
});
