//! A story file read back, as `story/format.cts` documents its bytes: the magic,
//! a `u32` length and that much JSON padded to 4, then an `i32` a visit, those
//! before the case first, then an `f64` a visit where the header says `stamped`.

// compass: variance-authority.reach.story

use std::io::Read;
use std::path::Path;

use serde::Deserialize;

/// A story file's first eight bytes: `MAGIC` in `story-bytes.cts`.
const MAGIC: [u8; 8] = [0x56, 0x41, 0x53, 0x54, 0x52, 0x59, 0x00, 0x01];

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
    /// Whether the tape lost some of what the case ran, as `story/growth.ts` reads it, or holds another case's work run
    /// inside it: values it did not note lose no visit.
    pub partial: bool,
}

/// What every refusal says: the bytes are not a story this build writes.
pub(crate) const DAMAGED: &str = "variance-authority: this is not a story this build writes";

/// Where the visits start, and the header's text, of `bytes`, or `None` where they hold no story.
fn framed(bytes: &[u8]) -> Option<(usize, &[u8])> {
    if bytes.len() < MAGIC.len() + 4 || bytes[..MAGIC.len()] != MAGIC {
        return None;
    }
    let length = u32::from_le_bytes(bytes[MAGIC.len()..MAGIC.len() + 4].try_into().unwrap()) as usize;
    let text = MAGIC.len() + 4;
    let body = text + ((length + 3) & !3);
    (body <= bytes.len()).then(|| (body, &bytes[text..text + length]))
}

/// `bytes` read as a story, or why they are not one.
pub(crate) fn decode(bytes: &[u8]) -> Result<Story, String> {
    let damaged = || DAMAGED.to_owned();
    let (body, text) = framed(bytes).ok_or_else(damaged)?;
    let mut header: serde_json::Map<String, serde_json::Value> = serde_json::from_slice(text).map_err(|_| damaged())?;
    let fields: Header = serde_json::from_value(serde_json::Value::Object(header.clone())).map_err(|_| damaged())?;
    let width = if fields.stamped == Some(true) { 12 } else { 4 };
    let count = (bytes.len() - body) / width;
    if !(bytes.len() - body).is_multiple_of(width) || fields.before > count {
        return Err(damaged());
    }
    let mut visits: Vec<i32> = bytes[body..body + count * 4].as_chunks::<4>().0.iter().map(|word| i32::from_le_bytes(*word)).collect();
    let stamps = (width == 12).then(|| bytes[body + count * 4..].as_chunks::<8>().0[fields.before..].iter().map(|word| f64::from_le_bytes(*word)).collect());
    let before = visits.drain(..fields.before).collect();
    header.remove("before");
    header.remove("stamped");
    Ok(Story { rows: fields.rows, header, before, visits, stamps, partial: fields.untaped > 0 || fields.lost == Some(true) || fields.interleaved > 0 })
}

/// A story's file, case and project, how many visits the case made, and how it ended, from its header and its size alone:
/// listing a directory of stories must not cost the sum of them, and one hot loop writes tens of megabytes.
pub(crate) fn header_of(path: &Path) -> Result<(serde_json::Map<String, serde_json::Value>, u64), String> {
    let damaged = || format!("variance-authority: {} is not a story this build writes", path.display());
    let mut file = std::fs::File::open(path).map_err(|error| format!("{}: {error}", path.display()))?;
    let size = file.metadata().map_err(|error| format!("{}: {error}", path.display()))?.len();
    let mut lead = [0u8; MAGIC.len() + 4];
    if size < lead.len() as u64 || file.read_exact(&mut lead).is_err() || lead[..MAGIC.len()] != MAGIC {
        return Err(damaged());
    }
    let length = u32::from_le_bytes(lead[MAGIC.len()..].try_into().unwrap()) as u64;
    let body = lead.len() as u64 + ((length + 3) & !3);
    if body > size || !(size - body).is_multiple_of(4) {
        return Err(damaged());
    }
    let mut text = vec![0u8; length as usize];
    file.read_exact(&mut text).map_err(|_| damaged())?;
    let header: serde_json::Map<String, serde_json::Value> = serde_json::from_slice(&text).map_err(|_| damaged())?;
    let before = header.get("before").and_then(serde_json::Value::as_u64).ok_or_else(damaged)?;
    Ok((header, ((size - body) / 4).saturating_sub(before)))
}

#[cfg(test)]
mod tests {
    use super::*;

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
}
