import { describe, expect, it } from 'vitest';
import type { CodeRoles, CodeRoute } from '@variance-authority/sense/code-map';
import { ROOTS_SHOWN, formatRoles } from './roles-format.js';

/**
 * What `variance ask orient --roles` says, held without a repository: every
 * number is one the addon would have handed over, so what is pinned is the
 * order, the words, and how a loose end is said to be settled.
 */

const ANSWER: CodeRoles = {
  current: true,
  files: 9,
  counts: [
    { role: 'production', files: 4 },
    { role: 'test', files: 2 },
    { role: 'support', files: 1 },
    { role: 'loose end', files: 2 },
  ],
  roots: [
    { name: '@t/kit', from: 'manifest', starts: 1, files: 3 },
    { name: 'apps/web: app/**/page.tsx', from: 'config', starts: 2, files: 1 },
    { name: 'apps/web: app/**/page.jsx', from: 'config', starts: 0, files: 0 },
  ],
  loose: 2,
  looseServed: 0,
  looseEnds: [
    { path: 'apps/web/scripts/old.ts', folder: 'apps/web/scripts', served: false, importers: ['apps/web/scripts/a.ts', 'apps/web/scripts/b.ts', 'apps/web/scripts/c.ts', 'apps/web/scripts/d.ts'] },
  ],
  routed: 0,
  routes: [],
  unrouted: 0,
  unread: [],
  undeclared: 0,
  unreadRoutes: [],
  asked: [
    { path: 'packages/kit/src/util.ts', role: 'production', roots: ['@t/kit'], serves: 0, routes: [], wraps: 0, wrapped: [] },
    { path: 'nowhere.ts', role: null, roots: [], serves: 0, routes: [], wraps: 0, wrapped: [] },
  ],
};

