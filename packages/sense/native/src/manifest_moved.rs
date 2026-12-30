//! Whether a `package.json` changed what a module that imports the package loads.
//!
//! The lockfile answers a manifest's dependency fields, and no module reads its description, so
//! those are left out by name. Any other field counts, one this does not know among them: `exports`
//! decides which file an importer loads, and a tool's own block is read by that tool.

// compass: variance-authority.reach


use serde_json::{Map, Value};
use napi_derive::napi;

const SPOKEN_FOR: [&str; 34] = [
    // The request the lockfile answers.
    "dependencies", "devDependencies", "optionalDependencies", "peerDependencies", "peerDependenciesMeta",
    "dependenciesMeta", "bundleDependencies", "bundledDependencies", "resolutions", "overrides", "pnpm",
    "workspaces", "packageManager", "version",
    // Read by a package manager, a registry or a person.
    "scripts", "description", "keywords", "license", "licenses", "author", "contributors", "maintainers",
    "funding", "homepage", "bugs", "repository", "files", "publishConfig", "engines", "os", "cpu", "private",
    "directories", "man",
];

/// A manifest absent at one end, or one that is not a JSON object, moved.
pub(crate) fn manifest_moved(before: Option<&str>, after: Option<&str>) -> bool {
    if before == after {
        return false;
    }
    let (Some(before), Some(after)) = (fields(before), fields(after)) else { return true };
    // As text, because the order of `exports` conditions decides which one matches.
    let text = |fields: &Map<String, Value>, name: &str| fields.get(name).map(Value::to_string);
    let differs = |name: &String| !SPOKEN_FOR.contains(&name.as_str()) && text(&before, name) != text(&after, name);
    before.keys().chain(after.keys()).any(differs)
}

#[napi]
pub fn installed_manifest_moved(before: Option<String>, after: Option<String>) -> bool {
    manifest_moved(before.as_deref(), after.as_deref())
}

fn fields(text: Option<&str>) -> Option<Map<String, Value>> {
    match serde_json::from_str(text?).ok()? {
        Value::Object(fields) => Some(fields),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use super::manifest_moved;

    fn moved(before: &str, after: &str) -> bool {
        manifest_moved(Some(before), Some(after))
    }

    #[test]
    fn a_field_the_lockfile_answers_or_no_module_reads_does_not_move_a_manifest() {
        assert!(!moved(r#"{"version":"1.0.0"}"#, r#"{"version":"1.1.0","scripts":{"a":"b"},"dependencies":{"left":"2"}}"#));
    }

    #[test]
    fn a_field_a_resolver_reads_moves_it_and_so_does_the_order_of_its_conditions() {
        assert!(moved(r#"{"main":"a.js"}"#, r#"{"main":"b.js"}"#));
        assert!(moved(r#"{"exports":{"import":"a","default":"b"}}"#, r#"{"exports":{"default":"b","import":"a"}}"#));
        assert!(!moved(r#"{"name":"a","main":"b"}"#, r#"{ "main": "b", "name": "a" }"#));
    }

    #[test]
    fn a_manifest_that_appeared_or_is_not_an_object_moved() {
        assert!(manifest_moved(None, Some("{}")));
        assert!(moved("{}", "{"));
        assert!(!manifest_moved(None, None));
    }
}
