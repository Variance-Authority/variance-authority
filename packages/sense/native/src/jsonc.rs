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
    // The crate refuses a slash that opens no comment by the byte after it, so the last byte gets one too.
    let mut plain = [text, b"\n"].concat();
    // It stops there, and the slash is the last byte it blanked: put back, the parser refuses it by its position.
    if json_strip_comments::strip_slice(&mut plain).is_err() {
        if let Some(slash) = (0..text.len()).rev().find(|at| plain[*at] != text[*at]) {
            plain[slash] = text[slash];
        }
    }
    plain.pop();
    // It blanks the newlines of a block comment too, and a line is counted by them.
    for (at, _) in text.iter().enumerate().filter(|(_, byte)| **byte == b'\n') {
        plain[at] = b'\n';
    }
    plain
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
