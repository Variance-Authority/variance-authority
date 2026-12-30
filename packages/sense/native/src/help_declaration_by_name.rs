//! A file's top-level declarations, found by name: the one written on a given
//! line when two share the name, `interface Rate` and `const Rate`, else the
//! first.

// compass: variance-authority.reach.relations

use std::collections::HashMap;

use crate::compact::Layer;

/// The declarations of one parse row by name, each name's in the order the parse wrote them. The first lookup reads
/// up to its declaration, as a file one resolution passes through is asked once; a second reads every name once, so
/// each lookup after it reads only the declarations of its own name.
pub(crate) struct Declared<'a> {
    layer: &'a Layer<'a>,
    row: usize,
    asked: std::cell::Cell<bool>,
    by_name: std::cell::OnceCell<HashMap<&'a str, Vec<usize>>>,
}

/// The declarations of `row` in `layer`, read when first asked.
pub(crate) fn declared<'a>(layer: &'a Layer<'a>, row: usize) -> Declared<'a> {
    Declared { layer, row, asked: std::cell::Cell::new(false), by_name: std::cell::OnceCell::new() }
}

impl<'a> Declared<'a> {
    /// The declaration of `name`: the one on `line` when two share the name, else the first.
    pub(crate) fn of(&self, name: &str, line: Option<u32>) -> Option<usize> {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        if self.by_name.get().is_none() && !self.asked.replace(true) {
            let mut first = None;
            for symbol in parses.symbols.range(self.row) {
                #[cfg(test)]
                read::add(1);
                if text.text(parses.symbol_name.at(symbol)) == name {
                    if line.is_none_or(|line| parses.symbol_line.at(symbol) == line) {
                        return Some(symbol);
                    }
                    first = first.or(Some(symbol));
                }
            }
            return first;
        }
        let named = self.by_name.get_or_init(|| self.by_name()).get(name)?;
        #[cfg(test)]
        read::add(named.len());
        named.iter().copied().find(|&symbol| Some(parses.symbol_line.at(symbol)) == line).or(named.first().copied())
    }

    fn by_name(&self) -> HashMap<&'a str, Vec<usize>> {
        let (text, parses) = (&self.layer.stored, &self.layer.parses);
        let mut by_name: HashMap<&str, Vec<usize>> = HashMap::new();
        for symbol in parses.symbols.range(self.row) {
            #[cfg(test)]
            read::add(1);
            by_name.entry(text.text(parses.symbol_name.at(symbol))).or_default().push(symbol);
        }
        by_name
    }
}

/// How many declaration rows a test's lookups read.
#[cfg(test)]
pub(crate) mod read {
    thread_local!(static READ: std::cell::Cell<usize> = const { std::cell::Cell::new(0) });

    pub(crate) fn add(count: usize) {
        READ.with(|read| read.set(read.get() + count));
    }

