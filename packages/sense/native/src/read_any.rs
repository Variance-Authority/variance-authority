//! One file's read as the index takes it: the reader its language names, signed
//! for `ask grep` from the same bytes. Which language that is, and the readers,
//! are `variance_sense_read`'s.

// compass: variance-authority.reach.source-scan

use oxc_allocator::Allocator;

use crate::read::Read;

pub(crate) use variance_sense_read::language::{carries_code, holds_script, language_of, Language, EXTENSIONS};

pub(crate) fn read_file(file: &str, source: &str, allocator: &Allocator, symbols: bool) -> Read {
    let read = variance_sense_read::language::read_file(file, source, allocator, symbols);
    Read { signature: Some(crate::grep_signatures::signature(source.as_bytes())), ..read }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A JavaScript file's read as a parse store hands it back keeps every
    /// top-level kind it was harvested with, `binding` among them.
    #[test]
    fn a_kept_parse_reads_back_every_javascript_kind_it_was_harvested_with() {
        let source = "const { ChildProcess } = require('./internal');\nlet count = 0;\nvar total = 1;\nawait using handle = open();\nfunction fork() {}\nmodule.exports = { ChildProcess, count, total, handle, fork };\n";
        let fresh = read_file("lib/child.js", source, &Allocator::default(), true);
        let bytes = crate::index::parses_only(&[("git:a", &fresh)]);
        let layer = crate::compact::Layer::open(&bytes).unwrap();
        let held = crate::compact::ParseView::of(&layer, 0).read().unwrap();
        let named = |read: &crate::read::Read| read.symbols.iter().map(|symbol| (symbol.name.clone(), symbol.kind)).collect::<Vec<_>>();
        assert!(fresh.harvested);
        assert_eq!((held.harvested, named(&held)), (fresh.harvested, named(&fresh)));
    }
}
