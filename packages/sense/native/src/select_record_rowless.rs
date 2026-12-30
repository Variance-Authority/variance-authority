//! Changed files the record holds no rows for: what moved in them, and who reads it.

// compass: variance-authority.reach

use std::cell::LazyCell;
use std::collections::{HashMap, HashSet};
use std::rc::Rc;

use crate::module_readers::{module_readers, ModuleReaders};
use crate::order::code_unit;
use crate::read_any::{language_of, Language};
use crate::reading_lines::read_over;
use crate::recorded_text::cut_from;
use crate::side_effects::{declared_effects, resolve_sources};
use crate::source_query::{Moved, RuntimeTree};

use super::super::{patch, Read, Reading, Unread};
use super::built::Built;
use super::regions::{Reason, Selection};

#[path = "select_record_declarers.rs"]
mod declarers;

/// What the record and the graph hold about the files a change meets.
pub(super) struct Held<'r> {
    pub(super) root: &'r str,
    pub(super) commit: Option<&'r str>,
    /// The change came as a patch, so the checkout is not its text.
    pub(super) handed: bool,
    pub(super) tree: &'r RuntimeTree,
    /// The instrumented rows and the texts they were recorded from, by file.
    pub(super) rows: HashMap<&'r str, Vec<usize>>,
    pub(super) built: Built<'r>,
    pub(super) sources: &'r dyn Fn(usize) -> &'r str,
    /// The files the record names without instrumenting.
    pub(super) unmeasured: HashSet<&'r str>,
    pub(super) tests: HashMap<&'r str, u32>,
    /// The committed text of each changed file, none for one the change adds.
    pub(super) texts: HashMap<String, String>,
    pub(super) files: &'r [patch::File<'r>],
    pub(super) tsconfig: Option<napi::Either<String, bool>>,
    /// The suite asks the file graph for nothing.
    pub(super) declines: bool,
}

/// Readers no row and no test answers for, by the file they were found in.
pub(super) type Wholes<'r> = HashMap<String, Vec<Reason<'r>>>;

struct Reached {
    trail: Vec<String>,
    /// The changed file the way starts from, whose own governed tests need no importer.
    seed: Option<String>,
    from: Option<String>,
    whole: Option<String>,
}

impl<'r> Held<'r> {
    pub(super) fn rows(&self, file: &str) -> &[usize] {
        self.rows.get(file).map_or(&[], Vec::as_slice)
    }

    /// The rows the record holds under the names a build gave `file`.
    pub(super) fn built(&self, file: &str) -> Vec<usize> {
        self.built.names(file).iter().flat_map(|name| self.rows(name)).copied().collect()
    }

    fn test(&self, file: &str) -> Option<&u32> {
        self.built.known_as(file).find_map(|name| self.tests.get(name))
    }

    pub(super) fn committed(&self, file: &str) -> Option<String> {
        if self.files.iter().any(|one| one.change.file == file) {
            return self.texts.get(file).cloned();
        }
        if self.handed {
            let mut held = crate::commit_text::read(self.root, &[self.commit?.to_owned()], &[vec![file.to_owned()]]).ok()?;
            return held.text.pop();
        }
        // A file the change does not name still holds its committed text.
        std::fs::read(std::path::Path::new(self.root).join(file)).ok().map(|bytes| String::from_utf8_lossy(&bytes).into_owned())
    }

    /// The text of `file` after the change, or before it for one the record measured.
    fn text(&self, file: &str) -> Option<String> {
        let rows = self.rows(file);
        let before = self.committed(file);
        if !rows.is_empty() {
            let digest = before.as_deref().map(crate::digest::of_string);
            let named = rows.iter().map(|&row| (self.sources)(row));
            return before.filter(|_| digest.is_some_and(|digest| cut_from(named, &digest)));
        }
        match self.files.iter().find(|one| one.change.file == file) {
            Some(change) => change.arrived(before.as_deref()),
            None => before,
        }
    }

    /// The digest of the text the change takes a file without rows to.
    fn arrived(&self, file: &str) -> Option<String> {
        let change = self.files.iter().find(|one| one.change.file == file)?;
        if !crate::governed_tests::declared_alone(change.change.ranges.len() as u32, self.rows(file).len() as u32) {
            return None;
        }
        Some(crate::digest::of_string(&self.text(file)?))
    }

