//! The blocks of a component file, `.vue` or `.svelte`: which text is script and
//! which is style.
//!
//! A cut and not a parse of the markup. The scan goes tag by tag, skips an HTML
//! comment, and takes a block to its own closing tag, as both compilers do. It
//! does not follow how the markup nests, so a `<script>` inside a template is
//! read too: that costs an edge, where a missed one costs a test.
//!
//! Only a reader of the file on disk cuts it. The probes are handed what a
//! compiler made of the file under the same name, so their parser does not.

// compass: variance-authority.reach.source-scan

use std::ops::Range;

use oxc_allocator::Allocator;
use oxc_parser::Parser;
use oxc_span::SourceType;

use crate::language::{language_of, Language};
use crate::read::{read_parsed, Kind, Lines, Read, Request};
use crate::style::{is_external, read_style};

/// The parser of a component's scripts, or nothing for a file that is not one.
/// Offsets in the tree are offsets in `source`.
pub fn parser<'a>(allocator: &'a Allocator, file: &str, source: &str) -> Option<Parser<'a>> {
    (language_of(file) == Some(Language::Component)).then(|| Component::of(source).parser(allocator, source))
}

/// What a component's scripts and its style blocks ask for and declare. A
/// request of a style block is a [`Kind::Asset`], which nothing in a script is.
pub fn read_component(file: &str, source: &str, allocator: &Allocator, symbols: bool) -> Read {
    let component = Component::of(source);
    let lines = Lines::new(source);
    let mut read = read_parsed(file, source, component.parser(allocator, source), symbols).0;
    if file.ends_with(".svelte") {
        // An instance script's `export let` is a prop, which no importer can name.
        let exporting: Vec<(u32, u32)> = component.scripts.iter().filter(|script| script.module)
            .map(|script| (lines.at(script.text.start as u32), lines.at(script.text.end as u32))).collect();
        read.exports.retain(|export| exporting.iter().any(|&(first, last)| (first..=last).contains(&export.line)));
    } else {
        for &(value, at, style) in component.sources.iter().filter(|(value, ..)| !value.is_empty() && !is_external(value)) {
            read.requests.push(Request {
                value: value.to_owned(),
                kind: if style { Kind::Asset } else { Kind::Imports },
                bindings: Vec::new(),
                line: lines.at(at as u32),
                republishes: false, guessed: false, item: false, binds: false, prefix: false, glob: false,
            });
        }
    }
    if !component.styles.is_empty() {
        read.requests.extend(read_style(&component.style_text(source)).requests);
    }
    read
}

/// Where a component's blocks are, as byte ranges of its text.
#[derive(Debug, Default, PartialEq)]
struct Component<'s> {
    scripts: Vec<Script>,
    styles: Vec<Range<usize>>,
    /// Each file a block of a `.vue` file names by `src` in place of holding its
    /// text: what it names, where, and whether a style block names it.
    sources: Vec<(&'s str, usize, bool)>,
    typescript: bool,
    jsx: bool,
}

#[derive(Debug, PartialEq)]
struct Script {
    text: Range<usize>,
    /// Svelte's `<script module>`, once `context="module"`: what it exports is
    /// exported by the file, where an instance script's `export let` is a prop.
    module: bool,
}

impl<'s> Component<'s> {
    fn of(source: &'s str) -> Self {
        let mut found = Self::default();
        let bytes = source.as_bytes();
        let mut at = 0;
        while let Some(open) = memchr::memchr(b'<', &bytes[at..]).map(|next| at + next) {
            at = open + 1;
            if source[open..].starts_with("<!--") {
                // One that never closes hides nothing.
                at = memchr::memmem::find(&bytes[open + 4..], b"-->").map_or(open + 4, |end| open + 4 + end + 3);
                continue;
            }
            let Some(name) = ["script", "style", "template"].into_iter().find(|name| opens(&bytes[at..], name)) else { continue };
            let Some((tag, start)) = Tag::read(source, at + name.len()) else { break };
            // A template holds templates of its own, so its text is scanned on, never jumped over.
            let end = if tag.closed || name == "template" { start } else { closing(bytes, start, name) };
            found.add(name, &tag, open, start..end);
            at = end;
        }
        found
    }

    fn add(&mut self, name: &str, tag: &Tag<'s>, open: usize, text: Range<usize>) {
        let style = name == "style";
        if let Some(src) = tag.src {
            self.sources.push((src, open, style));
        }
        if style {
            self.styles.push(text);
        } else if name == "script" && tag.kind.is_none_or(is_script) {
            let lang = tag.lang.or_else(|| tag.kind.filter(|kind| kind.ends_with("typescript")).map(|_| "ts"));
            self.typescript |= matches!(lang, Some("ts" | "tsx" | "typescript"));
            self.jsx |= lang == Some("tsx");
            self.scripts.push(Script { text, module: tag.module });
        }
    }

