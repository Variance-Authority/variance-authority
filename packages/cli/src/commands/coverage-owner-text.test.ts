import { describe, expect, it } from 'vitest';
import type { OwnedFile } from '@variance-authority/sense/test-selection';
import { ownershipLines, ownershipMarkdown } from './coverage-owner-text.js';
import type { CoverageSource } from './coverage-source.js';

const SOURCE = { regions: 0, ran: 0, unloaded: { regions: 0 } } as CoverageSource;

function owned(file: string, owner: string, others: number, by: Record<string, number> = { 'apps/main': others }): OwnedFile {
  return { file, owner, regions: others + 1, run: others + 1, own: 1, others, by, kinds: {} };
}

function entries(...dirs: readonly string[]) {
  return dirs.map((from) => ({ from, own: SOURCE, uses: SOURCE }));
}

describe('the ownership report at size', () => {
  it('names five of a directory\'s files and counts the regions of the rest', () => {
    const files = [1, 2, 3, 4, 5, 6, 7].map((size) => owned(`libs/ui/src/f${size}.ts`, 'libs/ui', size));

    const lines = ownershipLines(entries('libs/ui'), files);

    expect(lines.filter((line) => /^ {4}f\d\.ts/u.test(line))).toHaveLength(5);
    expect(lines).toContainEqual(expect.stringMatching(/^ {4}and 2 more\s+3$/u));
  });

  it('walks five packages and counts the rest, naming every package no test ran under the table', () => {
    const packages = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((name) => `libs/${name}`);
    const files = packages.map((owner) => owned(`${owner}/x.ts`, owner, 1));
    const listed = entries(...packages, 'plugins/macro', 'libs/idle');

    const lines = ownershipLines(listed, files);

    expect(lines).toContain('  no test ran: libs/idle, plugins/macro');
    expect(lines.join('\n')).not.toMatch(/packages? no test ran/u);
    expect(lines).toContain('  and 2 more packages; --format json lists every file');
    expect(ownershipMarkdown(listed, files)).toContain('  and 2 more packages');
    expect(ownershipMarkdown(listed, files)).toContain('No test ran: `libs/idle`, `plugins/macro`.');
  });

  it('walks each package down to the files nothing ran, the largest first', () => {
    const files: OwnedFile[] = [
      { file: 'packages/wasm/lib/glue.js', owner: 'packages/wasm', regions: 1810, run: 773, own: 773, others: 0, by: {} },
      { file: 'packages/wasm/src/mesh.ts', owner: 'packages/wasm', regions: 1117, run: 944, own: 944, others: 0, by: {} },
    ];

    const own = { regions: 2927 + 40, ran: 1717, unloaded: { regions: 40 } } as CoverageSource;
    const wasm = [{ from: 'packages/wasm', own, uses: SOURCE }];
    const lines = ownershipLines(wasm, files);
    const at = lines.indexOf('what nothing ran, by file');

    expect(lines[0]).toContain("`own` is a share of every source file in the package's folder, or in its declared entry points and what they import, generated code, helpers and files no suite loaded among them");
    expect(at).toBeGreaterThan(0);
    expect(lines[at + 1]).toMatch(/^ {2}packages\/wasm\/\s+1,250$/u);
    expect(lines.slice(at + 2, at + 5)).toEqual([
      expect.stringMatching(/^ {4}lib\/glue\.js\s+1,037$/u),
      expect.stringMatching(/^ {4}src\/mesh\.ts\s+173$/u),
      expect.stringMatching(/^ {4}in files no suite loaded\s+40$/u),
    ]);
    expect(ownershipMarkdown(wasm, files)).toContain('what nothing ran, by file');
    expect(ownershipMarkdown(wasm, files).join('\n')).toContain("`own` is a share of every source file in the package's folder, or in its declared entry points and what they import,");
    const banded = ownershipLines(wasm, files, true);
    const inBand = banded.indexOf('what no test in the band ran, by file');

    expect(inBand).toBeGreaterThan(0);
    expect(banded.slice(inBand + 1, inBand + 5)).toEqual(lines.slice(at + 1, at + 5));
  });

  it('names three packages that ran a region and counts the rest', () => {
    const by = { 'apps/a': 4, 'apps/b': 3, 'apps/c': 2, 'apps/d': 1 };

    const lines = ownershipLines(entries('libs/ui'), [owned('libs/ui/x.ts', 'libs/ui', 4, by)]);

    expect(lines).toContainEqual(expect.stringMatching(/apps\/a 4 · apps\/b 3 · apps\/c 2 · and 1 more$/u));
  });

  it('walks the root package from each file\'s whole path', () => {
    const lines = ownershipLines(entries('.'), [owned('tools/check.ts', '.', 2)]);

    expect(lines).toContainEqual(expect.stringMatching(/^ {2}\.\/tools\/\s+2/u));
  });

  it('keeps a coverage of nothing in both tables when packages were counted and no test ran them', () => {
    const own = { regions: 10, ran: 0, unloaded: { regions: 0 } } as CoverageSource;
    const idle = ['libs/a', 'libs/b'].map((from) => ({ from, own, uses: SOURCE }));
    const files = ['libs/a', 'libs/b'].map((owner): OwnedFile => ({ file: `${owner}/x.ts`, owner, regions: 10, run: 0, own: 0, others: 0, by: {} }));

    expect(ownershipLines(idle, files)).toContainEqual(expect.stringMatching(/^ {2}all\s+20\s+0\.0%/u));
    expect(ownershipMarkdown(idle, files)).toContainEqual(expect.stringMatching(/^\| `all` \| 20 \| 0\.0% \|/u));
  });

  it('gives no row, and adds nothing to all, for a package the record missed', () => {
    const own = { regions: 10, ran: 5, unloaded: { regions: 0 } } as CoverageSource;
    const listed = [{ from: 'libs/a', own, uses: SOURCE }, { from: 'libs/b', missed: 'no entry point' }, { from: 'libs/c', own, uses: SOURCE }] as Parameters<typeof ownershipLines>[0];
    const files = ['libs/a', 'libs/c'].map((owner): OwnedFile => ({ file: `${owner}/x.ts`, owner, regions: 10, run: 5, own: 5, others: 0, by: {} }));

    expect(ownershipLines(listed, files).join('\n')).not.toContain('libs/b');
    expect(ownershipMarkdown(listed, files)).toContainEqual(expect.stringMatching(/^\| `all` \| 20 \| 50\.0% \|/u));
  });

  it('says nothing when no file was counted', () => {
    expect(ownershipLines(entries('libs/ui'), [])).toEqual([]);
    expect(ownershipMarkdown(entries('libs/ui'), [])).toEqual([]);
  });
});

