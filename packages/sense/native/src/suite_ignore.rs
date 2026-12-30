//! The matcher for a suite's ignore rules. Complex patterns can be supplied as Picomatch expressions.

// compass: variance-authority.reach

use napi_derive::napi;
use regress::{Flags, Regex};

struct Rule {
    keep: bool,
    pattern: String,
    regex: Regex,
}

#[napi]
pub struct SuiteIgnore {
    rules: Vec<Rule>,
}

impl SuiteIgnore {
    pub(crate) fn compile(patterns: &[String], expressions: Option<&[Option<String>]>) -> Result<Self, String> {
        let rules = patterns.iter().enumerate().map(|(index, raw)| {
            let pattern = bare(raw);
            let native = simple_expression(pattern);
            let source = native.as_deref()
                .or_else(|| expressions?.get(index)?.as_deref())
                .ok_or_else(|| format!("the suite ignore pattern `{raw}` needs a compiled expression"))?;
            // Picomatch compiles without /u, so its expressions operate on UTF-16 code units.
            let regex = Regex::from_unicode(source.encode_utf16().map(u32::from), Flags::default())
                .map_err(|why| format!("the suite ignore pattern `{raw}` could not be read: {why}"))?;
            Ok(Rule { keep: raw.starts_with('!'), pattern: pattern.to_owned(), regex })
        }).collect::<Result<_, String>>()?;
        Ok(Self { rules })
    }

    pub(crate) fn ignores(&self, file: &str) -> bool {
        if file.is_empty() {
            return false;
        }
        let utf16 = (!file.is_ascii()).then(|| file.encode_utf16().collect::<Vec<_>>());
        let names = |keep| self.rules.iter().any(|rule| {
            rule.keep == keep && (rule.pattern == file || match &utf16 {
                Some(units) => rule.regex.find_from_ucs2(units, 0).next().is_some(),
                None => rule.regex.find(file).is_some(),
            })
        });
        names(false) && !names(true)
    }
}

#[napi]
impl SuiteIgnore {
    #[napi]
    pub fn matches(&self, file: String) -> bool {
        self.ignores(&file)
    }
}

// bound: The ignore patterns declared for one suite and at most one expression per pattern.
#[napi]
pub fn compile_suite_ignore(patterns: Vec<String>, expressions: Option<Vec<Option<String>>>) -> napi::Result<SuiteIgnore> {
    SuiteIgnore::compile(&patterns, expressions.as_deref()).map_err(napi::Error::from_reason)
}

/// Only patterns whose syntax needs Picomatch. Rust compiles the others in both entry points.
/// bound: One slot per ignore pattern declared for the suite.
#[napi]
pub fn suite_ignores_needing_expressions(patterns: Vec<String>) -> Vec<Option<String>> {
    patterns.iter().map(|pattern| needs_expression(pattern).map(str::to_owned)).collect()
}

pub(crate) fn needs_expression(pattern: &str) -> Option<&str> {
    let pattern = bare(pattern);
    simple(pattern).is_none().then_some(pattern)
}

fn bare(pattern: &str) -> &str {
    pattern.strip_prefix('!').unwrap_or(pattern)
}

fn simple(pattern: &str) -> Option<&str> {
    if pattern.len() > 65_536 {
        return None;
    }
    let pattern = pattern.trim_start_matches("./");
    let segments_are_simple = pattern.split('/').all(|segment| {
        !matches!(segment, "" | "." | "..")
            && segment.bytes().all(|byte| byte.is_ascii_alphanumeric() || b"-_.*".contains(&byte))
            && (segment == "**" || !segment.contains("**"))
    });
    segments_are_simple.then_some(pattern)
}

/// Compile literal path segments, `*` within a segment, and whole-segment `**`.
/// The general syntax goes through Picomatch and uses the same compiled matcher.
fn simple_expression(pattern: &str) -> Option<String> {
    // Picomatch's shortcuts strip one `./` and place the character check differently around the dot or slash.
    let can_use_shortcuts = !pattern.starts_with("././");
    let pattern = simple(pattern)?;
    let extension_shortcut = can_use_shortcuts && shortcut(pattern.strip_prefix("**/").unwrap_or(pattern), "*.*");
    let pair_shortcut = can_use_shortcuts && shortcut(pattern, "*/*");
    let mut expression = String::from("^");
    let mut slash = false;
    let mut trailing_star = false;
    let mut segments = pattern.split('/').peekable();
    const GLOBSTAR: &str = r"(?:(?!(?:^|/)\.{1,2}(?:/|$)).)*";
    while let Some(segment) = segments.next() {
        if segment == "**" {
            while segments.next_if_eq(&"**").is_some() {}
            if segments.peek().is_some() {
                if slash {
                    expression.push('/');
                }
                expression.push_str(&format!("(?:{GLOBSTAR}/)?"));
            } else if slash && !trailing_star {
                expression.push_str(&format!("(?:/{GLOBSTAR})?"));
            } else if slash {
                expression.push_str(&format!("/{GLOBSTAR}"));
            } else {
                expression.push_str(GLOBSTAR);
            }
            slash = false;
            continue;
        }
        if slash {
            expression.push('/');
        }
        trailing_star = segment.ends_with('*');
        let segment = if extension_shortcut {
            expression.push_str(r"(?!\.{1,2}(?:/|$))[^/]*\.(?=.)");
            &segment[2..]
        } else if let Some(after_dot) = segment.strip_prefix(".*") {
            expression.push_str(r"\.(?!\.?(?:/|$))(?=.)[^/]*");
            after_dot
        } else {
            if segment.starts_with('*') {
                expression.push_str(r"(?!\.{1,2}(?:/|$))");
                if !pair_shortcut || slash {
                    expression.push_str("(?=.)");
                }
            }
            segment
        };
        for character in segment.chars() {
            match character {
                '*' => expression.push_str("[^/]*"),
                '.' => expression.push_str(r"\."),
                literal => expression.push(literal),
            }
        }
        slash = true;
    }
    expression.push('$');
    Some(expression)
}

fn shortcut(pattern: &str, base: &str) -> bool {
    pattern.strip_prefix(base).is_some_and(|suffix| {
        suffix.is_empty() || suffix.strip_prefix('.').is_some_and(|extensions| {
            extensions.split('.').all(|extension| {
                !extension.is_empty()
                    && extension.bytes().all(|byte| byte.is_ascii_alphanumeric() || byte == b'_')
            })
        })
    })
}
