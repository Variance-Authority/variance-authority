//! What a module's text says of the routes it declares: each entry's path, its parent and its page.

use super::*;

fn read(source: &str) -> Declared {
    declared("src/router.tsx", source, &[&REACT, &TANSTACK]).expect("a module that parses")
}

/// `source` after the import every table needs.
fn table(source: &str) -> Vec<Entry> {
    read(&format!("import {{ createBrowserRouter }} from 'react-router-dom'; {source}")).entries
}

fn text(path: &str) -> Written {
    Written::Text(path.to_owned())
}

fn within(inside: &[usize], called: &str, source: Source) -> Rendered {
    Rendered { called: called.to_owned(), source, within: inside.to_vec() }
}

fn from(called: &str, specifier: &str, name: &str) -> Rendered {
    within(&[], called, Source::Import { specifier: specifier.to_owned(), name: name.to_owned() })
}

#[test]
fn a_nested_entry_names_its_parent_and_the_line_its_path_is_on() {
    let entries = table("createBrowserRouter([\n{ path: '/app',\n children: [\n{ index: true },\n{\n path: `users`,\n children: [{ path: ':id' }] }] },\n{ path: '*' }]);");
    let said: Vec<_> = entries.iter().map(|entry| (entry.line, entry.parent, entry.index, entry.children, entry.path.clone())).collect();
    assert_eq!(
        said,
        [
            (2, None, false, true, text("/app")),
            (4, Some(0), true, false, Written::Absent),
            (6, Some(0), false, true, text("users")),
            (7, Some(2), false, false, text(":id")),
            (8, None, false, false, text("*")),
        ]
    );
}

#[test]
fn a_path_is_a_string_a_constant_of_the_module_or_one_it_imports_and_nothing_else() {
    let imported = |name: &str, members: &[&str]| Written::Imported { specifier: "./paths".to_owned(), name: name.to_owned(), members: members.iter().map(|one| (*one).to_owned()).collect() };
    let unread = |why: &str| Written::Unread(why.to_owned());
    for (path, read) in [
        ("HOME", text("/home")),
        ("OWN.user.path", text("/user")),
        ("paths.app.root", imported("paths", &["app", "root"])),
        ("START", imported("home", &[])),
        ("all.home", imported("*", &["home"])),
        ("old.home", imported("*", &["home"])),
        ("made('x')", unread("its path is built by a call")),
        ("`/${HOME}`", unread("its path is a template with an expression in it")),
        ("OWN['user'].path", unread("its path is neither a string nor a constant")),
        ("OWN.gone", unread("`OWN.gone` is not followed to a string in this file")),
        ("OPEN.home", unread("`OPEN.home` is not followed to a string in this file")),
        ("moved", unread("`moved` is not followed to a string in this file")),
        ("nowhere", unread("`nowhere` is neither imported nor a `const` of this file")),
    ] {
        let entries = table(&format!(
            "import {{ paths, home as START }} from './paths'; import * as all from './paths'; import old = require('./paths');
             const HOME = '/home'; const OWN = {{ user: {{ path: '/user' }} }} as const; const OPEN = {{ home: '/', ...OWN }}; let moved = '/moved';
             createBrowserRouter([{{ path: {path} }}]);"
        ));
        assert_eq!(entries[0].path, read, "{path}");
    }
}

