//! A story file read back, as `story/format.cts` documents its bytes: the magic,
//! a `u32` length and that much JSON padded to 4, then an `i32` a visit, those
//! before the case first, then an `f64` a visit where the header says `stamped`,
//! then two `i32` a return, as many pairs as `returns` says: how many visits
//! came before it, and the region of the function that returned.
//! A test's story says `ticks` instead: the clock every few hundred visits, read
//! back as [`Story::ticks`].

// compass: variance-authority.reach.story

use std::io::Read;
use std::path::Path;

use serde::Deserialize;

/// Version 1 has only visits and optional stamps. Version 2 has a return trailer.
const MAGIC: [u8; 8] = *b"VASTRY\0\x01";
const MAGIC_WITH_RETURNS: [u8; 8] = *b"VASTRY\0\x02";

fn has_return_trailer(lead: &[u8]) -> Option<bool> {
    let magic = lead.get(..MAGIC.len())?;
    if magic == MAGIC {
        Some(false)
    } else if magic == MAGIC_WITH_RETURNS {
        Some(true)
    } else {
        None
    }
}

fn bytes_before_returns(body: u64, returns: u64, with_returns: bool) -> Option<u64> {
    if (returns > 0) != with_returns {
        return None;
    }
    body.checked_sub(returns.checked_mul(8)?)
}

/// The header fields a reader of visits needs; the rest are carried as written.
#[derive(Deserialize)]
struct Header {
    rows: Vec<(String, u32)>,
    before: usize,
    #[serde(default)]
    untaped: u64,
    lost: Option<bool>,
    #[serde(default)]
    interleaved: u64,
    stamped: Option<bool>,
    #[serde(default)]
    ticks: Vec<f64>,
    #[serde(default)]
    returns: u64,
}

/// A story as it was written: its header, what ran before the case, the visits the case made, and when each was made.
pub(crate) struct Story {
    /// `[module, region count]` for every module a visit names, in first-visit order.
    pub rows: Vec<(String, u32)>,
    /// The header as written, with `before` and `stamped` taken out: they say how the visits are laid out.
    pub header: serde_json::Map<String, serde_json::Value>,
    /// What ran outside any case just before this one began.
    pub before: Vec<i32>,
    /// What ran in the case, in order.
    pub visits: Vec<i32>,
    /// When each of `visits` was made, where a live head stamped them.
    pub stamps: Option<Vec<f64>>,
    /// Each return of a function in the case: how many of `visits` came before it, and the function's region.
    pub returns: Vec<(usize, u32)>,
    /// Where a test's tap read the clock, by the visit of the case it read it before, and when: in the order taped.
    pub ticks: Vec<(usize, f64)>,
    /// Whether the tape is not the case's whole work: it lost visits (the recording filled up, or a page was lost), or
    /// holds another case's work run inside it. Every reader of the tape asks this. It is not a route's `partial`
    /// (`story_handed.rs`), which asks whether the story lost anything it records: values it did not note lose no visit.
    pub partial: bool,
}

/// What every refusal says: the bytes are not a story this build writes.
pub(crate) const DAMAGED: &str = "variance-authority: this is not a story this build writes";

/// Where the visits start, the header's text, and whether the file has a return trailer.
fn framed(bytes: &[u8]) -> Option<(usize, &[u8], bool)> {
    if bytes.len() < MAGIC.len() + 4 {
        return None;
    }
    let with_returns = has_return_trailer(bytes)?;
    let length = u32::from_le_bytes(bytes[MAGIC.len()..MAGIC.len() + 4].try_into().unwrap()) as usize;
    let text = MAGIC.len() + 4;
    let body = text + ((length + 3) & !3);
    (body <= bytes.len()).then(|| (body, &bytes[text..text + length], with_returns))
}

