//! The address and the layouts of each page, read off the paths of small
//! applications through the map a checkout keeps and the question asked of it.

use super::*;
use crate::entrypoints::Entrypoint;
use crate::orient_map_roles_ask::{orient_roles, OrientRoles};
use crate::orient_map_routes::OrientRoute;

const NEXT: &str = r#"{"private": true, "dependencies": {"next": "15"}}"#;
const VITE: &str = r#"{"private": true, "dependencies": {"vite": "7"}}"#;

fn asked(index: &str, files: &[&str], off: &[&str]) -> OrientRoles {
    let owned = |list: &[&str]| Some(list.iter().map(|one| (*one).to_owned()).collect());
    orient_roles(String::new(), index.to_owned(), None, owned(files), 50, owned(off)).unwrap().expect("roles, kept beside the map")
}

/// Each route as `address path`.
fn said(routes: &[OrientRoute]) -> Vec<String> {
    routes.iter().map(|route| format!("{} {}", route.address, route.path)).collect()
}

#[test]
fn a_page_is_named_by_its_address_and_the_layouts_that_wrap_it() {
    let files = [
        "app/layout.tsx",
        "app/page.tsx",
        "app/(shop)/layout.tsx",
        "app/(shop)/product/[handle]/page.tsx",
        "app/docs/[[...slug]]/page.tsx",
        "app/@modal/(.)photo/[id]/page.tsx",
        "app/@modal/default.tsx",
        "app/@children/about/page.tsx",
        "app/feed/(..)photo/page.tsx",
        "app/api/cart/route.ts",
        "app/%5Finternal/page.tsx",
        "app/a%5Fb/page.tsx",
        "app/_lib/page.tsx",
        "app/product/card.tsx",
        "app/page.test.tsx",
        "scripts/page.tsx",
    ];
    let (_fixture, _, index) = super::unnamed::checkout("routes", &[("package.json", NEXT)], &files);
    let answer = asked(&index, &["app/(shop)/layout.tsx", "app/page.tsx", "app/product/card.tsx"], &[]);
    let routes: Vec<_> = answer.routes.iter().map(|route| (route.address.as_str(), route.kind.as_str(), route.slot.as_deref(), route.intercepts, route.layouts.iter().map(String::as_str).collect::<Vec<_>>())).collect();
    let root = || vec!["app/layout.tsx"];
    assert_eq!(
        routes,
        [
            ("/", "page", None, false, root()),
            ("/_internal", "page", None, false, root()),
            ("/a_b", "page", None, false, root()),
            ("/about", "page", None, false, root()),
            ("/api/cart", "handler", None, false, vec![]),
            ("/docs/[[...slug]]", "page", None, false, root()),
            ("/photo", "page", None, true, root()),
            ("/photo/[id]", "page", Some("modal"), true, root()),
            ("/product/[handle]", "page", None, false, vec!["app/layout.tsx", "app/(shop)/layout.tsx"]),
        ]
    );
    assert_eq!((answer.routed, answer.unrouted), (9, 0));
    let [layout, page, card] = &answer.asked[..] else { panic!("three answers") };
    assert_eq!((layout.serves, layout.wraps, said(&layout.wrapped)), (0, 1, vec!["/product/[handle] app/(shop)/product/[handle]/page.tsx".to_owned()]));
    assert_eq!(page.routes.first().map(|route| (route.address.as_str(), route.convention.as_str())), Some(("/", "Next.js")));
    assert_eq!((card.serves, card.wraps), (0, 0));
    assert_eq!(asked(&index, &[], &["next"]).routed, 0, "turned off by its name");
}

