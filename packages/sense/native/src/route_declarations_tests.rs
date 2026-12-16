//! What a module's text says of the routes it declares: each entry's path, its parent and its page.

use super::*;

fn read(source: &str) -> Declared {
    declared("src/router.tsx", source, Routers { react: true, tanstack: true }).expect("a module that parses")
}

/// `source` after the import every table needs.
fn table(source: &str) -> Vec<Entry> {
    read(&format!("import {{ createBrowserRouter }} from 'react-router-dom'; {source}")).entries
}

fn text(path: &str) -> Written {
    Written::Text(path.to_owned())
}

fn from(called: &str, specifier: &str, name: &str) -> (String, Source) {
    (called.to_owned(), Source::Import { specifier: specifier.to_owned(), name: name.to_owned() })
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
        ("made('x')", unread("its path is built by a call")),
        ("`/${HOME}`", unread("its path is a template with an expression in it")),
        ("OWN['user'].path", unread("its path is neither a string nor a constant")),
        ("OWN.gone", unread("`OWN.gone` is not written as a string in this file")),
        ("OPEN.home", unread("`OPEN.home` is not written as a string in this file")),
        ("moved", unread("`moved` is no constant")),
        ("nowhere", unread("`nowhere` is no constant")),
    ] {
        let entries = table(&format!(
            "import {{ paths, home as START }} from './paths'; import * as all from './paths';
             const HOME = '/home'; const OWN = {{ user: {{ path: '/user' }} }} as const; const OPEN = {{ home: '/', ...OWN }}; let moved = '/moved';
             createBrowserRouter([{{ path: {path} }}]);"
        ));
        assert_eq!(entries[0].path, read, "{path}");
    }
}

#[test]
fn a_page_is_the_component_an_entry_renders() {
    let renders = |list: Vec<(String, Source)>| Page::Renders(list);
    let unread = |why: &str| Page::Unread(why.to_owned());
    for (entry, page) in [
        ("lazy: () => import('./page')", renders(vec![from("lazy", "./page", "*")])),
        ("lazy: async () => { const { Page } = await import('./page'); return { Component: Page }; }", renders(vec![from("lazy", "./page", "*")])),
        ("lazy: { Component: async () => (await import('./page')).Page, loader: () => import('./load') }", renders(vec![from("lazy", "./page", "*")])),
        ("lazy: load('./page')", unread("its `lazy` does not import one module by name")),
        ("lazy: () => dev ? import('./a') : import('./b')", unread("its `lazy` does not import one module by name")),
        ("Component: Page", renders(vec![from("Page", "./page", "Page")])),
        ("Component: Later", renders(vec![from("Later", "./later", "*")])),
        ("Component: Own", renders(vec![("Own".to_owned(), Source::Here)])),
        ("element: <Page />", renders(vec![from("Page", "./page", "Page")])),
        ("element: <Guard><div><Page title=\"a\" /></div></Guard>", renders(vec![from("Guard", "./guard", "default"), from("Page", "./page", "Page")])),
        ("element: <>{/* none */}<Page /></>", renders(vec![from("Page", "./page", "Page")])),
        ("element: <Guard>{() => <Page />}</Guard>", unread("what its `element` renders is computed")),
        ("element: guarded(Page)", unread("its `element` is not written as JSX")),
        ("loader: () => null", Page::Absent),
    ] {
        let entries = table(&format!(
            "import {{ lazy }} from 'react'; import {{ Page }} from './page'; import Guard from './guard';
             const Later = lazy(() => import('./later')); function Own() {{ return null; }}
             createBrowserRouter([{{ path: '/', {entry} }}]);"
        ));
        assert_eq!(entries[0].page, page, "{entry}");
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
            (2, None, "it is a spread, whose routes are not written here".to_owned()),
            (3, None, "it is not written as an object in this file".to_owned()),
            (4, None, "it takes in properties from elsewhere, and its path may be one".to_owned()),
            (6, None, "its routes are not written as a list in this file".to_owned()),
        ]
    );
    let used = read("import { useRoutes } from 'react-router'; export const Nested = () => useRoutes([{ path: 'a' }]);").entries;
    assert_eq!(used.iter().map(why).collect::<Vec<_>>(), [(1, None, "`useRoutes` serves its table under the route that renders it".to_owned())]);
}

#[test]
fn a_function_of_the_same_name_from_elsewhere_declares_nothing() {
    let found = read("import { createBrowserRouter } from './mine'; createBrowserRouter([{ path: '/' }]); { const createFileRoute = (id) => id; createFileRoute('/a'); }");
    assert!(found.entries.is_empty() && found.files.is_empty());
}

#[test]
fn a_file_route_is_its_id_and_one_made_otherwise_is_unread() {
    let found = read("import { createFileRoute, createLazyFileRoute, createRoute } from '@tanstack/react-router';\ncreateFileRoute('/a')({});\ncreateLazyFileRoute('/b')({});\ncreateFileRoute(id)({});\ncreateRoute({ path: 'c' });");
    assert_eq!(
        found.files,
        [(2, Ok("/a".to_owned())), (3, Ok("/b".to_owned())), (4, Err("its route id is not written as a string".to_owned())), (5, Err("`createRoute` takes its parent from code".to_owned()))]
    );
}
