//! The blocks of a component file, `.vue` or `.svelte`: which text is script and
//! which is style.
//!
//! A cut and not a parse of the markup: the scan goes tag by tag, over quoted
//! attributes and comments. A block of a `.vue` file is an element at its top,
//! so one named in its template, or in a block of another name, is text. A
//! `.svelte` file has markup at its top, and there every `<script>` is read,
//! but none that an expression in braces writes.
//!
//! Only a reader of the file on disk cuts it. The probes are handed what a
//! compiler made of the file under the same name, so their parser does not.

// compass: variance-authority.reach.source-scan

use std::ops::Range;

use oxc_allocator::Allocator;
use oxc_parser::Parser;
use oxc_span::SourceType;
use variance_sense_instrument::native::dialect_of;

use crate::language::{language_of, Language};
use crate::read::{read_parsed, static_request, Kind, Lines, Read};
use crate::style::{is_external, read_style};

/// The parser of a component's scripts, or nothing for a file that is not one.
/// Offsets in the tree are offsets in `source`.
pub fn parser<'a>(allocator: &'a Allocator, file: &str, source: &str) -> Option<Parser<'a>> {
    (language_of(file) == Some(Language::Component)).then(|| Component::of(file, source).parser(allocator, source))
}

/// What a component's scripts and its style blocks ask for and declare. A
/// request of a style block is a [`Kind::Asset`], which nothing in a script is.
pub fn read_component(file: &str, source: &str, allocator: &Allocator, symbols: bool) -> Read {
    let component = Component::of(file, source);
    let lines = Lines::new(source);
    let mut read = read_parsed(file, source, component.parser(allocator, source), symbols).0;
    if !component.vue {
        // An instance script's `export let` is a prop, which no importer can name.
        let exporting: Vec<(u32, u32)> = component.scripts.iter().filter(|script| script.module)
            .map(|script| (lines.at(script.text.start as u32), lines.at(script.text.end as u32))).collect();
        read.exports.retain(|export| exporting.iter().any(|&(first, last)| (first..=last).contains(&export.line)));
    } else {
        for &(value, at, style) in component.sources.iter().filter(|(value, ..)| !value.is_empty() && !is_external(value)) {
            let kind = if style { Kind::Asset } else { Kind::Imports };
            read.requests.push(static_request(value.to_owned(), kind, Vec::new(), lines.at(at as u32), false));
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
    /// A `.vue` file, and not a `.svelte` one.
    vue: bool,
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
    fn of(file: &str, source: &'s str) -> Self {
        let vue = file.ends_with(".vue");
        let mut found = Self { vue, ..Self::default() };
        let (mut at, mut expressions) = (0, !vue);
        while let Some((name, tag, open, start)) = next_tag(source, at, &mut expressions) {
            at = start;
            let block = matches!(name, "style" | "script");
            if name.starts_with('/') || !block && (!vue || tag.closed) {
                continue;
            }
            if vue && name == "template" && tag.lang.is_none_or(|lang| lang == "html") {
                at = template_end(source, start).unwrap_or(start);
                continue;
            }
            let end = if tag.closed { Some(start) } else { closing(source.as_bytes(), start, name) };
            if block {
                at = end.unwrap_or(source.len());
                found.add(name, &tag, open, start..at);
            } else {
                at = end.unwrap_or(start);
            }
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
        } else if tag.is_script() {
            let lang = tag.lang.or_else(|| tag.kind.filter(|kind| kind.ends_with("typescript")).map(|_| "ts"));
            self.typescript |= matches!(lang, Some("ts" | "tsx" | "typescript"));
            self.jsx |= lang == Some("tsx");
            self.scripts.push(Script { text, module: tag.module });
        }
    }

    /// The dialect the scripts are written in: a file's of the extension their
    /// `lang` names, and a module always. Two scripts of one component share a
    /// scope, so they share a dialect too, the wider of the two.
    fn dialect(&self) -> SourceType {
        let extension = if self.jsx { "tsx" } else if self.typescript { "ts" } else { "js" };
        dialect_of(extension).unwrap_or_default().with_module(true)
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

/// The next tag from `at` that is not in a comment: its name, with the `/` of
/// a closing one, what it says, where it opens and where its text starts. A `<`
/// that opens no whole tag is text, and so is one in an expression where the
/// markup has `expressions` in braces, as Svelte's does. The first that never
/// closes ends them: the file compiles nowhere, and each later brace would be
/// read to the end of the file again.
fn next_tag<'s>(source: &'s str, mut at: usize, expressions: &mut bool) -> Option<(&'s str, Tag<'s>, usize, usize)> {
    let bytes = source.as_bytes();
    loop {
        let brace = if *expressions { b'{' } else { b'<' };
        let open = at + memchr::memchr2(b'<', brace, &bytes[at..])?;
        at = open + 1;
        if bytes[open] == b'{' {
            at = expression_past(source, open, expressions).unwrap_or(at);
            continue;
        }
        if source[open..].starts_with("<!--") {
            // One that never closes hides nothing.
            at = memchr::memmem::find(&bytes[open + 4..], b"-->").map_or(open + 4, |end| open + 4 + end + 3);
            continue;
        }
        let first = at + usize::from(bytes.get(at) == Some(&b'/'));
        if !bytes.get(first).is_some_and(u8::is_ascii_alphabetic) {
            continue;
        }
        let ends = |byte: &u8| byte.is_ascii_whitespace() || matches!(byte, b'>' | b'/');
        let Some(end) = bytes[first..].iter().position(ends).map(|length| first + length) else { continue };
        if let Some((tag, start)) = Tag::read(source, end, expressions) {
            return Some((&source[at..end], tag, open, start));
        }
    }
}

/// [`expression_end`] while the markup has `expressions`, which one that never closes ends.
fn expression_past(source: &str, open: usize, expressions: &mut bool) -> Option<usize> {
    let end = expressions.then(|| expression_end(source, open)).flatten();
    *expressions = end.is_some();
    end
}

/// Where the markup's expression whose `{` is at `open` ends, or nothing for one
/// that never closes. The parser fails at the first token its expression does
/// not take: the closing brace, or a word of the markup such as `then`, past
/// which it reads on. The word a block starts or ends with, as in `{#if` and
/// `{/if}`, is not its to read, and a `/` there would start a regular expression.
fn expression_end(source: &str, open: usize) -> Option<usize> {
    let bytes = source.as_bytes();
    let mut at = open + 1;
    if matches!(bytes.get(at), Some(b'#' | b'@' | b':' | b'/')) && bytes.get(at + 1).is_some_and(u8::is_ascii_alphabetic) {
        at += 1 + bytes[at + 1..].iter().take_while(|byte| byte.is_ascii_alphabetic()).count();
    }
    loop {
        let allocator = Allocator::default();
        let stopped = Parser::new(&allocator, source.get(at..)?, SourceType::ts()).parse_expression().err()?;
        let label = stopped.first()?.labels.first()?;
        let start = at + label.offset() as usize;
        if bytes.get(start) == Some(&b'}') {
            return Some(start + 1);
        }
        at = start + label.len().max(1) as usize;
    }
}

/// Where a template whose text starts at `at` ends, past the templates it
/// holds, or nothing for one that never closes.
fn template_end(source: &str, mut at: usize) -> Option<usize> {
    let mut depth = 1;
    while depth > 0 {
        let (name, tag, _, start) = next_tag(source, at, &mut false)?;
        match name {
            "template" if !tag.closed => depth += 1,
            "/template" => depth -= 1,
            _ => {}
        }
        at = start;
    }
    Some(at)
}

/// Where the block called `name` that starts at `start` ends: at its closing tag, if it has one.
fn closing(bytes: &[u8], start: usize, name: &str) -> Option<usize> {
    let tag = format!("</{name}");
    memchr::memmem::find_iter(&bytes[start..], &tag)
        .map(|at| start + at)
        .find(|at| bytes.get(at + tag.len()).is_none_or(|next| next.is_ascii_whitespace() || *next == b'>'))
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
        // The `<` of the closing tag. What follows a block that closes itself may end its line.
        if source.as_bytes().get(at) == Some(&b'<') {
            text.push(end);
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
    /// Whether its `type` names a script the browser runs, and not data such as JSON-LD.
    fn is_script(&self) -> bool {
        self.kind.is_none_or(|kind| {
            kind.is_empty() || kind == "module" || kind.ends_with("javascript") || kind.ends_with("typescript")
        })
    }

    /// The attributes from `at`, and where the tag ends; nothing for one that
    /// never does, or that another `<` cuts short, as after the `<` of `a <b`.
    /// A quoted value may hold a `>`, as `generic="T extends Row<string>"` does.
    fn read(source: &'s str, mut at: usize, expressions: &mut bool) -> Option<(Self, usize)> {
        let bytes = source.as_bytes();
        let mut tag = Self::default();
        loop {
            let next = *bytes.get(at)?;
            if next == b'>' {
                return Some((tag, at + 1));
            }
            if next == b'<' {
                return None;
            }
            if next.is_ascii_whitespace() || next == b'/' {
                tag.closed = next == b'/';
                at += 1;
                continue;
            }
            tag.closed = false;
            if let Some(end) = (next == b'{').then(|| expression_past(source, at, expressions)).flatten() {
                at = end;
                continue;
            }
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
                } else if let Some(end) = (quote == b'{').then(|| expression_past(source, at, expressions)).flatten() {
                    value = &source[at..end];
                    at = end;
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
