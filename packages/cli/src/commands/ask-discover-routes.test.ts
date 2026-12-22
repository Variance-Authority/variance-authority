import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { sourceIndexPath } from '@variance-authority/sense/source-index';
import { encodeAsSetExecutionIndex } from '@variance-authority/sense/execution';
import { recordOfCases } from '@variance-authority/sense/cases';
import { testCoverageFile } from '@variance-authority/sense/record-location';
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

const SPEC = 'e2e/shop.spec.ts';

interface Case {
  readonly id: string;
  readonly name: string;
  /** The paths it visited, or undefined for a case that kept none. */
  readonly paths: readonly string[] | undefined;
}

/** A recording of `cases`, each named with the paths it visited, or none kept. */
function recorded(cases: Readonly<Record<string, readonly string[] | undefined>>, at?: string): void {
  recordedCases(Object.entries(cases).map(([name, paths]) => ({ id: `${SPEC} > ${name}`, name, paths })), at);
}

function recordedCases(cases: readonly Case[], at = testCoverageFile(root)): void {
  const visits = cases.map(({ paths }) => (paths === undefined ? undefined : { paths, sets: [], on: { table: [], fallback: undefined, segments: new Map() } }));
  const index = encodeAsSetExecutionIndex(
    { tests: cases.map(({ id, name }) => ({ id, file: SPEC, name })), modules: [] },
    [],
    cases.every(({ paths }) => paths === undefined) ? {} : { visits },
  );
  mkdirSync(dirname(at), { recursive: true });
  writeFileSync(at, recordOfCases({ index }));
}

/** The answer without the generation it is dated with. */
const ask = async (to: string, asked: { readonly limit?: number; readonly offset?: number } = {}): Promise<string> => (await askSource({ question: 'discover', to, ...asked })).replace(/\nSnapshot [^\n]+\n?$/u, '');

