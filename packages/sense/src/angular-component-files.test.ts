import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { scanRelations } from './test-support/scan.js';

describe('the files an Angular component names in its decorator', () => {
  let root: string;

  beforeAll(async () => {
    root = await mkdtemp(join(tmpdir(), 'va-angular-files-'));
    await mkdir(join(root, 'src'));
    await writeFile(join(root, 'src/card.html'), '<p>card</p>\n');
    await writeFile(join(root, 'src/card.scss'), 'p { color: red; }\n');
    await writeFile(join(root, 'src/card.ts'), [
      "import { Component } from '@angular/core';",
      "@Component({ templateUrl: 'card.html', styleUrls: ['./card.scss', 'built.css'] })",
      'export class Card {}',
      "@Component({ templateUrl: './gone.html' })",
      'export class Gone {}',
      '',
    ].join('\n'));
  });

  afterAll(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('are edges where the file is there, and unresolved where it is not', async () => {
    const records = await scanRelations({ root, dirs: ['src'] });
    const card = records.find((record) => record.file === 'src/card.ts');

    expect(card?.edges?.map((edge) => edge.to).sort()).toEqual(['src/card.html', 'src/card.scss']);
    expect(card?.unresolved).toEqual(expect.arrayContaining(['./built.css', './gone.html']));
    expect(card?.unknown).toContain('./gone.html');
  });
});
