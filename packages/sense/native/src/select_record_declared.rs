//! What a suite in `variance.config.json` may declare.

// compass: variance-authority.reach

use serde_json::Value;

pub(super) fn listed(value: Option<&Value>) -> Option<Vec<String>> {
    let Some(value) = value else { return Some(Vec::new()) };
    let entries = value.as_array()?;
    (!entries.is_empty()).then_some(())?;
    entries.iter().map(|entry| entry.as_str().filter(|path| !path.is_empty()).map(str::to_owned)).collect()
}

pub(super) fn valid_suite(name: &str, suite: &Value) -> Option<()> {
    let suite = suite.as_object()?;
    if !name.bytes().next()?.is_ascii_alphanumeric()
        || !name.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"._-".contains(&byte))
        || !matches!(suite.get("kind")?.as_str()?, "unit" | "integration" | "e2e" | "visual" | "job")
        || suite
            .keys()
            .any(|key| !matches!(key.as_str(), "kind" | "carry" | "relations" | "precision" | "before" | "ignore"))
        || suite.get("carry").is_some_and(|carry| !matches!(carry.as_str(), Some("actions-cache" | "share")))
        || suite.get("relations").is_some_and(|relations| !relations.is_boolean())
    {
        return None;
    }
    if let Some(precision) = suite.get("precision") {
        match precision.as_str()? {
            "file" | "symbol" if suite.get("relations") != Some(&Value::Bool(false)) => {}
            "file-use" | "function-use" | "region-use" => {}
            _ => return None,
        }
    }
    listed(suite.get("before"))?;
    listed(suite.get("ignore"))?;
    Some(())
}
