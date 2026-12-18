//! A story file read back, as `story/format.cts` documents its bytes: the magic,
//! a `u32` length and that much JSON padded to 4, then an `i32` a visit, those
//! before the case first, then an `f64` a visit where the header says `stamped`.

// compass: variance-authority.reach.story

use serde::Deserialize;

/// A story file's first eight bytes: `MAGIC` in `story-bytes.cts`.
const MAGIC: [u8; 8] = [0x56, 0x41, 0x53, 0x54, 0x52, 0x59, 0x00, 0x01];

/// The header fields a reader of visits needs.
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

/// A story as the walk reads it: the modules its visits name with their region counts, and the visits the case made.
pub(crate) struct Story {
    pub rows: Vec<(String, u32)>,
    /// What ran in the case, in order; what ran before it is left out.
    pub visits: Vec<i32>,
    /// Whether the tape lost some of what the case ran, as `story/growth.ts` reads it, or holds another case's work run
    /// inside it: values it did not note lose no visit.
    pub partial: bool,
}

/// `bytes` read as a story, or why they are not one.
pub(crate) fn decode(bytes: &[u8]) -> Result<Story, String> {
    let damaged = || "this is not a story this build writes".to_owned();
    if bytes.len() < MAGIC.len() + 4 || bytes[..MAGIC.len()] != MAGIC {
        return Err(damaged());
    }
    let length = u32::from_le_bytes(bytes[MAGIC.len()..MAGIC.len() + 4].try_into().unwrap()) as usize;
    let text = MAGIC.len() + 4;
    let body = text + ((length + 3) & !3);
    if body > bytes.len() {
        return Err(damaged());
    }
    let header: Header = serde_json::from_slice(&bytes[text..text + length]).map_err(|_| damaged())?;
    let width = if header.stamped == Some(true) { 12 } else { 4 };
    let count = (bytes.len() - body) / width;
    if !(bytes.len() - body).is_multiple_of(width) || header.before > count {
        return Err(damaged());
    }
    let visits = bytes[body + header.before * 4..body + count * 4].as_chunks::<4>().0.iter().map(|word| i32::from_le_bytes(*word)).collect();
    Ok(Story {
        rows: header.rows,
        visits,
        partial: header.untaped > 0 || header.lost == Some(true) || header.interleaved > 0,
    })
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
}