describe('formatRoles', () => {
  it('counts the roles, names each root by who declared it, and says how a loose end is settled', () => {
    expect(formatRoles(ANSWER, '')).toBe(
      [
        '# 9 counted files under the checkout: 4 production, 2 test, 1 support, 2 loose ends',
        'packages/kit/src/util.ts: production, reached from @t/kit',
        'nowhere.ts: not counted by the code map',
        '',
        'Roots (manifest: its package.json; config: `entrypoints`; graph: what its own package never imports), by files reached here:',
        '- @t/kit (manifest): 3 from 1 start',
        '- apps/web: app/**/page.tsx (config): 1 from 2 starts',
        '- apps/web: app/**/page.jsx (config): starts at no file: it matches none, or only tests',
        '',
        'Loose ends — no root or test reaches them; declare a root in `entrypoints` of the root config, or delete the file:',
        '- apps/web/scripts/old.ts (in apps/web/scripts; imported by apps/web/scripts/a.ts, apps/web/scripts/b.ts, apps/web/scripts/c.ts and 1 more)',
        '1 more not shown; ask a folder inside this one to narrow.',
      ].join('\n'),
    );
  });

  it('counts the roots past those shown, and says when the roles are from an earlier index', () => {
    const unmatched = { name: 'apps/web: app/**/page.jsx', from: 'config' as const, starts: 0, files: 0 };
    const roots = [...Array.from({ length: ROOTS_SHOWN + 2 }, (_, at) => ({ name: `@t/p${at}`, from: 'graph' as const, starts: 1, files: 1 })), unmatched];
    const said = formatRoles({ ...ANSWER, current: false, roots, loose: 0, looseEnds: [], asked: [] }, 'packages').split('\n');
    expect(said[0]).toBe('# 9 counted files under packages: 4 production, 2 test, 1 support, 2 loose ends');
    expect(said).toContain('- 2 more roots');
    // A pattern that starts at no file is named past the cut, so a mistyped declaration shows.
    expect(said).toContain('- apps/web: app/**/page.jsx (config): starts at no file: it matches none, or only tests');
    expect(said.at(-1)).toMatch(/earlier source index/u);
  });

  it('tells a page the framework loads from a file to delete', () => {
    const looseEnds = [{ path: 'app/cart/page.tsx', folder: 'app/cart', served: true, importers: [] }];
    const said = formatRoles({ ...ANSWER, loose: 2, looseServed: 1, looseEnds }, '').split('\n');
    expect(said.slice(-3, -1)).toEqual([
      'Loose ends — no root or test reaches them, but the framework loads 1 of them for a route, with all they import. Declare those in `entrypoints` of the root config, then ask again before deleting any:',
      '- app/cart/page.tsx (in app/cart; nothing imports it; loaded for a route)',
    ]);
  });

  it('names each route with its layouts and the convention it was read from, and what did not read', () => {
    const page: CodeRoute = { address: '/search/[collection]', path: 'app/search/[collection]/page.tsx', kind: 'page', intercepts: false, layouts: ['app/layout.tsx', 'app/search/layout.tsx'], convention: 'Next.js' };
    const photo: CodeRoute = { address: '/photo', path: 'app/@modal/(.)photo/page.tsx', kind: 'page', slot: 'modal', intercepts: true, layouts: [], convention: 'Next.js' };
    const asked: CodeRoles['asked'] = [
      { path: page.path, role: 'production', roots: ['.'], serves: 1, routes: [page], wraps: 0, wrapped: [] },
      { path: 'app/search/layout.tsx', role: 'production', roots: ['.'], serves: 0, routes: [], wraps: 3, wrapped: [page, photo] },
    ];
    const said = formatRoles({ ...ANSWER, roots: [], loose: 0, looseEnds: [], asked, routed: 3, routes: [page, photo], unrouted: 1, unread: ['app/[id/page.tsx'] }, '').split('\n');
    expect(said.slice(1)).toEqual([
      'app/search/[collection]/page.tsx: production, reached from .',
      '  route /search/[collection] (page); read from the Next.js file convention',
      'app/search/layout.tsx: production, reached from .',
      '  layout of 3 pages: /search/[collection]; /photo in slot @modal, intercepting and 1 more',
      '',
      'Routes, read from the Next.js file convention (`conventions` in the root config turns one off):',
      '- /search/[collection] (page): app/search/[collection]/page.tsx, in app/layout.tsx, app/search/layout.tsx',
      '- /photo in slot @modal, intercepting (page): app/@modal/(.)photo/page.tsx',
      '1 more not shown; ask a folder inside this one to narrow.',
      '',
      'Not read as routes, because the path does not follow the file convention: app/[id/page.tsx',
    ]);
  });

  it('names each route of a table with the line that declares it, beside those of a file convention, and what did not read', () => {
    const home: CodeRoute = { address: '/', path: 'web/app/page.tsx', kind: 'page', intercepts: false, layouts: [], convention: 'Next.js' };
    const user: CodeRoute = { address: '/users/:id', path: 'src/user.tsx', kind: 'page', intercepts: false, layouts: [], convention: 'React Router', declared: 'src/router.tsx:12' };
    const made: CodeRoute = { ...user, address: '/users/new', declared: 'src/router.tsx:11' };
    const asked: CodeRoles['asked'] = [{ path: user.path, role: 'production', roots: ['.'], serves: 3, routes: [user, made], wraps: 0, wrapped: [] }];
    const unreadRoutes = [{ path: 'src/router.tsx', line: 14, why: 'its path is built by a call' }, { path: 'src/router.tsx', line: 20, address: '/app', why: 'it renders `Guard` and `App`' }];
    const said = formatRoles({ ...ANSWER, roots: [], loose: 0, looseEnds: [], asked, routed: 3, routes: [home, user, made], undeclared: 3, unreadRoutes }, '').split('\n');
    expect(said.slice(1)).toEqual([
      'src/user.tsx: production, reached from .',
      '  route /users/:id (page); read from the route table, src/router.tsx:12',
      '  route /users/new (page); read from the route table, src/router.tsx:11',
      '  and 1 more route',
      '',
      'Routes, read from the Next.js file convention and the React Router route table (`conventions` in the root config turns one off):',
      '- / (page): web/app/page.tsx',
      '- /users/:id (page): src/user.tsx, declared at src/router.tsx:12',
      '- /users/new (page): src/user.tsx, declared at src/router.tsx:11',
      '',
      'Not read from a route table:',
      '- src/router.tsx:14: its path is built by a call',
      '- src/router.tsx:20: /app, it renders `Guard` and `App`',
      '1 more not shown; ask a folder inside this one to narrow.',
    ]);
  });
});
