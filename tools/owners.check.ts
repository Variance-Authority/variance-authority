import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { BASELINE, IDIOMS, counted, isSource, scripts, sites, sitesIn, siteSources, sources, tests } from './owners.mjs';

/**
 * Owned answers, computed again outside their owner (ADR-0069).
 *
 * The idioms are short, so a copy-paste detector misses them. Nobody copies a
 * one-line comparator; each one is typed fresh. The reader finds the shape in
 * the parse tree, and the ratchet holds the count per file. A new site fails
 * and names the owner. A site that moved to its owner fails too, until the
 * baseline is tightened.
 *
 * ```bash
 * yarn owners --write
 * ```
 *
 * The baseline records the file and a count, not the line, so an edit above a
 * site does not churn it.
 */

interface Site {
  readonly idiom: keyof typeof IDIOMS;
  readonly at: string;
  readonly line: number;
  readonly name?: string;
}

interface Row {
  readonly idiom: keyof typeof IDIOMS;
  readonly at: string;
  readonly count: number;
}

const idioms = (file: string, text: string): readonly string[] =>
  (sitesIn(file, text) as readonly Site[]).map((site) => `${site.idiom} ${site.name ?? ''}`.trim());

describe('the owners reader', () => {
  it('finds a SHA-256 digest taken from the platform', () => {
    expect(
      idioms(
        'packages/cli/src/a.ts',
        [
          "import { createHash } from 'node:crypto';",
          "const one = (text: string) => createHash('sha256').update(text).digest('hex');",
          "import * as crypto from 'node:crypto';",
          "export const two = (text: string) => crypto.createHash('sha256').update(text).digest('hex');",
          "export const three = (bytes: Uint8Array) => crypto.subtle.digest('SHA-256', bytes);",
          "export const four = (bytes: Uint8Array) => crypto.subtle.digest({ name: 'SHA-256' }, bytes);",
        ].join('\n'),
      ),
    ).toEqual(['digest one', 'digest two', 'digest three', 'digest four']);
  });

  it('leaves a digest the owner does not compute, such as a Jest cache key or an S3 ETag', () => {
    expect(
      idioms(
        'packages/cli/src/a.ts',
        [
          "import { createHash } from 'node:crypto';",
          "const key = (text: string) => createHash('sha1').update(text).digest('hex');",
          "const etag = (bytes: Uint8Array) => createHash('md5').update(bytes).digest('hex');",
          "const short = (bytes: Uint8Array) => crypto.subtle.digest('SHA-1', bytes);",
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it('finds a code-unit comparator in either nesting, parenthesised or not', () => {
    expect(
      idioms(
        'packages/cli/src/a.ts',
        [
          'const one = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);',
          'function two(a: string, b: string) { return a > b ? 1 : (a < b ? -1 : 0); }',
          'const three = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);',
        ].join('\n'),
      ),
    ).toEqual(['code-unit-order one', 'code-unit-order two']);
  });

  it('finds a function that writes a file and renames it into place', () => {
    expect(
      idioms(
        'packages/cli/src/a.ts',
        [
          "import { rename, writeFile } from 'node:fs/promises';",
          'export async function place(path: string, text: string) {',
          '  await writeFile(`${path}.tmp`, text);',
          '  await rename(`${path}.tmp`, path);',
          '}',
        ].join('\n'),
      ),
    ).toEqual(['atomic-write place']);
  });

  it('charges a write and a rename to the function that makes each call', () => {
    expect(
      idioms(
        'packages/cli/src/a.ts',
        [
          "import { renameSync, writeFileSync } from 'node:fs';",
          'export function outer(path: string) {',
          "  const write = () => writeFileSync(path, '');",
          "  renameSync(path, `${path}.old`);",
          '  return write;',
          '}',
        ].join('\n'),
      ),
    ).toEqual([]);
  });

  it('finds a wait on the clock, on the platform or on the page', () => {
    expect(
      idioms(
        'packages/playwright/src/a.ts',
        [
          'export const one = () => new Promise((done) => setTimeout(done, 100));',
          'export const two = (view: Window) => view.setInterval(() => {}, 50);',
          'export const three = (page: Page) => page.waitForTimeout(500);',
        ].join('\n'),
      ),
    ).toEqual(['timer one', 'timer two', 'timer three']);
  });

  it('finds a page thrown away: a navigation, a reload, a new page, a new context, a new browser', () => {
    expect(
      idioms(
        'packages/playwright/src/a.ts',
        [
          'export const one = (page: Page) => page.reload();',
          'export const two = (context: BrowserContext) => context.newPage();',
          'export const three = (browser: Browser) => browser.newContext();',
          'export const four = (page: Page, url: string) => page.goto(url);',
          'export const five = () => chromium.launch();',
        ].join('\n'),
      ),
    ).toEqual(['fresh-page one', 'fresh-page two', 'fresh-page three', 'fresh-page four', 'fresh-page five']);
  });

  it('leaves a function of the caller\'s own that is named reload', () => {
    expect(idioms('packages/tribunal/src/ui/a.tsx', 'export const one = (reload: () => void) => reload();')).toEqual([]);
  });

  it('finds a module loaded through CommonJS: require, a createRequire result, and import-equals in an ECMAScript file', () => {
    expect(
      idioms(
        'packages/cli/src/a.ts',
        [
          "import { createRequire, createRequire as made } from 'node:module';",
          "import x = require('./x.cjs');",
          'const load = createRequire(import.meta.url);',
          "export const one = () => load('./a.cjs');",
          "export const two = () => createRequire(import.meta.url)('../package.json');",
          "export const three = () => made(import.meta.url)('./b.cjs');",
          "export const four = () => module.createRequire(import.meta.url)('./c.cjs');",
          "export const five = () => require('./d.cjs');",
        ].join('\n'),
      ),
    ).toEqual([
      'commonjs-load',
      'commonjs-load one',
      'commonjs-load two',
      'commonjs-load three',
      'commonjs-load four',
      'commonjs-load five',
    ]);
  });

  it("leaves a resolve, a local function named require, a type-only import and a CommonJS file's literal imports", () => {
    const resolve = "import { createRequire } from 'node:module';\nexport const at = createRequire(import.meta.url).resolve('x');";
    const local = "const require = (at: string): void => {};\nrequire('x');";
    const typeOnly = "import type types = require('./types.cjs');\nexport type T = types.T;";
    const commonjs = "import path = require('node:path');\nconst y = require('./y.cjs');\nexport = { path, y };";

    expect(idioms('packages/cli/src/a.ts', resolve)).toEqual([]);
    expect(idioms('packages/cli/src/b.ts', local)).toEqual([]);
    expect(idioms('packages/cli/src/e.ts', typeOnly)).toEqual([]);
    expect(idioms('packages/cli/src/c.cts', commonjs)).toEqual([]);
    expect(idioms('packages/cli/src/d.cts', 'export const own = (file: string) => require(file);')).toEqual(['commonjs-load own']);
  });

  it("reads a package's scripts for CommonJS loads only", () => {
    const text = "const wait = (page) => page.waitForTimeout(500);\nconst at = require('./x.cjs');";

    expect(scripts()).toEqual(expect.arrayContaining(['packages/sense/scripts/record-load.mjs']));
    expect((sitesIn('packages/a/scripts/a.mjs', text, ['commonjs-load']) as readonly Site[]).map((site) => site.idiom)).toEqual([
      'commonjs-load',
    ]);
  });

  it('leaves the owner of each idiom alone', () => {
    const digest = "import { createHash } from 'node:crypto';\nexport const d = (t: string) => createHash('sha256').update(t);";
    const order = 'export const o = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);';

    expect(idioms('packages/sense/src/digest.ts', digest)).toEqual([]);
    expect(idioms('packages/core/src/segment/index.ts', order)).toEqual([]);
  });

  it('reads production sources, not the files a runner collects', () => {
    expect((sources() as readonly string[]).filter((file) => /\.(test|spec|check|measure)\.[cm]?tsx?$/.test(file))).toEqual([]);
  });

  it('reads the tests a runner collects for waits and fresh pages only', () => {
    const text = [
      "import { createHash } from 'node:crypto';",
      "const oracle = (t: string) => createHash('sha256').update(t).digest('hex');",
      'const wait = (page: Page) => page.waitForTimeout(500);',
      'const again = (page: Page) => page.reload();',
    ].join('\n');

    expect(tests()).toEqual(
      expect.arrayContaining([
        'packages/playwright/src/harness.chromium.test.ts',
        'cases/storybook-case/src/globals.chromium.test.js',
        'examples/todomvc/src/entry.test.tsx',
      ]),
    );
    expect((sitesIn('packages/a/src/a.test.ts', text, ['timer', 'fresh-page']) as readonly Site[]).map((site) => site.idiom)).toEqual([
      'timer',
      'fresh-page',
    ]);
  });

  it("reads the site's own source, where a timer runs in a reader's browser", () => {
    expect(siteSources()).toEqual(expect.arrayContaining(['site/app/components/Since.tsx', 'site/app/content/agent-skills.ts']));
    expect((siteSources() as readonly string[]).filter((file) => file.includes('.test.') || file.endsWith('.d.ts'))).toEqual([]);
    expect(sites()).toEqual(
      expect.arrayContaining([expect.objectContaining({ idiom: 'timer', at: 'site/app/components/Since.tsx' })]),
    );
  });

  it('reads the JavaScript a package ships beside its TypeScript', () => {
    expect(sources()).toEqual(
      expect.arrayContaining(['packages/editors/src/run.mjs', 'packages/jsx-source/jest-resolver.cjs']),
    );
  });

  it('takes a package source, the JavaScript a package ships and a tool, and nothing else', () => {
    const taken = ['packages/cli/src/a.ts', 'packages/cli/src/deep/b.tsx', 'packages/jsx-source/jest-resolver.cjs', 'tools/needs.mjs'];
    const left = ['packages/a/scripts/x.mjs', 'site/app/x.ts', 'examples/a/src/x.ts', 'tools/needs.check.ts', 'packages/a/src/a.d.ts', 'packages/a/vitest.config.mjs'];

    expect([...taken, ...left].filter(isSource)).toEqual(taken);
  });

  it('refuses a file it cannot parse rather than finding nothing in it', () => {
    expect(() => sitesIn('packages/cli/src/a.ts', 'const = ;')).toThrow('packages/cli/src/a.ts');
  });

  it.todo('reads the Rust addon, which writes atomically in eight files — needs a Rust reader for the idioms');
});

describe('answers with an owner', () => {
  const found = sites() as readonly Site[];
  const now = counted(found) as readonly Row[];
  const before = JSON.parse(readFileSync(BASELINE, 'utf8')) as readonly Row[];
  const key = (row: Row): string => `${row.idiom} ${row.at}`;
  const recorded = new Map(before.map((row) => [key(row), row.count]));
  const counts = new Map(now.map((row) => [key(row), row.count]));

  it('are not computed again', () => {
    const grown = now.filter((row) => row.count > (recorded.get(key(row)) ?? 0));
    const report = grown
      .flatMap((row) => {
        const here = found.filter((site) => site.idiom === row.idiom && site.at === row.at);
        return here.map((site) => `  ${site.at}:${site.line} ${site.name ?? ''} — ${row.idiom}`);
      })
      .join('\n');
    const owners = [...new Set(grown.map((row) => row.idiom))]
      .map((idiom) => `  ${idiom}: ${IDIOMS[idiom].owner}${nearest(idiom, grown)}`)
      .join('\n');

    expect(
      grown.length === 0
        ? ''
        : `${grown.length} file(s) compute an answer that has an owner:\n\n${report}\n\n` +
            `Call the owner instead:\n\n${owners}\n\n` +
            'If the owner cannot serve this caller, say why at the site and record it with `yarn owners --write`.',
    ).toBe('');

    function nearest(idiom: Row['idiom'], rows: readonly Row[]): string {
      if (IDIOMS[idiom].owns.length > 0) return '';
      const packages = new Set(rows.filter((row) => row.idiom === idiom).map((row) => packageOf(row.at)));
      const writers = before
        .filter((row) => row.idiom === idiom && packages.has(packageOf(row.at)))
        .map((row) => row.at);
      return writers.length === 0 ? '' : ` (${writers.join(', ')})`;
    }
  });

  it('leave the baseline no longer than what it records', () => {
    const closed = before
      .filter((row) => (counts.get(key(row)) ?? 0) < row.count)
      .map((row) => `${key(row)}: ${row.count} recorded, ${counts.get(key(row)) ?? 0} now`);

    expect(
      closed.length === 0
        ? ''
        : `${closed.length} recorded row(s) moved to their owner:\n\n  ${closed.join('\n  ')}\n\n` +
            'Tighten the ratchet with `yarn owners --write`.',
    ).toBe('');
  });

  it.todo('point a new atomic writer at its owner — needs one package to own atomic writing for every package that writes');

  it('are read from a repository that was actually read', () => {
    // A reader that fails by returning less would empty both lists, and an
    // empty list recorded is a check that agrees with that bug forever.
    expect(found.length + before.length).toBeGreaterThan(0);
  });
});

const packageOf = (file: string): string => file.split('/').slice(0, 2).join('/');
