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

it('refuses to leave out a file that must be there, naming each and what the disk said', async () => {
  const root = await directory();
  const [missing, itself] = [join(root, 'missing.ts'), join(root, 'itself.ts')];
  await symlink('itself.ts', itself);

  // A folder and a file the disk refuses to open still answer when they were written, so only the read can tell.
  const read = () => textDigests([missing, itself, root]);
  expect(read).toThrow(`${missing} could not be read: ENOENT`);
  expect(read).toThrow(`${itself} could not be read: ELOOP`);
  expect(read).toThrow(`${root} could not be read: EISDIR`);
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
