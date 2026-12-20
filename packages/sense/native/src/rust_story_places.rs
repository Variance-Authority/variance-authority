//! Where each guard of a Rust test's table is: the table parsed, and each guard
//! placed by the executable's line tables in the regions `rust_cut` gives a file.
//! Read from disk and from addr2line, and no story's rule.

// compass: variance-authority.reach.story

use std::collections::HashMap;
use std::path::{Path, PathBuf};

use variance_sense_instrument::native::Kind;

use crate::block_owner::written_in;
use crate::rust_coverage::File;

/// The guards a tape holds, its threads marked, and how many hits its limit left off and how many its threads could
/// not be told apart for, or `None` where nothing ended it: the process did not exit, and what it held last may be lost.
pub(super) fn ended(bytes: &[u8]) -> (Vec<u32>, Option<(u64, u64)>) {
    let mut words: Vec<u32> = bytes.chunks_exact(4).map(|bytes| u32::from_le_bytes(bytes.try_into().unwrap())).collect();
    let wide = |words: &[u32], at: usize| u64::from(words[at]) | (u64::from(words[at + 1]) << 32);
    let Some(end) = words.iter().position(|word| *word == 0) else { return (words, None) };
    let left = (words.len() == end + 5).then(|| (wide(&words, end + 1), wide(&words, end + 3)));
    words.truncate(end);
    (words, left)
}

/// An image the table names: where it was loaded and its file.
pub(super) struct Image {
    pub(super) base: u64,
    pub(super) path: PathBuf,
    /// Each of its guards' address and whether it is a function's entry.
    pub(super) guards: Vec<(u64, bool)>,
}

/// The table `__sanitizer_cov_pcs_init` wrote, an image after another in the order their guards were numbered.
pub(super) fn parse(bytes: &[u8]) -> Option<Vec<Image>> {
    let word = |at: usize| Some(u64::from_le_bytes(bytes.get(at..at + 8)?.try_into().ok()?));
    let mut images = Vec::new();
    let mut at = 0;
    while at < bytes.len() {
        let (base, count, length) = (word(at)?, word(at + 8)? as usize, word(at + 16)? as usize);
        let path = PathBuf::from(String::from_utf8_lossy(bytes.get(at + 24..at + 24 + length)?).into_owned());
        at += 24 + length.next_multiple_of(8);
        let guards = (0..count).map(|index| Some((word(at + index * 16)?, word(at + index * 16 + 8)? & 1 == 1))).collect::<Option<_>>()?;
        at += count * 16;
        images.push(Image { base, path, guards });
    }
    Some(images)
}

/// Where a guard is, in a file among [`Places::files`].
#[derive(Clone, Copy, Debug, PartialEq)]
pub(super) enum Place {
    /// Nowhere a region is: outside the checkout, or code the cut does not hold.
    Nowhere,
    /// A guard of an image whose file could not be read: where it is is not known.
    Unread,
    /// A function's entry, by the ordinal of its region.
    Entry(usize, u32),
    /// A block of the function with the ordinal `function`, inside the loop body with the ordinal `body` where one holds it.
    Inside { file: usize, function: u32, body: Option<u32> },
}

pub(super) struct Places {
    pub(super) root: PathBuf,
    pub(super) files: Vec<File>,
    pub(super) read: HashMap<PathBuf, Option<usize>>,
    /// Each image's guards placed, and its functions' entries by symbol and line, by its path: where it was loaded
    /// moves from one process to the next, and a guard's address less that does not.
    pub(super) images: HashMap<PathBuf, Placed>,
}

/// An image's guards placed, and each entry in the checkout by the guard's index, its symbol, its file and its line.
#[derive(Default)]
pub(super) struct Placed {
    pub(super) places: Vec<Place>,
    pub(super) named: Vec<(usize, String, usize, usize)>,
}

