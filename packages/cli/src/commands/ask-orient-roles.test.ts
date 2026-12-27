import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import '../bin.fixture.js';
import { main } from '../bin.js';
import { EXIT_CLEAN, EXIT_OPERATOR } from '../exit.js';

/**
 * `variance ask orient --roles`, through the command a person types: what each
 * counted file is for, read from the code map `variance index` derived, and a
 * loose end settled by declaring its root in `entrypoints`.
 */

const cwd = process.cwd();

beforeEach(() => {
  vi.stubEnv('VARIANCE_AUTHORITY_CACHE', mkdtempSync(join(tmpdir(), 'va-roles-cache-')));
});

afterEach(() => {
  process.chdir(cwd);
  vi.unstubAllEnvs();
});

/** A package whose manifest offers `index.ts`, its test, a helper only the test imports, and a script nothing imports. */
const KIT = {
  '.gitignore': 'node_modules\n',
  'package.json': JSON.stringify({ private: true, workspaces: ['packages/*'] }),
  'packages/kit/package.json': JSON.stringify({ name: '@t/kit', exports: { '.': './src/index.ts' } }),
  'packages/kit/src/index.ts': "export { util } from './util.js';\n",
  'packages/kit/src/util.ts': 'export const util = 1;\n',
  'packages/kit/src/index.test.ts': "import { util } from './index.js';\nimport { made } from './make.js';\nexport const checked = util === made;\n",
  'packages/kit/src/make.ts': 'export const made = 1;\n',
  'packages/kit/scripts/seed.ts': "import { util } from '../src/util.js';\nexport const seeded = util;\n",
};

/** `files` written and committed in a new checkout, which is where the test now stands. */
function repository(files: Readonly<Record<string, string>>): string {
  // The cache is keyed by the path the checkout is at, which a temporary directory's name is not on macOS.
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'va-roles-')));
  const write = (path: string, text: string): void => {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  };
  for (const [path, text] of Object.entries(files)) write(path, text);
  const git = (args: readonly string[]): void => {
    execFileSync('git', args, { cwd: root, stdio: 'pipe' });
  };
  git(['init', '--quiet', '--initial-branch', 'main']);
  git(['config', 'user.email', 'fixture@example.test']);
  git(['config', 'user.name', 'Fixture']);
  git(['add', '-A']);
  git(['commit', '--quiet', '-m', 'the checkout']);
  process.chdir(root);
  return root;
}

async function run(argv: readonly string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await main(argv, { out: (text) => { out += text; }, err: (text) => { err += text; } });
  return { code, out, err };
}

