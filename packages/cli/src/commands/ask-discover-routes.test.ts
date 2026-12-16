import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { encodeAsSetExecutionIndex, recordOfCases, testCoverageFile } from '@variance-authority/sense/test-selection';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkout, run } from './ask-packages.fixture.js';
import { askSource } from './ask.js';

/**
 * `variance ask discover --to <file>` in an application whose files are its
 * routes: which routes the file reaches and through which page, handler or
 * layout, read from imports, and beside each the recorded cases that visited an
 * address it serves, read from a recording.
 */

const PRICE = 'components/Price.tsx';
const page = (...imports: readonly string[]): string => [...imports.map((at) => `import '${at}';`), 'export default function Page() { return null; }', ''].join('\n');

/** An application with a page, a nested layout and pages under it, one of them beside a dynamic route. */
const SHOP = {
  'package.json': JSON.stringify({ name: 'shop', private: true, dependencies: { next: '15.0.0' } }),
  [PRICE]: 'export const Price = 1;\n',
  'components/Nav.tsx': 'export const Nav = 1;\n',
  'app/layout.tsx': page('../components/Nav'),
  'app/page.tsx': page('../components/Price'),
  'app/about/page.tsx': page('../../components/Price'),
  'app/[page]/page.tsx': page('../../components/Price'),
  'app/api/price/route.ts': "import '../../../components/Price';\nexport const GET = () => null;\n",
  'app/shop/layout.tsx': page('../../components/Price'),
  'app/shop/sale/page.tsx': page(),
  'app/shop/[...rest]/page.tsx': page(),
  'app/legal/page.tsx': page(),
};

const cwd = process.cwd();
let root: string;

beforeEach(() => {
  root = '';
});

afterEach(() => {
  process.chdir(cwd);
  if (root !== '') rmSync(root, { recursive: true, force: true });
});

async function indexed(files: Readonly<Record<string, string>>): Promise<void> {
  root = checkout(files);
  const { code, err } = await run(['index', '--wait']);
  if (code !== 0) throw new Error(`variance index failed on the fixture: ${err}`);
}

/** A recording of `cases`, each with the paths it visited, or none kept. */
function recorded(cases: Readonly<Record<string, readonly string[] | undefined>>): void {
  const names = Object.keys(cases);
  const file = 'e2e/shop.spec.ts';
  const visits = names.map((name) => {
    const paths = cases[name];
    return paths === undefined ? undefined : { paths, sets: [], on: { table: [], fallback: undefined, segments: new Map() } };
  });
  const index = encodeAsSetExecutionIndex(
    { tests: names.map((name) => ({ id: name, file, name })), modules: [] },
    [],
    names.every((name) => cases[name] === undefined) ? {} : { visits },
  );
  const at = testCoverageFile(root);
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, recordOfCases({ index }));
}

/** The answer without the generation it is dated with. */
const ask = async (to: string, asked: { readonly limit?: number; readonly offset?: number } = {}): Promise<string> => (await askSource({ question: 'discover', to, ...asked })).replace(/\nSnapshot [^\n]+\n?$/u, '');

/** The answer from its routes on, without the files above them. */
const routes = async (to = PRICE, asked: Parameters<typeof ask>[1] = {}): Promise<string> => {
  const text = await ask(to, asked);
  const at = text.search(/^\d+ routes? ha|^No route /mu);
  return at < 0 ? '' : text.slice(at);
};