    /// Read one changed file without rows. The flag says its readers answered for it.
    pub(super) fn read(&self, file: &patch::File<'_>, state: &mut Selection<'_, 'r>, wholes: &mut Wholes<'r>) -> Option<Option<(Read, bool)>> {
        let name = file.change.file.as_str();
        if file.change.ranges.is_empty() || !self.tree.holds(name) || self.tree.imported_as_asset(name) {
            return Some(None);
        }
        let unread = |unread| Some(Some((Read::Unread { unread }, false)));
        if language_of(name) != Some(Language::Module) {
            return unread(Unread::Language);
        }
        let before = self.texts.get(name).map_or("", String::as_str);
        let Some(after) = file.applied(before) else { return unread(Unread::Hunk) };
        let verdict = crate::module_verdict::classified(name, before, &after);
        let now = module_readers(name.to_owned(), after, Vec::new(), false);
        let (Some(verdict), Some(now)) = (verdict, now) else { return unread(Unread::Parse) };
        let reading = Read::Compared { verdict: verdict.kind.clone(), names: verdict.names, effects: Vec::new(), unseen: None };
        match verdict.kind.as_str() {
            "load" => return Some(Some((reading, false))),
            "none" => return Some(Some((reading, true))),
            _ => {}
        }
        let effects = effects(self.root, self.tree, self.tsconfig.clone(), name, verdict.imported);
        if !effects.is_empty() {
            return Some(Some((Read::Compared { verdict: "load".to_owned(), names: Vec::new(), effects, unseen: None }, false)));
        }
        let exports: Vec<_> = now.interface.iter().chain(&verdict.gone).cloned().collect();
        if exports.is_empty() && self.test(name).is_none() {
            return unread(Unread::Exports);
        }
        self.carry(name, exports, &now, &verdict.gone, state, wholes)?;
        Some(Some((reading, true)))
    }

    /// Charge a measured file whose recorded text is `before`, and say how it was read.
    pub(super) fn measured(
        &self,
        file: &patch::File<'_>,
        before: &str,
        state: &mut Selection<'_, 'r>,
        wholes: &mut Wholes<'r>,
    ) -> Option<Read> {
        let name = file.change.file.as_str();
        let rows = self.rows(name);
        let verdict = match file.applied(before) {
            _ if language_of(name) != Some(Language::Module) => Err(Unread::Language),
            None => Err(Unread::Hunk),
            Some(after) => crate::module_verdict::classified(name, before, &after).ok_or(Unread::Parse),
        };
        let verdict = match verdict {
            Ok(verdict) => verdict,
            Err(unread) => {
                let read = Read::Unread { unread };
                state.charge(self.tree, file, rows, &read)?;
                return Some(read);
            }
        };
        let read = |kind: &str, names, effects, unseen| Read::Compared { verdict: kind.to_owned(), names, effects, unseen };
        let names = verdict.names.clone();
        if matches!(verdict.kind.as_str(), "none" | "load") {
            let read = read(&verdict.kind, names, Vec::new(), None);
            state.charge(self.tree, file, rows, &read)?;
            return Some(read);
        }
        let effects = effects(self.root, self.tree, self.tsconfig.clone(), name, verdict.imported.clone());
        if !effects.is_empty() {
            state.charge_module(self.tree, rows, &|region| *region)?;
            return Some(read("load", Vec::new(), effects, None));
        }
        state.charge(self.tree, file, rows, &read("bodies", Vec::new(), Vec::new(), None))?;
        if verdict.kind != "values" {
            return Some(read(&verdict.kind, names, Vec::new(), None));
        }
        let mut unseen = None;
        match module_readers(name.to_owned(), before.to_owned(), names.clone(), false) {
            None => state.charge_module(self.tree, rows, &|region| *region)?,
            Some(own) => {
                let reads: Vec<_> = own.reads.iter().map(|read| (read.line, read.name.clone())).collect();
                for &row in rows {
                    state.charge_reads(self.tree, row, &reads, &|value, region| reader(value, name, name, Some(region)))?;
                }
                if let Some(load) = own.load.first() {
                    state.charge_module(self.tree, rows, &|region| reader(load, name, name, Some(region)))?;
                }
                unseen = self.carry(name, verdict.exports, &own, &verdict.gone, state, wholes)?;
            }
        }
        Some(read("values", names, Vec::new(), unseen))
    }

