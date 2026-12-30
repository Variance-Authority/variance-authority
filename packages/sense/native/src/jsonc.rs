//! A configuration text that may hold comments and trailing commas, as
//! `jsonc.ts` reads it.

// compass: variance-authority.reach

use serde_json::Value;

/// The value `text` holds, or a refusal that opens with its line and column, counted as an editor counts them.
pub(crate) fn value_of(text: &[u8]) -> Result<Value, String> {
    serde_json::from_slice(&json_text(text)).map_err(|error| {
        let text = text.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(text);
        // The parser counts bytes, and an end of the text from the last byte it read.
        let read = match error.is_eof() {
            true => text.len(),
            false => {
                let line: usize = text.split_inclusive(|byte| *byte == b'\n').take(error.line() - 1).map(<[u8]>::len).sum();
                // A new line it stops at is column 0 of the line after.
                (line + error.column()).saturating_sub(1)
            }
        };
        let before = String::from_utf8_lossy(&text[..read.min(text.len())]);
        let line = before.matches('\n').count() + 1;
        let column = before.rsplit('\n').next().unwrap_or("").encode_utf16().count() + 1;
        let said = error.to_string();
        let said = said.rsplit_once(" at line ").map_or(said.as_str(), |(said, _)| said);
        format!("{line}:{column} is not valid JSON: {said}")
    })
}

/// `text` as JSON a parser takes: its byte order mark dropped, its comments and
/// trailing commas blanked, so that a line the parser refuses is a line of the file.
pub(crate) fn json_text(text: &[u8]) -> Vec<u8> {
    let text = text.strip_prefix(b"\xEF\xBB\xBF").unwrap_or(text);
    let (mut plain, read) = stripped(text);
    let refused = match read {
        Read::Whole => None,
        // The crate stops at a slash that opens no comment, and it is the last byte it blanked.
        Read::Stopped => (0..text.len()).rev().find(|at| plain[*at] != text[*at]),
        Read::LeftOpen => opening(text),
    };
    // Put back, the slash is refused by its position.
    if let Some(slash) = refused {
        plain[slash] = text[slash];
    }
    // It blanks the newlines of a block comment too, and a line is counted by them.
    for (at, _) in text.iter().enumerate().filter(|(_, byte)| **byte == b'\n') {
        plain[at] = b'\n';
    }
    plain
}

enum Read {
    Whole,
    Stopped,
    LeftOpen,
}

/// `text` with its comments and trailing commas blanked, and how far the crate read it.
fn stripped(text: &[u8]) -> (Vec<u8>, Read) {
    // The crate refuses a slash by the byte after it, so the last byte gets one; and it
    // takes a comment left open for a comment, which the digit shows by being blanked.
    let mut plain = [text, b"\n0"].concat();
    let read = match json_strip_comments::strip_slice(&mut plain) {
        Err(_) => Read::Stopped,
        Ok(()) if plain.ends_with(b"0") => Read::Whole,
        Ok(()) => Read::LeftOpen,
    };
    plain.truncate(text.len());
    (plain, read)
}

/// Where the block comment that `text` leaves open starts: the first mark that no `*/` follows and that opens one.
fn opening(text: &[u8]) -> Option<usize> {
    let closed = text.windows(2).rposition(|two| two == b"*/").unwrap_or(0);
    (closed.saturating_sub(1)..text.len().saturating_sub(1))
        .find(|at| text[*at..].starts_with(b"/*") && matches!(stripped(&text[..at + 2]).1, Read::LeftOpen))
}

#[cfg(test)]
mod tests {
    use super::value_of;
    use serde_json::Value;

    #[test]
    fn every_text_reads_or_is_refused_by_its_position_as_the_typescript_reader_answers() {
        let cases: Vec<Value> = serde_json::from_str(include_str!("jsonc-cases.json")).expect("the cases read");
        for case in cases {
            let read = value_of(case["text"].as_str().unwrap().as_bytes());
            match case["at"].as_str() {
                None => assert_eq!(read.expect("the text reads"), case["value"], "{}", case["name"]),
                Some(at) => {
                    let said = read.expect_err("the text is refused");
                    assert!(said.starts_with(&format!("{at} is not valid JSON: ")), "{}: {said}", case["name"]);
                }
            }
        }
    }
}
