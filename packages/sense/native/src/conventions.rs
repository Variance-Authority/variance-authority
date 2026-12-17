//! The root config's `conventions`: the ones its routes are not read by.
//!
//! One reader for every caller, as `entrypoints.rs` is for its key. `discover`
//! reads the value here; JavaScript hands it over and words the refusal, so the
//! CLI's config parser, `orient --roles` and `discover` refuse one value alike.

// compass: variance-authority.reach.relations

use std::path::Path;

use napi_derive::napi;
use serde_json::Value;

use crate::entrypoints::{Members, Refusal};

/// Each convention read, by the name the config turns it off by.
fn known() -> impl Iterator<Item = &'static str> {
    crate::orient_map_routes::CONVENTIONS.iter().chain(crate::orient_map_route_tables::CONVENTIONS).map(|one| one.name)
}

/// The names `pairs` turns off, in the order written, or why it is refused.
/// `shown` is the whole value as JSON, for the refusal of one that is no object.
fn read<'a>(pairs: Option<impl IntoIterator<Item = (&'a str, &'a Value)>>, shown: impl FnOnce() -> String) -> Result<Vec<String>, Refusal> {
    let Some(pairs) = pairs else {
        return Err(Refusal { field: "conventions".to_owned(), said: format!("must be an object, not {}", shown()) });
    };
    let mut off = Vec::new();
    for (name, value) in pairs {
        let refused = |said: String| Refusal { field: format!("conventions.{name}"), said };
        if !known().any(|one| one == name) {
            let read = known().map(|one| format!("`{one}`")).collect::<Vec<_>>().join(", ");
            return Err(refused(format!("is not a convention read here; the ones read are {read}")));
        }
        match value {
            Value::Bool(true) => {}
            Value::Bool(false) => off.push(name.to_owned()),
            other => return Err(refused(format!("must be true or false, not {other}"))),
        }
    }
    Ok(off)
}

/// The conventions `config`, the root config of the checkout at `root`, turns
/// off, or the refusal in the words JavaScript gives it.
pub(crate) fn off(root: &Path, config: Option<&Value>) -> Result<Vec<String>, String> {
    let Some(value) = config.and_then(|config| config.get("conventions")) else { return Ok(Vec::new()) };
    read(value.as_object().map(|pairs| pairs.iter().map(|(name, value)| (name.as_str(), value))), || value.to_string())
        .map_err(|Refusal { field, said }| format!("{}: \"{field}\" {said}", root.join("variance.config.json").display()))
}

/// What [`read_conventions`] answers: the names turned off, or the field
/// refused and what is wrong with it.
#[napi(object)]
pub struct ConventionsRead {
    pub off: Option<Vec<String>>,
    pub field: Option<String>,
    pub said: Option<String>,
}

/// The `conventions` value `json` spells, read by the one reader.
/// bound: the conventions read here, three
#[napi]
pub fn read_conventions(json: String) -> ConventionsRead {
    let members = serde_json::from_str::<Members>(&json).ok();
    match read(members.as_ref().map(|members| members.0.iter().map(|(name, value)| (name.as_str(), value))), || json.clone()) {
        Ok(off) => ConventionsRead { off: Some(off), field: None, said: None },
        Err(refusal) => ConventionsRead { off: None, field: Some(refusal.field), said: Some(refusal.said) },
    }
}
