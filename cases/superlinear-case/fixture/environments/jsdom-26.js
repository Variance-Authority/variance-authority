// A Vitest environment on jsdom 26, which `jest-environment-jsdom` 30 ships: up to that version, every insert
// rebuilds each live list (`childNodes`, `children`) its parent has handed out. Laid out as the package
// `vitest-environment-jsdom-26`, because a file's `@vitest-environment` names a package, never a path.
import { createRequire } from 'node:module';
import { populateGlobal } from 'vitest/runtime';

const { JSDOM } = createRequire(import.meta.url)('jsdom-26');

export default {
  name: 'jsdom-26',
  viteEnvironment: 'client',
  setup(global) {
    const dom = new JSDOM('<!DOCTYPE html><html><body></body></html>', { pretendToBeVisual: true, url: 'http://localhost/' });
    const { keys, originals } = populateGlobal(global, dom.window, { bindFunctions: true });
    return {
      teardown(global) {
        for (const key of keys) delete global[key];
        for (const [key, value] of originals) global[key] = value;
        dom.window.close();
      },
    };
  },
};