#[test]
fn a_page_is_the_component_an_entry_renders() {
    let page = |called: &str, specifier: &str, name: &str| Page::Renders(vec![from(called, specifier, name)]);
    let unread = |why: &str| Page::Unread(why.to_owned());
    let lazy = || unread("its `lazy` is not followed to one component");
    let import = |specifier: &str, name: &str| Source::Import { specifier: specifier.to_owned(), name: name.to_owned() };
    let given = |prop: &str| unread(&format!("it gives `Guard` a `{prop}` that may be a component, and which of them is the page is not written"));
    let inline = || unread("part of it is written in its `element`, beside or inside `Guard`, and which of them is the page is not written");
    let lost = |name: &str| unread(&format!("`{name}`, which it renders, is not followed to a component"));
    for (entry, read) in [
        ("lazy: () => import('./page')", page("lazy", "./page", "Component")),
        ("lazy: async () => { const { Page } = await import('./page'); return { Component: Page }; }", page("lazy", "./page", "Page")),
        ("lazy: async () => { const m = await import('./page'); return { loader: m.load, Component: m.default }; }", page("lazy", "./page", "default")),
        ("lazy: () => import('./page').then((m) => ({ Component: m.Page }))", page("lazy", "./page", "Page")),
        ("lazy: () => import('./page').then(({ Page: Component }) => ({ Component }))", page("lazy", "./page", "Page")),
        ("lazy: { Component: async () => (await import('./page')).Page, loader: () => import('./load') }", page("lazy", "./page", "Page")),
        ("lazy: () => import('./page').then(convert(client))", Page::Renders(vec![within(&[], "lazy", Source::Module { specifier: "./page".to_owned() })])),
        ("lazy: async () => { const { Page } = await import('./page'); return { Component: guarded(Page) }; }", lazy()),
        ("lazy: async () => { if (dev) { return import('./a'); } return import('./b'); }", lazy()),
        ("lazy: () => import('./page').then((m) => m.Page)", lazy()),
        ("lazy: load('./page')", lazy()),
        ("lazy: () => dev ? import('./a') : import('./b')", lazy()),
        ("Component: Page", page("Page", "./page", "Page")),
        ("Component: All.Page", page("All.Page", "./all", "Page")),
        ("Component: Later", page("Later", "./later", "default")),
        ("Component: Team", page("Team", "./later", "Team")),
        ("Component: Own", Page::Renders(vec![within(&[], "Own", Source::Here)])),
        ("Component: Loads", Page::Renders(vec![within(&[], "Loads", Source::Here)])),
        ("Component: Safe", lost("Safe")),
        ("Component: Taken", lost("Taken")),
        ("Component: All", lost("All")),
        ("element: <Page />", page("Page", "./page", "Page")),
        ("element: <All.Page />", page("All.Page", "./all", "Page")),
        ("element: <All.Deep.Page />", lost("All.Deep.Page")),
        ("element: <Guard><div><Page title=\"a\" size={2} /></div></Guard>", Page::Renders(vec![from("Guard", "./guard", "default"), within(&[0], "Page", import("./page", "Page"))])),
        ("element: <div className=\"page\">\n <Page />\n </div>", page("Page", "./page", "Page")),
        ("element: <Page size={LARGE} />", unread("it gives `Page` a `size` that may be a component, and which of them is the page is not written")),
        ("element: <div {...more}><Page /></div>", unread("it gives an element properties from elsewhere, and a component may be one")),
        ("element: <Guard><h1>None</h1></Guard>", inline()),
        ("element: <><Guard />none</>", inline()),
        ("element: <div><h1>None</h1></div>", Page::Renders(vec![])),
        ("element: <Guard>{...pages}</Guard>", unread("what its `element` renders is computed")),
        ("Component: Drawn", Page::Renders(vec![within(&[], "Drawn", Source::Here)])),
        ("Component: Loader", lost("Loader")),
        ("element: <>{/* none */}<Page /></>", page("Page", "./page", "Page")),
        ("element: <Guard fallback={<Page />} />", page("Guard", "./guard", "default")),
        ("element: <Guard page={<Page />} />", given("page")),
        ("element: <Guard component={Page} />", given("component")),
        ("element: <Guard render={() => <Page />} />", given("render")),
        ("element: <Guard>{() => <Page />}</Guard>", unread("what its `element` renders is computed")),
        ("element: guarded(Page)", unread("its `element` is not followed to JSX")),
        ("loader: () => null", Page::Absent),
    ] {
        let entries = table(&format!(
            "import React, {{ lazy }} from 'react'; import {{ Page }} from './page'; import Guard from './guard'; import * as All from './all';
             const Later = lazy(() => import('./later')); const Team = React.lazy(() => import('./later').then((m) => ({{ default: m.Team }}))); function Own() {{ return null; }}
             const Loads = () => {{ void import('./later'); return <p />; }}; const Loader = async () => {{ await import('./later'); }}; const Drawn = guarded(Loads2); const Loads2 = () => <p />; const Safe = guarded(Page); const {{ Taken }} = All;
             createBrowserRouter([{{ path: '/', {entry} }}]);"
        ));
        assert_eq!(entries[0].page, read, "{entry}");
    }
}