describe('ask discover --to a component of a Next.js application', () => {
  it('names the routes it reaches with the file that carries each, and which come through a layout only', async () => {
    await indexed(SHOP);

    expect(await routes()).toBe([
      '6 routes have one of these files as page, handler or layout, 2 of them through a layout only (Next.js, read from imports):',
      '- / — page app/page.tsx',
      '- /[page] — page app/[page]/page.tsx',
      '- /about — page app/about/page.tsx',
      '- /api/price — handler app/api/price/route.ts',
      '- /shop/[...rest] — page app/shop/[...rest]/page.tsx, only through layout app/shop/layout.tsx',
      '- /shop/sale — page app/shop/sale/page.tsx, only through layout app/shop/layout.tsx',
      'No recorded run was read, so which cases visit these routes is not known.',
    ].join('\n'));
  });

  it('cuts the routes at the limit, says how many are left out, and gives them with the first page alone', async () => {
    await indexed(SHOP);
    recorded({ 'opens a sale': ['/shop/sale'] });

    expect((await routes(PRICE, { limit: 1 })).split('\n').slice(1)).toEqual([
      '- / — page app/page.tsx',
      '  no recorded case visited it',
      '5 more routes not shown, 1 of them visited by a recorded case; a larger limit shows them.',
      'Visits are read from the recording, where 1 of 1 case kept its page paths.',
    ]);
    expect(await routes(PRICE, { limit: 1, offset: 1 })).toBe('');
  });

  it('gives each page of a parallel slot the visits of the address it shares with the page beside it', async () => {
    await indexed({ ...SHOP, 'app/@modal/about/page.tsx': page('../../../components/Price') });
    recorded({ 'reads about': ['/about'] });

    const read = await routes();
    expect(read).toContain('- /about — page app/about/page.tsx\n  visited by 1 case: e2e/shop.spec.ts > reads about');
    expect(read).toContain('- /about in slot @modal — page app/@modal/about/page.tsx\n  visited by 1 case: e2e/shop.spec.ts > reads about');
  });

  it('says so when the files it found carry no route, and names none where the config turns the convention off', async () => {
    const unused = { 'components/Unused.tsx': 'export const Unused = 1;\n' };
    await indexed({ ...SHOP, ...unused });
    expect(await routes('components/Unused.tsx')).toBe('No route has one of these files as its page, handler or layout (Next.js, read from imports).');

    rmSync(root, { recursive: true, force: true });
    process.chdir(cwd);
    await indexed({ ...SHOP, 'variance.config.json': JSON.stringify({ conventions: { next: false } }) });
    expect(await routes()).toBe('');
  });
});

describe('ask discover --to with a recorded run', () => {
  it('names the cases that visited each route, gives an address to the most specific one, and says which none visited', async () => {
    await indexed(SHOP);
    recorded({
      'reads about': ['/', '/about'],
      'opens a sale': ['/shop/sale/', '/shop/sale'],
      'finds a shoe': ['/shop/shoes/red%20ones', '/faq', '/en/about'],
      'adds two numbers': undefined,
    });

    expect(await routes()).toBe([
      '6 routes have one of these files as page, handler or layout, 2 of them through a layout only (Next.js, read from imports):',
      '- / — page app/page.tsx',
      '  visited by 1 case: e2e/shop.spec.ts > reads about',
      '- /[page] — page app/[page]/page.tsx',
      '  visited by 1 case: e2e/shop.spec.ts > finds a shoe',
      '- /about — page app/about/page.tsx',
      '  visited by 1 case: e2e/shop.spec.ts > reads about',
      '- /api/price — handler app/api/price/route.ts',
      '  no recorded case opened it as a page; a request a page makes is not recorded',
      '- /shop/[...rest] — page app/shop/[...rest]/page.tsx, only through layout app/shop/layout.tsx',
      '  visited by 1 case: e2e/shop.spec.ts > finds a shoe',
      '- /shop/sale — page app/shop/sale/page.tsx, only through layout app/shop/layout.tsx',
      '  visited by 1 case: e2e/shop.spec.ts > opens a sale',
      'Visits are read from the recording, where 3 of 4 cases kept their page paths.',
      '1 visited path fits no route read here: /en/about',
    ].join('\n'));
  });

  it('tells a recording that kept no page path from one whose cases visited none of the routes', async () => {
    await indexed(SHOP);
    recorded({ 'adds two numbers': undefined });
    const unkept = await routes('components/Nav.tsx');
    expect(unkept).toContain('No recorded case kept the page paths it visited, so which cases visit these routes is not known.');
    expect(unkept).not.toContain('no recorded case visited it');

    recorded({ 'opens nothing': [] });
    const kept = await routes('components/Nav.tsx');
    expect(kept).toContain('- /legal — page app/legal/page.tsx, only through layout app/layout.tsx\n  no recorded case visited it');
    expect(kept).toContain('Visits are read from the recording, where 1 of 1 case kept its page paths.');
  });
});

describe('ask discover --to with a recording that does not read', () => {
  it('names the recording and why, and calls no route unvisited', async () => {
    await indexed(SHOP);
    const at = testCoverageFile(root);
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, 'ab');

    const read = await routes();
    expect(read).toMatch(/The recording at \S+coverage\.bin was not read: the record has a truncated header\.$/u);
    expect(read).not.toContain('no recorded case');
  });
});

describe('ask discover --to in a package without routes', () => {
  it('answers with the files alone', async () => {
    await indexed({ ...SHOP, 'package.json': JSON.stringify({ name: 'shop', private: true }) });
    recorded({ 'reads about': ['/about'] });

    expect(await routes()).toBe('');
    expect(await ask('app/shop/layout.tsx')).toBe([
      '1 file in all of them, nearest first:',
      '- 1 file reaching `app/shop/layout.tsx`',
      'each row: imports reaching `app/shop/layout.tsx`',
      '0 app/shop/layout.tsx',
    ].join('\n'));
  });
});
