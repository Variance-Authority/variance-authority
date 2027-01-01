import { mkdirSync, mkdtempSync, realpathSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/** The checkout, whose `node_modules` the fixture application borrows. */
export const REPO = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');

const page = (mount: string, entry: string): string =>
  `<!doctype html><html><body>${mount}<script type="module" src="/src/${entry}"></script></body></html>`;

/**
 * A Vue application of compiled single-file components, and the pages that mount it.
 *
 * `title` marks each element a test looks for, because it survives
 * normalization. `src/other/Badge.vue` shares its name with `src/Badge.vue` on
 * purpose: a name alone cannot say which of the two rendered.
 */
const FILES: Readonly<Record<string, string>> = {
  'index.html': page('<div id="app"></div>', 'main.js'),
  'slow.html': page('<div id="app"></div>', 'slow.js'),
  'both.html': page('<main id="page"><div id="vue"></div><div id="react"></div></main>', 'both.jsx'),

  'src/Badge.vue':
    '<script setup>\ndefineProps({ label: String });\n</script>\n' +
    '<template><b title="badge">{{ label }}</b></template>\n',
  'src/other/Badge.vue':
    '<script setup>\ndefineProps({ label: String });\n</script>\n' +
    '<template><b title="other badge">{{ label }}</b></template>\n',
  'src/Card.vue':
    '<script setup>\ndefineProps({ heading: String });\n</script>\n' +
    '<template><section title="card"><h2 title="heading">{{ heading }}</h2><slot /></section></template>\n',
  'src/Modal.vue':
    "<script setup>\nimport Badge from './other/Badge.vue';\n</script>\n" +
    '<template><Teleport to="body"><div title="modal"><Badge label="nine" /><slot /></div></Teleport></template>\n',
  'src/Options.vue':
    "<script>\nexport default { name: 'NamedByOption' };\n</script>\n" +
    '<template><em title="options">by option</em></template>\n',
  'src/App.vue': [
    '<script setup>',
    "import Badge from './Badge.vue';",
    "import Card from './Card.vue';",
    "import Modal from './Modal.vue';",
    "import Options from './Options.vue';",
    '</script>',
    '<template>',
    '  <main title="page">',
    '    <div id="opener">',
    '      <Card heading="Totals"><Badge label="ready" /><span title="slotted">plain</span></Card>',
    '      <Modal><u title="in modal">passed in</u></Modal>',
    '    </div>',
    '    <div id="sibling"><Options /></div>',
    '  </main>',
    '</template>',
  ].join('\n'),
  'src/main.js':
    "import { createApp } from 'vue';\nimport App from './App.vue';\ncreateApp(App).mount('#app');\n",

  // `?ms=` is how long the component keeps its boundary waiting.
  'src/Slow.vue':
    '<script setup>\n' +
    "const ms = Number(new URLSearchParams(location.search).get('ms'));\n" +
    'await new Promise((done) => setTimeout(done, ms));\n' +
    '</script>\n<template><p title="arrived">ready</p></template>\n',
  'src/Page.vue':
    "<script setup>\nimport Slow from './Slow.vue';\n</script>\n" +
    '<template><main title="page"><Suspense><Slow />' +
    '<template #fallback><p title="skeleton">one moment</p></template></Suspense></main></template>\n',
  'src/slow.js':
    "import { createApp } from 'vue';\nimport Page from './Page.vue';\ncreateApp(Page).mount('#app');\n",

  'src/both.jsx': [
    "import { createApp } from 'vue';",
    "import { createRoot } from 'react-dom/client';",
    "import Options from './Options.vue';",
    'function Island() { return <i title="island">react</i>; }',
    "createApp(Options).mount('#vue');",
    "createRoot(document.getElementById('react')).render(<Island />);",
  ].join('\n'),

  'vite.config.mjs': [
    "import vue from '@vitejs/plugin-vue';",
    'export default {',
    '  plugins: [vue()],',
    "  oxc: { jsx: { runtime: 'automatic' } },",
    "  resolve: { dedupe: ['react', 'react-dom', 'vue'] },",
    "  optimizeDeps: { include: ['vue', 'react', 'react/jsx-dev-runtime', 'react-dom/client'] },",
    "  build: { rollupOptions: { input: ['index.html', 'slow.html'] } },",
    '};',
  ].join('\n'),
};

/**
 * Writes the application into a directory of its own and answers where.
 * `realpath` first, because macOS's `tmpdir()` is a symlink and Vite resolves
 * its own root.
 */
export function writeVueApp(): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'variance-vue-')));
  for (const [file, text] of Object.entries(FILES)) {
    mkdirSync(dirname(join(root, file)), { recursive: true });
    writeFileSync(join(root, file), text);
  }
  symlinkSync(join(REPO, 'node_modules'), join(root, 'node_modules'), 'dir');
  return root;
}