#[test]
fn a_table_or_a_child_behind_a_constant_of_the_module_is_read_in_its_place() {
    let entries = table("const user = { path: ':id' }; const users = [user]; const routes = [{ path: '/users', children: users }]; createBrowserRouter(routes);");
    assert_eq!(entries.iter().map(|entry| (entry.parent, entry.path.clone())).collect::<Vec<_>>(), [(None, text("/users")), (Some(0), text(":id"))]);
    let endless = table("const routes = [{ path: 'a', children: routes }]; createBrowserRouter(routes);");
    assert_eq!(endless.len() as u32, DEEPEST + 1);
}

#[test]
fn what_is_not_written_as_an_entry_is_unread_at_its_line() {
    let why = |entry: &Entry| match &entry.path {
        Written::Unread(why) => (entry.line, entry.parent, why.clone()),
        other => panic!("{other:?} was read"),
    };
    let entries = table("import { more } from './more';\ncreateBrowserRouter([...more,\nmore,\n{ ...more },\n]);\ncreateBrowserRouter(more);");
    assert_eq!(
        entries.iter().map(why).collect::<Vec<_>>(),
        [
            (2, None, "it is a spread, which is not followed".to_owned()),
            (3, None, "it is not followed to an object".to_owned()),
            (4, None, "it takes in properties from elsewhere, and its path may be one".to_owned()),
            (6, None, "its routes are not followed to a list".to_owned()),
        ]
    );
    let used = read("import { useRoutes } from 'react-router'; export const Nested = () => useRoutes([{ path: 'a' }]);").entries;
    assert_eq!(used.iter().map(why).collect::<Vec<_>>(), [(1, None, "`useRoutes` serves its table under the route that renders it".to_owned())]);
}

#[test]
fn an_index_is_read_only_where_it_is_written_and_matters() {
    let entries = table("createBrowserRouter([{ index: home },\n{ path: 'a', index: home },\n{ index: false }]);");
    let why = Written::Unread("its `index` is not written as `true` or `false`".to_owned());
    assert_eq!(entries.into_iter().map(|entry| (entry.line, entry.index, entry.path)).collect::<Vec<_>>(), [(1, false, why), (2, false, text("a")), (3, false, Written::Absent)]);
}

#[test]
fn a_module_holds_a_component_only_in_a_shape_that_is_one() {
    for (source, holds) in [
        ("export const Page = () => null;", true),
        ("export function Page() { return null; }", true),
        ("export class Page {}", true),
        ("const Own = () => <p />; export const Page = memo(Own);", true),
        ("export const Page = connect(state)(forwardRef((props, ref) => <p ref={ref} />));", true),
        ("const Own = () => null; export const Page = Own;", true),
        ("export const Page = () => <a onClick={() => import('./sheet')} />;", true),
        ("import { Own } from './own'; export const Page = Own;", false),
        ("import { Own } from './own'; export const Page = memo(Own);", false),
        ("export const Page = loadable(() => import('./page'));", false),
        ("const load = () => import('./page'); export const Page = loadable(load);", false),
        ("function load() { return import('./page'); } export const Page = loadable(load);", false),
        ("export const Page = loadable(() => import('./page'), () => <p />);", false),
        ("export const Page = loadable(() => fetched('./page'));", false),
        ("export const Page = () => import('./page');", false),
        ("export const { Page } = load(() => <p />);", false),
        ("export let Page = () => null;", false),
        ("export const Page = other;  const other = Page;", false),
    ] {
        assert_eq!(target("src/page.tsx", source).expect("a module that parses").holds_component("Page"), holds, "{source}");
    }
    for (source, holds) in [("export default () => null;", true), ("export default function () { return null; }", true), ("export default memo(() => <p />);", true), ("export default loadable(() => import('./page'));", false)] {
        assert_eq!(target("src/page.tsx", source).expect("a module that parses").holds_component("default"), holds, "{source}");
    }
}

