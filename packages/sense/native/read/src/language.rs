//! Which reader a file is read by, and which resolution its requests take:
//! `languageOf` in `language.ts` names the same languages, so a file is read
//! as the same language on both sides.

// compass: variance-authority.reach.source-scan

use oxc_allocator::Allocator;

use crate::read::{read_module, Kind, Read};

/// A language some reader claims, as `LanguageId` in `language.ts` names it.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Language {
    Module,
    Style,
    /// A `.vue` or `.svelte` file: modules and stylesheets, each in a block of its own.
    Component,
    Python,
    Rust,
    Java,
    Kotlin,
    Swift,
}

impl Language {
    /// Its name, as `LanguageId` spells it and a tree-sitter reader is asked by.
    pub fn name(self) -> &'static str {
        match self {
            Self::Module => "module",
            Self::Style => "style",
            Self::Component => "component",
            Self::Python => "python",
            Self::Rust => "rust",
            Self::Java => "java",
            Self::Kotlin => "kotlin",
            Self::Swift => "swift",
        }
    }

    /// Whether its requests go through the module and stylesheet resolvers, and
    /// not over the tree.
    pub fn takes_resolvers(self) -> bool {
        matches!(self, Self::Module | Self::Style | Self::Component)
    }

    /// The language whose rules a request of `kind` in a file of this one
    /// follows: a component's request is its own block's, and any other's its file's.
    pub fn asking(self, kind: Kind) -> Self {
        match (self, kind) {
            (Self::Component, Kind::Asset) => Self::Style,
            (Self::Component, _) => Self::Module,
            (language, _) => language,
        }
    }

    /// Every language [`asking`](Self::asking) answers for a file of this one.
    pub fn asks(self) -> impl Iterator<Item = Self> {
        let (script, style) = (self.asking(Kind::Imports), self.asking(Kind::Asset));
        std::iter::once(script).chain((style != script).then_some(style))
    }
}

/// Every extension some reader claims, with the language it is read as. A new
/// one also takes a row in the TypeScript table, and a module one a case in `parser`.
pub const EXTENSIONS: &[(&str, Language)] = &[
    (".ts", Language::Module),
    (".tsx", Language::Module),
    (".mts", Language::Module),
    (".cts", Language::Module),
    (".js", Language::Module),
    (".jsx", Language::Module),
    (".mjs", Language::Module),
    (".cjs", Language::Module),
    (".css", Language::Style),
    (".scss", Language::Style),
    (".sass", Language::Style),
    (".less", Language::Style),
    (".vue", Language::Component),
    (".svelte", Language::Component),
    (".py", Language::Python),
    (".pyi", Language::Python),
    (".rs", Language::Rust),
    (".java", Language::Java),
    (".kt", Language::Kotlin),
    (".kts", Language::Kotlin),
    (".swift", Language::Swift),
];

/// The language a path is read as, by the extension its name ends in, or
/// nothing when no reader claims it.
pub fn language_of(file: &str) -> Option<Language> {
    let name = file.rsplit('/').next().unwrap_or(file);
    let extension = &name[name.rfind('.')?..];
    EXTENSIONS.iter().find(|(claimed, _)| *claimed == extension).map(|(_, language)| *language)
}

/// Whether the file at `file` is code rather than an asset, as `carriesCode`
/// in `language.ts` says: a file of any language some reader claims but a
/// stylesheet, which code reaches and is not.
pub fn carries_code(file: &str) -> bool {
    language_of(file).is_some_and(|language| language != Language::Style)
}

/// Whether the file at `file` holds JavaScript or TypeScript, as the whole of it
/// or as the script blocks of a component. A reader of a recording asks for
/// [`Language::Module`] instead: an edit of a component's template is in none of
/// its scripts, so a comparison of those cannot answer for the file.
pub fn holds_script(file: &str) -> bool {
    matches!(language_of(file), Some(Language::Module | Language::Component))
}