/// `bytes` read as a story, or why they are not one.
pub(crate) fn decode(bytes: &[u8]) -> Result<Story, String> {
    let damaged = || DAMAGED.to_owned();
    let (body, text, with_returns) = framed(bytes).ok_or_else(damaged)?;
    let mut header = parsed(text).ok_or_else(damaged)?;
    let fields: Header = serde_json::from_value(serde_json::Value::Object(header.clone())).map_err(|_| damaged())?;
    let width = if fields.stamped == Some(true) { 12 } else { 4 };
    let visited = bytes_before_returns((bytes.len() - body) as u64, fields.returns, with_returns).ok_or_else(damaged)? as usize;
    let count = visited / width;
    if !visited.is_multiple_of(width) || fields.before > count {
        return Err(damaged());
    }
    let mut visits: Vec<i32> = bytes[body..body + count * 4].as_chunks::<4>().0.iter().map(|word| i32::from_le_bytes(*word)).collect();
    let stamps = (width == 12).then(|| bytes[body + count * 4..body + visited].as_chunks::<8>().0[fields.before..].iter().map(|word| f64::from_le_bytes(*word)).collect());
    let before = visits.drain(..fields.before).collect();
    let returns = bytes[body + visited..]
        .as_chunks::<8>()
        .0
        .iter()
        .map(|pair| (u32::from_le_bytes(pair[..4].try_into().unwrap()) as usize, u32::from_le_bytes(pair[4..].try_into().unwrap())))
        .filter(|(at, _)| *at > fields.before)
        .map(|(at, region)| (at - fields.before, region))
        .collect();
    header.remove("before");
    header.remove("stamped");
    header.remove("ticks");
    header.remove("returns");
    let ticks = fields.ticks.as_chunks::<2>().0.iter().filter(|[at, _]| *at >= fields.before as f64).map(|[at, time]| (*at as usize - fields.before, *time)).collect();
    Ok(Story { rows: fields.rows, header, before, visits, stamps, returns, ticks, partial: fields.untaped > 0 || fields.lost == Some(true) || fields.interleaved > 0 })
}

/// A story's file, case and project, how many visits the case made, and how it ended, from its header and its size alone:
/// listing a directory of stories must not cost the sum of them, and one hot loop writes tens of megabytes.
pub(crate) fn header_of(path: &Path) -> Result<(serde_json::Map<String, serde_json::Value>, u64), String> {
    let damaged = || format!("variance-authority: {} is not a story this build writes", path.display());
    let mut file = std::fs::File::open(path).map_err(|error| format!("{}: {error}", path.display()))?;
    let size = file.metadata().map_err(|error| format!("{}: {error}", path.display()))?.len();
    let mut lead = [0u8; MAGIC.len() + 4];
    if size < lead.len() as u64 || file.read_exact(&mut lead).is_err() {
        return Err(damaged());
    }
    let with_returns = has_return_trailer(&lead).ok_or_else(damaged)?;
    let length = u32::from_le_bytes(lead[MAGIC.len()..].try_into().unwrap()) as u64;
    let body = lead.len() as u64 + ((length + 3) & !3);
    if body > size || !(size - body).is_multiple_of(4) {
        return Err(damaged());
    }
    let mut text = vec![0u8; length as usize];
    file.read_exact(&mut text).map_err(|_| damaged())?;
    let mut header = parsed(&text).ok_or_else(damaged)?;
    let before = header.get("before").and_then(serde_json::Value::as_u64).ok_or_else(damaged)?;
    let returns = match header.remove("returns") {
        Some(returns) => returns.as_u64().ok_or_else(damaged)?,
        None => 0,
    };
    let visits = bytes_before_returns(size - body, returns, with_returns).ok_or_else(damaged)? / 4;
    // A listing never reads the clock, and a long tape's ticks are many.
    header.remove("ticks");
    Ok((header, visits.saturating_sub(before)))
}

/// A detector's recorded observations, or the route older stories and other
/// producers carry in their place.
pub(crate) enum Observations<T> {
    Recorded { rows: Vec<(String, u32)>, points: T },
    Tape(Story),
}

pub(crate) fn observations<T: serde::de::DeserializeOwned>(
    path: &Path,
    field: &str,
) -> Option<(serde_json::Map<String, serde_json::Value>, Observations<T>)> {
    let (mut header, _) = header_of(path).ok()?;
    let observations = if let Some(points) = header.remove(field) {
        let rows = serde_json::from_value(header.get("rows")?.clone()).ok()?;
        Observations::Recorded { rows, points: serde_json::from_value(points).ok()? }
    } else {
        Observations::Tape(decode(&std::fs::read(path).ok()?).ok()?)
    };
    Some((header, observations))
}

