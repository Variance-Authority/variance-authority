//! The dialect a source file is read in, by its extension.

use oxc_allocator::Allocator;
use oxc_parser::Parser;
use oxc_span::SourceType;
use std::path::Path;

/// The basename before TypeScript's declaration extension, including `.d.<extension>.ts`.
pub fn declaration_stem(name: &str) -> Option<&str> {
    [".d.ts", ".d.mts", ".d.cts"].iter().find_map(|suffix| name.strip_suffix(suffix))
        .or_else(|| name.strip_suffix(".ts")?.split_once(".d.").map(|(stem, _)| stem))
}

/// The dialect an extension, without its dot, names. A component's `lang` is one.
///
/// The extension alone leaves JSX off for `.js`, `.mjs` and `.cjs`, where most
/// React components written in JavaScript live, and an element there is a parse
/// error that leaves the file with no edges and no probes. Only those three are
/// widened: `.ts` keeps its own dialect, because `<string>value` is a cast there.
///
/// The probes and the addon's readers parse with this one rule, so a region a
/// recording names is the region a reader finds.
pub fn dialect_of(extension: &str) -> Option<SourceType> {
    let source_type = SourceType::from_extension(extension).ok()?;
    Some(if matches!(extension, "js" | "mjs" | "cjs") { source_type.with_jsx(true) } else { source_type })
}

/// The dialect a source file is read in: its extension's, and whether it only declares.
pub fn dialect(file: &str) -> Option<SourceType> {
    let source_type = dialect_of(Path::new(file).extension()?.to_str()?)?;
    if source_type.is_typescript() {
        let name = Path::new(file).file_name()?.to_str()?;
        return Some(source_type.with_typescript_definition(declaration_stem(name).is_some()));
    }
    Some(source_type)
}

/// The parser of a file's module code, or nothing for a file of no dialect.
///
/// The index, the probes and the region readers parse a file through here, so
/// a file of a known dialect is read the same by each. The index cuts a
/// component's scripts out first, in `component.rs`. Offsets in the tree are
/// offsets in `source`.
pub fn parser<'a>(allocator: &'a Allocator, file: &str, source: &'a str) -> Option<Parser<'a>> {
    Some(Parser::new(allocator, source, dialect(file)?))
}

/// [`parser`], reading a file of no dialect as `otherwise`.
pub fn parser_or<'a>(allocator: &'a Allocator, file: &str, source: &'a str, otherwise: SourceType) -> Parser<'a> {
    parser(allocator, file, source).unwrap_or_else(|| Parser::new(allocator, source, otherwise))
}
