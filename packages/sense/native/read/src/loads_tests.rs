//! What `read_module` makes of a load through a function `createRequire`
//! returned: bound to a `const` of any name, or called where it is made.

use oxc_allocator::Allocator;

use crate::read::read_module;

/// Each `(value, line)` a read takes for a request, and the reason it gives for
/// what it could not read.
fn loaded(source: &str) -> (Vec<(String, u32)>, Option<String>) {
    let read = read_module("a.mjs", source, &Allocator::default(), false);
    (read.requests.into_iter().map(|request| (request.value, request.line)).collect(), read.unknown)
}

fn found(values: &[(&str, u32)]) -> Vec<(String, u32)> {
    values.iter().map(|(value, line)| ((*value).to_owned(), *line)).collect()
}

const IMPORT: &str = "import { createRequire } from 'node:module';\n";

#[test]
fn a_load_through_a_const_of_any_name_is_a_request() {
    let source = format!("{IMPORT}const load = createRequire(import.meta.url);\nload('./x.cjs');\n");
    assert_eq!(loaded(&source), (found(&[("node:module", 1), ("./x.cjs", 3)]), None));
}

#[test]
fn a_load_where_the_function_is_made_is_a_request() {
    let source = format!("{IMPORT}const z = createRequire(import.meta.url)('./z.json');\n");
    assert_eq!(loaded(&source), (found(&[("node:module", 1), ("./z.json", 2)]), None));
}

#[test]
fn a_computed_specifier_through_either_is_counted_unread() {
    let source = format!("{IMPORT}const load = createRequire(import.meta.url);\nload(name);\ncreateRequire(import.meta.url)(`./${{name}}`);\n");
    assert_eq!(loaded(&source), (found(&[("node:module", 1)]), Some("2 `require()` call(s) with a specifier this cannot read".to_owned())));
}

#[test]
fn create_require_is_read_under_an_alias_and_from_module() {
    let source = "import { createRequire as make } from 'module';\nconst req = make(import.meta.url);\nreq('./a.cjs');\n";
    assert_eq!(loaded(source), (found(&[("module", 1), ("./a.cjs", 3)]), None));
}

#[test]
fn a_function_named_load_that_no_create_require_made_loads_nothing() {
    let source = format!("{IMPORT}function load(path) {{ return path; }}\nload('./x.cjs');\n");
    assert_eq!(loaded(&source), (found(&[("node:module", 1)]), None));
}

#[test]
fn a_create_require_the_module_declares_itself_is_not_node_s() {
    let source = "const createRequire = () => (path) => path;\nconst load = createRequire(import.meta.url);\nload('./x.cjs');\ncreateRequire(import.meta.url)('./z.json');\n";
    assert_eq!(loaded(source), (vec![], None));
}

#[test]
fn a_parameter_that_shadows_the_binding_loads_nothing() {
    let source = format!("{IMPORT}const load = createRequire(import.meta.url);\nexport function read(load) {{ return load('./x.cjs'); }}\n");
    assert_eq!(loaded(&source), (found(&[("node:module", 1)]), None));
}

#[test]
fn a_binding_that_can_be_assigned_again_is_not_followed() {
    let source = format!("{IMPORT}let load = createRequire(import.meta.url);\nload('./x.cjs');\n");
    assert_eq!(loaded(&source), (found(&[("node:module", 1)]), None));
}

#[test]
fn a_const_inside_a_function_is_followed_there() {
    let source = format!("{IMPORT}export function read() {{\n  const load = createRequire(import.meta.url);\n  return load('./x.cjs');\n}}\n");
    assert_eq!(loaded(&source), (found(&[("node:module", 1), ("./x.cjs", 4)]), None));
}

#[test]
fn a_function_made_for_another_file_loads_what_this_cannot_place() {
    let source = format!("{IMPORT}const load = createRequire(require.resolve('@playwright/test'));\nload('playwright/lib/util');\ncreateRequire(base)('./z.json');\n");
    assert_eq!(loaded(&source), (found(&[("node:module", 1)]), Some("2 `require()` call(s) with a specifier this cannot read".to_owned())));
}

#[test]
fn a_function_made_inside_parentheses_or_an_assertion_is_still_read() {
    let source = format!("{IMPORT}const load = (createRequire(import.meta.url) as NodeRequire);\nload('./a.cjs');\n(createRequire(import.meta.url))('./b.cjs');\n");
    let read = read_module("a.mts", &source, &Allocator::default(), false);
    let values: Vec<(String, u32)> = read.requests.into_iter().map(|request| (request.value, request.line)).collect();
    assert_eq!((values, read.unknown), (found(&[("node:module", 1), ("./a.cjs", 3), ("./b.cjs", 4)]), None));
}

