use super::*;

fn read(file: &str, source: &str) -> Read {
    crate::language::read_file(file, source, &Allocator::default(), true)
}

/// Each request as what it names, its line, and whether a style block asks for it.
fn asked(file: &str, source: &str) -> Vec<(String, u32, bool)> {
    read(file, source).requests.into_iter().map(|request| (request.value, request.line, request.kind == Kind::Asset)).collect()
}

fn named(value: &str, line: u32, style: bool) -> (String, u32, bool) {
    (value.to_owned(), line, style)
}

#[test]
fn each_request_keeps_its_line_in_the_file_and_the_rules_of_its_block() {
    let source = "<template>\n  <p>é</p>\n</template>\n\n<script setup lang=\"ts\">\nimport a from './a';\n</script>\n<style lang=\"scss\">\n@use './b';\n</style>\n";
    assert_eq!(asked("A.vue", source), [named("./a", 6, false), named("./b", 9, true)]);
}

#[test]
fn two_scripts_are_read_as_one_module_and_neither_runs_into_the_other() {
    let source = "<script module>\nimport './a'\nexport const f = g</script>\n<script>\n(1);\nimport './b'\n</script>";
    let read = read("A.svelte", source);
    assert_eq!(read.unknown, None);
    assert_eq!(read.requests.iter().map(|it| (it.value.as_str(), it.line)).collect::<Vec<_>>(), [("./a", 2), ("./b", 6)]);
}

#[test]
fn a_svelte_prop_is_no_export_and_what_its_module_script_exports_is() {
    let source = "<script context=\"module\">\nexport const load = 1;\n</script>\n<script>\nexport let answer;\n</script>\n";
    let names: Vec<_> = read("A.svelte", source).exports.into_iter().filter_map(|it| it.exported).collect();
    assert_eq!(names, ["load"]);
}

#[test]
fn the_dialect_is_the_one_a_tag_names() {
    for (tag, body) in [
        ("lang=\"ts\"", "let a = <string>b;"),
        ("lang='tsx'", "let a: string = <p/>;"),
        ("type=\"text/typescript\"", "let a = <string>b;"),
        ("lang=jsx", "let a = <p/>;"),
        ("", "let a = <p/>;"),
    ] {
        assert_eq!(read("A.vue", &format!("<script {tag}>{body}</script>")).unknown, None, "{tag}");
    }
    assert!(read("A.vue", "<script>let a: string = 1;</script>").unknown.is_some());
}

#[test]
fn a_tag_ends_past_the_quoted_values_it_holds() {
    let source = "<script setup lang=\"ts\" generic=\"T extends Row<string>\">import './a'</script>";
    assert_eq!(asked("A.vue", source), [named("./a", 1, false)]);
}

#[test]
fn a_comment_a_data_block_and_another_element_hold_no_script() {
    let source = "<!-- <script>import './a'</script> -->\n<script type=\"application/ld+json\">{\"a\": 1}</script>\n<scripted>import './b'</scripted>\n<style-guide>@import './c';</style-guide>";
    let read = read("A.vue", source);
    assert_eq!((read.requests.len(), read.unknown), (0, None));
}

#[test]
fn a_block_that_never_closes_ends_with_the_file() {
    assert_eq!(asked("A.vue", "<script>\nimport './a'"), [named("./a", 2, false)]);
    assert_eq!(asked("A.vue", "<script"), []);
    assert_eq!(asked("A.vue", "<!-- <script>import './a'</script>"), [named("./a", 1, false)]);
}

#[test]
fn a_vue_block_asks_for_the_file_its_src_names() {
    let source = "<template />\n<script src=\"./a.js\"></script>\n<style src=\"./a.scss\" />\n<style src=\"https://a.b/c.css\"></style>";
    assert_eq!(asked("A.vue", source), [named("./a.js", 2, false), named("./a.scss", 3, true)]);
    assert_eq!(asked("A.svelte", source), []);
}

#[test]
fn a_component_with_no_script_is_read_and_asks_for_nothing() {
    let read = read("A.svelte", "<p>hello</p>\n");
    assert_eq!((read.requests.len(), read.exports.len(), read.unknown, read.harvested), (0, 0, None, true));
}