/// A header's JSON as `JSON.parse` reads it. `JSON.stringify` writes half a surrogate pair, as a string a test generated
/// can hold, as its escape, which JSON allows and Rust's strings cannot hold: it reads as U+FFFD.
fn parsed(text: &[u8]) -> Option<serde_json::Map<String, serde_json::Value>> {
    let half = |at: usize| {
        let code = text.get(at..at + 6).filter(|escape| escape.starts_with(b"\\u")).and_then(|escape| std::str::from_utf8(&escape[2..]).ok()).and_then(|hex| u16::from_str_radix(hex, 16).ok())?;
        Some(code).filter(|code| (0xD800..0xE000).contains(code))
    };
    let mut repaired: Option<Vec<u8>> = None;
    let mut at = 0;
    while at < text.len() {
        if text[at] != b'\\' {
            at += 1;
            continue;
        }
        let Some(code) = half(at) else {
            // An escape other than half a pair, its second byte passed over with it, so `\\` never starts one.
            at += 2;
            continue;
        };
        if (0xD800..0xDC00).contains(&code) && half(at + 6).is_some_and(|low| low >= 0xDC00) {
            at += 12;
            continue;
        }
        repaired.get_or_insert_with(|| text.to_vec())[at..at + 6].copy_from_slice(b"\\uFFFD");
        at += 6;
    }
    serde_json::from_slice(repaired.as_deref().unwrap_or(text)).ok()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn counts_a_story_lost_some_where_its_header_says_it_lost_steps_notes_or_a_page() {
        let header = |text: &str| serde_json::from_str::<serde_json::Map<String, serde_json::Value>>(text).unwrap();
        assert!(!super::header_lost_some(&header(r#"{"untaped":0,"unnoted":0}"#)));
        assert!(!super::header_lost_some(&header(r#"{"lost":false}"#)));
        assert!(super::header_lost_some(&header(r#"{"untaped":4}"#)));
        assert!(super::header_lost_some(&header(r#"{"unnoted":1}"#)));
        assert!(super::header_lost_some(&header(r#"{"lost":true}"#)));
    }

    #[test]
    fn a_story_reads_back_its_case_and_its_visits_after_those_before_it() {
        let header = br#"{"file":"a.test.ts","name":"adds","rows":[["src/a.ts@ab",3]],"before":1,"untaped":0}"#;
        let mut bytes = MAGIC.to_vec();
        bytes.extend((header.len() as u32).to_le_bytes());
        bytes.extend(header);
        bytes.resize(bytes.len().next_multiple_of(4), b' ');
        for visit in [2i32, 0, 1 | i32::MIN] {
            bytes.extend(visit.to_le_bytes());
        }
        let story = decode(&bytes).unwrap();
        assert_eq!((story.rows.len(), story.partial), (1, false));
        assert_eq!(story.visits, vec![0, 1 | i32::MIN]);
        assert!(decode(&bytes[..10]).is_err());
    }

    #[test]
    fn a_story_another_case_ran_inside_is_partial() {
        let header = br#"{"file":"a.test.ts","name":"adds","rows":[["src/a.ts@ab",3]],"before":0,"untaped":0,"interleaved":1}"#;
        let mut bytes = MAGIC.to_vec();
        bytes.extend((header.len() as u32).to_le_bytes());
        bytes.extend(header);
        bytes.resize(bytes.len().next_multiple_of(4), b' ');
        bytes.extend(0i32.to_le_bytes());
        assert!(decode(&bytes).unwrap().partial);
    }

    #[test]
    fn a_stamped_story_keeps_the_stamps_of_its_case_and_is_refused_part_way_through_a_visit() {
        let header = br#"{"file":"a.test.ts","name":"adds","rows":[["src/a.ts@ab",3]],"before":1,"untaped":0,"stamped":true}"#;
        let mut bytes = MAGIC.to_vec();
        bytes.extend((header.len() as u32).to_le_bytes());
        bytes.extend(header);
        bytes.resize(bytes.len().next_multiple_of(4), b' ');
        for visit in [2i32, 0] {
            bytes.extend(visit.to_le_bytes());
        }
        for stamp in [3f64, 5.5] {
            bytes.extend(stamp.to_le_bytes());
        }
        let story = decode(&bytes).unwrap();
        assert_eq!((story.before, story.visits, story.stamps), (vec![2], vec![0], Some(vec![5.5])));
        assert!(!story.header.contains_key("before") && !story.header.contains_key("stamped"));
        assert_eq!(decode(&bytes[..bytes.len() - 4]).err().as_deref(), Some(DAMAGED));
    }

    #[test]
    fn a_story_reads_back_the_returns_of_its_case_and_counts_no_visit_for_them() {
        let header = br#"{"file":"a.test.ts","name":"adds","rows":[["src/a.ts@ab",3]],"before":1,"untaped":0,"returns":2}"#;
        let mut bytes = MAGIC_WITH_RETURNS.to_vec();
        bytes.extend((header.len() as u32).to_le_bytes());
        bytes.extend(header);
        bytes.resize(bytes.len().next_multiple_of(4), b' ');
        for word in [2i32, 0, 1, 1, 2, 3, 1] {
            bytes.extend(word.to_le_bytes());
        }
        let story = decode(&bytes).unwrap();
        assert_eq!((story.before, story.visits, story.returns), (vec![2], vec![0, 1], vec![(2, 1)]));
        assert!(!story.header.contains_key("returns"));
        let path = std::env::temp_dir().join(format!("returns-{}.story", std::process::id()));
        std::fs::write(&path, &bytes).unwrap();
        assert_eq!(header_of(&path).unwrap().1, 2);
        bytes[..MAGIC.len()].copy_from_slice(&MAGIC);
        assert_eq!(decode(&bytes).err().as_deref(), Some(DAMAGED));
        std::fs::write(&path, &bytes).unwrap();
        let read = header_of(&path);
        std::fs::remove_file(&path).unwrap();
        assert!(read.is_err(), "a version 1 reader must see only a visit tape");
    }

    #[test]
    fn a_note_holding_half_a_surrogate_pair_reads_as_a_replacement_character() {
        // `JSON.stringify` writes a string fast-check generated, half a pair and all, as `\ud884`; JavaScript reads it
        // back, and the story is still a story.
        let header = br#"{"file":"a.test.ts","name":"adds","rows":[],"before":0,"untaped":0,"notes":[[0,"\ud884x\ud83d\ude00\\ud884\udc00"]]}"#;
        let mut bytes = MAGIC.to_vec();
        bytes.extend((header.len() as u32).to_le_bytes());
        bytes.extend(header);
        bytes.resize(bytes.len().next_multiple_of(4), b' ');
        let story = decode(&bytes).unwrap();
        assert_eq!(story.header["notes"][0][1], "\u{FFFD}x\u{1F600}\\ud884\u{FFFD}");
        let path = std::env::temp_dir().join(format!("half-a-pair-{}.story", std::process::id()));
        std::fs::write(&path, &bytes).unwrap();
        let read = header_of(&path);
        std::fs::remove_file(&path).unwrap();
        assert_eq!(read.unwrap().0["notes"][0][1], "\u{FFFD}x\u{1F600}\\ud884\u{FFFD}");
    }
}

/// Whether a story lost some of what ran: steps it never taped, notes it never kept, or a page it lost. A reading
/// that did is partial, so a comparison counts it as incomplete and a growth answer as unsure.
pub(crate) fn lost_some(untaped: f64, unnoted: f64, lost: Option<bool>) -> bool {
    untaped > 0.0 || unnoted > 0.0 || lost == Some(true)
}

/// [`lost_some`] of a story's header as [`header_of`] reads it.
pub(crate) fn header_lost_some(header: &serde_json::Map<String, serde_json::Value>) -> bool {
    let count = |key: &str| header.get(key).and_then(serde_json::Value::as_f64).unwrap_or(0.0);
    lost_some(count("untaped"), count("unnoted"), header.get("lost").and_then(serde_json::Value::as_bool))
}