describe('the coverage of each package', () => {
  // The package's own count, which the coverage and every share read: 10 regions, 5 run.
  const ui = [{ from: 'libs/ui', own: { regions: 10, ran: 5, before: { regions: 1 }, unloaded: { regions: 4 } } as CoverageSource, uses: SOURCE }];
  const file: OwnedFile = {
    file: 'libs/ui/a.ts', owner: 'libs/ui', regions: 6, run: 4, own: 3, others: 1, by: { 'apps/main': 1 },
    kinds: { unit: 3, e2e: 2, integration: 0 }, near: 2,
  };

  it('parts the coverage the way its own tests contain it: within one hop, further, only by consumers, and nothing, then each kind\'s own tests', () => {
    const lines = ownershipLines(ui, [file]);

    expect(lines[1]!.split(/\s{2,}/u)).toEqual(['', 'regions', 'coverage', 'own ≤1 hop', 'own further', 'consumers only', 'nothing', 'unit', 'integration', 'e2e', 'by']);
    expect(lines[2]!.split(/\s{2,}/u)).toEqual(['', 'libs/ui', '10', '50.0%', '20.0%', '10.0%', '10.0%', '50.0%', '30.0%', '0.0%', '20.0%', 'apps/main 1']);
    expect(ownershipMarkdown(ui, [file])).toContain('| `libs/ui` | 10 | 50.0% | 20.0% | 10.0% | 10.0% | 50.0% | 30.0% | 0.0% | 20.0% | `apps/main` 1 |');
  });

  it('names what ran before reach, which is in the coverage and in no part of it', () => {
    expect(ownershipLines(ui, [file])).toContain('  1 region ran before reach: in coverage, in no part');
    expect(ownershipMarkdown(ui, [file])).toContain('1 region ran before reach: in coverage, in no part.');
  });

  it('adds every package together under `all` when there are several', () => {
    const api = [...ui, { from: 'libs/api', own: { regions: 10, ran: 10, unloaded: { regions: 0 } } as CoverageSource, uses: SOURCE }];
    const other: OwnedFile = { file: 'libs/api/b.ts', owner: 'libs/api', regions: 10, run: 10, own: 10, others: 0, by: {}, kinds: { unit: 10, e2e: 0, integration: 0 }, near: 10 };

    expect(ownershipLines(api, [file, other]).find((line) => line.startsWith('  all'))!.split(/\s{2,}/u))
      .toEqual(['', 'all', '20', '75.0%', '60.0%', '5.0%', '5.0%', '25.0%', '65.0%', '0.0%', '10.0%', 'apps/main 1']);
  });

  it('counts a package no test ran into `all`, though it has no row of its own', () => {
    const idle = { from: 'libs/idle', own: { regions: 10, ran: 0, unloaded: { regions: 10 } } as CoverageSource, uses: SOURCE };
    const api = [...ui, { from: 'libs/api', own: { regions: 10, ran: 10, unloaded: { regions: 0 } } as CoverageSource, uses: SOURCE }, idle];
    const other: OwnedFile = { file: 'libs/api/b.ts', owner: 'libs/api', regions: 10, run: 10, own: 10, others: 0, by: {}, kinds: { unit: 10, e2e: 0, integration: 0 }, near: 10 };
    const lines = ownershipLines(api, [file, other]);

    expect(lines.some((line) => line.startsWith('  libs/idle'))).toBe(false);
    expect(lines.find((line) => line.startsWith('  all'))!.split(/\s{2,}/u).slice(0, 4)).toEqual(['', 'all', '30', '50.0%']);
  });

  it('counts its own tests whole when no walk measured a distance', () => {
    const { near: _, ...unwalked } = file;

    expect(ownershipLines(ui, [unwalked])[1]!.split(/\s{2,}/u)).toEqual(['', 'regions', 'coverage', 'own', 'consumers only', 'nothing', 'unit', 'integration', 'e2e', 'by']);
  });
});
