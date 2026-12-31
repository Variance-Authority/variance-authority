//! One module's text, cut into regions and parsed: what each reader of a
//! module's functions starts from, with the two questions they all ask of it,
//! a region's address and the global an expression names.

// compass: variance-authority.reach

use oxc_allocator::Allocator;
use oxc_ast::ast::*;
use oxc_parser::Parser;
use oxc_semantic::{Scoping, Semantic, SemanticBuilder};
use rustc_hash::FxHashMap;
use variance_sense_instrument::native::{cut, dialect, symbol_of, Block, Utf16};
use crate::journey::case_layer_landing::region_address;

/// A module's text as each reader of its functions takes it: its regions, its program, its semantic, and the UTF-16
/// offset of a byte offset, since block offsets are UTF-16 code units and the parse's are bytes. None for a file in
/// no dialect the instrument reads, since another language's regions are another cut's, or one that does not parse.
/// Each reader walks the program for its own question; this is what they share before it.
pub(crate) fn parsed<T>(source: &str, file: &str, read: impl for<'a> FnOnce(&[Block], &Program<'a>, &Semantic<'a>, &dyn Fn(u32) -> u32) -> T) -> Option<T> {
    let source_type = dialect(file)?;
    let blocks = cut(source, file, false)?.blocks;
    let allocator = Allocator::default();
    let parsed = Parser::new(&allocator, source, source_type).parse();
    if parsed.fatal_error || !parsed.diagnostics.is_empty() {
        return None;
    }
    let built = SemanticBuilder::new().with_build_nodes(true).build(&parsed.program);
    let table = (!source.is_ascii()).then(|| Utf16::new(source));
    let at16 = |at: u32| table.as_ref().map_or(at, |table| table.at(at));
    Some(read(&blocks, &parsed.program, &built.semantic, &at16))
}

/// Each block's address, `name\0path\0n`, by ordinal: the one the case index carries its region by.
pub(crate) fn addresses(blocks: &[Block]) -> Vec<String> {
    let mut seen = FxHashMap::default();
    blocks
        .iter()
        .map(|block| {
            let ((name, path), nth) = region_address(&block.name, &block.path, &mut seen);
            format!("{name}\0{path}\0{nth}")
        })
        .collect()
}

/// The global an expression names: `name`, or `globalThis.name`, `window.name` or `self.name`, each resolving to no binding.
pub(crate) fn global_of<'e>(scoping: &Scoping, expression: &'e Expression) -> Option<&'e str> {
    let unbound = |it: &IdentifierReference| symbol_of(scoping, it).is_none();
    match expression.get_inner_expression() {
        Expression::Identifier(it) if unbound(it) => Some(it.name.as_str()),
        Expression::StaticMemberExpression(member) => {
            let Expression::Identifier(object) = member.object.get_inner_expression() else { return None };
            (matches!(object.name.as_str(), "globalThis" | "window" | "self") && unbound(object)).then(|| member.property.name.as_str())
        }
        _ => None,
    }
}
