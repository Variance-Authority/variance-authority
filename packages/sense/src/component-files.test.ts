import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scanRelations } from './test-support/scan.js';

const FILES: Readonly<Record<string, readonly string[]>> = {
  'src/Card.vue': [
    '<script setup lang="ts" generic="T extends Array<string>">',
    "import { price } from './price';",
    "import type { Money } from './money';",
    'const cast = <Money>price();',
    '</script>',
    '',
    '<template>',
    "  <p>import './not-asked-for' {{ cast }}</p>",
    '</template>',
    '',
    '<style lang="scss">',
    "@use './theme';",
    "p { background: url('./paper.png'); }",
    '</style>',
  ],
  'src/Counter.svelte': [
    '<script module>',
    "  export { price } from './price';",
    '</script>',
    '<script lang="ts">',
    "  import { money } from './money';",
    '  export let start: number = money;',
    '</script>',
    '',
    '<button>{start}</button>',
  ],
  'src/price.ts': ['export const price = () => 1;'],
  'src/money.ts': ['export type Money = number;', 'export const money = 1;'],
  'src/_theme.scss': ['p { color: red; }'],
  'src/theme.ts': ['export const theme = 1;'],
  'src/paper.png': [''],
};

describe('a component file, whose script and style are blocks of it', () => {
  let root: string;
  let records: Awaited<ReturnType<typeof scanRelations>>;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'va-component-files-'));
    for (const [file, lines] of Object.entries(FILES)) {
      await mkdir(dirname(join(root, file)), { recursive: true });
      await writeFile(join(root, file), `${lines.join('\n')}\n`);
    }
    records = await scanRelations({ root, dirs: ['src'] });
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const reached = (file: string) => records.find((record) => record.file === file)?.edges?.map((edge) => edge.to).sort();

  it('reaches what a Vue script imports, and by the rules of a stylesheet what its style asks for', () => {
    // `./theme` is the partial `_theme.scss` to a stylesheet, and `theme.ts` to a module.
    expect(reached('src/Card.vue')).toEqual(['src/_theme.scss', 'src/money.ts', 'src/paper.png', 'src/price.ts']);
  });

  it('reaches what both scripts of a Svelte file import', () => {
    expect(reached('src/Counter.svelte')).toEqual(['src/money.ts', 'src/price.ts']);
  });

  it('leaves nothing of either unread', () => {
    const components = records.filter((record) => /\.(vue|svelte)$/.test(record.file));
    expect(components.map((record) => [record.unknown, record.unresolved])).toEqual([[undefined, undefined], [undefined, undefined]]);
  });
});