impl Places {
    /// Every guard of the table placed, numbered as the tape numbers them less one, and each entry in the checkout
    /// by its number on the tape, its symbol, its file and its line.
    pub(super) fn guards(&mut self, images: &[Image]) -> (Vec<Place>, Vec<(u32, &str, usize, usize)>) {
        for image in images {
            if !self.images.contains_key(&image.path) {
                let placed = self.image(image);
                self.images.insert(image.path.clone(), placed);
            }
        }
        let (mut places, mut named) = (Vec::new(), Vec::new());
        for image in images {
            let placed = &self.images[&image.path];
            named.extend(placed.named.iter().map(|(index, symbol, file, line)| ((places.len() + index + 1) as u32, symbol.as_str(), *file, *line)));
            places.extend_from_slice(&placed.places);
        }
        (places, named)
    }

    pub(super) fn file(&mut self, path: &Path) -> Option<usize> {
        let (files, root) = (&mut self.files, &self.root);
        *self.read.entry(path.to_owned()).or_insert_with(|| {
            File::read(path, root).map(|file| {
                files.push(file);
                files.len() - 1
            })
        })
    }

    /// Where each of an image's guards is, by its line tables: an entry at the function it enters, any other block
    /// in the function and the innermost loop body around it.
    pub(super) fn image(&mut self, image: &Image) -> Placed {
        let mut placed = Placed { places: vec![Place::Nowhere; image.guards.len()], named: Vec::new() };
        let Some((loader, start)) = loader(&image.path) else {
            placed.places.fill(Place::Unread);
            return placed;
        };
        // Every other block first, since an entry is placed by the block after it.
        let mut entries = Vec::new();
        // The blocks rustc wrote no other function into, which are code of the function whose entry they follow.
        let mut own = vec![false; image.guards.len()];
        // Whether the debug information named a line for any guard: a build without it places none.
        let mut lined = false;
        for (index, (pc, entry)) in image.guards.iter().enumerate() {
            let Some(probe) = pc.checked_sub(image.base).map(|at| at + start) else { continue };
            let Ok(mut frames) = loader.find_frames(probe) else { continue };
            let Ok(Some(frame)) = frames.next() else { continue };
            own[index] = !matches!(frames.next(), Ok(Some(_)));
            let Some(location) = frame.location else { continue };
            let (Some(path), Some(line)) = (location.file, location.line) else { continue };
            lined = true;
            let Some(file) = self.file(Path::new(path)) else { continue };
            let line = line as usize;
            if *entry {
                let function = frame.function.as_ref().and_then(|name| name.raw_name().ok()).map(|name| demangled(&name)).unwrap_or_default();
                let symbol = loader.find_symbol(probe).map(demangled).unwrap_or_default();
                entries.push((index, file, line, function, symbol));
            } else {
                let column = location.column.unwrap_or(0) as usize;
                placed.places[index] = (column > 0).then(|| self.inside(file, line, column)).flatten().unwrap_or(Place::Nowhere);
            }
        }
        if !lined {
            placed.places.fill(Place::Unread);
            return placed;
        }
        for (index, file, line, function, symbol) in entries {
            // A function's guards follow its entry's in the table, up to the next entry.
            let next = image.guards[index + 1..].iter().zip(&placed.places[index + 1..]).take_while(|((_, entry), _)| !entry).map(|(_, place)| *place).find(|place| *place != Place::Nowhere);
            placed.places[index] = self.entered(file, line, &function, &symbol, next).map_or(Place::Nowhere, |ordinal| Place::Entry(file, ordinal));
            if !function.starts_with('{') && !function.contains("::{") {
                placed.named.push((index, symbol.clone(), file, line));
            }
        }
        let entry: Vec<bool> = image.guards.iter().map(|(_, entry)| *entry).collect();
        owned(&mut placed.places, &entry, &own);
        placed
    }

