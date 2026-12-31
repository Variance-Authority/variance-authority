//! Which files are product source: the one rule every runner seam instruments
//! by default and every count of the source holds.

// compass: variance-authority.reach.source-index

use std::path::{Component, Path};
use std::sync::LazyLock;

use napi::bindgen_prelude::Uint8Array;
use napi_derive::napi;
use regex::Regex;

static SCRIPT: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\.[cm]?[jt]sx?$").expect("a valid pattern"));
static TEST: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\.(?:test|spec)\.[cm]?[jt]sx?$").expect("a valid pattern"));
static CONFIG: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\.config\.[cm]?[jt]s$").expect("a valid pattern"));
static DECLARATION: LazyLock<Regex> = LazyLock::new(|| Regex::new(r"\.d\.[cm]?ts$").expect("a valid pattern"));

/// Whether `path` is a `*.config.*` script, which a loader reads before any setup file or test runs.
pub(crate) fn loader_config(path: &str) -> bool {
    Path::new(path).file_name().and_then(|name| name.to_str()).is_some_and(|name| CONFIG.is_match(name))
}

/// Whether the absolute `path` is product source, the one rule every runner
/// seam instruments by default and every count of the source holds: a script,
/// no test, no `*.config.*` a loader reads before any setup shim runs, no
/// declaration, which has no code to run, and nothing under a `node_modules` or
/// a `dist`. `defaultInclude` in `sense/src/test-selection/instrumented-modules.ts`
/// asks it here.
pub(crate) fn product_source(path: &str) -> bool {
    let at = Path::new(path);
    let left_out = |part: Component| matches!(part, Component::Normal(name) if name == "node_modules" || name == "dist");
    at.is_absolute()
        && SCRIPT.is_match(path)
        && !TEST.is_match(path)
        && !loader_config(path)
        && !DECLARATION.is_match(path)
        && !at.components().any(left_out)
}

/// Whether each absolute path is product source, 1 or 0, in the order asked.
/// bound: one byte per path the caller names
#[napi]
pub fn product_sources(paths: Vec<String>) -> Uint8Array {
    Uint8Array::new(paths.iter().map(|path| u8::from(product_source(path))).collect())
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A script, no test, no config a loader reads, no declaration, nothing a build or an install wrote.
    #[test]
    fn product_source_is_a_script_no_runner_reads_as_anything_else() {
        let cases = [
            ("/repo/src/a.ts", true),
            ("/repo/src/a.tsx", true),
            ("/repo/src/a.mjs", true),
            ("/repo/src/a.cjs", true),
            ("/repo/src/a.jsx", true),
            ("/repo/src/a.mts", true),
            ("/repo/src/a.d.ts", false),
            ("/repo/src/a.d.mts", false),
            ("/repo/src/a.test.ts", false),
            ("/repo/src/a.spec.jsx", false),
            ("/repo/src/a.stories.tsx", true),
            ("/repo/vite.config.ts", false),
            ("/repo/vite.config.mts", false),
            ("/repo/src/config.ts", true),
            ("/repo/src/a.config.json", false),
            ("/repo/node_modules/x/index.js", false),
            ("/repo/pkg/dist/index.js", false),
            ("/repo/src/distance.ts", true),
            ("/repo/src/a.css", false),
            ("/repo/src/a.json", false),
            ("/repo/README.md", false),
            ("/repo/src/a.ts.map", false),
            ("/repo/a.config.tsx", true),
            ("/repo/src/a.TS", false),
            ("/repo/dist/src/a.ts", false),
            ("/repo/dist/src/a.tsx", false),
            ("/repo/dist/src/a.mjs", false),
            ("/repo/dist/src/a.cjs", false),
            ("/repo/dist/src/a.jsx", false),
            ("/repo/dist/src/a.mts", false),
            ("/repo/dist/src/a.d.ts", false),
            ("/repo/dist/src/a.d.mts", false),
            ("/repo/dist/src/a.test.ts", false),
            ("/repo/dist/src/a.spec.jsx", false),
            ("/repo/dist/src/a.stories.tsx", false),
            ("/repo/dist/vite.config.ts", false),
            ("/repo/dist/vite.config.mts", false),
            ("/repo/dist/src/config.ts", false),
            ("/repo/dist/src/a.config.json", false),
            ("/repo/dist/node_modules/x/index.js", false),
            ("/repo/dist/pkg/dist/index.js", false),
            ("/repo/dist/src/distance.ts", false),
            ("/repo/dist/src/a.css", false),
            ("/repo/dist/src/a.json", false),
            ("/repo/dist/README.md", false),
            ("/repo/dist/src/a.ts.map", false),
            ("/repo/dist/a.config.tsx", false),
            ("/repo/dist/src/a.TS", false),
        ];
        for (path, want) in cases {
            assert_eq!(product_source(path), want, "{path}");
        }
        assert!(!product_source("repo/src/a.ts"), "a path that is not absolute is no product source");
        assert_eq!(&product_sources(vec!["/repo/src/a.ts".to_owned(), "/repo/src/a.d.ts".to_owned()])[..], [1, 0]);
    }
}
