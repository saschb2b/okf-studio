//! The YAML frontmatter block at the top of a page.
//!
//! [`parse`] never fails. A block that is not valid YAML still yields the keys
//! that can be recognized, and [`ParsedFrontmatter::problems`] says what is wrong
//! with it.
//!
//! OKF keys are promoted into typed fields by the concept model. Every other key
//! is preserved in [`ParsedFrontmatter::extra`] in the order it was written.

mod lenient;
mod yaml;

use serde_json::{Map, Value};
use std::collections::BTreeMap;

/// Keys that OKF defines for a concept. Any other key goes to `extra`.
pub const KNOWN_KEYS: [&str; 18] = [
    "type",
    "title",
    "description",
    "resource",
    "tags",
    "timestamp",
    // Provenance, trust and lifecycle
    "sources",
    "usage_window",
    "generated",
    "verified",
    "status",
    "superseded_by",
    "stale_after",
    // Attested Computation. Promoted as a set, so the metadata inspector shows
    // the whole contract as spec fields and only producer keys as extensions.
    "runtime",
    "parameters",
    "computation",
    "executor",
    "attester",
];

/// Something wrong with the block itself, at a line of the file.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Problem {
    pub line: usize,
    pub kind: ProblemKind,
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum ProblemKind {
    /// The block is not a YAML mapping, for this reason.
    Invalid(String),
    /// This key occurs more than once. The last value is used.
    DuplicateKey(String),
    /// The value of this key reads as something else in a YAML parser.
    NeedsQuotes(String),
}

#[derive(Debug, Default, Clone)]
pub struct ParsedFrontmatter {
    fields: BTreeMap<String, Value>,
    /// Keys that OKF does not define for a concept.
    pub extra: BTreeMap<String, Value>,
    pub problems: Vec<Problem>,
}

/// A null, an empty string and an empty list all mean that the key is absent.
pub fn is_blank(value: &Value) -> bool {
    match value {
        Value::Null => true,
        Value::String(text) => text.trim().is_empty(),
        Value::Array(items) => items.is_empty(),
        _ => false,
    }
}

impl ParsedFrontmatter {
    /// The value of a key, or `None` when the key is absent or blank.
    pub fn value(&self, key: &str) -> Option<&Value> {
        self.fields
            .get(key)
            .or_else(|| self.extra.get(key))
            .filter(|value| !is_blank(value))
    }

    /// A key whose value is text, without surrounding whitespace.
    pub fn scalar(&self, key: &str) -> Option<&str> {
        self.value(key).and_then(Value::as_str).map(str::trim)
    }

    /// Every entry of a list. One item written without the list is a list with
    /// one item.
    pub fn entries(&self, key: &str) -> Vec<&Value> {
        match self.value(key) {
            Some(Value::Array(items)) => items.iter().collect(),
            Some(value) => vec![value],
            None => Vec::new(),
        }
    }

    /// The text entries of a list. A scalar is one entry, whatever it contains.
    pub fn list(&self, key: &str) -> Vec<String> {
        self.entries(key)
            .into_iter()
            .filter_map(text)
            .map(str::to_owned)
            .collect()
    }

    /// Every top-level value. Bundle metadata has its own set of known keys, so
    /// its reader needs the ones this parser promotes for a concept too.
    pub fn all_values(&self) -> BTreeMap<String, Value> {
        self.fields
            .iter()
            .chain(self.extra.iter())
            .map(|(key, value)| (key.clone(), value.clone()))
            .collect()
    }
}

/// A value as trimmed text, or `None` when it is blank or not text.
pub fn text(value: &Value) -> Option<&str> {
    value
        .as_str()
        .map(str::trim)
        .filter(|text| !text.is_empty())
}

/// A value for display. Anything that is not text shows as JSON.
pub fn written(value: &Value) -> String {
    text(value).map_or_else(|| value.to_string(), str::to_owned)
}

/// One key of a mapping as trimmed text.
pub fn field<'value>(map: &'value Map<String, Value>, key: &str) -> Option<&'value str> {
    map.get(key).and_then(text)
}

/// One key of a mapping for display, whatever it contains.
pub fn written_field(map: &Map<String, Value>, key: &str) -> Option<String> {
    map.get(key).filter(|value| !is_blank(value)).map(written)
}