    /// Charge the readers of what the file exports and moved. For a measured file, the answer names
    /// the tests that loaded it through no importer the walk followed.
    fn carry(
        &self,
        file: &str,
        exports: Vec<String>,
        own: &ModuleReaders,
        gone: &[String],
        state: &mut Selection<'_, 'r>,
        wholes: &mut Wholes<'r>,
    ) -> Option<Option<Vec<String>>> {
        let mut moved = Moved::new();
        for name in exports {
            if !name.starts_with("* ") {
                put(&mut moved, name.clone(), name);
            }
        }
        for one in &own.exported {
            put(&mut moved, one.name.clone(), one.origin.clone());
        }
        let Some((_, first)) = moved.first().cloned() else { return Some(None) };
        let rows = self.rows(file);
        // The graph no longer holds a deleted file, so nobody can be asked who imports it.
        if !self.tree.holds(file) {
            state.charge_module(self.tree, rows, &|region| reader(&first, file, file, Some(region)))?;
            return Some(None);
        }
        let mut covered = HashSet::new();
        let mut step = |importer: &str, carried: Option<&Moved>| {
            if !rows.is_empty() && importer != file {
                covered.extend(self.test(importer));
                covered.extend(state.ran(&[self.rows(importer), &self.built(importer)].concat(), false)?);
            }
            match carried {
                None => self.answer_whole(file, importer, &first, state, wholes).map(|()| Moved::new()),
                Some(moved) => self.importer(file, importer, moved, gone, state, wholes),
            }
        };
        let mut failed = false;
        self.tree.carried(file, moved, |importer, carried| {
            let handed = step(importer, carried);
            failed |= handed.is_none();
            handed.unwrap_or_default()
        });
        if failed {
            return None;
        }
        if rows.is_empty() {
            return Some(None);
        }
        let ran = state.ran(rows, true)?;
        let paths = self.tests.iter().filter(|(_, test)| ran.contains(test) && !covered.contains(*test));
        let mut unseen: Vec<_> = paths.map(|(path, _)| (*path).to_owned()).collect();
        unseen.sort_unstable_by(|a, b| code_unit(a, b));
        Some(Some(unseen))
    }

    fn importer(
        &self,
        file: &str,
        importer: &str,
        moved: &Moved,
        gone: &[String],
        state: &mut Selection<'_, 'r>,
        wholes: &mut Wholes<'r>,
    ) -> Option<Moved> {
        let origin = |name: &str| moved.iter().find(|(held, _)| held == name).map_or(name, |(_, from)| from).to_owned();
        let first = &moved.first()?.0;
        let built = self.built(importer);
        if !built.is_empty() {
            state.charge_module(self.tree, &built, &|region| reader(&origin(first), file, importer, Some(region)))?;
            if self.rows(importer).is_empty() {
                return Some(Moved::new());
            }
        }
        let names = moved.iter().map(|(name, _)| name.clone()).collect();
        let found = self.text(importer).and_then(|text| module_readers(importer.to_owned(), text, names, true));
        let Some(found) = found else {
            self.answer_whole(file, importer, &origin(first), state, wholes)?;
            return Some(Moved::new());
        };
        let rows = self.rows(importer);
        let test = self.test(importer);
        let read = found.reads.first().map(|read| &read.name);
        let mut passed = Moved::new();
        if rows.is_empty() && test.is_none() {
            if let Some(read) = read.or(found.load.first()).or(found.untraced.then_some(first)) {
                for name in &found.interface {
                    put(&mut passed, name.clone(), origin(read));
                }
            }
        } else {
            let gone = found.imports.iter().filter(|name| gone.contains(name));
            let loads: Vec<_> = found.load.iter().chain(gone).chain(found.untraced.then_some(first)).collect();
            if let (Some(&test), true) = (test, rows.is_empty()) {
                if let Some(read) = read.or(loads.first().copied()) {
                    state.pick(test, reader(&origin(read), file, importer, None));
                }
            } else {
                let reads: Vec<_> = found.reads.iter().map(|read| (read.line, origin(&read.name))).collect();
                for &row in rows {
                    state.charge_reads(self.tree, row, &reads, &|name, region| reader(name, file, importer, Some(region)))?;
                }
                if let Some(load) = loads.first() {
                    state.charge_module(self.tree, rows, &|region| reader(&origin(load), file, importer, Some(region)))?;
                }
            }
        }
        for one in found.exported.iter().chain(&found.passed) {
            put(&mut passed, one.name.clone(), origin(&one.origin));
        }
        Some(passed)
    }