/// One file's read, by the reader its language names. A path no reader claims is
/// read as a module.
pub fn read_file(file: &str, source: &str, allocator: &Allocator, symbols: bool) -> Read {
    match language_of(file) {
        Some(Language::Style) => crate::style::read_style(source),
        Some(Language::Component) => crate::component::read_component(file, source, allocator, symbols),
        Some(Language::Module) | None => read_module(file, source, allocator, symbols),
        Some(language) => read_language(language, source),
    }
}

/// A tree-sitter language's read: the reader's answer, or *unknown* without grammars.
#[cfg(feature = "grammars")]
fn read_language(language: Language, source: &str) -> Read {
    crate::languages::read(language.name(), source).map_or_else(|| without_grammars(language), from_shape)
}

#[cfg(not(feature = "grammars"))]
fn read_language(language: Language, _source: &str) -> Read {
    without_grammars(language)
}

fn without_grammars(language: Language) -> Read {
    let name = language.name();
    Read {
        unknown: Some(format!("this build was made without the tree-sitter grammars that read {name}, so what it asks for is unknown.")),
        ..Read::default()
    }
}

/// A reader's answer in the module read's shape: what JavaScript holds once it
/// parses the reader's JSON.
#[cfg(feature = "grammars")]
fn from_shape(read: crate::languages::shape::Read) -> Read {
    use crate::languages::shape;
    use crate::read::{Binding, Export, Kind, Request};
    let kind = |kind: shape::Kind| match kind {
        shape::Kind::Imports => Kind::Imports,
        shape::Kind::Reexports => Kind::Reexports,
        shape::Kind::Dynamic => Kind::Dynamic,
        shape::Kind::Type => Kind::Type,
    };
    let requests = read.requests.into_iter().map(|request| Request {
        value: request.value,
        kind: kind(request.kind),
        bindings: request.bindings.into_iter().map(|binding| Binding {
            imported: binding.imported,
            local: binding.local,
            type_only: binding.type_only,
            line: binding.line,
        }).collect(),
        line: request.line,
        republishes: false,
        guessed: request.guessed,
        item: request.item,
        binds: request.binds,
        prefix: request.prefix,
        glob: false,
    });
    let exports = read.exports.unwrap_or_default().into_iter().map(|export| Export {
        exported: export.exported,
        local: export.local,
        from: export.from,
        imported: export.imported,
        type_only: export.type_only,
        line: export.line,
        signature: None,
        doc: None,
        tags: 0,
        assigned: false,
        line_text: export.line_text,
    });
    Read {
        requests: requests.collect(),
        exports: exports.collect(),
        symbols: read.symbols,
        harvested: read.harvested,
        own_uses: read.own_uses,
        member_uses: read.member_uses,
        member_declarations: read.member_declarations,
        unknown: read.unknown,
        size: read.size,
        ..Read::default()
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_read_without_grammars_names_the_language_and_no_file() {
        let unknown = without_grammars(Language::Kotlin).unknown;
        assert_eq!(
            unknown.as_deref(),
            Some("this build was made without the tree-sitter grammars that read kotlin, so what it asks for is unknown."),
        );
    }

    #[test]
    fn a_name_takes_the_language_of_its_last_extension() {
        assert_eq!(language_of("a/b.module.css"), Some(Language::Style));
        assert_eq!(language_of("a/b.d.ts"), Some(Language::Module));
        assert_eq!(language_of("a.d/b"), None);
        assert_eq!(language_of("a/README"), None);
    }

    #[test]
    fn code_is_a_file_of_any_language_but_a_stylesheet() {
        assert!(carries_code("a/b.tsx") && carries_code("x.mjs") && carries_code("a/B.java") && carries_code("a/b.py") && carries_code("a/b.kt"));
        assert!(!carries_code("a/b.css") && !carries_code("a/b.scss") && !carries_code("a.json") && !carries_code("a.d/readme"));
    }

    #[test]
    fn a_stylesheet_is_read_as_one() {
        let read = read_file("a.scss", "@use './b';", &Allocator::default(), true);
        assert_eq!(read.requests.len(), 1);
        assert_eq!(read.requests[0].kind, crate::read::Kind::Asset);
        assert!(read.harvested);
    }
}