/// Split a page into its frontmatter block and its body.
///
/// The block starts on a first line that is exactly `---` and ends at the next
/// such line. When that line is missing, the lines up to the first blank one are
/// taken as the block if they look like keys, so the page keeps its title and
/// type. [`is_unclosed`] reports that case.
pub fn split(text: &str) -> (Option<&str>, &str) {
    let text = without_bom(text);
    let Some(rest) = after_opening_fence(text) else {
        return (None, text);
    };
    if let Some((block, body)) = at_closing_fence(rest) {
        return (Some(block), body);
    }
    let end = rest
        .find("\n\n")
        .or_else(|| rest.find("\r\n\r\n"))
        .unwrap_or(rest.len());
    let block = &rest[..end];
    let has_key = block
        .lines()
        .next()
        .and_then(|line| line.split_once(':'))
        .is_some_and(|(key, _)| !key.is_empty() && !key.contains(char::is_whitespace));
    if has_key {
        (Some(block), rest[end..].trim_start_matches(['\r', '\n']))
    } else {
        (None, text)
    }
}

/// Whether the page starts with the line that opens a frontmatter block.
pub fn opens_block(text: &str) -> bool {
    after_opening_fence(without_bom(text)).is_some()
}

/// Whether the page opens a frontmatter block that never ends.
pub fn is_unclosed(text: &str) -> bool {
    after_opening_fence(without_bom(text)).is_some_and(|rest| at_closing_fence(rest).is_none())
}

fn without_bom(text: &str) -> &str {
    text.strip_prefix('\u{feff}').unwrap_or(text)
}

fn after_opening_fence(text: &str) -> Option<&str> {
    text.strip_prefix("---\n")
        .or_else(|| text.strip_prefix("---\r\n"))
}

/// The block before the next line that is exactly `---`, and the text after it.
fn at_closing_fence(rest: &str) -> Option<(&str, &str)> {
    let mut start = 0;
    for line in rest.split_inclusive('\n') {
        if line.trim_end_matches(['\r', '\n']) == "---" {
            let block = &rest[..start];
            let block = block.strip_suffix('\n').unwrap_or(block);
            let block = block.strip_suffix('\r').unwrap_or(block);
            return Some((block, &rest[start + line.len()..]));
        }
        start += line.len();
    }
    None
}

