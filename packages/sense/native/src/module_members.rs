//! Which member a node of a class or an object declares, and which one it reads.

use oxc_ast::ast::PropertyKey;
use oxc_ast::AstKind;

#[derive(Clone, PartialEq, Eq, Hash)]
pub(super) enum Member {
    Named(String),
    /// `#name`, which no other spelling reaches.
    Private(String),
    /// One whose name the code does not spell: `held[key]`, `[key]() {}`.
    Any,
}

impl Member {
    /// Whether a read of this member may land on the one `declared`.
    pub(super) fn may_be(&self, declared: &Member) -> bool {
        match (self, declared) {
            (Member::Any, _) => true,
            (Member::Named(_), Member::Any) => true,
            _ => self == declared,
        }
    }
}

fn spelled(name: Option<&str>) -> Member {
    name.map_or(Member::Any, |name| Member::Named(name.to_owned()))
}

pub(super) fn of_key(key: &PropertyKey) -> Member {
    let name = key.name();
    match name.as_ref().and_then(|name| name.as_str()) {
        Some(name) if key.is_private_identifier() => Member::Private(name.to_owned()),
        name => spelled(name),
    }
}

pub(super) fn declares(kind: AstKind) -> Option<Member> {
    match kind {
        AstKind::MethodDefinition(it) => Some(of_key(&it.key)),
        AstKind::PropertyDefinition(it) => Some(of_key(&it.key)),
        AstKind::AccessorProperty(it) => Some(of_key(&it.key)),
        AstKind::ObjectProperty(it) => Some(of_key(&it.key)),
        _ => None,
    }
}

pub(super) fn reads(kind: AstKind) -> Option<Member> {
    match kind {
        AstKind::StaticMemberExpression(it) => Some(Member::Named(it.property.name.to_string())),
        AstKind::JSXMemberExpression(it) => Some(Member::Named(it.property.name.to_string())),
        AstKind::ComputedMemberExpression(it) => Some(spelled(it.static_property_name().as_ref().and_then(|name| name.as_str()))),
        AstKind::PrivateFieldExpression(it) => Some(Member::Private(it.field.name.to_string())),
        AstKind::BindingProperty(it) => Some(of_key(&it.key)),
        AstKind::AssignmentTargetPropertyIdentifier(it) => Some(Member::Named(it.binding.name.to_string())),
        AstKind::AssignmentTargetPropertyProperty(it) => Some(of_key(&it.name)),
        _ => None,
    }
}
