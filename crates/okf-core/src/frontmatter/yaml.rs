//! Reads a frontmatter block as YAML 1.2.
//!
//! Every scalar keeps the text its author wrote. A version stays `1.10` and a
//! flag stays `true`, because OKF fields are text and a number would lose the
//! trailing zero. A null reads as an empty string, which OKF treats as an absent
//! key.

use super::{Problem, ProblemKind};
use regex::Regex;
use saphyr_parser::{Event, Marker, Parser, ScalarStyle, Span};
use serde_json::{Map, Value};
use std::collections::HashMap;
use std::sync::LazyLock;

/// Deepest nesting read. Serializing a value recurses into it, so the limit is
/// what keeps one page from exhausting the stack.
pub(super) const MAX_DEPTH: usize = 64;

/// Most values one block may hold once its aliases are expanded. A few lines of
/// nested aliases can otherwise stand for billions.
const MAX_VALUES: usize = 50_000;

/// Keys that OKF defines as text, where a bare `1.0` or `true` reads as something
/// else in other tools.
const TEXT_KEYS: [&str; 5] = ["type", "title", "description", "status", "okf_version"];

/// A YAML 1.2 core-schema number or boolean.
static NOT_TEXT: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(
        r"^(?:true|True|TRUE|false|False|FALSE|[-+]?[0-9]+|0o[0-7]+|0x[0-9a-fA-F]+|[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)(?:[eE][-+]?[0-9]+)?|[-+]?\.(?:inf|Inf|INF)|\.(?:nan|NaN|NAN))$",
    )
    .expect("valid number pattern")
});

static HEX_COLOR: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r"^#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?:\s|$)")
        .expect("valid color pattern")
});

/// A design token reference such as `{colors.primary}`.
static TOKEN_REFERENCE: LazyLock<Regex> = LazyLock::new(|| {
    Regex::new(r#"^\{[^\s{}\[\]:,"'#]+\}"#).expect("valid token reference pattern")
});

#[derive(Debug)]
pub(super) struct Loaded {
    pub entries: Map<String, Value>,
    pub problems: Vec<Problem>,
}

pub(super) fn load(src: &str) -> Result<Loaded, Problem> {
    let mut parser = Parser::new_from_str(src);
    let mut loader = Loader::new(src);
    while let Some(event) = parser.next_event() {
        let (event, span) =
            event.map_err(|error| invalid(error.marker(), &explain(error.info())))?;
        loader.accept(event, span)?;
    }
    match loader.root {
        None => Ok(Map::new()),
        Some(Value::Object(entries)) => Ok(entries),
        Some(Value::String(text)) if text.is_empty() => Ok(Map::new()),
        Some(_) => Err(Problem {
            line: 2,
            kind: ProblemKind::Invalid("the block is not a list of keys and values".to_string()),
        }),
    }
    .map(|entries| Loaded {
        entries,
        problems: loader.problems,
    })
}

/// A finished value with the two sums the limits need.
#[derive(Clone)]
struct Node {
    value: Value,
    values: usize,
    height: usize,
}

impl Node {
    fn scalar(text: String) -> Self {
        Self {
            value: Value::String(text),
            values: 1,
            height: 0,
        }
    }
}

enum Container {
    Map {
        entries: Map<String, Value>,
        key: Option<(String, Marker)>,
        /// The authored text when the mapping may be a bare token reference.
        token: Option<String>,
    },
    List(Vec<Value>),
}

struct Frame {
    container: Container,
    anchor: usize,
    values: usize,
    height: usize,
}

struct Loader<'src> {
    lines: Vec<&'src str>,
    stack: Vec<Frame>,
    anchors: HashMap<usize, Node>,
    root: Option<Value>,
    documents: usize,
    values: usize,
    problems: Vec<Problem>,
}

