import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EXIT_CLEAN } from '../exit.js';
import { checkout, run } from './ask-packages.fixture.js';
import { treeAt } from './source-tree.js';

/**
 * `variance ask uses` over an importer that is a `.vue` or a `.svelte` file. It
 * is listed as any module is, at its lines in the file and not in its script.
 * And what its style asks for in vain counts as a stylesheet's does.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-component-uses-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

describe('variance ask uses over a component file', () => {
  it('lists a Vue and a Svelte component that import the name, each at its own lines', async () => {
    checkout({
      'packages/lib/src/greet.ts': "export const greet = (name: string) => name;\n",
      'packages/lib/src/Card.vue': [
        '<template>',
        '  <p>{{ said }}</p>',
        '</template>',
        '',
        '<script setup lang="ts">',
        "import { greet } from './greet';",
        "const said = greet('vue');",
        '</script>',
        '',
      ].join('\n'),
      'packages/lib/src/Hello.svelte': [
        '<script module>',
        "  import { greet } from './greet';",
        '</script>',
        '<script lang="ts">',
        '  export let name: string;',
        '  const said = greet(name);',
        '</script>',
        '<p>{said}</p>',
        '',
      ].join('\n'),
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const { code, out } = await run(['ask', 'uses', '--name', 'greet']);
    expect(code).toBe(EXIT_CLEAN);
    expect(out).toMatch(/^packages\/lib\/src\/Card\.vue:6; used on line 7$/m);
    expect(out).toMatch(/^packages\/lib\/src\/Hello\.svelte:2; used on line 6$/m);
  });
});

describe('a component style that asks for what a workspace package does not hold', () => {
  it('counts as a file with a missing local import, as the same line in a stylesheet does', async () => {
    const line = "@use '~@t/look/gone';";
    checkout({
      'packages/look/package.json': JSON.stringify({ name: '@t/look', exports: {} }),
      'packages/lib/src/Card.vue': ['<style lang="scss">', line, '</style>', ''].join('\n'),
      'packages/lib/src/Hello.svelte': ['<style lang="scss">', line, '</style>', ''].join('\n'),
      'packages/lib/src/card.scss': `${line}\n`,
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const tree = await treeAt(process.cwd());
    const missing = (file: string) => tree.walk([file], false).projectPackages([{ directory: 'packages/look', name: '@t/look' }]).unresolved;
    expect(['card.scss', 'Card.vue', 'Hello.svelte'].map((name) => missing(`packages/lib/src/${name}`))).toEqual([1, 1, 1]);
  });
});