#[test]
fn a_block_named_in_text_or_in_an_attribute_hides_no_script() {
    let script = "\n<script>\nimport './a';\n</script>\n<style>.a{}</style>\n<!-- end -->";
    for before in [
        "<template><p title=\"the <style> element\" /></template>",
        "<template><p title=\"<!--\" /></template>",
        "<template><p>{{ '<script>' }}</p></template>",
        "<template><template #a>{{ a <b }}</template></template>",
        "<template lang=\"pug\">p the <script> element</template>",
        "<docs>The <style> and the <script> element</docs>",
    ] {
        assert_eq!(asked("A.vue", &format!("{before}{script}")), [named("./a", 3, false)], "{before}");
    }
    for before in ["<p title=\"the <style> element\" />", "{#if a <b}", "<b onclick={() => a > 1}>x</b>"] {
        assert_eq!(asked("A.svelte", &format!("{before}{script}")), [named("./a", 3, false)], "{before}");
    }
}

/// Markup writes structured data as a string, and escapes its closing tag there.
#[test]
fn a_data_script_a_svelte_expression_writes_hides_no_block() {
    let data = "{@html `<script type=\"application/ld+json\">${schema()}<\\/script>`}\n";
    assert_eq!(asked("A.svelte", &format!("{data}<script>\nimport './a';\n</script>")), [named("./a", 3, false)]);
    assert_eq!(
        asked("A.svelte", &format!("<script>\nimport './a';\n</script>\n{data}<style>\n@import './b.css';\n</style>")),
        [named("./a", 2, false), named("./b.css", 6, true)],
    );
}

#[test]
fn a_tag_a_svelte_expression_writes_opens_no_block() {
    for before in [
        "{@html '<style>'}",
        "{@html `<style>${{ css }.css}<\\/style>`}",
        "{@html \"<script>\" /* it's } */}",
        "{#if a // it's }\n}",
        "{#if a}{:else if b}x{/if}",
        "{#await a then { b }}{@const c = '<style>'}{/await}",
        "{#snippet row(a = '}<style>')}{/snippet}",
        "<p title={wide ? '<style>' : `}`}>x</p>",
        "<p {...{ title: '<style>' }}>x</p>",
    ] {
        let source = format!("{before}<script>import './a';</script><style>@import './b.css';</style>");
        let line = 1 + before.matches('\n').count() as u32;
        assert_eq!(asked("A.svelte", &source), [named("./a", line, false), named("./b.css", line, true)], "{before}");
    }
}

/// What opens in one expression and closes in another hides nothing between them.
#[test]
fn a_regular_expression_hides_no_block() {
    let blocks = "<script>import './a';</script><style>@import './b.css';</style>";
    for (before, after) in [
        ("{a.replace(/{/g, '(')}", "{b.replace(/}/g, ')')}"),
        ("{a.split(/`/)}", "{b.split(/`/)}"),
        ("<p title={a.replace(/{/g, '(')}>x</p>", "<p title={b.replace(/}/g, ')')}>x</p>"),
        ("{#each a.split(/`/) as { id }, at (id)}", "{/each}{#each b.split(/`/) as c (c.id)}{:else}{/each}"),
    ] {
        assert_eq!(asked("A.svelte", &format!("{before}{blocks}{after}")), [named("./a", 1, false), named("./b.css", 1, true)], "{before}");
    }
}

/// A compiler reads a component's script as a module, whatever it holds.
#[test]
fn a_component_script_with_no_import_keeps_its_names_to_the_file() {
    let read = read("A.vue", "<script setup>const total = 1;</script>");
    assert_eq!(read.symbols.iter().map(|symbol| symbol.reach).collect::<Vec<_>>(), [Some("file")]);
}

/// A brace that never closes, or one a regular expression holds, hides nothing.
#[test]
fn a_brace_that_never_closes_hides_no_script() {
    for before in ["{", "{a.replace(/{/, '')}", "{a.replace(/'/, '')}"] {
        assert_eq!(asked("A.svelte", &format!("{before}<script>import './a';</script>")), [named("./a", 1, false)], "{before}");
    }
    // Many of them cost one look to the end of the file, and not one each.
    let before = "<p>{ a b </p>".repeat(20_000);
    assert_eq!(asked("A.svelte", &format!("{before}<script>import './a';</script>")), [named("./a", 1, false)]);
}

#[test]
fn a_block_that_closes_itself_keeps_the_lines_after_it() {
    let source = "<style src=\"./a.css\" />\n<style>\n@import './b.css';\n</style>";
    assert_eq!(asked("A.vue", source), [named("./a.css", 1, true), named("./b.css", 3, true)]);
}