impl<'src> Loader<'src> {
    fn new(src: &'src str) -> Self {
        Self {
            lines: src.split('\n').collect(),
            stack: Vec::new(),
            anchors: HashMap::new(),
            root: None,
            documents: 0,
            values: 0,
            problems: Vec::new(),
        }
    }

    fn accept(&mut self, event: Event<'_>, span: Span) -> Result<(), Problem> {
        match event {
            Event::Nothing | Event::StreamStart | Event::StreamEnd | Event::DocumentEnd => Ok(()),
            Event::DocumentStart(_) => {
                self.documents += 1;
                if self.documents > 1 {
                    return Err(invalid(
                        &span.start,
                        "the block holds more than one document",
                    ));
                }
                Ok(())
            }
            Event::Scalar(text, style, anchor, tag) => {
                let plain = style == ScalarStyle::Plain && tag.is_none();
                let node = if plain && matches!(&*text, "" | "~" | "null" | "Null" | "NULL") {
                    self.empty_value(&span.start)
                } else {
                    if plain {
                        self.note_bare_scalar(&text);
                    }
                    Node::scalar(text.into_owned())
                };
                self.place(node, anchor, &span.start)
            }
            Event::Alias(anchor) => {
                let node = self.anchors.get(&anchor).cloned().ok_or_else(|| {
                    invalid(&span.start, "an alias points at the value that contains it")
                })?;
                self.place(node, 0, &span.start)
            }
            Event::MappingStart(anchor, _) => {
                let token = TOKEN_REFERENCE
                    .find(self.source_at(&span.start))
                    .map(|found| found.as_str().to_string());
                self.open(
                    Container::Map {
                        entries: Map::new(),
                        key: None,
                        token,
                    },
                    anchor,
                    &span.start,
                )
            }
            Event::SequenceStart(anchor, _) => {
                self.open(Container::List(Vec::new()), anchor, &span.start)
            }
            Event::MappingEnd | Event::SequenceEnd => self.close(&span.start),
        }
    }

    fn open(&mut self, container: Container, anchor: usize, at: &Marker) -> Result<(), Problem> {
        if self.stack.len() >= MAX_DEPTH {
            return Err(too_deep(at));
        }
        self.count(1, at)?;
        self.stack.push(Frame {
            container,
            anchor,
            values: 1,
            height: 1,
        });
        Ok(())
    }

    fn close(&mut self, at: &Marker) -> Result<(), Problem> {
        let Some(frame) = self.stack.pop() else {
            return Ok(());
        };
        let value = match frame.container {
            Container::List(items) => Value::Array(items),
            Container::Map { entries, token, .. } => match token {
                Some(token) if entries.len() == 1 => {
                    self.note_unquoted(at);
                    Value::String(token)
                }
                _ => Value::Object(entries),
            },
        };
        // The values were counted when they were placed.
        self.values -= frame.values;
        self.place(
            Node {
                value,
                values: frame.values,
                height: frame.height,
            },
            frame.anchor,
            at,
        )
    }

    /// Put a finished value where the open container expects it.
    fn place(&mut self, node: Node, anchor: usize, at: &Marker) -> Result<(), Problem> {
        self.count(node.values, at)?;
        if self.stack.len() + node.height > MAX_DEPTH {
            return Err(too_deep(at));
        }
        if anchor != 0 {
            self.anchors.insert(anchor, node.clone());
        }
        let Some(frame) = self.stack.last_mut() else {
            self.root = Some(node.value);
            return Ok(());
        };
        frame.values += node.values;
        frame.height = frame.height.max(node.height + 1);
        match &mut frame.container {
            Container::List(items) => items.push(node.value),
            Container::Map { entries, key, .. } => match key.take() {
                None => {
                    let Value::String(name) = node.value else {
                        return Err(invalid(at, "a key must be plain text"));
                    };
                    *key = Some((name, *at));
                }
                Some((name, key_at)) => {
                    if entries.insert(name.clone(), node.value).is_some() {
                        let key = self.path(&name);
                        self.report(&key_at, ProblemKind::DuplicateKey(key));
                    }
                }
            },
        }
        Ok(())
    }