/** The answer from its routes on, without the files above them. */
const routes = async (to = PRICE, asked: Parameters<typeof ask>[1] = {}): Promise<string> => {
  const text = await ask(to, asked);
  const at = text.search(/^\d+ routes? ha|^No route |^Not read as routes|^The routes of these files|^No roles are kept/mu);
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
      '  no recorded case has a page path that fits it',
      '5 more routes not shown, 1 of them with a page path of a recorded case; a larger limit shows them.',
      'Visits are read from the recording, where 1 of 1 case kept its page paths; a path that fits several routes is given to the most specific.',
      'An address the server redirects is not recorded.',
    ]);
    expect(await routes(PRICE, { limit: 1, offset: 1 })).toBe('');
  });

  it('gives each page of a parallel slot the visits of the address it shares with the page beside it', async () => {
    await indexed({ ...SHOP, 'app/@modal/about/page.tsx': page('../../../components/Price') });
    recorded({ 'reads about': ['/about'] });

    const read = await routes();
    expect(read).toContain('- /about — page app/about/page.tsx\n  1 case has a page path that fits it: e2e/shop.spec.ts > reads about');
    expect(read).toContain("- /about in slot @modal — page app/@modal/about/page.tsx\n  1 case has a page path that fits it: e2e/shop.spec.ts > reads about");
  });

  it('fills a slot\'s catch-all in at the addresses of the App Router, and at none of `pages/`', async () => {
    await indexed({
      ...SHOP,
      'app/admin/@side/[...rest]/page.tsx': page('../../../../components/Price'),
      'app/@side/[...rest]/page.tsx': page('../../../components/Price'),
      'app/@opt/[[...all]]/page.tsx': page('../../../components/Price'),
      'app/admin/page.tsx': page(),
      'app/admin/users/page.tsx': page(),
      'pages/admin/old.tsx': page(),
    });
    recorded({ 'reads about': ['/about'], 'reads old': ['/admin/old'], 'opens the admin': ['/admin'], 'lists users': ['/admin/users'] });

    const read = await routes();
    expect(read).toContain('- /admin/[...rest] in slot @side — page app/admin/@side/[...rest]/page.tsx\n  1 case has a page path that fits it: e2e/shop.spec.ts > lists users\n');
    expect(read).toContain('- /[...rest] in slot @side — page app/@side/[...rest]/page.tsx\n  2 cases have a page path that fits it: e2e/shop.spec.ts > opens the admin, e2e/shop.spec.ts > reads about\n');
    expect(read).toContain('- /[[...all]] in slot @opt — page app/@opt/[[...all]]/page.tsx\n  no recorded case has a page path that fits it\n');
  });

  it.each([
    [
      'a slot has an address of its own ahead of a catch-all, which Next.js fills in there',
      { 'app/[...slug]/page.tsx': page(`../../${PRICE}`), 'app/dashboard/layout.tsx': page(), 'app/dashboard/page.tsx': page(), 'app/dashboard/default.tsx': page(), 'app/dashboard/@analytics/default.tsx': page(), 'app/dashboard/@analytics/visitors/page.tsx': page(`../../../../${PRICE}`) },
      '/dashboard/visitors',
      ['- /[...slug] — page app/[...slug]/page.tsx', true, '- /dashboard/visitors in slot @analytics — page app/dashboard/@analytics/visitors/page.tsx', true],
    ],
    [
      'a slot inside a slot shares the address of the ordinary page',
      { 'app/x/page.tsx': page(`../../${PRICE}`), 'app/@a/x/@b/page.tsx': page(`../../../../${PRICE}`) },
      '/x',
      ['- /x — page app/x/page.tsx', true, '- /x in slot @b — page app/@a/x/@b/page.tsx', true],
    ],
    [
      'the address of a slot page is not one of a dynamic route beside it',
      { 'app/[slug]/page.tsx': page(`../../${PRICE}`), 'app/@modal/login/page.tsx': page(`../../../${PRICE}`) },
      '/login',
      ['- /[slug] — page app/[slug]/page.tsx', false, '- /login in slot @modal — page app/@modal/login/page.tsx', true],
    ],
  ] as const)('%s', async (_, files, path, [first, one, second, two]) => {
    await indexed({ 'package.json': SHOP['package.json'], [PRICE]: SHOP[PRICE], 'app/layout.tsx': page(), ...files });
    recorded({ 'opens it': [path] });

    const read = await routes();
    const fits = (has: boolean): string => (has ? '1 case has a page path that fits it: e2e/shop.spec.ts > opens it' : 'no recorded case has a page path that fits it');
    expect(read).toContain(`${first}\n  ${fits(one)}\n`);
    expect(read).toContain(`${second}\n  ${fits(two)}\n`);
    expect(read.includes('A recording does not say which of the pages at one address was shown.')).toBe(one && two);
  });

  it('gives a slot the address no other page has', async () => {
    await indexed({ ...SHOP, 'app/legal/@terms/terms/page.tsx': page('../../../../components/Price') });
    recorded({ 'reads the terms': ['/legal/terms'] });

    const read = await routes();
    expect(read).toContain('- /legal/terms in slot @terms — page app/legal/@terms/terms/page.tsx\n  1 case has a page path that fits it: ');
    expect(read).not.toContain('fits no route read here');
  });

  it('gives an address to the page and to every page that intercepts it, and says a recording does not tell which was shown', async () => {
    await indexed({
      ...SHOP,
      'app/photo/[id]/page.tsx': page('../../../components/Price'),
      'app/feed/(..)photo/new/page.tsx': page('../../../../components/Price'),
      'app/shop/(..)photo/[id]/page.tsx': page('../../../../components/Price'),
      'app/@auth/(.)login/page.tsx': page('../../../components/Price'),
      'app/@auth/[...catchAll]/page.tsx': page('../../../components/Price'),
    });
    recorded({ 'opens a photo': ['/photo/new'], 'signs in': ['/login'] });

    const read = await routes();
    const photo = '1 case has a page path that fits it: e2e/shop.spec.ts > opens a photo';
    expect(read).toContain(`- /photo/[id] — page app/photo/[id]/page.tsx\n  ${photo}\n`);
    expect(read).toContain(`- /photo/new, intercepting — page app/feed/(..)photo/new/page.tsx\n  ${photo}`);
    expect(read).toContain(`- /photo/[id], intercepting — page app/shop/(..)photo/[id]/page.tsx\n  ${photo}`);
    expect(read).toContain(`- /login in slot @auth, intercepting — page app/@auth/(.)login/page.tsx\n  1 case has a page path that fits it: e2e/shop.spec.ts > signs in`);
    expect(read).toContain('- /[...catchAll] in slot @auth — page app/@auth/[...catchAll]/page.tsx\n  2 cases have a page path that fits it: ');
  });

  it('names a file whose path does not read as a route instead of saying no route has it', async () => {
    await indexed({
      ...SHOP,
      'components/Odd.tsx': 'export const Odd = 1;\n',
      'app/f/[id].json/route.ts': "import '../../../components/Odd';\nexport const GET = () => null;\n",
      'app/v/layout.tsx': page('../../components/Odd'),
      'app/v/[a]-[b]/page.tsx': page(),
    });

    expect(await routes('components/Odd.tsx')).toBe('Not read as routes, because the path does not follow the file convention: app/f/[id].json/route.ts, app/v/[a]-[b]/page.tsx');
  });

  it('takes no other file of a layout\'s folder for the layout of a page that does not read', async () => {
    await indexed({
      ...SHOP,
      'components/Odd.tsx': 'export const Odd = 1;\n',
      'app/v/layout.tsx': page(),
      'app/v/layout.test.tsx': page('../../components/Odd'),
      'app/v/[a]-[b]/page.tsx': page(),
    });

    expect(await routes('components/Odd.tsx')).toBe('No route has one of these files as its page, handler or layout (Next.js, read from imports).');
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

  it('says why the routes are not read where the config names a convention wrongly', async () => {
    for (const [conventions, why] of [
      [{ next: 'false' }, '"conventions.next" must be true or false, not "false"'],
      [{ nuxt: false }, '"conventions.nuxt" is not a convention read here; the ones read are `next`, `react-router`, `tanstack-router`'],
    ] as const) {
      await indexed({ ...SHOP, 'variance.config.json': JSON.stringify({ conventions }) });
      expect(await routes()).toBe(`The routes of these files were not read: ${root}/variance.config.json: ${why}.`);
      rmSync(root, { recursive: true, force: true });
      process.chdir(cwd);
    }
    root = '';
  });

  it('says no roles are kept where the code map left none to read the routes from', async () => {
    await indexed(SHOP);
    rmSync(`${sourceIndexPath(root)}.map.state`);

    expect(await routes()).toBe(`No roles are kept beside the source index of ${root}: \`variance index\` derives them in a checkout git lists. The routes of these files are read from them.`);
  });
});

