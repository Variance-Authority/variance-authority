// compass: variance-authority.cli
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';

/**
 * The default artifact writer: bytes or text to a path, parents created. Written
 * in place, unlike `settle`, whose rename cannot replace a `/dev/stdout`.
 */
export async function writeArtifactToDisk(path: string, bytes: Uint8Array | string): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, bytes);
}