    fn count(&mut self, values: usize, at: &Marker) -> Result<(), Problem> {
        self.values += values;
        if self.values > MAX_VALUES {
            return Err(invalid(at, "the block holds too many values"));
        }
        Ok(())
    }

    /// A value the author left out, or a color that YAML reads as a comment.
    ///
    /// `primary: #1f2328` is a key without a value to YAML. The text is plainly
    /// meant as a color, so it is kept and reported.
    fn empty_value(&mut self, at: &Marker) -> Node {
        let line = self
            .lines
            .get(at.line().saturating_sub(1))
            .copied()
            .unwrap_or_default();
        let written = match self.stack.last().map(|frame| &frame.container) {
            Some(Container::Map { key: Some(_), .. }) => self
                .source_at(at)
                .trim_start()
                .strip_prefix(':')
                .unwrap_or_default(),
            Some(Container::List(_)) => line.trim_start().strip_prefix("- ").unwrap_or_default(),
            _ => "",
        };
        let written = written.trim_start();
        if !HEX_COLOR.is_match(written) {
            return Node::scalar(String::new());
        }
        let color = written.split_whitespace().next().unwrap_or_default();
        let color = color.to_string();
        self.note_unquoted(at);
        Node::scalar(color)
    }

    /// Report a bare number or boolean under a key that OKF defines as text.
    fn note_bare_scalar(&mut self, text: &str) {
        let [Frame {
            container:
                Container::Map {
                    key: Some((key, at)),
                    ..
                },
            ..
        }] = self.stack.as_slice()
        else {
            return;
        };
        if TEXT_KEYS.contains(&key.as_str()) && NOT_TEXT.is_match(text) {
            let (key, at) = (key.clone(), *at);
            self.report(&at, ProblemKind::NeedsQuotes(key));
        }
    }

    fn note_unquoted(&mut self, at: &Marker) {
        let key = match self.stack.last().map(|frame| &frame.container) {
            Some(Container::Map {
                key: Some((key, _)),
                ..
            }) => self.path(&key.clone()),
            _ => self.path(""),
        };
        self.report(at, ProblemKind::NeedsQuotes(key));
    }

    fn report(&mut self, at: &Marker, kind: ProblemKind) {
        self.problems.push(Problem {
            line: file_line(at),
            kind,
        });
    }

    /// The dotted path of a key in the innermost open container.
    fn path(&self, key: &str) -> String {
        let outer = self.stack.len().saturating_sub(1);
        self.stack[..outer]
            .iter()
            .filter_map(|frame| match &frame.container {
                Container::Map { key, .. } => key.as_ref().map(|(key, _)| key.as_str()),
                Container::List(_) => None,
            })
            .chain((!key.is_empty()).then_some(key))
            .collect::<Vec<_>>()
            .join(".")
    }

    /// The source from a marker to the end of its line.
    fn source_at(&self, at: &Marker) -> &'src str {
        let line = self
            .lines
            .get(at.line().saturating_sub(1))
            .copied()
            .unwrap_or_default();
        line.char_indices()
            .nth(at.col())
            .map_or("", |(start, _)| &line[start..])
    }
}

/// Line numbers count from the top of the file, where the fence is line 1.
fn file_line(at: &Marker) -> usize {
    at.line() + 1
}

fn invalid(at: &Marker, reason: &str) -> Problem {
    Problem {
        line: file_line(at),
        kind: ProblemKind::Invalid(reason.to_string()),
    }
}

fn too_deep(at: &Marker) -> Problem {
    invalid(at, "the block is nested too deeply")
}

/// Say what to do about the most common mistake, a title with a colon in it.
fn explain(info: &str) -> String {
    if info == "mapping values are not allowed in this context" {
        "a value that contains a colon and a space needs quotes".to_string()
    } else {
        info.to_string()
    }
}
