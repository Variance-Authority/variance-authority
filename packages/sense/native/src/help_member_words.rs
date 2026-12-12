//! How an answer says which members the index reads, and how it says one
//! member's declaration.
//!
//! The module reader records every member of a JavaScript or TypeScript file,
//! and the Java reader those of a file's top-level and member types
//! (`jvm_members.rs`). Every other member is unread, a Java local or anonymous
//! class's included, so an answer
//! that finds none names what it could not read rather than saying that
//! nothing declares the member.

// compass: variance-authority.report.agent-surface

use crate::compact::Layer;
use crate::help_members::{indexed_extensions, uses_read, MemberSite, A_CLASS, A_TYPE_LITERAL};
use crate::help_surface::Surface;
use crate::read_any::{language_of, Language};

/// What the index reads members from, as a sentence names it.
pub(crate) const READ_FROM: &str = "JavaScript and TypeScript files and Java top-level and member types";

/// What the lines that use a member are read from: the files [`uses_read`] answers for.
pub(crate) const USES_READ_FROM: &str = "JavaScript and TypeScript files";

/// What holds the members the index does not read, by the language of its files, in the order a reader is looked for.
const UNREAD: [(Language, &str); 5] = [
    (Language::Python, "Python files"),
    (Language::Rust, "Rust files"),
    (Language::Java, "Java local and anonymous classes"),
    (Language::Kotlin, "Kotlin files"),
    (Language::Swift, "Swift files"),
];

/// What `files` hold whose members were not read, joined for a sentence; nothing when every member was.
fn unread_in(files: &[String]) -> Option<String> {
    let mut named = UNREAD.into_iter().filter(|(language, _)| files.iter().any(|file| language_of(file) == Some(*language))).map(|(_, named)| named).collect::<Vec<_>>();
    let last = named.pop()?;
    Some(if named.is_empty() { last.to_owned() } else { format!("{} and {last}", named.join(", ")) })
}

/// Where `ask symbol` and `ask uses` stop reading members, when the index
/// holds files whose members it did not read: `member` may be one `where_`.
pub(crate) fn member_stop(layers: &[Layer], member: &str, where_: &str) -> Option<String> {
    let unread = unread_in(&indexed_extensions(layers))?;
    Some(format!("Members are read from {READ_FROM} only, and this workspace's {unread} were not read for them: if `{member}` is a member {where_}, ask their language server's workspace symbols for it, then its find-references on the declaration."))
}

/// Where `ask search` stops reading members, within `files` when the question names them.
pub(crate) fn search_stop(layers: &[Layer], files: Option<&[String]>) -> Option<String> {
    let unread = match files { Some(files) => unread_in(files), None => unread_in(&indexed_extensions(layers)) }?;
    Some(format!("Members are read from {READ_FROM} only, and this workspace's {unread} were not read for them: a member there is for their language server's workspace symbols to find."))
}

/// The declaration as `ask symbol` answers it: the member, its container
/// and place, its line and doc, and where the lines that use it are found.
pub(crate) fn said(site: &MemberSite, name: &str, surface: Surface<'_>) -> String {
    let container = if site.on == A_TYPE_LITERAL || site.on == A_CLASS { site.on.clone() } else { format!("`{}`", site.on) };
    // Laid out as a top-level declaration is: its line, its doc, then a blank line before what follows.
    let said = [site.text.as_deref(), site.doc.as_deref()].into_iter().flatten().collect::<Vec<_>>();
    let declared = if said.is_empty() { String::new() } else { format!("{}\n\n", said.join("\n")) };
    let uses = if uses_read(&site.at) {
        format!("`{}` names the lines that use it through a value written as its container, and the declaration to ask its language's find-references about for the rest.", surface.tool("uses"))
    } else {
        format!("Lines that use a member are read from {USES_READ_FROM} only: its language server's find-references on {}:{} names them.", site.at, site.line)
    };
    format!("{name}\na member of {container}, declared at {}:{}\n{declared}{uses}", site.at, site.line)
}