describe('variance ask orient --roles', () => {
  it('counts each role, names the roots and lists the loose ends with what imports them', async () => {
    repository(KIT);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const sorted = await run(['ask', 'orient', '--roles', '.']);
    expect(sorted.code).toBe(EXIT_CLEAN);
    expect(sorted.err).toBe('');
    expect(sorted.out).toMatchInlineSnapshot(`
      "# 5 counted files under the checkout: 2 production, 1 test, 1 support, 1 loose end

      Roots (manifest: its package.json; config: \`entrypoints\`; graph: what its own package never imports), by files reached here:
      - @t/kit (manifest): 2 from 1 start

      Loose ends — no root or test reaches them; declare a root in \`entrypoints\` of the root config, or delete the file:
      - packages/kit/scripts/seed.ts (in packages/kit/scripts; nothing imports it)
      "
    `);

    const asked = await run(['ask', 'orient', '--roles', 'packages/kit/', '--files', 'packages/kit/src/make.ts,packages/kit/src/util.ts,src/gone.ts']);
    expect(asked.code).toBe(EXIT_CLEAN);
    expect(asked.out).toMatchInlineSnapshot(`
      "# 5 counted files under packages/kit: 2 production, 1 test, 1 support, 1 loose end
      packages/kit/src/make.ts: support
      packages/kit/src/util.ts: production, reached from @t/kit
      src/gone.ts: not counted by the code map

      Roots (manifest: its package.json; config: \`entrypoints\`; graph: what its own package never imports), by files reached here:
      - @t/kit (manifest): 2 from 1 start

      Loose ends — no root or test reaches them; declare a root in \`entrypoints\` of the root config, or delete the file:
      - packages/kit/scripts/seed.ts (in packages/kit/scripts; nothing imports it)
      "
    `);
  });

  it('sorts the files of applications whose manifests give no name, each called by its folder', async () => {
    repository({
      'package.json': JSON.stringify({ private: true, workspaces: ['apps/*'] }),
      'apps/web/package.json': JSON.stringify({ private: true, dependencies: { next: '15.0.0' } }),
      'apps/web/app/page.tsx': 'export default function Page() { return null; }\n',
      'apps/web/app/page.test.tsx': "import Page from './page.js';\nexport const checked = Page;\n",
      'apps/admin/package.json': JSON.stringify({ private: true, scripts: { dev: 'vite' } }),
      'apps/admin/main.ts': 'export const started = true;\n',
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    expect((await run(['ask', 'orient', '--roles', '.'])).out).toMatchInlineSnapshot(`
      "# 3 counted files under the checkout: 2 production, 1 test, 0 support, 0 loose ends

      Roots (manifest: its package.json; config: \`entrypoints\`; graph: what its own package never imports), by files reached here:
      - ./apps/admin (graph): 1 from 1 start
      - ./apps/web (graph): 1 from 1 start

      Routes, read from the Next.js file convention (\`conventions\` in the root config turns one off):
      - / (page): apps/web/app/page.tsx
      "
    `);
  });

  it('names what imports a loose end, read off the source index', async () => {
    repository({ ...KIT, 'packages/kit/scripts/seed.ts': "import { util } from '../src/util.js';\nimport { lib } from './lib.js';\nexport const seeded = util + lib;\n", 'packages/kit/scripts/lib.ts': 'export const lib = 1;\n' });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const { out } = await run(['ask', 'orient', '--roles', 'packages/kit/scripts']);
    expect(out).toContain('- packages/kit/scripts/lib.ts (in packages/kit/scripts; imported by packages/kit/scripts/seed.ts)');
    expect(out).toContain('- packages/kit/scripts/seed.ts (in packages/kit/scripts; nothing imports it)');
  });

  it('words an `entrypoints` the reader refuses once, on the code map `variance index` could not prepare', async () => {
    repository({ ...KIT, 'variance.config.json': JSON.stringify({ entrypoints: { '../elsewhere': ['*.ts'] } }) });
    const { code, out } = await run(['index']);
    expect(code).toBe(EXIT_OPERATOR);
    expect(out).toMatch(/^code map: not prepared: .*variance\.config\.json: "entrypoints\.\.\.\/elsewhere" is not a directory inside the repository/mu);
  });

  it('refuses a folder that climbs out of the checkout, as `--from` refuses it', async () => {
    repository(KIT);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const climbed = await run(['ask', 'orient', '--roles', '../elsewhere']);
    expect(climbed.code).not.toBe(EXIT_CLEAN);
    expect(climbed.err).toContain('"../elsewhere" is not a directory inside the repository');
  });

  it('makes a loose end production once the root config declares its root in entrypoints', async () => {
    repository({ ...KIT, 'variance.config.json': JSON.stringify({ entrypoints: { 'packages/kit': ['scripts/*.ts'] } }) });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    expect((await run(['ask', 'orient', '--roles', '.'])).out).toMatchInlineSnapshot(`
      "# 5 counted files under the checkout: 3 production, 1 test, 1 support, 0 loose ends

      Roots (manifest: its package.json; config: \`entrypoints\`; graph: what its own package never imports), by files reached here:
      - @t/kit (manifest): 2 from 1 start
      - packages/kit: scripts/*.ts (config): 2 from 1 start
      "
    `);
  });

  it('names the routes of a Next.js application with their layouts, unless the root config turns the convention off', async () => {
    const shop = {
      'package.json': JSON.stringify({ private: true, workspaces: ['apps/*'] }),
      'apps/shop/package.json': JSON.stringify({ name: '@t/shop', dependencies: { next: '16.0.0' } }),
      'apps/shop/app/layout.tsx': 'export default function Root() { return null; }\n',
      'apps/shop/app/page.tsx': 'export default function Home() { return null; }\n',
      'apps/shop/app/search/layout.tsx': 'export default function Search() { return null; }\n',
      'apps/shop/app/search/[collection]/page.tsx': 'export default function Collection() { return null; }\n',
      'apps/shop/app/api/cart/route.ts': 'export const GET = () => new Response();\n',
    };
    repository(shop);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const sorted = await run(['ask', 'orient', '--roles', 'apps/shop']);
    expect(sorted.out).toContain(`
Routes, read from the Next.js file convention (\`conventions\` in the root config turns one off):
- / (page): apps/shop/app/page.tsx, in apps/shop/app/layout.tsx
- /api/cart (handler): apps/shop/app/api/cart/route.ts
- /search/[collection] (page): apps/shop/app/search/[collection]/page.tsx, in apps/shop/app/layout.tsx, apps/shop/app/search/layout.tsx
`);
    const asked = ['ask', 'orient', '--roles', 'apps/shop', '--files', 'apps/shop/app/search/layout.tsx'];
    expect((await run(asked)).out).toContain('\n  layout of 1 page: /search/[collection]\n');

    repository({ ...shop, 'variance.config.json': JSON.stringify({ conventions: { next: false } }) });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    expect((await run(asked)).out).toMatch(/search\/layout\.tsx: production, reached from @t\/shop\n\nRoots[^\n]*\n- [^\n]*\n$/);
  });

  it('names the pages of a React Router table with the address it gives each, and lists by line what it could not read', async () => {
    const admin = {
      'package.json': JSON.stringify({ name: '@t/admin', private: true, dependencies: { 'react-router': '7.0.0' } }),
      'src/paths.ts': "export const paths = { app: { root: { path: '/app' }, user: { path: 'users/:userId' } }, built: { path: ['/', 'built'].join('') } } as const;\n",
      'src/router.tsx': `import { createBrowserRouter } from 'react-router';
import { paths } from './paths.js';
import { Root } from './root.js';
import { reportPath } from './report-path.js';

export const router = createBrowserRouter([
  {
    path: paths.app.root.path,
    element: <Root />,
    children: [
      { index: true, lazy: () => import('./home.js') },
      { path: paths.app.user.path, lazy: () => import('./user.js') },
      { path: reportPath('weekly'), lazy: () => import('./report.js') },
    ],
  },
  { path: paths.built.path, lazy: () => import('./built.js') },
]);
`,
      'src/root.tsx': 'export const Root = () => null;\n',
      'src/home.tsx': 'export const Component = () => null;\n',
      'src/user.tsx': 'export const Component = () => null;\n',
      'src/report.tsx': 'export const Component = () => null;\n',
      'src/built.tsx': 'export const Component = () => null;\n',
      'src/report-path.ts': 'export const reportPath = (name: string) => `reports/${name}`;\n',
    };
    repository(admin);
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);

    const asked = ['ask', 'orient', '--roles', '.', '--files', 'src/user.tsx'];
    const { out } = await run(asked);
    expect(out).toContain('\n  route /app/users/:userId (page); read from the route table, src/router.tsx:12\n');
    expect(out).toContain(`
Routes, read from the React Router route table (\`conventions\` in the root config turns one off):
- /app (page): src/home.tsx, declared at src/router.tsx:11
- /app (page): src/root.tsx, declared at src/router.tsx:8
- /app/users/:userId (page): src/user.tsx, declared at src/router.tsx:12

Not read from a route table:
- src/router.tsx:13: its path is built by a call
- src/router.tsx:16: \`paths.built.path\` is not followed to a string in src/paths.ts
`);

    repository({ ...admin, 'variance.config.json': JSON.stringify({ conventions: { 'react-router': false } }) });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    expect((await run(asked)).out).not.toContain('route');
  });

  it('names a page through the file that passes it on, and guesses at none whose import did not resolve', async () => {
    const root = repository({
      'package.json': JSON.stringify({ name: '@t/site', private: true, dependencies: { react: '19.0.0', 'react-router': '7.0.0' } }),
      'src/router.tsx': `import { Suspense } from 'react';
import { createHashRouter, Navigate } from 'react-router';
import { Lost } from '@/lost';
import { Frame, Help, links } from './pages/index.js';

createHashRouter([
  { path: 'help', element: <Suspense><Help /></Suspense> },
  { path: 'lost', element: <Frame><Lost /></Frame> },
  { path: 'old', element: <Navigate to="/help" /> },
  { path: links.far, element: <Help />, children: [
    { path: 'near', element: <Help /> },
  ] },
]);
`,
      'src/pages/index.ts': "export { Help } from './help.js';\nexport { Frame } from './frame.js';\nexport { links } from './links.js';\n",
      'src/pages/help.tsx': 'export const Help = () => null;\n',
      'src/pages/frame.tsx': 'export const Frame = () => null;\n',
      'src/pages/links.ts': "export const links = { far: '/far' };\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const asked = ['ask', 'orient', '--roles', '.'];
    expect((await run(asked)).out).toContain(`
- /help (page): src/pages/help.tsx, declared at src/router.tsx:7

Not read from a route table:
- src/router.tsx:8: /lost, \`@/lost\`, which it renders, resolved to no file
- src/router.tsx:9: /old, it renders only \`Navigate\` of \`react-router\`
- src/router.tsx:10: \`links.far\` is declared in src/pages/links.ts, more than one import away
- src/router.tsx:11: its parent's path, line 10, did not read
`);

    writeFileSync(join(root, 'src/router.tsx'), "import { createHashRouter } from 'react-router';\ncreateHashRouter([]);\n");
    expect((await run(asked)).out).toContain('\n- src/router.tsx:1: src/router.tsx is not the text the index read: run `variance index`\n');
  });

  it('names the file of each TanStack Router route with the address its route id gives', async () => {
    repository({
      'package.json': JSON.stringify({ name: '@t/desk', private: true, dependencies: { '@tanstack/react-router': '1.0.0' } }),
      'src/routes/_signed/route.tsx': "import { createFileRoute } from '@tanstack/react-router';\nexport const Route = createFileRoute('/_signed')({ component: () => null });\n",
      'src/routes/_signed/tickets.$id.tsx': "import { createFileRoute } from '@tanstack/react-router';\n\nexport const Route = createFileRoute('/_signed/tickets/$id')({ component: () => null });\n",
      'src/extra.tsx': "import { createRoute } from '@tanstack/react-router';\nexport const extra = createRoute({ path: '/extra' });\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    expect((await run(['ask', 'orient', '--roles', '.'])).out).toContain(`
Routes, read from the TanStack Router route table (\`conventions\` in the root config turns one off):
- /tickets/$id (page): src/routes/_signed/tickets.$id.tsx, declared at src/routes/_signed/tickets.$id.tsx:3

Not read from a route table:
- src/extra.tsx:2: \`createRoute\` takes its parent from code
`);
  });

  it('names a file as a page only where what is written says so, and lists every other entry with why', async () => {
    const routes = (head: string, entries: readonly string[]): string =>
      `import { createBrowserRouter } from 'react-router';\n${head}\ncreateBrowserRouter([\n${entries.map((entry) => `{ ${entry} },\n`).join('')}]);\n`;
    repository({
      'package.json': JSON.stringify({ name: '@t/web', private: true, dependencies: { react: '19.0.0', 'react-router': '7.0.0', '@tanstack/react-router': '1.0.0', charts: '1.0.0', '@t/ui': '1.0.0' } }),
      'ui/package.json': JSON.stringify({ name: '@t/ui', main: './dist/index.js' }),
      'ui/src/index.ts': 'export const Dash = () => null;\n',
      'src/home.tsx': 'export const Home = () => null;\n',
      'src/made.tsx': "import { memo } from 'react';\nimport { Home } from './home.js';\nexport default memo(Home);\n",
      'src/guard.tsx': 'export const Guard = () => null;\nexport type Kind = string;\n',
      'src/people.tsx': 'export const Team = () => null;\nexport const Users = () => null;\n',
      'src/people/index.ts': "export { Team, Users } from '../people.js';\n",
      'src/later.ts': "import { lazy } from 'react';\nexport const Later = lazy(() => import('./home.js'));\n",
      'src/a-elements.tsx': routes("import { Suspense } from 'react'; import { Chart } from 'charts'; import { Dash } from '@t/ui'; import { Guard } from './guard.js'; import type { Kind } from './guard.js'; import { Home } from './home.js'; import Made from './made.js';", [
        "path: 'workspace', element: <Guard><Dash /></Guard>",
        "path: 'inside', element: <Guard><Chart /></Guard>",
        "path: 'prop', element: <Guard page={<Home />} />",
        "path: 'around', element: <Suspense fallback={<Guard />}><Home /></Suspense>",
        "path: 'made', element: <Made />",
      ]),
      'src/b-made.tsx': routes("import { lazy, memo } from 'react'; import * as People from './people/index.js'; import { Home } from './home.js'; import { Later } from './later.js'; const Safe = memo(Home); const { Team } = People; const Own = () => { void import('./home.js'); return <p />; }; const Lazy = lazy(() => import('./people/index.js').then((m) => ({ default: m.Team })));", [
        "path: 'wrapped', Component: Safe",
        "path: 'taken', element: <Team />",
        "path: 'own', element: <Own />",
        "path: 'member', element: <People.Users />",
        "path: 'lazy', element: <Lazy />",
        "path: 'elsewhere', element: <Later />",
      ]),
      'src/c-lazy.tsx': routes("import { convert } from './convert.js';", [
        "path: 'awaited', lazy: async () => { const { Users } = await import('./people/index.js'); return { Component: Users }; }",
        "path: 'handed', lazy: () => import('./people/index.js').then(convert)",
      ]),
      'src/d-reasons.tsx': routes("const more = [{ path: 'x' }]; enum Paths { Home = '/' }", ['path: Paths.Home', 'path: `/a${more.length}`']).replace('[\n{', '[\n...more,\n{'),
      'src/e-passed.tsx': "import { createBrowserRouter } from 'react-router';\nimport { make } from './convert.js';\nmake(createBrowserRouter);\n",
      'src/f-jsx.tsx': "import { Route, Routes } from 'react-router';\nexport const App = () => <Routes><Route path=\"/\" /></Routes>;\n",
      'src/g-namespace.tsx': "import * as RR from 'react-router';\n\nRR.createBrowserRouter([]);\n",
      'src/h-hook.tsx': "import { useNavigate } from 'react-router';\nexport const go = useNavigate;\n",
      'src/convert.ts': 'export const convert = (m: unknown) => m;\nexport const make = convert;\n',
      'src/routes/api.ts': "import { createFileRoute } from '@tanstack/react-router';\nexport const Route = createFileRoute('/api')({ server: { handlers: {} } });\n",
      'src/routes/posts.lazy.tsx': "import { createLazyRoute } from '@tanstack/react-router';\nexport const Route = createLazyRoute('/posts')({ component: () => null });\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const { out } = await run(['ask', 'orient', '--roles', '.']);
    expect(out.slice(out.indexOf('\nRoutes, read from'), out.indexOf('\nLoose ends')).split('\n').filter((line) => line.startsWith('- '))).toEqual([
      '- /around (page): src/home.tsx, declared at src/a-elements.tsx:7',
      '- /awaited (page): src/people.tsx, declared at src/c-lazy.tsx:4',
      '- /lazy (page): src/people.tsx, declared at src/b-made.tsx:8',
      '- /member (page): src/people.tsx, declared at src/b-made.tsx:7',
      '- /own (page): src/b-made.tsx, declared at src/b-made.tsx:6',
      '- src/a-elements.tsx:4: /workspace, `@t/ui`, which it renders, resolved to no file',
      '- src/a-elements.tsx:5: /inside, it renders `Chart` of `charts` inside `Guard`, and which of them is the page is not written',
      '- src/a-elements.tsx:6: /prop, it gives `Guard` a `page` that may be a component, and which of them is the page is not written',
      '- src/a-elements.tsx:8: /made, `default` is not followed to a component in src/made.tsx',
      '- src/b-made.tsx:4: /wrapped, `Safe`, which it renders, is not followed to a component',
      '- src/b-made.tsx:5: /taken, `Team`, which it renders, is not followed to a component',
      '- src/b-made.tsx:9: /elsewhere, `Later` is not followed to a component in src/later.ts',
      '- src/c-lazy.tsx:5: /handed, which component it takes from src/people/index.ts is not followed',
      '- src/d-reasons.tsx:4: it is a spread, which is not followed',
      '- src/d-reasons.tsx:5: `Paths.Home` is neither imported nor a `const` of this file',
      '- src/d-reasons.tsx:6: its path is a template with an expression in it',
      '- src/e-passed.tsx:3: `createBrowserRouter` is passed on, not called',
      '- src/f-jsx.tsx:2: its routes are written as `<Route>` elements, which are not read',
      '- src/g-namespace.tsx:3: `RR.createBrowserRouter` is called off the whole package, which is not followed',
      '- src/routes/api.ts:2: /api, it has no `component`, so this file is not its page',
      '- src/routes/posts.lazy.tsx:2: `createLazyRoute` completes a route declared elsewhere, which is not followed',
    ]);
  });

  it('lists a route as not read where its page is in no shape known to hold one', async () => {
    const router = (head: string, entries: readonly string[]): string =>
      `import { createBrowserRouter } from 'react-router';\n${head}\ncreateBrowserRouter([\n${entries.map((entry) => `{ ${entry} },\n`).join('')}]);\n`;
    repository({
      'package.json': JSON.stringify({ name: '@t/shapes', private: true, dependencies: { react: '19.0.0', 'react-router': '7.0.0', '@tanstack/react-router': '1.0.0' } }),
      'src/pages/login.tsx': 'export default function Login() { return null; }\n',
      'src/wrap.ts': 'export const wrap = (it: unknown) => it as () => null;\nexport const convert = wrap;\n',
      'src/guard.tsx': 'export const Guard = () => null;\n',
      'src/made.tsx': `import { wrap } from './wrap.js';
import Login from './pages/login.js';
const load = () => import('./pages/login.js');
const Panel = () => <p />;
export const Called = wrap(() => import('./pages/login.js'));
export const { Deep } = wrap(() => import('./pages/login.js'));
export const Named = wrap(load);
export const Alias = Login;
export const Wrapped = wrap(Panel);
export const Drawn = wrap(wrap(() => <Panel />));
export default wrap(() => import('./pages/login.js'));
`,
      'src/a-declared.tsx': router("import Made, { Alias, Called, Deep, Drawn, Named, Wrapped } from './made.js'; import { convert } from './wrap.js';", [
        "path: 'called', element: <Called />",
        "path: 'deep', element: <Deep />",
        "path: 'named', element: <Named />",
        "path: 'alias', element: <Alias />",
        "path: 'default', element: <Made />",
        "path: 'handed', lazy: () => import('./made.js').then(convert)",
        "path: 'wrapped', element: <Wrapped />",
        "path: 'drawn', element: <Drawn />",
      ]),
      'src/b-props.tsx': router("import { lazy } from 'react'; import { Guard } from './guard.js'; import { wrap } from './wrap.js'; import Login from './pages/login.js'; import * as pages from './made.js'; const FAQ = Login;", [
        "path: 'lazy', element: <Guard component={lazy(() => import('./pages/login.js'))} />",
        "path: 'called', element: <Guard component={wrap(Login)} />",
        "path: 'upper', element: <Guard component={FAQ} />",
        "path: 'member', element: <Guard component={pages.Alias} />",
        "path: 'spread', element: <Guard {...{ component: Login }} />",
        "path: 'inline', element: <Guard><h1>Not found</h1></Guard>",
        "path: 'text', element: <Guard>Not found</Guard>",
        "path: 'plain', element: <Guard wide size={2} title={`a`} roles={['admin', { level: 1 }]} fallback={<Login />} />",
      ]),
      'src/c-both.tsx': `import * as RR from 'react-router';
import { createBrowserRouter, createRoutesFromElements, Route, Routes } from 'react-router';
import { wrap } from './wrap.js';
const Root = () => <Routes><Route path="/jsx" /></Routes>;
createBrowserRouter([{ path: '/both/*', Component: Root }]);
RR.createHashRouter([]);
wrap(createBrowserRouter);
createBrowserRouter(createRoutesFromElements(<Route />));
`,
      'src/d-index.tsx': router("import Login from './pages/login.js'; const home = true;", ['index: home, element: <Login />']),
      // A type import resolves through the nearest tsconfig, a value import through the root's alone.
      'web/tsconfig.json': JSON.stringify({ compilerOptions: { paths: { '@/*': ['./*'] } } }),
      'web/dash.tsx': 'export const Dash = () => null;\nexport type Kind = string;\n',
      'web/typed.tsx': router("import { Dash } from '@/dash'; import type { Kind } from '@/dash'; export type { Kind };", ["path: 'typed', element: <Dash />"]),
      'web/untyped.tsx': router("import { Dash } from '@/dash';", ["path: 'untyped', element: <Dash />"]),
      'src/g-class.ts': "import { Route } from '@tanstack/react-router';\nexport const old = new Route({ path: '/old' });\n",
    });
    expect((await run(['index'])).code).toBe(EXIT_CLEAN);
    const { out } = await run(['ask', 'orient', '--roles', '.']);
    const lost = (name: string): string => `\`${name}\` is not followed to a component in src/made.tsx`;
    const given = (prop: string): string => `it gives \`Guard\` a \`${prop}\` that may be a component, and which of them is the page is not written`;
    const written = 'part of it is written in its `element`, beside or inside `Guard`, and which of them is the page is not written';
    expect(out.slice(out.indexOf('\nRoutes, read from'), out.indexOf('\nLoose ends')).split('\n').filter((line) => line.startsWith('- '))).toEqual([
      '- /both/* (page): src/c-both.tsx, declared at src/c-both.tsx:5',
      '- /drawn (page): src/made.tsx, declared at src/a-declared.tsx:11',
      '- /plain (page): src/guard.tsx, declared at src/b-props.tsx:11',
      '- /wrapped (page): src/made.tsx, declared at src/a-declared.tsx:10',
      `- src/a-declared.tsx:4: /called, ${lost('Called')}`,
      `- src/a-declared.tsx:5: /deep, ${lost('Deep')}`,
      `- src/a-declared.tsx:6: /named, ${lost('Named')}`,
      `- src/a-declared.tsx:7: /alias, ${lost('Alias')}`,
      `- src/a-declared.tsx:8: /default, ${lost('default')}`,
      '- src/a-declared.tsx:9: /handed, which component it takes from src/made.tsx is not followed',
      ...['lazy', 'called', 'upper', 'member'].map((path, at) => `- src/b-props.tsx:${at + 4}: /${path}, ${given('component')}`),
      '- src/b-props.tsx:8: /spread, it gives `Guard` properties from elsewhere, and a component may be one',
      `- src/b-props.tsx:9: /inline, ${written}`,
      `- src/b-props.tsx:10: /text, ${written}`,
      '- src/c-both.tsx:4: its routes are written as `<Route>` elements, which are not read',
      '- src/c-both.tsx:6: `RR.createHashRouter` is called off the whole package, which is not followed',
      '- src/c-both.tsx:7: `createBrowserRouter` is passed on, not called',
      '- src/d-index.tsx:4: its `index` is not written as `true` or `false`',
      '- src/g-class.ts:2: `Route` is a class whose routes are not followed',
      '- web/typed.tsx:4: /typed, `@/dash`, which it renders, resolved to no file',
      '- web/untyped.tsx:4: /untyped, `@/dash`, which it renders, resolved to no file',
    ]);
  });
});
