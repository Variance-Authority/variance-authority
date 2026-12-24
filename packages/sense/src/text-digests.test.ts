import { mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { digestString } from './digest.js';
import { digestsOnDisk, textDigests } from './text-digests.js';

const temporary: string[] = [];

afterEach(async () => {
  await Promise.all(temporary.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

async function directory(): Promise<string> {
  const path = await mkdtemp(join(tmpdir(), 'variance-authority-text-digests-'));
  temporary.push(path);
  return path;
}

it('digests each file as its text, as reading it as UTF-8 and digesting the string would', async () => {
  const root = await directory();
  const plain = join(root, 'plain.ts');
  const broken = join(root, 'broken.bin');
  await writeFile(plain, 'export const a = "é";\n');
  // Not UTF-8: a lone continuation byte and a truncated sequence, each read as U+FFFD.
  const bytes = Buffer.from([0x61, 0x80, 0x62, 0xe2, 0x82]);
  await writeFile(broken, bytes);

  const digests = textDigests([plain, broken, plain]);

  expect([...digests]).toEqual([
    [plain, digestString('export const a = "é";\n')],
    [broken, digestString(bytes.toString('utf8'))],
  ]);
});

it('names every file it could not read, when all of them must be there', async () => {
  const root = await directory();
  const [missing, gone] = [join(root, 'missing.ts'), join(root, 'gone.ts')];

  expect(() => textDigests([missing, gone])).toThrow(`${missing}, ${gone} could not be read as a file`);
});

it('digests each file it can read, and leaves out one that is gone, that the disk refuses, or that names no file', async () => {
  const root = await directory();
  const plain = join(root, 'plain.ts');
  const itself = join(root, 'itself.ts');
  await writeFile(plain, 'export const a = 1;\n');
  await symlink('itself.ts', itself);

  const digests = digestsOnDisk([join(root, 'gone.ts'), itself, root, `${root}/\0virtual`, plain]);

  expect([...digests]).toEqual([[plain, digestString('export const a = 1;\n')]]);
});