/// Read a frontmatter block.
pub fn parse(src: &str) -> ParsedFrontmatter {
    let (entries, problems) = match yaml::load(src) {
        Ok(loaded) => (loaded.entries, loaded.problems),
        Err(problem) => (lenient::read(src), vec![problem]),
    };
    let mut parsed = ParsedFrontmatter {
        problems,
        ..ParsedFrontmatter::default()
    };
    for (key, value) in entries {
        if KNOWN_KEYS.contains(&key.as_str()) {
            parsed.fields.insert(key, value);
        } else {
            parsed.extra.insert(key, value);
        }
    }
    parsed
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    /// Every key of a block, which is what most of these tests are about.
    fn values(src: &str) -> Value {
        Value::Object(parse(src).all_values().into_iter().collect())
    }

    fn problems(src: &str) -> Vec<ProblemKind> {
        parse(src).problems.into_iter().map(|p| p.kind).collect()
    }

    #[test]
    fn splits_the_block_from_the_body() {
        assert_eq!(
            split("---\ntype: Foo\n---\n# Body\n"),
            (Some("type: Foo"), "# Body\n")
        );
        assert_eq!(
            split("\u{feff}---\r\ntype: Foo\r\n---\r\n# Body\r\n"),
            (Some("type: Foo"), "# Body\r\n")
        );
        assert_eq!(split("---\n---\nBody"), (Some(""), "Body"));
        assert_eq!(split("# Only a body\n"), (None, "# Only a body\n"));
    }

    #[test]
    fn ends_the_block_only_at_a_line_that_is_exactly_the_fence() {
        let page = "---\ntitle: a --- b\n--- \n----\nx: 1\n---\nBody";
        assert_eq!(
            split(page),
            (Some("title: a --- b\n--- \n----\nx: 1"), "Body")
        );
        assert!(!is_unclosed(page));
    }

    #[test]
    fn keeps_the_keys_of_a_block_that_never_ends() {
        let page = "---\ntype: Foo\ntitle: Draft\n\n# Heading\n";
        assert!(is_unclosed(page));
        assert_eq!(
            split(page),
            (Some("type: Foo\ntitle: Draft"), "# Heading\n")
        );

        // A page that opens with a horizontal rule has no keys to keep.
        let rule = "---\nSome prose.\n";
        assert!(is_unclosed(rule));
        assert_eq!(split(rule), (None, rule));
    }

    #[test]
    fn reads_the_ways_yaml_writes_a_list() {
        // An unindented list is what most YAML libraries write by default.
        for src in [
            "tags: [a, b]\ntype: Foo",
            "tags:\n  - a\n  - b\ntype: Foo",
            "tags:\n- a\n- b\ntype: Foo",
            "tags: [\n  a,\n  b,\n]\ntype: Foo",
        ] {
            assert_eq!(values(src), json!({ "tags": ["a", "b"], "type": "Foo" }));
        }
        assert_eq!(
            values(
                "sources:\n- id: s\n  resource: https://example.com/a:b\n- resource: x\ntype: Foo"
            ),
            json!({
                "sources": [{ "id": "s", "resource": "https://example.com/a:b" }, { "resource": "x" }],
                "type": "Foo"
            })
        );
        assert_eq!(
            values("verified: [{ by: human:a, at: 2026-01-02 }, { by: b/1 }]"),
            json!({ "verified": [{ "by": "human:a", "at": "2026-01-02" }, { "by": "b/1" }] })
        );
        assert_eq!(
            values("matrix:\n  - [1, 2]\n  - - 3"),
            json!({ "matrix": [["1", "2"], ["3"]] })
        );
    }

    #[test]
    fn reads_text_the_way_yaml_defines_it() {
        assert_eq!(
            values(concat!(
                "comment: value # a note\n",
                "quoted: \"a, b # c\"\n",
                "escaped: \"caf\\u00e9\\tbar\"\n",
                "single: 'it''s'\n",
                "literal: |\n  one\n  two\n",
                "folded: >-\n  one\n  two\n",
                "wrapped: one\n  two\n",
                "\"quoted key\": x\n",
            )),
            json!({
                "comment": "value",
                "quoted": "a, b # c",
                "escaped": "café\tbar",
                "single": "it's",
                "literal": "one\ntwo\n",
                "folded": "one two",
                "wrapped": "one two",
                "quoted key": "x",
            })
        );
        assert_eq!(
            values("base: &b { by: a/1 }\nother: *b"),
            json!({ "base": { "by": "a/1" }, "other": { "by": "a/1" } })
        );
    }

    #[test]
    fn keeps_the_written_text_of_numbers_dates_and_flags() {
        assert_eq!(
            values("version: 1.10\nflag: true\nat: 2026-01-02\nn: 0x1F"),
            json!({ "version": "1.10", "flag": "true", "at": "2026-01-02", "n": "0x1F" })
        );
    }

    #[test]
    fn treats_null_blank_and_empty_values_as_absent() {
        let fm =
            parse("title: ~\ndescription: null\nresource:\ntags: []\nstatus: \"  \"\ntype: Foo");
        for key in ["title", "description", "resource", "tags", "status"] {
            assert_eq!(fm.value(key), None, "{key}");
            assert_eq!(fm.scalar(key), None, "{key}");
            assert!(fm.entries(key).is_empty(), "{key}");
        }
        assert_eq!(fm.scalar("type"), Some("Foo"));
        // A quoted null is text.
        assert_eq!(parse("title: \"null\"").scalar("title"), Some("null"));
    }

    #[test]
    fn reads_one_item_as_a_list_with_one_item() {
        assert_eq!(parse("tags: a, b").list("tags"), ["a, b"]);
        assert_eq!(
            parse("verified: { by: human:a }").entries("verified").len(),
            1
        );
        assert_eq!(parse("tags: [a, \"\", ~, b]").list("tags"), ["a", "b"]);
    }

    #[test]
    fn keeps_unknown_keys_and_the_order_inside_them() {
        let fm = parse("type: Color\nstatus: stable\ntokens:\n  colors:\n    primary: \"#1f2328\"\n    accent: \"#0969da\"\n");
        assert_eq!(fm.extra.keys().collect::<Vec<_>>(), ["tokens"]);
        let colors = fm.extra["tokens"]["colors"].as_object().expect("colors");
        assert_eq!(colors.keys().collect::<Vec<_>>(), ["primary", "accent"]);
        assert_eq!(colors["primary"], "#1f2328");
    }

    #[test]
    fn keeps_design_values_that_yaml_reads_as_something_else() {
        let src = concat!(
            "tokens:\n",
            "  primary: #1f2328\n",
            "  on-primary: {colors.white}\n",
            "  ramp:\n",
            "    - #fff # lightest\n",
            "  empty: # a comment\n",
            "  flags: {a: }\n",
        );
        assert_eq!(
            values(src),
            json!({ "tokens": {
                "primary": "#1f2328",
                "on-primary": "{colors.white}",
                "ramp": ["#fff"],
                "empty": "",
                "flags": { "a": "" },
            }})
        );
        assert_eq!(
            problems(src),
            [
                ProblemKind::NeedsQuotes("tokens.primary".into()),
                ProblemKind::NeedsQuotes("tokens.on-primary".into()),
                ProblemKind::NeedsQuotes("tokens.ramp".into()),
            ]
        );
    }

    #[test]
    fn reports_a_text_key_that_reads_as_a_number_or_a_flag() {
        let fm = parse("type: Note\nokf_version: 0.3\ntitle: 2026\ncount: 5\nstatus: \"true\"");
        assert_eq!(fm.scalar("okf_version"), Some("0.3"));
        assert_eq!(
            fm.problems,
            [
                Problem {
                    line: 3,
                    kind: ProblemKind::NeedsQuotes("okf_version".into())
                },
                Problem {
                    line: 4,
                    kind: ProblemKind::NeedsQuotes("title".into())
                },
            ]
        );
    }

    #[test]
    fn uses_the_last_of_two_equal_keys_and_reports_it() {
        let src = "type: A\ngenerated: { by: a/1, by: b/1 }\ntype: B";
        assert_eq!(
            values(src),
            json!({ "generated": { "by": "b/1" }, "type": "B" })
        );
        assert_eq!(
            parse(src).problems,
            [
                Problem {
                    line: 3,
                    kind: ProblemKind::DuplicateKey("generated.by".into())
                },
                Problem {
                    line: 4,
                    kind: ProblemKind::DuplicateKey("type".into())
                },
            ]
        );
    }

    #[test]
    fn keeps_a_page_readable_when_its_block_is_not_yaml() {
        let fm = parse(concat!(
            "type: Note # kept\n",
            "title: Orders: the long story\n",
            "tags:\n- a\n- b\n",
            "generated: { by: a/1, at: 2026-01-02 }\n",
            "sources:\n  - id: s\n    resource: https://example.com\n",
            "description: \"Last\"\n",
        ));
        assert_eq!(fm.scalar("type"), Some("Note"));
        assert_eq!(fm.scalar("title"), Some("Orders: the long story"));
        assert_eq!(fm.scalar("description"), Some("Last"));
        assert_eq!(fm.list("tags"), ["a", "b"]);
        assert_eq!(
            fm.value("generated"),
            Some(&json!({ "by": "a/1", "at": "2026-01-02" }))
        );
        assert_eq!(
            fm.value("sources"),
            Some(&json!([{ "id": "s", "resource": "https://example.com" }]))
        );
        assert_eq!(
            fm.problems,
            [Problem {
                line: 3,
                kind: ProblemKind::Invalid(
                    "a value that contains a colon and a space needs quotes".into()
                )
            }]
        );
    }

    #[test]
    fn rejects_a_block_that_is_not_one_mapping() {
        for src in [
            "- a\n- b",
            "just text",
            "a: 1\n...\nb: 2",
            "? [a]\n: 1",
            "a: &x [*x]",
        ] {
            assert!(
                matches!(problems(src).as_slice(), [ProblemKind::Invalid(_)]),
                "{src:?}"
            );
        }
        for src in ["", "# only a comment", "~"] {
            assert!(problems(src).is_empty(), "{src:?}");
            assert_eq!(values(src), json!({}));
        }
    }

    #[test]
    fn bounds_nesting_and_alias_expansion() {
        let deep = format!("a: {}{}", "[".repeat(5_000), "]".repeat(5_000));
        let indented = (0..500).fold(String::new(), |mut src, level| {
            src.push_str(&" ".repeat(level));
            src.push_str("k:\n");
            src
        });
        let mut bomb = String::from("a0: &a0 [x, x, x, x, x, x, x, x, x, x]\n");
        for level in 1..12 {
            let alias = format!("*a{}", level - 1);
            bomb.push_str(&format!(
                "a{level}: &a{level} [{}]\n",
                [alias.as_str(); 10].join(", ")
            ));
        }
        // Each alias nests one level deeper than the value it repeats.
        let mut ladder = String::from("a0: &a0 [x]\n");
        for level in 1..200 {
            ladder.push_str(&format!("a{level}: &a{level} [*a{}]\n", level - 1));
        }
        for src in [deep, indented, bomb, ladder] {
            let fm = parse(&src);
            assert!(matches!(
                fm.problems.as_slice(),
                [Problem {
                    kind: ProblemKind::Invalid(_),
                    ..
                }]
            ));
            serde_json::to_string(&fm.all_values()).expect("bounded value");
        }
    }
}
