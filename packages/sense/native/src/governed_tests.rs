//! Which tests a changed text governs: those that name it among the inputs they declared, and the
//! test file itself, unless the test already ran over the text as it is now.

// compass: variance-authority.reach

use std::collections::BTreeSet;

use napi::bindgen_prelude::{Uint32Array, Uint8Array};
use napi_derive::napi;
use rustc_hash::FxHashMap;

/// The columns of a recording that say what each test declared, each name and digest interned.
pub(crate) struct Declared<'a> {
    pub(crate) paths: &'a [u32],
    pub(crate) complete: &'a [u8],
    /// Where each test's rows start, and after the last test, where they end.
    pub(crate) offsets: &'a [u32],
    pub(crate) names: &'a [u32],
    /// Empty where the caller holds no text to compare with them.
    pub(crate) digests: &'a [u32],
}

/// Whether a changed file's own text says nothing beyond who declared it: the change shows lines, and the
/// record has no row for them. A test that declared it answers then, and not if it ran over the text already.
#[napi]
pub fn declared_alone(lines: u32, rows: u32) -> bool { lines > 0 && rows == 0 }

#[derive(Default)]
pub(crate) struct Governed {
    /// Each test and a name that governs it, by test and then in the order the test declared them.
    pub(crate) by: Vec<(u32, u32)>,
    /// The names any test holds.
    pub(crate) matched: BTreeSet<u32>,
    /// Those every test that holds them ran over as they are now.
    pub(crate) over: BTreeSet<u32>,
}

/// The tests that `wanted` names govern. `ran` says whether a digest is that of the text a name
/// holds now: a test recorded over it already saw the change. A test that did not finish may not
/// have reached what its own file now holds, so its own file always governs it.
pub(crate) fn governed(declared: &Declared<'_>, wanted: impl Fn(u32) -> bool, mut ran: impl FnMut(u32, u32) -> bool) -> Governed {
    let mut found = Governed::default();
    for (test, offsets) in declared.offsets.windows(2).enumerate() {
        let own = declared.paths[test];
        let mut listed = false;
        for at in offsets[0] as usize..offsets[1] as usize {
            let name = declared.names[at];
            if !wanted(name) {
                continue;
            }
            found.matched.insert(name);
            listed |= name == own;
            if (declared.complete[test] == 1 || name != own) && declared.digests.get(at).is_some_and(|&digest| ran(name, digest)) {
                found.over.insert(name);
            } else {
                found.by.push((test as u32, name));
            }
        }
        if !listed && wanted(own) {
            found.matched.insert(own);
            found.by.push((test as u32, own));
        }
    }
    for (_, name) in &found.by {
        found.over.remove(name);
    }
    found
}

/// [`governed`] for the selector in Node, every name by its id: `tests[at]` is governed by `names[at]`.
#[napi(object)]
pub struct NativeGovernedTests {
    pub tests: Uint32Array,
    pub names: Uint32Array,
    pub matched: Uint32Array,
    pub over: Uint32Array,
}

/// The tests the `wanted` names govern, `now[at]` the digest of the text `wanted[at]` holds,
/// absent where the caller does not say or the recording never interned it.
/// bound: the recording's declared inputs
#[napi(catch_unwind)]
pub fn governed_tests(
    paths: Uint32Array,
    complete: Uint8Array,
    offsets: Uint32Array,
    names: Uint32Array,
    digests: Uint32Array,
    wanted: Vec<u32>,
    now: Vec<Option<u32>>,
) -> NativeGovernedTests {
    let now: FxHashMap<_, _> = wanted.into_iter().zip(now).collect();
    let declared = Declared { paths: &paths, complete: &complete, offsets: &offsets, names: &names, digests: &digests };
    let found = governed(&declared, |name| now.contains_key(&name), |name, digest| now[&name] == Some(digest));
    let (tests, names): (Vec<_>, Vec<_>) = found.by.into_iter().unzip();
    let column = |ids: BTreeSet<u32>| ids.into_iter().collect::<Vec<_>>().into();
    NativeGovernedTests { tests: tests.into(), names: names.into(), matched: column(found.matched), over: column(found.over) }
}

#[cfg(test)]
mod tests {
    use super::declared_alone;

    #[test]
    fn a_changed_file_is_answered_by_who_declared_it_only_where_the_record_has_no_row_of_it() {
        assert!(declared_alone(1, 0));
        assert!(!declared_alone(1, 2));
        assert!(!declared_alone(0, 0));
    }
}