    /// The dialect the scripts are written in. Two scripts of one component
    /// share a scope, so they share a dialect too, the wider of the two. JSX is
    /// on without TypeScript, as `dialect` has it for a `.js` file.
    fn dialect(&self) -> SourceType {
        SourceType::mjs().with_typescript(self.typescript).with_jsx(self.jsx || !self.typescript)
    }

    /// `source` with a space for each byte outside its scripts, so each token
    /// keeps its offset and its line. A closing tag leaves a `;`, without which
    /// the last statement of one script runs on into the next.
    fn script_text(&self, source: &str) -> String {
        blanked(source, self.scripts.iter().map(|script| &script.text), ';')
    }

    /// `source` with a space for each byte outside its style blocks.
    fn style_text(&self, source: &str) -> String {
        blanked(source, self.styles.iter(), ' ')
    }

    fn parser<'a>(&self, allocator: &'a Allocator, source: &str) -> Parser<'a> {
        Parser::new(allocator, allocator.alloc_str(&self.script_text(source)), self.dialect())
    }
}

/// Whether `type` names a script the browser runs, and not data such as JSON-LD.
fn is_script(kind: &str) -> bool {
    kind.is_empty() || kind == "module" || kind.ends_with("javascript") || kind.ends_with("typescript") || kind == "text/babel"
}

/// Whether the text after a `<` opens an element called `name`.
fn opens(rest: &[u8], name: &str) -> bool {
    rest.starts_with(name.as_bytes()) && rest.get(name.len()).is_some_and(|next| next.is_ascii_whitespace() || matches!(next, b'>' | b'/'))
}

/// Where the block that starts at `start` ends: at its closing tag, or with the file.
fn closing(bytes: &[u8], start: usize, name: &str) -> usize {
    let tag = format!("</{name}");
    memchr::memmem::find_iter(&bytes[start..], &tag)
        .map(|at| start + at)
        .find(|at| bytes.get(at + tag.len()).is_none_or(|next| next.is_ascii_whitespace() || *next == b'>'))
        .unwrap_or(bytes.len())
}

fn blanked<'r>(source: &str, kept: impl Iterator<Item = &'r Range<usize>>, end: char) -> String {
    let mut text = String::with_capacity(source.len());
    let blank = |text: &mut String, range: Range<usize>| {
        text.extend(source.as_bytes()[range].iter().map(|byte| if matches!(byte, b'\n' | b'\r') { *byte as char } else { ' ' }));
    };
    let mut at = 0;
    for range in kept {
        blank(&mut text, at..range.start);
        text.push_str(&source[range.clone()]);
        at = range.end;
        if at < source.len() {
            // The `<` of the closing tag, or for a block that closes itself what follows it.
            text.push(if source.as_bytes()[at] == b'<' { end } else { ' ' });
            at += 1;
        }
    }
    blank(&mut text, at..source.len());
    text
}

/// What a block's opening tag says of it.
#[derive(Default)]
struct Tag<'s> {
    lang: Option<&'s str>,
    kind: Option<&'s str>,
    src: Option<&'s str>,
    module: bool,
    closed: bool,
}

impl<'s> Tag<'s> {
    /// The attributes from `at`, and where the tag ends; nothing for one that never does.
    /// A quoted value may hold a `>`, as `generic="T extends Row<string>"` does.
    fn read(source: &'s str, mut at: usize) -> Option<(Self, usize)> {
        let bytes = source.as_bytes();
        let mut tag = Self::default();
        loop {
            let next = *bytes.get(at)?;
            if next == b'>' {
                return Some((tag, at + 1));
            }
            if next.is_ascii_whitespace() || next == b'/' {
                tag.closed = next == b'/';
                at += 1;
                continue;
            }
            tag.closed = false;
            let name = at;
            at += bytes[at..].iter().position(|byte| byte.is_ascii_whitespace() || matches!(byte, b'=' | b'>' | b'/'))?;
            let name = &source[name..at];
            let equals = at + bytes[at..].iter().position(|byte| !byte.is_ascii_whitespace())?;
            let mut value = "";
            if bytes[equals] == b'=' {
                at = equals + 1;
                at += bytes[at..].iter().position(|byte| !byte.is_ascii_whitespace())?;
                let quote = bytes[at];
                if matches!(quote, b'"' | b'\'') {
                    let end = at + 1 + memchr::memchr(quote, &bytes[at + 1..])?;
                    value = &source[at + 1..end];
                    at = end + 1;
                } else {
                    let end = at + bytes[at..].iter().position(|byte| byte.is_ascii_whitespace() || *byte == b'>')?;
                    value = &source[at..end];
                    at = end;
                }
            }
            match name {
                "lang" => tag.lang = Some(value),
                "type" => tag.kind = Some(value),
                "src" => tag.src = Some(value),
                "module" => tag.module = true,
                "context" => tag.module |= value == "module",
                _ => {}
            }
        }
    }
}

#[cfg(test)]
#[path = "component_tests.rs"]
mod tests;