#[test]
fn a_function_of_the_same_name_from_elsewhere_declares_nothing() {
    let found = read("import { createBrowserRouter } from './mine'; createBrowserRouter([{ path: '/' }]); { const createFileRoute = (id) => id; createFileRoute('/a'); }");
    assert!(found.entries.is_empty() && found.files.is_empty());
}

#[test]
fn a_module_that_uses_a_router_and_declares_nothing_read_says_why_once() {
    let elements = "its routes are written as `<Route>` elements, which are not read";
    for (source, why) in [
        ("import { createBrowserRouter } from 'react-router';\nwrap(createBrowserRouter);", Some((2, "`createBrowserRouter` is passed on, not called"))),
        ("import { Route, Routes } from 'react-router';\nconst a = <Routes>\n<Route /></Routes>;", Some((2, elements))),
        ("import { createBrowserRouter, createRoutesFromElements, Route } from 'react-router';\ncreateBrowserRouter(createRoutesFromElements(<Route />));", Some((2, elements))),
        ("import * as RR from 'react-router';\nconst a = <RR.Route />;", Some((2, elements))),
        ("import * as RR from 'react-router';\n\nRR.createBrowserRouter([]);", Some((3, "`RR.createBrowserRouter` is called off the whole package, which is not followed"))),
        ("import { createLazyRoute } from '@tanstack/react-router';\ncreateLazyRoute('/a')({});", Some((2, "`createLazyRoute` completes a route declared elsewhere, which is not followed"))),
        ("import { Route } from '@tanstack/react-router';\nnew Route({});", Some((2, "`Route` is a class whose routes are not followed"))),
        ("import { createBrowserRouter } from 'react-router';\ncreateBrowserRouter([]);", None),
        ("import { createBrowserRouter } from 'react-router';\ntype Router = ReturnType<typeof createBrowserRouter>;", None),
        ("import * as RR from 'react-router';\nRR.useNavigate();", None),
    ] {
        let found: Vec<_> = read(source).entries.into_iter().map(|entry| (entry.line, entry.path)).collect();
        assert_eq!(found, why.map(|(line, why)| (line, Written::Unread(why.to_owned()))).into_iter().collect::<Vec<_>>(), "{source}");
    }
}

#[test]
fn a_file_route_is_its_id_and_its_file_is_its_page_when_it_gives_a_component() {
    let found = read("import { createFileRoute, createLazyFileRoute, createRoute } from '@tanstack/react-router';\ncreateFileRoute('/a')({ component: A });\ncreateLazyFileRoute('/b')({});\ncreateFileRoute(id)({ component: A });\ncreateRoute({ path: 'c' });\ncreateFileRoute('/d')(options);");
    let said = |why: &str| Err(why.to_owned());
    assert_eq!(
        found.files.into_iter().map(|one| (one.line, one.id, one.page)).collect::<Vec<_>>(),
        [
            (2, Ok("/a".to_owned()), Ok(())),
            (3, Ok("/b".to_owned()), said("it has no `component`, so this file is not its page")),
            (4, Err("its route id is not written as a string".to_owned()), Ok(())),
            (5, Err("`createRoute` takes its parent from code".to_owned()), Ok(())),
            (6, Ok("/d".to_owned()), said("what it is given is not written as an object there, and its `component` may be in it")),
        ]
    );
}
