//! What `read_module` makes of the files an Angular component's decorator names.

use oxc_allocator::Allocator;

use crate::read::{read_module, Kind};

/// Each request past the imports as `(value, line)`, and the reason a read gives for what it could not read.
fn named(source: &str) -> (Vec<(String, u32)>, Option<String>) {
    let read = read_module("card.ts", source, &Allocator::default(), false);
    let files: Vec<_> = read.requests.into_iter().filter(|it| it.value.starts_with('.')).collect();
    assert!(files.iter().all(|it| it.kind == Kind::Imports && it.bindings.is_empty()));
    (files.into_iter().map(|it| (it.value, it.line)).collect(), read.unknown)
}

fn found(values: &[(&str, u32)]) -> Vec<(String, u32)> {
    values.iter().map(|(value, line)| ((*value).to_owned(), *line)).collect()
}

const IMPORT: &str = "import { Component } from '@angular/core';\n";

#[test]
fn each_property_is_a_request_from_the_components_file() {
    let source = format!("{IMPORT}@Component({{\n  templateUrl: './card.html',\n  styleUrls: ['card.css', `../theme.css`],\n}})\nexport class Card {{}}\n@Component({{ 'styleUrl': 'other/b.css' }}) class Other {{}}\n");
    assert_eq!(named(&source), (found(&[("./card.html", 3), ("./card.css", 4), ("../theme.css", 4), ("./other/b.css", 7)]), None));
}

#[test]
fn the_decorator_is_known_by_its_import() {
    let aliased = "import { Component as View } from '@angular/core';\n@View({ templateUrl: './a.html' }) class A {}\n";
    assert_eq!(named(aliased), (found(&[("./a.html", 2)]), None));
    for other in [
        "import { Component } from 'elsewhere';\n@Component({ templateUrl: './a.html' }) class A {}\n".to_owned(),
        "import type { Component } from '@angular/core';\n@Component({ templateUrl: './a.html' }) class A {}\n".to_owned(),
        "import { Directive as Component } from '@angular/core';\n@Component({ templateUrl: './a.html' }) class A {}\n".to_owned(),
        format!("{IMPORT}function f(Component: any) {{ @Component({{ templateUrl: './a.html' }}) class A {{}} }}\n"),
        format!("{IMPORT}const options = {{ templateUrl: './a.html' }};\n"),
    ] {
        assert_eq!(named(&other), (Vec::new(), None), "{other}");
    }
}

#[test]
fn a_value_that_is_not_a_literal_is_counted_and_not_guessed() {
    let source = format!("{IMPORT}@Component({{ templateUrl: page, styleUrls: ['./a.css', `./${{theme}}.css`] }}) class A {{}}\n@Component({{ styleUrls: sheets }}) class B {{}}\n");
    assert_eq!(named(&source), (found(&[("./a.css", 2)]), Some("3 value(s) or option(s) of an Angular component that this cannot read".to_owned())));
}

#[test]
fn options_that_are_not_written_out_are_counted() {
    let source = format!("{IMPORT}@Component(options) class A {{}}\n@Component({{ ...base, styleUrl: './b.css' }}) class B {{}}\n@Component() class C {{}}\n@Component({{ [key]: './d.html' }}) class D {{}}\n");
    assert_eq!(named(&source), (found(&[("./b.css", 3)]), Some("3 value(s) or option(s) of an Angular component that this cannot read".to_owned())));
}

#[test]
fn a_url_names_no_file_of_the_tree() {
    let source = format!("{IMPORT}@Component({{ templateUrl: 'https://example.test/a.html', styleUrls: [] }}) class A {{}}\n");
    assert_eq!(named(&source), (Vec::new(), None));
}
