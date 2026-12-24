//! `instrument`: the instrumenter crate's cut, as columns for JavaScript.
//!
//! The tree never leaves the arena: what crosses is the instrumented text and one
//! column per block field, which `src/instrument/spliced.ts` turns back into
//! blocks. There is no JavaScript walk to fall back to, so a platform without this
//! addon does not record. The cut and the header are
//! [`variance_sense_instrument`]'s, which a Rust pipeline calls directly.

use napi::bindgen_prelude::{Buffer, Uint32Array};
use napi_derive::napi;
use variance_sense_instrument::native::{cut, header, header_for_blocks, place, Cut};

/// One module's instrumentation, as columns: one entry per block, in ordinal order.
#[napi(object)]
pub struct Instrumented {
    pub code: String,
    /// Where the header goes in `code`, or starts when it is already there, in
    /// UTF-16 code units.
    pub header_at: u32,
    pub source_digest: String,
    /// `BlockKind`, by its position in `KINDS`.
    pub kinds: Buffer,
    /// The owning block's ordinal; `0xffffffff` on the module root, which has none.
    pub owners: Uint32Array,
    pub starts: Uint32Array,
    pub ends: Uint32Array,
    /// A branch's `if` condition, in UTF-16 code units; `0xffffffff` on a block that is no branch.
    pub guard_starts: Uint32Array,
    pub guard_ends: Uint32Array,
    /// `1` where the condition's `true` takes the branch, `0` where its `false` does or it is no branch.
    pub guard_takes: Buffer,
    pub names: Vec<String>,
    pub paths: Vec<String>,
    pub digests: Vec<String>,
    /// Whether `code` imports or exports: a script takes the collector by `require`.
    pub module: bool,
}

/// `instrument()` from `src/instrument/index.ts`, or `null` where it must answer.
///
/// With a `module`, the header that reports under it is in `code`; without one
/// the text has only the probes, which is what the walk's golden answers hold.
#[napi(js_name = "instrument", catch_unwind)]
pub fn instrument_module(source: String, file: String, entries: bool, module: Option<String>) -> Option<Instrumented> {
    let mut out = cut_of(&source, &file, entries)?;
    if let Some(module) = module.filter(|_| !counted_by_its_runtime(&file)) {
        out.code.insert_str(out.header_byte, &header_for_blocks(&module, &out.blocks));
    }
    Some(columns(out))
}

/// Whether a file's own runtime counts what ran, so its cut is the same under
/// either mode and carries no probe and no header: rustc counts a Rust file's
/// regions, and CPython a Python file's lines (`sys.monitoring`).
fn counted_by_its_runtime(file: &str) -> bool {
    cfg!(feature = "grammars") && (file.ends_with(".rs") || file.ends_with(".py"))
}

/// The regions of `source` by the walk of the language `file` names, with a probe
/// for each under `entries`; `None` for a source that does not parse.
pub(crate) fn cut_of(source: &str, file: &str, entries: bool) -> Option<Cut> {
    #[cfg(feature = "grammars")]
    if counted_by_its_runtime(file) {
        return if file.ends_with(".rs") { crate::rust_cut::cut(source) } else { crate::python_cut::cut(source) };
    }
    cut(source, file, entries)
}

/// `instrumentTransformed()` from `src/instrument/index.ts`: the regions of
/// `authored`, their probes placed in `transformed` through `mappings`, the
/// composed map from it to its sources, of which `authored` is number `source`.
#[napi(object)]
pub struct Placed {
    pub instrumented: Instrumented,
    /// The map from `instrumented.code` back to `transformed`.
    pub mappings: String,
    /// With `carry`, the composed map moved onto `instrumented.code`, its
    /// sources and names as they were; `null` without it.
    pub carried: Option<String>,
}

/// `null` when either text does not parse.
#[napi(js_name = "place", catch_unwind)]
#[allow(clippy::too_many_arguments)]
pub fn place_module(
    authored: String,
    transformed: String,
    file: String,
    mappings: String,
    source: u32,
    entries: bool,
    module: String,
    carry: bool,
) -> Option<Placed> {
    let placed = place(&authored, &transformed, &file, &mappings, source, &module, entries, carry)?;
    Some(Placed {
        instrumented: columns(placed.cut),
        mappings: placed.mappings,
        carried: placed.carried,
    })
}

