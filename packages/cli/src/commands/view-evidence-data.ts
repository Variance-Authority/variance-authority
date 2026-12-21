// compass: variance-authority.reach.crossings
import { codeUnitOrder } from '@variance-authority/core/segment';

export interface EvidenceFile {
  readonly path: string;
  readonly weight: number | undefined;
  readonly entered?: number;
  readonly before?: number | undefined;
}

export interface EvidenceRows {
  readonly coverage: readonly EvidenceFile[];
  readonly cost: readonly EvidenceFile[];
}

export interface EvidenceGroup {
  readonly path: string;
  readonly name: string;
  readonly folder: boolean;
  readonly weight: number | undefined;
  readonly entered: number | undefined;
  readonly share: number | undefined;
}

/** Add recorded values. An entirely untimed selection has no cost. */
export function sumEvidence(files: readonly EvidenceFile[]): number | undefined {
  let total: number | undefined;
  for (const { weight } of files) {
    if (weight !== undefined) total = (total ?? 0) + weight;
  }
  return total;
}

/** Aggregate the immediate children of a folder while retaining exact recorded paths. */
export function evidenceChildren(files: readonly EvidenceFile[], folder: string): EvidenceGroup[] {
  const offset = folder === '' ? 0 : folder.length + 1;
  const byName = new Map<string, EvidenceFile[]>();
  for (const file of files) {
    const name = file.path.slice(offset).split('/', 1)[0]!;
    const held = byName.get(name);
    if (held === undefined) byName.set(name, [file]);
    else held.push(file);
  }
  return [...byName].map(([name, held]) => {
    const path = folder === '' ? name : `${folder}/${name}`;
    const weight = sumEvidence(held);
    const entered = held.reduce<number | undefined>((total, file) =>
      file.entered === undefined ? total : (total ?? 0) + file.entered, undefined);
    const share = entered === undefined || weight === undefined || weight === 0 ? undefined : entered / weight;
    return { name, path, folder: held[0]!.path !== path, weight, entered, share };
  }).sort((a, b) => (b.weight ?? -1) - (a.weight ?? -1) || codeUnitOrder(a.name, b.name));
}
