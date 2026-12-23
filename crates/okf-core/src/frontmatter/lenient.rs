//! Reads what it can from a block that is not valid YAML.
//!
//! One unquoted colon in a title makes the whole block unreadable to a YAML
//! parser. This line reader keeps the page on screen with the keys that are
//! plain enough to recognize, while validation names the mistake. It never
//! decides what a valid block means.

use super::yaml::MAX_DEPTH;
use serde_json::{Map, Value};

pub(super) fn read(src: &str) -> Map<String, Value> {
    let lines: Vec<&str> = src
        .split('\n')
        .map(|line| line.trim_end_matches('\r'))
        .collect();
    let mut next = 0;
    parse_map(&lines, &mut next, 0, 0)
}

/// Leading whitespace. A tab counts as one column, which is enough to tell a
/// child from its parent.
fn indent_of(line: &str) -> usize {
    line.len() - line.trim_start().len()
}

fn is_skippable(line: &str) -> bool {
    let line = line.trim();
    line.is_empty() || line.starts_with('#')
}

fn is_list_item(line: &str) -> bool {
    let line = line.trim_start();
    line.starts_with("- ") || line == "-"
}

/// Read the keys that sit at exactly `indent`, and leave `next` on the first line
/// that belongs to an outer block.
fn parse_map(lines: &[&str], next: &mut usize, indent: usize, depth: usize) -> Map<String, Value> {
    let mut map = Map::new();
    while let Some(line) = lines.get(*next) {
        if is_skippable(line) {
            *next += 1;
            continue;
        }
        let line_indent = indent_of(line);
        if line_indent < indent {
            break;
        }
        let line = line.trim_start();
        *next += 1;
        // An over-indented line or a list item without a key above it says
        // nothing. Skipping it keeps every later key.
        if line_indent > indent || is_list_item(line) {
            continue;
        }
        let Some((key, rest)) = line.split_once(':') else {
            continue;
        };
        let key = unquote(key.trim());
        if key.is_empty() {
            continue;
        }
        let rest = rest.trim();
        let value = if rest.is_empty() {
            parse_nested(lines, next, indent, depth + 1)
        } else {
            inline_value(rest, depth + 1)
        };
        map.insert(key, value);
    }
    map
}

/// The block under a key that has no value on its own line. A list may sit at
/// the same indent as its key.
fn parse_nested(lines: &[&str], next: &mut usize, parent: usize, depth: usize) -> Value {
    let blank = Value::String(String::new());
    let Some(offset) = lines[*next..].iter().position(|line| !is_skippable(line)) else {
        return blank;
    };
    let first = lines[*next + offset];
    let indent = indent_of(first);
    let list = is_list_item(first);
    if depth >= MAX_DEPTH || indent < parent || (indent == parent && !list) {
        return blank;
    }
    *next += offset;
    if list {
        Value::Array(parse_list(lines, next, indent, depth))
    } else {
        Value::Object(parse_map(lines, next, indent, depth))
    }
}

fn parse_list(lines: &[&str], next: &mut usize, indent: usize, depth: usize) -> Vec<Value> {
    let mut items = Vec::new();
    while let Some(line) = lines.get(*next) {
        if is_skippable(line) {
            *next += 1;
            continue;
        }
        if indent_of(line) != indent || !is_list_item(line) {
            break;
        }
        let item = line.trim_start().trim_start_matches('-').trim();
        *next += 1;
        items.push(parse_item(lines, next, indent, item, depth));
    }
    items
}

/// One list entry: a scalar, or a mapping whose first pair shares the dash line.
fn parse_item(lines: &[&str], next: &mut usize, indent: usize, item: &str, depth: usize) -> Value {
    if item.starts_with(['{', '[', '"', '\'']) {
        return inline_value(item, depth + 1);
    }
    // A line of prose with a colon and an address such as `https://example.com`
    // are text, not a key with a value.
    let Some((key, rest)) = item
        .split_once(':')
        .filter(|(key, rest)| !key.is_empty() && !key.contains(' ') && !rest.starts_with("//"))
    else {
        return inline_value(item, depth + 1);
    };
    // The entry's other keys line up with the first one, past the dash.
    let child = indent + 2;
    let rest = rest.trim();
    let first = if rest.is_empty() {
        parse_nested(lines, next, child, depth + 1)
    } else {
        inline_value(rest, depth + 1)
    };
    let mut map = Map::new();
    map.insert(key.to_string(), first);
    if depth + 1 < MAX_DEPTH {
        map.extend(parse_map(lines, next, child, depth + 1));
    }
    Value::Object(map)
}

/// A value on one line: `[a, b]`, `{ key: value }`, or text.
fn inline_value(text: &str, depth: usize) -> Value {
    if depth < MAX_DEPTH {
        if let Some(inner) = text.strip_prefix('[') {
            let inner = inner.strip_suffix(']').unwrap_or(inner);
            return Value::Array(
                split_entries(inner)
                    .iter()
                    .map(|entry| entry.trim())
                    .filter(|entry| !entry.is_empty())
                    .map(|entry| inline_value(entry, depth + 1))
                    .collect(),
            );
        }
        if let Some(map) = inline_map(text, depth) {
            return Value::Object(map);
        }
    }
    Value::String(unquote(without_comment(text)))
}

/// A braced value counts as a mapping only when it holds a pair, so a design
/// token reference such as `{colors.primary}` stays text.
fn inline_map(text: &str, depth: usize) -> Option<Map<String, Value>> {
    let inner = text.strip_prefix('{')?.strip_suffix('}')?;
    let map: Map<String, Value> = split_entries(inner)
        .iter()
        .filter_map(|entry| entry.split_once(':'))
        .map(|(key, value)| (unquote(key.trim()), inline_value(value.trim(), depth + 1)))
        .filter(|(key, _)| !key.is_empty())
        .collect();
    (!map.is_empty()).then_some(map)
}

/// Split on the commas that are outside quotes and nested brackets.
fn split_entries(inner: &str) -> Vec<&str> {
    let mut entries = Vec::new();
    let mut start = 0;
    let mut depth = 0_usize;
    let mut quote = None;
    for (at, character) in inner.char_indices() {
        match (quote, character) {
            (Some(open), _) if character == open => quote = None,
            (Some(_), _) => {}
            (None, '"' | '\'') => quote = Some(character),
            (None, '{' | '[') => depth += 1,
            (None, '}' | ']') => depth = depth.saturating_sub(1),
            (None, ',') if depth == 0 => {
                entries.push(&inner[start..at]);
                start = at + 1;
            }
            _ => {}
        }
    }
    entries.push(&inner[start..]);
    entries
}

fn without_comment(text: &str) -> &str {
    if text.starts_with(['"', '\'', '#']) {
        return text;
    }
    text.split_once(" #")
        .map_or(text, |(value, _)| value.trim_end())
}

fn unquote(text: &str) -> String {
    ['"', '\'']
        .iter()
        .find_map(|quote| text.strip_prefix(*quote)?.strip_suffix(*quote))
        .unwrap_or(text)
        .to_string()
}
