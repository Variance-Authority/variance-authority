//! The name JavaScript reads a Rust item by, off the attribute that exports it.
//!
//! The name follows the macro: napi-derive spells a function in camelCase and
//! a struct in PascalCase with `convert_case`, which is called here too, and
//! keeps every other item as written; wasm-bindgen keeps them all.

// compass: variance-authority.reach.source-scan

use convert_case::{Case, Casing};
use tree_sitter::Node;

use super::{named_children, text_of, RustKind};
use crate::harvest::JsExport;

/// How the item `name` of `kind` is exported to JavaScript by one of the
/// attributes above it; none when none of them exports it by name.
///
/// FIXME: `cfg_attr(feature = "node", napi)` exports only where the feature is
/// on, which the source does not say, so it records nothing.
pub(super) fn js_export(attributes: &[Node], name: &str, kind: &str, source: &str) -> Option<JsExport> {
    attributes.iter().find_map(|item| {
        let attribute = item.named_child(0).filter(|child| child.rust_kind() == "attribute")?;
        let path = text_of(attribute.named_child(0)?, source);
        let given = given(attribute, source);
        let value = |key: &str| given.iter().find(|(held, _)| *held == key).map(|(_, value)| value.as_str());
        match path.rsplit("::").next()?.trim() {
            "napi" if matches!(kind, "function" | "struct" | "enum" | "const" | "type") => {
                if value("no_export").is_some() || value("module_exports").is_some() {
                    return None;
                }
                let own = value("js_name").map_or_else(|| napi_name(name, kind), str::to_owned);
                let name = value("namespace").map_or_else(|| own.clone(), |namespace| format!("{namespace}.{own}"));
                Some(JsExport { through: "napi", name })
            }
            // On a `const` it writes a section of the `.d.ts` and exports nothing.
            "wasm_bindgen" if matches!(kind, "function" | "struct" | "enum") => {
                Some(JsExport { through: "wasm-bindgen", name: value("js_name").unwrap_or(name).to_owned() })
            }
            _ => None,
        }
    })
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
fn given<'s>(attribute: Node, source: &'s str) -> Vec<(&'s str, String)> {
    let Some(list) = attribute.child_by_field_name("arguments") else { return Vec::new() };
    let mut given: Vec<(&str, String)> = Vec::new();
    for token in named_children(list) {
        let text = text_of(token, source);
        if source[list.start_byte()..token.start_byte()].trim_end().ends_with('=') {
            if let Some((_, value)) = given.last_mut() {
                *value = super::rust::unquoted(text);
            }
        } else if token.rust_kind() == "identifier" {
            given.push((text, String::new()));
        }
    }
    given
}
