// compass: variance-authority.report.agent-surface
import { codeUnitOrder } from '@variance-authority/core/segment';
import type { FileSet } from '@variance-authority/mcp/tools';
import { codeMapPage, packageLayers } from '@variance-authority/sense/code-map';
import { commonDirectory } from '@variance-authority/sense/checkout-path';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { ownerOf } from './classify-words.js';
import { noCodeMap, STALE_MAP, unfoldedCodeMap } from './code-map-format.js';

/** A complete partition's evidence classes, as the search producer qualified them. */
export interface CandidateEvidence { readonly qualification?: string; readonly files: number }
/** One drillable group of candidate files, never a page of names. */
export interface CandidateGroup {
  readonly id: string;
  readonly name: string;
  readonly files: number;
  readonly role?: 'foundation' | 'application';
  readonly layers: readonly { readonly layer: number; readonly files: number }[];
  readonly evidence: readonly CandidateEvidence[];
}
/** One candidate file, with every coordinate retained by the source question. */
export interface CandidateFile { readonly file: string; readonly lines: readonly number[]; readonly qualification?: string }
/** An explicit search view placed on the existing map; unavailable placement is not empty search. */
export interface CandidateMap {
  readonly files: number;
  readonly selected: number;
  readonly selector: string;
  readonly name: string;
  readonly groups?: readonly CandidateGroup[];
  readonly entries?: readonly CandidateFile[];
  readonly unread: readonly string[];
  readonly unavailable?: string;
  readonly evidence: readonly CandidateEvidence[];
}

type Placed = NonNullable<NonNullable<ReturnType<typeof packageLayers>>['packages']>[number];
type Page = NonNullable<NonNullable<ReturnType<typeof codeMapPage>['answer']>['page']>;
type Held = CandidateFile & { readonly placed?: Placed };
const id = (kind: string, ...parts: readonly string[]): string => [kind, ...parts.map(encodeURIComponent)].join(':');

function evidence(files: readonly Held[]): CandidateEvidence[] {
  const counts = new Map<string | undefined, number>();
  for (const file of files) counts.set(file.qualification, (counts.get(file.qualification) ?? 0) + 1);
  return [...counts].map(([qualification, files]) => ({ ...(qualification === undefined ? {} : { qualification }), files }));
}

function group(key: string, name: string, files: readonly Held[], incoming?: number): CandidateGroup {
  const layers = new Map<number, number>();
  for (const file of files) if (file.placed !== undefined) layers.set(file.placed.layer, (layers.get(file.placed.layer) ?? 0) + 1);
  return { id: key, name, files: files.length, ...(incoming === undefined ? {} : { role: incoming > 0 ? 'foundation' as const : 'application' as const }),
    layers: [...layers].sort(([a], [b]) => b - a).map(([layer, files]) => ({ layer, files })), evidence: evidence(files) };
}

function packages(files: readonly Held[]): CandidateGroup[] {
  const by = new Map<string, Held[]>();
  for (const file of files) {
    const name = file.placed?.package ?? '';
    if (!by.has(name)) by.set(name, []);
    by.get(name)!.push(file);
  }
  return [...by].sort(([a], [b]) => codeUnitOrder(a, b)).map(([name, held]) => group(id('package', name), name || 'No indexed package', held));
}

function areas(page: Page, files: readonly Held[]): CandidateGroup[] {
  const grouped = page.rows.map((row) => {
    const held = files.filter(({ placed }) => placed?.area?.id === row.id || placed?.area?.id.startsWith(`${row.id}.`));
    return group(id('area', row.id), row.name, held, row.incoming);
  }).filter((row) => row.files > 0);
  const outside = files.filter(({ placed }) => !page.rows.some((row) => placed?.area?.id === row.id || placed?.area?.id.startsWith(`${row.id}.`)));
  return page.id === '' && page.rows.length > 0
    ? [...grouped, ...(outside.length === 0 ? [] : [group('area:none', 'No code-map area', outside)])]
    : [...grouped, ...packages(outside)];
}

const bare = ({ placed: _placed, ...file }: Held): CandidateFile => file;

/**
 * Split a large whole inventory by the next directory below the files' common
 * directory, each group named for the deepest folder its files share, listing
 * the files directly in it. When no directory is left to
 * split on, the files split by the next character of their paths instead. Files
 * directly in it that overflow alone split by the shortest prefix no
 * subdirectory shares, beside the directory groups, and each drill splits again.
 */
function filePage(name: string, files: readonly Held[]): Pick<CandidateMap, 'groups' | 'entries'> {
  if (files.length < 2 || JSON.stringify(files.map(bare)).length <= 4000) return { entries: files.map(bare) };
  const directory = commonDirectory(files.map(({ file }) => file));
  const by = new Map<string, Held[]>();
  const direct: Held[] = [];
  for (const file of files) {
    const slash = file.file.indexOf('/', directory.length);
    if (slash < 0) { direct.push(file); continue; }
    const next = file.file.slice(0, slash + 1);
    if (!by.has(next)) by.set(next, []);
    by.get(next)!.push(file);
  }
  if (by.size === 0) return namePage(name, files);
  const named = new Map([...by.values()].map((held) => [commonDirectory(held.map(({ file }) => file)), held]));
  if (direct.length < 2 || JSON.stringify(direct.map(bare)).length <= 4000) return { groups: groups(name, named, ''), ...(direct.length === 0 ? {} : { entries: direct.map(bare) }) };
  return { groups: [...groups(name, named, ''), ...groups(name, loose(directory, direct, [...by.keys()]), '…')].sort((a, b) => codeUnitOrder(a.name, b.name)) };
}

