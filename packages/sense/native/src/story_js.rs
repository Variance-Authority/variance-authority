//! Numbers, times and string widths as JS spells them, so a story drawn here reads byte for byte as one JS drew:
//! `Math.round`, `toFixed`, `toISOString`, and `length`, `padStart` and `padEnd` counted in UTF-16 code units.

// compass: variance-authority.reach.story

/// `Math.round`: halves go up.
pub(crate) fn js_round(value: f64) -> i64 {
    (value + 0.5).floor() as i64
}

/// `Number.prototype.toFixed`: the exact decimal value of the double, a tie rounded away from zero.
pub(crate) fn to_fixed(value: f64, digits: usize) -> String {
    if !value.is_finite() || value.abs() >= 1e21 {
        return crate::story_json::js_number(value);
    }
    // Rust prints a double's exact decimal expansion at any precision, so a tie is seen as one.
    let exact = format!("{:.*}", digits + 40, value.abs());
    let (whole, fraction) = exact.split_once('.').unwrap();
    let mut kept: Vec<u8> = whole.bytes().chain(fraction.bytes().take(digits)).collect();
    if fraction.as_bytes()[digits] >= b'5' {
        let mut at = kept.len();
        loop {
            if at == 0 {
                kept.insert(0, b'1');
                break;
            }
            at -= 1;
            if kept[at] == b'9' {
                kept[at] = b'0';
            } else {
                kept[at] += 1;
                break;
            }
        }
    }
    let point = kept.len() - digits;
    let mut text = String::from_utf8(kept[..point].to_vec()).unwrap();
    if digits > 0 {
        text.push('.');
        text.push_str(std::str::from_utf8(&kept[point..]).unwrap());
    }
    // `(-0.04).toFixed(1)` is `-0.0`: the sign is the value's, not the digits'.
    if value < 0.0 { format!("-{text}") } else { text }
}

/// `new Date(milliseconds).toISOString()`, the time the record holds being whole milliseconds inside jiff's range.
pub(crate) fn iso_time(milliseconds: f64) -> String {
    jiff::Timestamp::from_millisecond(milliseconds.trunc() as i64).map_or_else(|_| String::new(), |time| format!("{time:.3}"))
}

/// A string's `length` as JS counts it, in UTF-16 code units.
pub(crate) fn units(text: &str) -> usize {
    text.encode_utf16().count()
}

/// `padStart`, counted in UTF-16 code units as JS counts.
pub(crate) fn pad_start(text: &str, width: usize) -> String {
    format!("{}{text}", " ".repeat(width.saturating_sub(units(text))))
}

/// `padEnd`, counted in UTF-16 code units as JS counts.
pub(crate) fn pad_end(text: &str, width: usize) -> String {
    let length = text.encode_utf16().count();
    format!("{text}{}", " ".repeat(width.saturating_sub(length)))
}

/// A block's end line as the record column JS read gives it: the record's `no_line` is -1, so a block with a start
/// and no end reads `endLine: -1` and draws `12--1`.
pub(crate) fn end_line(end: u32) -> i64 {
    if end == crate::record_layout::LAYOUT.coverage.no_line { -1 } else { i64::from(end) }
}
