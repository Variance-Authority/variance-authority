//! What a line said means when readings are compared: the browser's own reports are not compared at all, and a handed
//! object's ref and a component's instance and render lose the numbers one run gave them.

// compass: variance-authority.reach.story

use std::sync::LazyLock;

/// A ref held by a name, or one level below one: `app`, `app.routes`, `args[0]`, a guard site's with its line and
/// column, `again@8:10`. A ref a story gives an object is the order its run first met it, so one more object early in a
/// run renumbers every ref after it; across runs a ref says only that it is an object.
static REF: LazyLock<regress::Regex> = LazyLock::new(|| {
    regress::Regex::with_flags(
        r"(?<=^(?:handed|holds|returned) (?:.*, )?[\p{ID_Continue}$]+(?:\.[\p{ID_Continue}$]+|\[\d+\])?(?:@\d+:\d+)?=)ref\d+(?!\d)",
        "u",
    )
    .expect("the ref pattern compiles")
});

/// Whether a note is one the browser reported of its frames, whose text and place are its timing: `fromFrames` in
/// `instrument/story-frames.cts`.
pub(crate) fn from_frames(note: &str) -> bool {
    matches!(note, "first paint" | "largest paint")
        || ["largest paint: ", "layout moved ", "held a frame (", "unseen here: "].iter().any(|lead| note.starts_with(lead))
}

/// The note as a call of no known instance says it: `handed #3.2 loading=false` is `handed loading=false`.
pub(crate) fn unrendered(note: &str) -> std::borrow::Cow<'_, str> {
    let digits = |text: &str| text.bytes().take_while(u8::is_ascii_digit).count();
    let Some(rest) = note.strip_prefix("handed #") else { return note.into() };
    let instance = digits(rest);
    let Some(rest) = rest[instance..].strip_prefix('.').filter(|_| instance > 0) else { return note.into() };
    let render = digits(rest);
    match rest[render..].strip_prefix(' ').filter(|_| render > 0) {
        Some(rest) => format!("handed {rest}").into(),
        None => note.into(),
    }
}

/// What a line said means in another run: a handed object's ref without its number, and no instance or render.
pub(crate) fn across_runs(said: &str) -> String {
    let said = unrendered(said);
    if !said.contains("ref") {
        return said.into_owned();
    }
    REF.replace_all(&said, "ref")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_ref_loses_its_number_where_a_name_holds_it_and_nowhere_else() {
        assert_eq!(across_runs("handed cart=ref2 Object, tax=0"), "handed cart=ref Object, tax=0");
        assert_eq!(across_runs("handed app=ref12 Hono, app.routes=ref1700 Array(2)"), "handed app=ref Hono, app.routes=ref Array(2)");
        assert_eq!(across_runs("handed args=ref8 Array(1), args[0]=ref9 Object"), "handed args=ref Array(1), args[0]=ref Object");
        assert_eq!(across_runs("holds é=ref1 Object"), "holds é=ref Object");
        assert_eq!(across_runs("returned again@8:10=ref5 Object"), "returned again@8:10=ref Object");
        assert_eq!(across_runs("handed cart=ref12…"), "handed cart=ref…");
        assert_eq!(across_runs("handed #7.3 cart=ref3 Object"), "handed cart=ref Object");
        assert_eq!(across_runs("console.log cart=ref3"), "console.log cart=ref3");
        assert_eq!(across_runs("handed #x cart=ref3"), "handed #x cart=ref3");
    }

    #[test]
    fn the_browsers_reports_of_its_frames_are_told_by_how_they_open() {
        for note in ["first paint", "largest paint", "largest paint: img.hero", "layout moved 0.12", "held a frame (61 ms)", "unseen here: x"] {
            assert!(from_frames(note), "{note}");
        }
        for note in ["first paint later", "largest paintx", "console.log first paint"] {
            assert!(!from_frames(note), "{note}");
        }
    }
}