    /// Every test of an importer nothing narrower answers for.
    fn answer_whole(&self, file: &str, importer: &str, name: &str, state: &mut Selection<'_, 'r>, wholes: &mut Wholes<'r>) -> Option<()> {
        let rows = [self.rows(importer), &self.built(importer)].concat();
        if !rows.is_empty() {
            return state.charge_module(self.tree, &rows, &|region| reader(name, file, importer, Some(region)));
        }
        let why = reader(name, file, importer, None);
        match self.test(importer) {
            Some(&test) => state.pick(test, why),
            None => wholes.entry(importer.to_owned()).or_default().push(why),
        }
        Some(())
    }

    /// Select what governs a test, then what imports a changed file no row answered for.
    /// Returns the changed files nothing holds: with relations declined, those the record does not. A test a whole file reached is no longer unseen.
    pub(super) fn importers(
        &self,
        changed: &[&'r str],
        ignored: &'r [String],
        rowed: &HashSet<&str>,
        state: &mut Selection<'_, 'r>,
        wholes: &Wholes<'r>,
        readings: &mut Vec<Reading>,
    ) -> Option<Vec<String>> {
        let mut walk = Walk { reached: Vec::new(), governing: HashMap::new(), failed: false };
        for &file in changed.iter().filter(|_| !self.declines) {
            let seed = Some(file.to_owned());
            if self.tree.imported_as_asset(file) {
                self.tree.importers_until(file, |kind| kind == "asset", |other, trail| {
                    if !self.tree.imported_as_asset(other) {
                        self.meet(&mut walk, state, other, || reached(&trail(), &seed, None, None));
                    }
                    false
                });
            } else if !rowed.contains(file) {
                self.tree.importers_until(file, |kind| kind != "type", |other, trail| {
                    self.meet(&mut walk, state, other, || reached(&trail(), &seed, Some(file), None))
                });
            }
        }
        let mut whole: Vec<_> = wholes.keys().filter(|_| !self.declines).map(String::as_str).collect();
        whole.sort_unstable_by(|a, b| code_unit(a, b));
        for file in whole {
            let at = |trail: &[&str]| reached(trail, &None, Some(file), Some(file));
            if !self.tree.holds(file) || self.meet(&mut walk, state, file, || at(&[file])) {
                continue;
            }
            self.tree.importers_until(file, |kind| kind != "type", |other, trail| self.meet(&mut walk, state, other, || at(&trail())));
        }
        if walk.failed {
            return None;
        }

        // An ignored file is cut from what selection infers, not from what a test declared.
        let own = ignored.iter().map(String::as_str);
        let files = changed.iter().copied().chain(own.clone());
        let targets = self.tree.declared_behind(files.clone());
        let readers: Vec<_> = files
            .filter_map(|file| targets.get(file).map(|targets| (file, targets)))
            .flat_map(|(file, targets)| self.declarers(&mut walk, state, file, targets))
            .collect();
        if walk.failed {
            return None;
        }

        let changes = || changed.iter().copied().chain(own.clone()).flat_map(|file| self.built.known_as(file));
        let asked: HashSet<_> = changes().chain(walk.governing.keys().map(String::as_str)).collect();
        let own: HashSet<_> = changes().collect();
        let found = state.governed(&asked, &|name| own.contains(name).then(|| self.arrived(name)).flatten());
        let governed = found.by;
        for (test, names) in &governed {
            for name in names.iter().copied().filter(|name| own.contains(name)) {
                state.pick(*test, Reason::Precondition { name });
            }
        }
        let names: HashMap<_, _> = governed.iter().map(|(test, names)| (*test, names)).collect();
        let behind = governed.iter().flat_map(|(test, names)| {
            let entries = names.iter().filter_map(|name| walk.governing.get(*name)).flatten();
            entries.map(|entry| (*test, Rc::clone(entry)))
        });
        let (mut seen, mut last) = (HashSet::new(), Vec::<(u32, String)>::new());
        for (test, entry) in walk.reached.iter().map(|(test, entry)| (*test, Rc::clone(entry))).chain(behind) {
            let own = entry.seed.as_deref().is_some_and(|seed| names.get(&test).is_some_and(|names| self.built.known_as(seed).any(|seed| names.contains(&seed))));
            if own || entry.from.as_deref().is_some_and(|from| state.shadowed(self.tree, test, from)) {
                continue;
            }
            match &entry.whole {
                Some(file) => {
                    let one = (test, file.clone());
                    if !last.contains(&one) {
                        last.push(one);
                    }
                }
                None if seen.insert((test, Rc::as_ptr(&entry) as usize)) => {
                    state.pick(test, Reason::Importer { trail: entry.trail.clone() });
                }
                None => {}
            }
        }
        let mut through = HashSet::new();
        for (test, file) in last {
            for why in &wholes[&file] {
                if let Reason::Reader { file, .. } = why {
                    through.insert((file.as_str(), test));
                }
                state.pick(test, why.clone());
            }
        }
        read_over(readings, changed.iter().copied().filter(|file| found.over.contains(*file)));
        for reading in readings {
            if let Read::Compared { unseen: Some(unseen), .. } = &mut reading.reading {
                unseen.retain(|path| !self.tests.get(path.as_str()).is_some_and(|&test| through.contains(&(reading.file.as_str(), test))));
            }
        }
        let unheld = changed.iter().filter(|file| (self.declines || !self.tree.holds(file)) && !rowed.contains(*file) && !self.built.known_as(file).any(|name| found.matched.contains(name)));
        let mut unheld: Vec<_> = unheld.map(|file| (*file).to_owned()).collect();
        unheld.extend(readers.into_iter().filter(|file| !self.built.known_as(file).any(|name| found.matched.contains(name))));
        unheld.sort_unstable_by(|a, b| code_unit(a, b));
        unheld.dedup();
        Some(unheld)
    }

    /// Take the tests an importer answers with; false when the walk has to go past it.
    fn meet(&self, walk: &mut Walk, state: &mut Selection<'_, 'r>, file: &str, entry: impl FnOnce() -> Rc<Reached>) -> bool {
        let entry = LazyCell::new(entry);
        let test = self.test(file);
        let rows = [self.rows(file), &self.built(file)].concat();
        walk.reached.extend(test.map(|&test| (test, Rc::clone(&entry))));
        match state.entered(self.tree, file, &rows) {
            Some(tests) => walk.reached.extend(tests.into_iter().map(|test| (test, Rc::clone(&entry)))),
            None => walk.failed = true,
        }
        for name in self.built.known_as(file).filter(|name| self.unmeasured.contains(name)) {
            walk.governing.entry(name.to_owned()).or_default().push(Rc::clone(&entry));
        }
        test.is_some() || !rows.is_empty()
    }
}

struct Walk {
    reached: Vec<(u32, Rc<Reached>)>,
    governing: HashMap<String, Vec<Rc<Reached>>>,
    failed: bool,
}

fn reached(trail: &[&str], seed: &Option<String>, from: Option<&str>, whole: Option<&str>) -> Rc<Reached> {
    let trail = trail.iter().map(|&step| step.to_owned()).collect();
    Rc::new(Reached { trail, seed: seed.clone(), from: from.map(str::to_owned), whole: whole.map(str::to_owned) })
}

fn reader<'r>(name: &str, file: &str, reader: &str, region: Option<Box<Reason<'r>>>) -> Reason<'r> {
    Reason::Reader { name: name.to_owned(), file: file.to_owned(), reader: reader.to_owned(), region }
}

