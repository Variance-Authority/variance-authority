//! The part of YAML a lockfile is written in: nested maps of one-line scalars.

// compass: variance-authority.reach

use std::collections::HashMap;

pub(super) type Map<'a> = HashMap<&'a str, Node<'a>>;

#[derive(Debug, PartialEq)]
pub(super) enum Node<'a> {
    Scalar(&'a str),
    Map(Map<'a>),
}

struct Line<'a> {
    indent: usize,
    /// Empty for a list item, which no lockfile hangs an identity on.
    key: &'a str,
    value: &'a str,
    number: usize,
}

/// The document as a map, its values left quoted. `first` is the line it starts at in its file.
pub(super) fn read(text: &str, first: usize) -> Result<Map<'_>, String> {
    let lines = lines(text, first)?;
    let mut at = 0;
    let map = block(&lines, &mut at, lines.first().map_or(0, |line| line.indent))?;
    match lines.get(at) {
        Some(line) => Err(format!("line {}: indentation steps out past the document", line.number)),
        None => Ok(map),
    }
}

pub(super) fn map_at<'m, 'a>(map: &'m Map<'a>, key: &str) -> Option<&'m Map<'a>> {
    match map.get(key) {
        Some(Node::Map(map)) => Some(map),
        _ => None,
    }
}

pub(super) fn text_at<'a>(map: &Map<'a>, key: &str) -> Option<&'a str> {
    match map.get(key) {
        Some(Node::Scalar(text)) => Some(text),
        _ => None,
    }
}

pub(super) fn unquoted(value: &str) -> &str {
    ['"', '\'']
        .into_iter()
        .find_map(|quote| value.strip_prefix(quote)?.strip_suffix(quote))
        .unwrap_or(value)
}

fn lines(text: &str, first: usize) -> Result<Vec<Line<'_>>, String> {
    let mut lines = Vec::new();
    for (at, raw) in text.split('\n').enumerate() {
        let number = at + first;
        let body = raw.trim_start();
        let indent = raw.len() - body.len();
        if body.is_empty() || body.starts_with('#') {
            continue;
        }
        if body.starts_with("- ") || body == "-" {
            lines.push(Line { indent, key: "", value: "", number });
            continue;
        }
        let Some((key, value)) = split(body) else {
            return Err(format!("line {number}: `{}` is not `key: value`", opening(body)));
        };
        if let Some(sign) = value.chars().next().filter(|sign| "&*!|>%@`".contains(*sign)) {
            return Err(format!("line {number}: `{sign}` starts a construct this does not read"));
        }
        lines.push(Line { indent, key: unquoted(key), value, number });
    }
    Ok(lines)
}

/// The start of a line, as much of it as an error quotes.
pub(super) fn opening(body: &str) -> &str {
    body.char_indices().nth(60).map_or(body, |(end, _)| &body[..end])
}

fn split(body: &str) -> Option<(&str, &str)> {
    let colon = match body.chars().next()? {
        quote @ ('"' | '\'') => {
            let after = body[1..].find(quote)? + 2;
            body[after..].starts_with(':').then_some(after)?
        }
        _ => body.match_indices(':').map(|(at, _)| at).find(|at| matches!(body.as_bytes().get(at + 1), None | Some(b' ')))?,
    };
    Some((&body[..colon], body[colon + 1..].trim()))
}

fn block<'a>(lines: &[Line<'a>], at: &mut usize, indent: usize) -> Result<Map<'a>, String> {
    let mut map = Map::new();
    while let Some(line) = lines.get(*at).filter(|line| line.indent >= indent) {
        if line.indent > indent {
            return Err(format!("line {}: indentation steps in under a scalar", line.number));
        }
        *at += 1;
        if line.key.is_empty() {
            continue;
        }
        let node = match lines.get(*at) {
            _ if !line.value.is_empty() => Node::Scalar(line.value),
            Some(next) if next.indent > indent => Node::Map(block(lines, at, next.indent)?),
            _ => Node::Map(Map::new()),
        };
        map.insert(line.key, node);
    }
    Ok(map)
}