/**
 * Files directly in `directory`, grouped by the shortest prefix past it that
 * no subdirectory starts with, so a drill selecting by that prefix reaches
 * these files and none below them. A file is never a prefix of a directory
 * beside it, so every file has one; no two such prefixes nest.
 */
function loose(directory: string, files: readonly Held[], subdirectories: readonly string[]): Map<string, Held[]> {
  const by = new Map<string, Held[]>();
  for (const file of files) {
    const points = Array.from(file.file.slice(directory.length));
    let prefix = directory;
    for (const point of points) {
      prefix += point;
      if (!subdirectories.some((subdirectory) => subdirectory.startsWith(prefix))) break;
    }
    if (!by.has(prefix)) by.set(prefix, []);
    by.get(prefix)!.push(file);
  }
  return by;
}

function groups(name: string, by: ReadonlyMap<string, readonly Held[]>, mark: string): CandidateGroup[] {
  return [...by].sort(([a], [b]) => codeUnitOrder(a, b)).map(([prefix, held]) => group(id('files', name, prefix), `${prefix}${mark}`, held));
}

/** Split files by the next code point after their common path prefix, for one flat directory. */
function namePage(name: string, files: readonly Held[]): Pick<CandidateMap, 'groups' | 'entries'> {
  let prefix = files[0]!.file;
  for (const file of files) while (!file.file.startsWith(prefix)) prefix = Array.from(prefix).slice(0, -1).join('');
  const by = new Map<string, Held[]>();
  const terminal = files.filter((file) => file.file === prefix);
  for (const file of files.filter((file) => file.file !== prefix)) {
    const next = prefix + Array.from(file.file.slice(prefix.length))[0]!;
    if (!by.has(next)) by.set(next, []);
    by.get(next)!.push(file);
  }
  return { groups: groups(name, by, '…'), ...(terminal.length === 0 ? {} : { entries: terminal.map(bare) }) };
}

/** Place complete canonical membership on an already published code map, without reading source or changing matching. */
export function candidateFileMap(root: string | undefined, membership: FileSet, selector: string, expectedIndexDigest?: string): CandidateMap {
  if (root === undefined) throw new Error('The search map needs the checkout named by its host.');
  const candidates: CandidateFile[] = [...membership.files].map(([file, lines]) => {
    const qualification = membership.qualifications?.get(file);
    return { file, lines, ...(qualification === undefined ? {} : { qualification }) };
  });
  const base = { files: membership.files.size, selected: membership.files.size, selector, name: 'root', unread: membership.unread ?? [], evidence: evidence(candidates) };
  const layers = packageLayers(root);
  if (layers === undefined) return { ...base, unavailable: noCodeMap(sourceIndexPath(root)) };
  if (layers.packages == null) return { ...base, unavailable: unfoldedCodeMap(sourceIndexPath(root), layers.unmade ?? undefined) };
  if (!layers.current) return { ...base, unavailable: STALE_MAP };
  if (expectedIndexDigest === undefined) return { ...base, unavailable: 'The search reading has no source-index identity to place on the code map.' };
  if (layers.indexDigest !== expectedIndexDigest) return { ...base, unavailable: 'The search reading and code map describe a different source index.' };
  const named = new Map(layers.packages.map((one) => [one.package, one]));
  const own = ownerOf(new Map(layers.packages.map(({ package: name, layer, directory }) => [name, { layer, directory }])));
  const held: Held[] = candidates.map((file) => {
    const owner = own(file.file);
    const placed = owner === undefined ? undefined : named.get(owner);
    return { ...file, ...(placed === undefined ? {} : { placed }) };
  });
  let parts: string[];
  try { parts = selector.split(':').map(decodeURIComponent); } catch { throw new Error('The search map drill id is not valid.'); }
  if (selector === 'root' || parts[0] === 'area' && parts.length === 2) {
    const area = selector === 'root' ? undefined : parts[1];
    const files = area === undefined ? held : held.filter(({ placed }) => area === 'none' ? placed?.area == null : placed?.area?.id === area || placed?.area?.id.startsWith(`${area}.`));
    if (area === 'none') return { ...base, selected: files.length, name: 'No code-map area', groups: packages(files) };
    const answer = codeMapPage(root, area).answer;
    if (answer?.page == null) throw new Error(`The code map has no area ${JSON.stringify(area)}.`);
    if (!answer.current) return { ...base, unavailable: STALE_MAP };
    return { ...base, selected: files.length, name: answer.page.name, groups: areas(answer.page, files) };
  }
  if (parts[0] !== 'package' && parts[0] !== 'files' || parts.length !== (parts[0] === 'package' ? 2 : 3)) throw new Error('Use root or a drill id printed by the search map.');
  const name = parts[1]!;
  if (name !== '' && !layers.packages.some((one) => one.package === name)) throw new Error(`The code map has no package ${JSON.stringify(name)}.`);
  const files = held.filter(({ placed, file }) => (placed?.package ?? '') === name && (parts[0] === 'package' || file.startsWith(parts[2]!)));
  if (parts[0] === 'files' && files.length === 0) throw new Error('That path prefix holds no candidate file in the selected package.');
  return { ...base, selected: files.length, name: parts[0] === 'files' ? `${name || 'No indexed package'}: ${parts[2]}` : name || 'No indexed package', ...filePage(name, files) };
}