/// The first value a name is given stays.
fn put(moved: &mut Moved, name: String, origin: String) {
    if !moved.iter().any(|(held, _)| *held == name) {
        moved.push((name, origin));
    }
}

/// The setting as the resolver's JavaScript callers spell it.
pub(super) fn spelled(tsconfig: &crate::resolve::Tsconfig) -> Option<napi::Either<String, bool>> {
    use crate::resolve::Tsconfig;
    match tsconfig {
        Tsconfig::Auto => None,
        Tsconfig::Named(path) => Some(napi::Either::A(path.to_string_lossy().into_owned())),
        Tsconfig::Off => Some(napi::Either::B(false)),
    }
}

/// The files whose declared side effects the change of `file` starts to run.
pub(super) fn effects(root: &str, tree: &RuntimeTree, tsconfig: Option<napi::Either<String, bool>>, file: &str, imported: Vec<String>) -> Vec<String> {
    let targets = if imported.is_empty() {
        Vec::new()
    } else {
        resolve_sources(root.to_owned(), file.to_owned(), imported, None, tsconfig, None)
    };
    let targets: Vec<_> = targets.into_iter().filter(|target| !target.is_empty()).collect();
    let kept = tree.runtime_targets(file).into_iter().filter(|one| !targets.iter().any(|target| target == one));
    let already: HashSet<_> = tree.loaded_from(kept).into_iter().collect();
    let mut loaded = tree.loaded_from(targets.iter().map(String::as_str));
    loaded.retain(|one| one != file && !already.contains(one));
    loaded.sort_unstable_by(|a, b| code_unit(a, b));
    loaded.dedup();
    declared_effects(root.to_owned(), std::iter::once(file.to_owned()).chain(loaded).collect())
}