fn columns(out: Cut) -> Instrumented {
    let count = out.blocks.len();
    let (mut kinds, mut owners, mut starts, mut ends) =
        (Vec::with_capacity(count), Vec::with_capacity(count), Vec::with_capacity(count), Vec::with_capacity(count));
    let (mut names, mut paths) = (Vec::with_capacity(count), Vec::with_capacity(count));
    let (mut guard_starts, mut guard_ends, mut guard_takes) =
        (Vec::with_capacity(count), Vec::with_capacity(count), Vec::with_capacity(count));
    for block in out.blocks {
        kinds.push(block.kind as u8);
        owners.push(block.owner.unwrap_or(u32::MAX));
        starts.push(block.start);
        ends.push(block.end);
        guard_starts.push(block.guard.map_or(u32::MAX, |guard| guard.start));
        guard_ends.push(block.guard.map_or(u32::MAX, |guard| guard.end));
        guard_takes.push(u8::from(block.guard.is_some_and(|guard| guard.taken)));
        names.push(block.name);
        paths.push(block.path);
    }
    Instrumented {
        code: out.code,
        header_at: out.header_at,
        source_digest: out.source_digest,
        kinds: kinds.into(),
        owners: Uint32Array::new(owners),
        starts: Uint32Array::new(starts),
        ends: Uint32Array::new(ends),
        guard_starts: Uint32Array::new(guard_starts),
        guard_ends: Uint32Array::new(guard_ends),
        guard_takes: guard_takes.into(),
        names,
        paths,
        digests: out.digests,
        module: out.module,
    }
}

/// The header one module carries, for a caller that writes a module by hand.
#[napi(js_name = "probeHeader")]
pub fn probe_header(module: String, count: u32) -> String {
    header(&module, count as usize)
}

/// What this build writes under a mode: `recipe()` of the instrumenter crate.
#[napi(js_name = "probeRecipe")]
pub fn probe_recipe(entries: bool) -> String {
    use variance_sense_instrument::{recipe, Mode};
    recipe(if entries { Mode::Entries } else { Mode::Presence })
}

/// The options `oxc-parser` reads a file with to parse it as the walk does.
#[napi(object)]
pub struct ParseDialect {
    /// `js`, `jsx`, `ts`, `tsx` or `dts`.
    pub lang: String,
    /// `script`, `module`, `unambiguous` or `commonjs`.
    pub source_type: String,
}

/// The dialect the walk reads `file` in (`dialect`), spelled as `oxc-parser`'s
/// options, so a parse in JavaScript finds the regions the walk names; `None`
/// for an extension the walk does not read.
#[napi(js_name = "parseDialect")]
pub fn parse_dialect(file: String) -> Option<ParseDialect> {
    let read = variance_sense_instrument::native::dialect(&file)?;
    let lang = match (read.is_typescript_definition(), read.is_typescript(), read.is_jsx()) {
        (true, _, _) => "dts",
        (false, true, true) => "tsx",
        (false, true, false) => "ts",
        (false, false, true) => "jsx",
        (false, false, false) => "js",
    };
    let source_type = if read.is_commonjs() {
        "commonjs"
    } else if read.is_module() {
        "module"
    } else if read.is_script() {
        "script"
    } else {
        "unambiguous"
    };
    Some(ParseDialect { lang: lang.into(), source_type: source_type.into() })
}

/// A cut test file, the `mappings` of the map back to the text it was handed,
/// and the `[line, column, length]` shifts they were made from.
#[napi(object)]
pub struct Cadence {
    pub code: String,
    pub mappings: String,
    pub shifts: Vec<u32>,
}

/// A test file with a cut before each statement of its test and hook bodies,
/// or `null` when it does not parse or holds none: `cadence.rs`.
#[napi]
pub fn cadence(source: String, file: String, awaited: Option<bool>) -> Option<Cadence> {
    variance_sense_instrument::cadence(&source, &file, awaited.unwrap_or(false))
        .map(|cut| Cadence { code: cut.code, mappings: cut.mappings, shifts: cut.shifts })
}