    /// The function a block at a 1-based line and byte column is code of, and the innermost loop body of that
    /// function around it.
    pub(super) fn inside(&self, file: usize, line: usize, column: usize) -> Option<Place> {
        let blocks = &self.files[file].cut()?.blocks;
        let innermost = self.files[file].charged(line, column)? as usize;
        let (function, body) = written_in(blocks, innermost as u32)?;
        Some(Place::Inside { file, function, body })
    }

    /// The function declared on `line` that an entry enters: a closure by its number and depth; else the one its `next` block, in the same function, is in;
    /// without one, the function of that name as the debug information gives it as `own`, or for a closure the one
    /// closure on the line that is not the function its `symbol` says it was written in.
    pub(super) fn entered(&self, at: usize, line: usize, own: &str, symbol: &str, next: Option<Place>) -> Option<u32> {
        let file = &self.files[at];
        let cut = file.cut()?;
        let declared = |ordinal: u32| cut.blocks.get(ordinal as usize).is_some_and(|block| block.kind == Kind::Function && file.line_of(block.start) == line);
        // A closure's debug name is its number among the closures of the function it is written in, and its symbol
        // says how many closures deep it is: the closure on the line with both is the one.
        let number = own.rsplit("::").next().and_then(|it| it.strip_prefix("{closure#")).and_then(|it| it.strip_suffix('}')).and_then(|it| it.parse().ok());
        if let Some(number) = number {
            let depth = symbol.split("::").filter(|segment| segment.starts_with('{') && segment.contains("closure")).count();
            let mut found = (0..cut.blocks.len() as u32).filter(|ordinal| declared(*ordinal) && file.numbered(*ordinal) == Some((number, depth)));
            if let (Some(ordinal), None) = (found.next(), found.next()) {
                return Some(ordinal);
            }
        }
        if let Some(Place::Inside { file: inside, function, .. }) = next {
            if inside == at && declared(function) {
                return Some(function);
            }
        }
        let own = own.rsplit("::").next()?;
        let closure = own.starts_with('{');
        let around = symbol.split("::").filter(|segment| !segment.starts_with('{')).last().unwrap_or("");
        let mut found = cut.blocks.iter().enumerate().filter(|(_, block)| block.kind == Kind::Function && file.line_of(block.start) == line).filter(|(_, block)| {
            let last = block.name.rsplit('/').next().unwrap_or(&block.name);
            if closure { last != around } else { last == own }
        });
        let (ordinal, _) = found.next()?;
        // Two closures on the line are two it could be.
        (!closure || found.next().is_none()).then_some(ordinal as u32)
    }
}

/// A symbol as Rust spells it, without the hash a legacy symbol ends in; any other name as it is.
fn demangled(name: &str) -> String {
    format!("{:#}", rustc_demangle::demangle(name))
}

/// The line tables of an executable, and the address its first loaded segment asks to be loaded at: what an
/// address minus where the image was loaded is added to.
fn loader(path: &Path) -> Option<(addr2line::Loader, u64)> {
    use object::{Object, ObjectSegment};
    let bytes = std::fs::read(path).ok()?;
    let start = object::File::parse(&*bytes).ok()?.segments().filter(|segment| segment.file_range().1 > 0).map(|segment| segment.address()).min()?;
    Some((addr2line::Loader::new(path).ok()?, start))
}

/// Each block of `places` rustc wrote no other function into, as `own` says, charged to the function whose entry it
/// follows in the table where its line and column put it in another: a function's guards follow its entry's.
pub(super) fn owned(places: &mut [Place], entry: &[bool], own: &[bool]) {
    let mut entered = None;
    for index in 0..places.len() {
        match places[index] {
            Place::Entry(file, function) => entered = Some((file, function)),
            _ if entry[index] => entered = None,
            Place::Inside { file, function, .. } if own[index] && entered.is_some_and(|its| its != (file, function)) => {
                let (file, function) = entered.unwrap();
                places[index] = Place::Inside { file, function, body: None };
            }
            _ => {}
        }
    }
}
