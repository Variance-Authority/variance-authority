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
  /** The recorded files in it, or the file itself. */
  readonly files: readonly EvidenceFile[];
  readonly weight: number | undefined;
  readonly entered: number | undefined;
  readonly share: number | undefined;
}

const PERCENT = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 1 });

/** Write a share of recorded time or regions, to one decimal. */
export function writtenShare(share: number): string {
  return PERCENT.format(share);
}

/** The displayed percentage cannot round into a different band or up to 100%. */
export function enteredPercent(share: number): number {
  return Math.floor((share + Number.EPSILON) * 1000) / 10;
}

/** Write the same coverage percentage in the Overview and on the Map. */
export function writtenEnteredShare(share: number): string {
  return writtenShare(enteredPercent(share) / 100);
}

/** Add recorded values. A selection without readings has no weight or share. */
export function evidenceFigures(files: readonly EvidenceFile[]): Pick<EvidenceGroup, 'weight' | 'entered' | 'share'> {
  let weight: number | undefined;
  let entered: number | undefined;
  for (const file of files) {
    if (file.weight !== undefined) weight = (weight ?? 0) + file.weight;
    if (file.entered !== undefined) entered = (entered ?? 0) + file.entered;
  }
  const share = entered === undefined || weight === undefined || weight === 0 ? undefined : entered / weight;
  return { weight, entered, share };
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
    return { name, path, folder: held[0]!.path !== path, files: held, ...evidenceFigures(held) };
  }).sort((a, b) => (b.weight ?? -1) - (a.weight ?? -1) || codeUnitOrder(a.name, b.name));
}