describe('ask discover --to with a recorded run', () => {
  it('tells one test two projects ran as two cases, by their recorded ids', async () => {
    await indexed(SHOP);
    const name = 'reads about';
    recordedCases(['desktop', 'phone'].map((project) => ({ id: `${SPEC} > ${name} (${project})`, name, paths: ['/about'] })));

    expect(await routes()).toContain(`2 cases have a page path that fits it: ${SPEC} > ${name} [${SPEC} > ${name} (desktop)], ${SPEC} > ${name} [${SPEC} > ${name} (phone)]\n`);
  });

  it('says a recording was not read beside each route none of the others visited', async () => {
    await indexed({ ...SHOP, 'variance.config.json': JSON.stringify({ suites: { e2e: { kind: 'e2e' }, smoke: { kind: 'e2e' } } }) });
    recorded({ 'reads about': ['/about'] }, testCoverageFile(root, { suite: 'e2e' }));
    const broken = testCoverageFile(root, { suite: 'smoke' });
    mkdirSync(dirname(broken), { recursive: true });
    writeFileSync(broken, 'ab');

    const read = await routes();
    expect(read).toContain('- /about — page app/about/page.tsx\n  1 case has a page path that fits it: ');
    expect(read).toContain('- / — page app/page.tsx\n  no case read here has a page path that fits it, and 1 recording was not read\n');
    expect(read).toContain('  no case read here has a page path that fits it, and 1 recording was not read; a request a page makes is not recorded\n');
    expect(read).toMatch(/The recording at \S+smoke\S+coverage\.bin was not read: the record has a truncated header\./u);
    expect(read).not.toContain('no recorded case');
  });

  it('says no case it read kept its paths where another recording was not read', async () => {
    await indexed({ ...SHOP, 'variance.config.json': JSON.stringify({ suites: { e2e: { kind: 'e2e' }, smoke: { kind: 'e2e' } } }) });
    recorded({ 'adds two numbers': undefined }, testCoverageFile(root, { suite: 'e2e' }));
    const broken = testCoverageFile(root, { suite: 'smoke' });
    mkdirSync(dirname(broken), { recursive: true });
    writeFileSync(broken, 'ab');

    const read = await routes();
    expect(read).toContain('No case read here kept the page paths it visited, so which cases visit these routes is not known.');
    expect(read).not.toContain('No recorded case');
  });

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
      '  1 case has a page path that fits it: e2e/shop.spec.ts > reads about',
      '- /[page] — page app/[page]/page.tsx',
      '  1 case has a page path that fits it: e2e/shop.spec.ts > finds a shoe',
      '- /about — page app/about/page.tsx',
      '  1 case has a page path that fits it: e2e/shop.spec.ts > reads about',
      '- /api/price — handler app/api/price/route.ts',
      '  no case that kept its page paths has one that fits it; a request a page makes is not recorded',
      '- /shop/[...rest] — page app/shop/[...rest]/page.tsx, only through layout app/shop/layout.tsx',
      '  1 case has a page path that fits it: e2e/shop.spec.ts > finds a shoe',
      '- /shop/sale — page app/shop/sale/page.tsx, only through layout app/shop/layout.tsx',
      '  1 case has a page path that fits it: e2e/shop.spec.ts > opens a sale',
      'Visits are read from the recording, where 3 of 4 cases kept their page paths; a path that fits several routes is given to the most specific.',
      'A recording keeps no origin, so the same path in another application or on another site counts too.',
      'An address the server redirects is not recorded.',
      '1 visited path fits no route read here: /en/about',
    ].join('\n'));
  });

  it('tells a recording that kept no page path from one whose cases visited none of the routes', async () => {
    await indexed(SHOP);
    recorded({ 'adds two numbers': undefined });
    const unkept = await routes('components/Nav.tsx');
    expect(unkept).toContain('No recorded case kept the page paths it visited, so which cases visit these routes is not known.');
    expect(unkept).not.toContain('that fits it');

    recorded({ 'opens nothing': [] });
    const kept = await routes('components/Nav.tsx');
    expect(kept).toContain('- /legal — page app/legal/page.tsx, only through layout app/layout.tsx\n  no recorded case has a page path that fits it');
    expect(kept).toContain('Visits are read from the recording, where 1 of 1 case kept its page paths; ');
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
