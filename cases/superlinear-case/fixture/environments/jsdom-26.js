// A Vitest environment on jsdom 26, which `jest-environment-jsdom` 30 ships: through version 31, every insert
// rebuilds each live list (`childNodes`, `children`) its parent has handed out. Laid out as the package
// `vitest-environment-jsdom-26`: the `@vitest-environment` pragma reads word characters and hyphens, never a path.
import { JSDOM } from 'jsdom-26';
import { populateGlobal } from 'vitest/runtime';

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
