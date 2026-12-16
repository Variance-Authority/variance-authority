//! The name JavaScript reads a Rust item by, off the attribute that exports it.
//!
//! The name follows the macro: napi-derive spells a function in camelCase and
//! a struct in PascalCase with `convert_case`, which is called here too, and
//! keeps an enum as written; wasm-bindgen keeps them all. A name may be one
//! only TypeScript reads: `napi(object)` writes a type and no value.

// compass: variance-authority.reach.source-scan

use convert_case::{Case, Casing};
use tree_sitter::Node;

use super::{named_children, text_of, RustKind};
use crate::harvest::JsExport;

/// How the item `name` of `kind` is exported to JavaScript by the binding
/// attribute above it; none when none exports it by name. `module` is what
/// [`napi_module`] answers for the inline module it is written in.
///
/// FIXME: `cfg_attr(feature = "node", napi)` exports only where the feature is
/// on, which the source does not say, so it records nothing.
pub(super) fn js_export(attributes: &[Node], name: &str, kind: &str, module: Option<&str>, source: &str) -> Option<JsExport> {
    if !matches!(kind, "function" | "struct" | "enum") {
        return None;
    }
    let (through, given) = binding(attributes, source)?;
    let written = value(&given, "js_name");
    if through == "wasm-bindgen" {
        return Some(JsExport { through, name: written.unwrap_or(name.trim_start_matches("r#")).to_owned() });
    }
    if value(&given, "no_export").is_some() || value(&given, "module_exports").is_some() {
        return None;
    }
    let own = written.map_or_else(|| napi_name(name, kind), str::to_owned);
    let name = value(&given, "namespace").or(module).map_or_else(|| own.clone(), |namespace| format!("{namespace}.{own}"));
    Some(JsExport { through, name })
}

/// The namespace a `#[napi] mod` gives the items written directly in it: its
/// `js_name`, else its own name.
pub(super) fn napi_module(attributes: &[Node], name: &str, source: &str) -> Option<String> {
    let (_, given) = binding(attributes, source).filter(|(through, _)| *through == "napi")?;
    Some(value(&given, "js_name").unwrap_or(name).to_owned())
}

type Given<'s> = Vec<(&'s str, String)>;

/// The binding attribute among `attributes`, and what it is given.
fn binding<'s>(attributes: &[Node], source: &'s str) -> Option<(&'static str, Given<'s>)> {
    attributes.iter().find_map(|item| {
        let attribute = item.named_child(0).filter(|child| child.rust_kind() == "attribute")?;
        let through = match text_of(attribute.named_child(0)?, source).rsplit("::").next()?.trim() {
            "napi" => "napi",
            "wasm_bindgen" => "wasm-bindgen",
            _ => return None,
        };
        Some((through, given(attribute, source)))
    })
}

fn value<'g>(given: &'g Given<'_>, key: &str) -> Option<&'g str> {
    given.iter().find(|(held, _)| *held == key).map(|(_, value)| value.as_str())
}

/// The name napi-derive gives an item that writes no `js_name`.
fn napi_name(name: &str, kind: &str) -> String {
    let case = match kind {
        "function" => Case::Camel,
        "struct" => Case::Pascal,
        _ => return name.to_owned(),
    };
    name.trim_start_matches('_').to_case(case)
}

/// Each argument of the attribute, `key` or `key = value`, the value without
/// its quotes and empty when none is written. An argument's own list, as in
/// `object(from_js)`, is not read.
fn given<'s>(attribute: Node, source: &'s str) -> Given<'s> {
    let Some(list) = attribute.child_by_field_name("arguments") else { return Vec::new() };
    let mut given: Given<'s> = Vec::new();
    let mut valued_past_comment = false;
    for token in named_children(list) {
        let valued = valued_past_comment || source[list.start_byte()..token.start_byte()].trim_end().ends_with('=');
        valued_past_comment = valued && token.rust_kind().ends_with("comment");
        if valued_past_comment { continue }
        let text = text_of(token, source);
        if valued {
            if let Some((_, value)) = given.last_mut() {
                let written = named_children(token).into_iter().find(|child| child.rust_kind() == "string_content");
                *value = written.map_or(text, |written| text_of(written, source)).to_owned();
            }
        } else if token.rust_kind() == "identifier" {
            given.push((text, String::new()));
        }
    }
    given
}