#[test]
fn a_function_made_for_another_file_is_counted_unread_when_it_is_named_require() {
    let source = format!("{IMPORT}const require = createRequire(require.resolve('@playwright/test'));\nrequire('playwright/lib/util');\n");
    assert_eq!(loaded(&source), (found(&[("node:module", 1)]), Some("1 `require()` call(s) with a specifier this cannot read".to_owned())));
}

/// Each glob request's value and kind, and what a read could not read.
fn globbed(call: &str) -> (Vec<(String, &'static str)>, Option<String>) {
    let read = read_module("a.ts", &format!("const parts = {call};\n"), &Allocator::default(), false);
    (read.requests.into_iter().filter(|request| request.guessed).map(|request| (request.value, request.kind.as_str())).collect(), read.unknown)
}

#[test]
fn a_glob_is_one_request_carrying_its_patterns() {
    for (call, patterns, kind) in [
        ("import.meta.glob('./parts/*.ts')", "./parts/*.ts", "dynamic"),
        ("import.meta.glob<Part>('./parts/*.ts', { eager: true })", "./parts/*.ts", "imports"),
        ("import.meta.glob(`../*.ts`, { 'eager': true, import: 'default' })", "../*.ts", "imports"),
        ("import.meta.glob(['./*.ts', '!./b.ts', '!**/c.ts'], { eager: false })", "./*.ts\n!./b.ts\n!**/c.ts", "dynamic"),
        ("Object.keys(import.meta.glob('./*.ts') as Parts)", "./*.ts", "dynamic"),
        ("import.meta.glob('../p/../[!a-c]?/**/*{.ts,.{js,mjs}}')", "../p/../[!a-c]?/**/*{.ts,.{js,mjs}}", "dynamic"),
        ("import.meta.glob('./\\\\{1..3\\\\}/*.ts')", "./\\{1..3\\}/*.ts", "dynamic"),
    ] {
        assert_eq!(globbed(call), (vec![(format!("{}{patterns}", super::GLOB), kind)], None), "{call}");
    }
}

#[test]
fn a_glob_whose_files_the_source_does_not_name_is_counted_unread() {
    let unread = Some("1 `import.meta.glob()` call(s) with a pattern or an option this cannot read".to_owned());
    for call in [
        "import.meta.glob(pattern)",
        "import.meta.glob('/src/*.ts')",
        "import.meta.glob('**/*.ts')",
        "import.meta.glob('@/parts/*.ts')",
        // Groups and extglobs, which the matcher does not read as Vite does.
        "import.meta.glob('./parts/*.(ts|tsx)')",
        "import.meta.glob('./parts/@(a|b).ts')",
        "import.meta.glob('./!(a).ts')",
        // Braces that are a range, one branch or an empty one.
        "import.meta.glob('./parts/{1..3}.ts')",
        "import.meta.glob('./parts/{a}.ts')",
        "import.meta.glob('./parts/a{,.test}.ts')",
        "import.meta.glob('./{.a,b}/*.ts')",
        "import.meta.glob('./parts/{a,b.ts')",
        "import.meta.glob('./parts/[[:digit:]].ts')",
        "import.meta.glob('./parts/[é].ts')",
        "import.meta.glob('./parts/[a.ts')",
        // Paths no listed file is spelled as.
        "import.meta.glob('./parts//*.ts')",
        "import.meta.glob('./parts/*/../a.ts')",
        "import.meta.glob('./parts/**.ts')",
        "import.meta.glob('./*.ts', options)",
        "import.meta.glob('./*.ts', { base: './parts' })",
        "import.meta.glob('./*.ts', { eager: isEager })",
    ] {
        assert_eq!(globbed(call), (Vec::new(), unread.clone()), "{call}");
    }
    for call in ["import.meta.glob(['./*.ts', '/src/*.ts'])", "import.meta.glob(['./*.ts', '!./*.(test|spec).ts'])", "import.meta.glob(['./*.ts', '!./{1..3}.ts'])"] {
        assert_eq!(globbed(call), (vec![(format!("{}./*.ts", super::GLOB), "dynamic")], unread.clone()), "{call}");
    }
    assert_eq!(globbed("import.meta.glob('./\\\\(docs\\\\)/*.ts')"), (vec![(format!("{}./\\(docs\\)/*.ts", super::GLOB), "dynamic")], None));
}

#[test]
fn a_glob_of_another_object_is_no_request() {
    assert_eq!(globbed("tools.glob('./*.ts')"), (Vec::new(), None));
}