#[test]
fn the_pages_router_names_a_file_by_its_path_under_the_layout_every_page_has() {
    let files = ["src/pages/_app.tsx", "src/pages/_document.tsx", "src/pages/index.tsx", "src/pages/blog/[...slug].tsx", "src/pages/blog/index.tsx", "src/pages/api/hello.ts", "src/pages/404.tsx", "src/pages/500/index.tsx"];
    let (_fixture, _, index) = super::unnamed::checkout("pages", &[("package.json", r#"{"devDependencies": {"vinext": "1"}}"#)], &files);
    let answer = asked(&index, &["src/pages/_app.tsx"], &[]);
    assert_eq!(said(&answer.routes), ["/ src/pages/index.tsx", "/api/hello src/pages/api/hello.ts", "/blog src/pages/blog/index.tsx", "/blog/[...slug] src/pages/blog/[...slug].tsx"]);
    assert_eq!((answer.asked[0].wraps, answer.routes[1].kind.as_str(), answer.routes[1].layouts.len()), (3, "handler", 0));
}

#[test]
fn a_page_in_a_package_without_the_framework_is_no_route_and_two_applications_keep_one_address_apart() {
    let manifests = [("package.json", r#"{"name": "shop"}"#), ("apps/a/package.json", NEXT), ("apps/b/package.json", NEXT), ("apps/vite/package.json", VITE)];
    let files = ["apps/a/app/login/page.tsx", "apps/b/app/login/page.tsx", "apps/vite/app/page.tsx", "apps/vite/src/pages/Login.tsx", "app/page.tsx"];
    let (_fixture, _, index) = super::unnamed::checkout("apart", &manifests, &files);
    assert_eq!(said(&asked(&index, &[], &[]).routes), ["/login apps/a/app/login/page.tsx", "/login apps/b/app/login/page.tsx"]);
    let one = orient_roles(String::new(), index.clone(), Some("apps/b".to_owned()), None, 10, None).unwrap().expect("roles");
    assert_eq!((one.routed, said(&one.routes)), (1, vec!["/login apps/b/app/login/page.tsx".to_owned()]));
}

#[test]
fn a_path_the_convention_does_not_explain_is_listed_as_unread() {
    let files = ["app/[...all]/more/page.tsx", "app/(..)up/page.tsx", "app/[id/page.tsx", "app/a/b/c/(..)(..)(..)z/page.tsx", "pages/[a]b.tsx", "app/ok/page.tsx"];
    let (_fixture, _, index) = super::unnamed::checkout("unread", &[("package.json", NEXT)], &files);
    let answer = asked(&index, &[], &[]);
    assert_eq!(said(&answer.routes), ["/ok app/ok/page.tsx"]);
    assert_eq!((answer.unrouted, answer.unread), (5, vec!["app/(..)up/page.tsx".to_owned(), "app/[...all]/more/page.tsx".to_owned(), "app/[id/page.tsx".to_owned(), "app/a/b/c/(..)(..)(..)z/page.tsx".to_owned(), "pages/[a]b.tsx".to_owned()]));
}

#[test]
fn where_entrypoints_covers_a_page_it_says_whether_the_page_starts_anything() {
    let files = ["app/shown/page.tsx", "app/old/page.tsx"];
    let (_fixture, root, index) = super::unnamed::checkout("declared", &[("package.json", NEXT)], &files);
    assert_eq!(asked(&index, &[], &[]).routed, 2);
    let declared = [Entrypoint { directory: String::new(), patterns: vec!["app/shown/*.tsx".to_owned()] }];
    prepare_orient_map(&root, &index, None, false, crate::resolve::Tsconfig::Auto, &declared).unwrap().expect("an index");
    assert_eq!(said(&asked(&index, &[], &[]).routes), ["/shown app/shown/page.tsx"]);
}

#[test]
fn a_page_its_manifest_does_not_start_from_is_a_loose_end_said_to_be_served() {
    let manifest = r#"{"name": "shop", "main": "server.js", "dependencies": {"next": "15"}}"#;
    let files = ["server.js", "app/layout.tsx", "app/cart/page.tsx", "lib/old.ts"];
    let (_fixture, _, index) = super::unnamed::checkout("served", &[("package.json", manifest)], &files);
    let ends = |answer: &OrientRoles| answer.loose_ends.iter().map(|end| (end.path.clone(), end.served)).collect::<Vec<_>>();
    let answer = asked(&index, &[], &[]);
    assert_eq!(ends(&answer), [("app/cart/page.tsx".to_owned(), true), ("app/layout.tsx".to_owned(), true), ("lib/old.ts".to_owned(), false)]);
    assert_eq!((answer.loose, answer.loose_served), (3, 2));
    assert_eq!(asked(&index, &[], &["next"]).loose_served, 0);
}

#[test]
fn both_routers_are_read_from_one_folder_the_one_that_holds_app() {
    let files = ["app/home/page.tsx", "src/pages/home/ui/HomePage.tsx"];
    let (_fixture, _, index) = super::unnamed::checkout("sliced", &[("package.json", NEXT)], &files);
    assert_eq!(said(&asked(&index, &[], &[]).routes), ["/home app/home/page.tsx"]);
    let files = ["src/app/home/page.tsx", "src/pages/old.tsx", "pages/stub.tsx"];
    let (_fixture, _, index) = super::unnamed::checkout("together", &[("package.json", NEXT)], &files);
    assert_eq!(said(&asked(&index, &[], &[]).routes), ["/home src/app/home/page.tsx", "/old src/pages/old.tsx"]);
}

#[test]
fn a_page_in_a_folder_called_as_tests_are_is_served_and_a_file_that_says_it_is_a_test_is_not() {
    let files = ["app/e2e/page.tsx", "app/fixtures/page.tsx", "app/api/test/route.ts", "pages/tests/q.tsx", "pages/q.test.tsx", "pages/__tests__/q.tsx"];
    let (_fixture, _, index) = super::unnamed::checkout("folders", &[("package.json", NEXT)], &files);
    let answer = asked(&index, &["app/e2e/page.tsx"], &[]);
    assert_eq!(said(&answer.routes), ["/api/test app/api/test/route.ts", "/e2e app/e2e/page.tsx", "/fixtures app/fixtures/page.tsx", "/tests/q pages/tests/q.tsx"]);
    assert_eq!(answer.asked[0].role.as_deref(), Some("test"), "the role is still the folder's");
}