    pub(crate) fn take() -> usize {
        READ.with(|read| read.replace(0))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn layer_of(source: &str) -> Vec<u8> {
        let read = crate::read::read_module("index.ts", source, &oxc_allocator::Allocator::default(), true);
        crate::index::parses_only(&[("git:000a\0.ts\0+", &read)])
    }

    #[test]
    fn finding_each_of_a_files_declarations_reads_rows_linear_in_them() {
        let read = |n: usize| {
            let source: String = (0..n).map(|i| format!("export const a{i} = {i};\n")).collect();
            let bytes = layer_of(&source);
            let layer = Layer::open(&bytes).unwrap();
            read::take();
            let declared = declared(&layer, 0);
            for i in 0..n {
                let symbol = declared.of(&format!("a{i}"), Some(i as u32 + 1)).unwrap();
                assert_eq!(layer.parses.symbol_line.at(symbol), i as u32 + 1);
            }
            read::take()
        };
        let (small, large) = (read(100), read(800));
        // Eight times the declarations: linear reads eight times as many rows, n² sixty-four.
        assert!(large < small * 12, "{small} rows read at 100 declarations, {large} at 800");
    }

    /// A records layer and a parse layer holding one file of `n` exported declarations, `export const aN = N;`.
    fn exporting(n: usize) -> (Vec<u8>, Vec<u8>) {
        let file = "src/consts.ts";
        let source: String = (0..n).map(|i| format!("export const a{i} = {i};\n")).collect();
        let read = crate::read::read_module(file, &source, &oxc_allocator::Allocator::default(), true);
        let record = format!(r#"["{file}", {{"record": {{"file": "{file}", "digest": "git:000a"}}, "witnesses": [], "targets": []}}]"#);
        let document = format!(r#"{{"records": [{record}], "parses": [], "deletedRecords": [], "deletedParses": []}}"#);
        let key = crate::parse_store::key("git:000a", &crate::index::way(file));
        (crate::graph_index::merged(&[], &crate::generation::Delta::of(vec![document]).unwrap()), crate::index::parses_only(&[(&key, &read)]))
    }

    /// The declaration rows `walk` reads over the file of `n` exports, on one thread, however the walk spreads its work.
    fn rows_read(n: usize, walk: impl Fn(&[Layer]) + Send + Sync) -> usize {
        let (records, parses) = exporting(n);
        let layers = [Layer::open(&records).unwrap(), Layer::open(&parses).unwrap()];
        rayon::ThreadPoolBuilder::new().num_threads(1).build().unwrap().install(|| {
            read::take();
            walk(&layers);
            read::take()
        })
    }

    #[test]
    fn writing_a_files_exports_reads_its_declarations_linear_in_them() {
        let root = std::env::temp_dir().join(format!("sense-declaration-by-name-{}", std::process::id()));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::write(root.join("package.json"), r#"{"name": "@t/w"}"#).unwrap();
        let read = |n: usize| {
            rows_read(n, |layers| {
                let owners = crate::package_owners::Ownership::read(root.to_str().unwrap(), layers);
                let usage = crate::help_usage::usage(layers, &owners, &[], [&[]; 3]).0;
                assert_eq!(usage.exported.iter().filter(|export| export.declaration.as_deref() == Some("const")).count(), n);
            })
        };
        let (small, large) = (read(100), read(800));
        std::fs::remove_dir_all(&root).unwrap();
        // Each export reads its own declaration: none read is a scan beside the lookup, n² a scan per export.
        assert!(small >= 100 && large < small * 12, "{small} rows read at 100 exports, {large} at 800");
    }

    #[test]
    fn following_each_export_to_its_declaration_reads_declarations_linear_in_them() {
        let read = |n: usize| {
            rows_read(n, |layers| {
                let entry = crate::help::help_names::HelpEntry { key: "consts .".to_owned(), file: "src/consts.ts".to_owned() };
                let (names, _) = crate::help::help_names::names_of(layers, std::slice::from_ref(&entry), &[&entry]).unwrap();
                assert_eq!(names[0].iter().filter(|name| name.kinds[0].kind == "const").count(), n);
            })
        };
        let (small, large) = (read(100), read(800));
        assert!(small >= 100 && large < small * 12, "{small} rows read at 100 exports, {large} at 800");
    }

    // A file a resolution reads once, as each export a chain passes through is: its lookup stops at the declaration,
    // where reading every name first would read the whole file.
    #[test]
    fn one_lookup_reads_up_to_its_declaration() {
        let source: String = (0..800).map(|i| format!("export const a{i} = {i};\n")).collect();
        let bytes = layer_of(&source);
        let layer = Layer::open(&bytes).unwrap();
        read::take();
        let symbol = declared(&layer, 0).of("a1", Some(2)).unwrap();
        assert_eq!(layer.parses.symbol_line.at(symbol), 2);
        assert!(read::take() <= 2, "one lookup read every declaration");
    }

    #[test]
    fn a_name_declared_twice_is_the_one_on_the_asked_line_else_the_first() {
        let bytes = layer_of("export interface Rate { a: number }\nexport const Rate = 1;\n");
        let layer = Layer::open(&bytes).unwrap();
        let declared = declared(&layer, 0);
        let line = |symbol: Option<usize>| symbol.map(|symbol| layer.parses.symbol_line.at(symbol));
        assert_eq!(line(declared.of("Rate", Some(2))), Some(2));
        assert_eq!(line(declared.of("Rate", Some(9))), Some(1));
        assert_eq!(line(declared.of("Rate", None)), Some(1));
        assert_eq!(declared.of("Missing", Some(1)), None);
    }
}
