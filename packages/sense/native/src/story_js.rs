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

/// `new Date(milliseconds).toISOString()`.
pub(crate) fn iso_time(milliseconds: f64) -> String {
    let total = milliseconds.floor() as i64;
    let (days, of_day) = (total.div_euclid(86_400_000), total.rem_euclid(86_400_000));
    // Howard Hinnant's civil-from-days.
    let z = days + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let day = doy - (153 * mp + 2) / 5 + 1;
    let month = if mp < 10 { mp + 3 } else { mp - 9 };
    let year = yoe + era * 400 + i64::from(month <= 2);
    let year = if (0..=9999).contains(&year) { format!("{year:04}") } else { format!("{}{:06}", if year < 0 { '-' } else { '+' }, year.abs()) };
    format!(
        "{year}-{month:02}-{day:02}T{:02}:{:02}:{:02}.{:03}Z",
        of_day / 3_600_000,
        of_day / 60_000 % 60,
        of_day / 1000 % 60,
        of_day % 1000
    )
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
