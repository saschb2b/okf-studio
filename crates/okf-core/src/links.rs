//! The Markdown links and footnotes in a page body.
//!
//! A CommonMark parser finds them, so text inside code is never a link. What a
//! link leads to follows the rules in [`crate::paths`].

use crate::paths::{BundlePaths, Target};
use pulldown_cmark::{Event, LinkType, Options, Parser, Tag};
use regex::Regex;
use std::collections::HashSet;
use std::mem::discriminant;
use std::ops::Range;
use std::sync::LazyLock;

static FOOTNOTE: LazyLock<Regex> =
    LazyLock::new(|| Regex::new(r"\[\^([^\]\s]+)\]").expect("valid footnote pattern"));

#[derive(Debug, Clone, PartialEq, Eq)]
pub(crate) struct MarkdownTarget {
    pub href: String,
    pub source_range: Range<usize>,
    pub inline: bool,
}

/// The links of one body by what they lead to, each without repeats and in the
/// order of the text.
///
/// A link that leaves the bundle root is in none of the lists. It is not broken,
/// but Studio cannot follow it either.
#[derive(Debug, Default)]
pub struct BodyLinks {
    /// Concept IDs.
    pub concepts: Vec<String>,
    /// Absolute URLs, as written.
    pub external: Vec<String>,
    /// Links to something that is not in the bundle, as written.
    pub broken: Vec<String>,
    /// Paths of files and directories that are not concepts.
    pub files: Vec<String>,
}

/// Sort the links in the body of the file `from`.
pub fn classify(body: &str, from: &str, paths: &BundlePaths) -> BodyLinks {
    let mut links = BodyLinks::default();
    let mut seen = HashSet::new();
    for MarkdownTarget { href, .. } in targets_with_ranges(body) {
        let target = paths.link(&href, from);
        let kind = discriminant(&target);
        let (list, value) = match target {
            Target::Concept(id) => (&mut links.concepts, id),
            Target::File(path) | Target::Directory(path) => (&mut links.files, path),
            Target::Url => (&mut links.external, href),
            Target::Missing => (&mut links.broken, href),
            Target::Outside | Target::SamePage => continue,
        };
        if seen.insert((kind, value.clone())) {
            list.push(value);
        }
    }
    links
}

/// Every authored link destination in document order, with the source range that
/// the parser confirmed. A repair can then edit the link without touching the
/// same text in prose or code.
pub(crate) fn targets_with_ranges(body: &str) -> Vec<MarkdownTarget> {
    Parser::new_ext(body, Options::ENABLE_FOOTNOTES)
        .into_offset_iter()
        .filter_map(|(event, source_range)| match event {
            Event::Start(Tag::Link {
                link_type,
                dest_url,
                ..
            }) => Some(MarkdownTarget {
                href: if link_type == LinkType::Email {
                    format!("mailto:{dest_url}")
                } else {
                    dest_url.into_string()
                },
                source_range,
                inline: link_type == LinkType::Inline,
            }),
            _ => None,
        })
        .collect()
}

/// The labels that the body cites, such as `rev-policy` in `[^rev-policy]`. The
/// definition of a footnote does not cite it.
pub(crate) fn footnote_labels(body: &str) -> Vec<String> {
    let code: Vec<Range<usize>> = Parser::new_ext(body, Options::empty())
        .into_offset_iter()
        .filter(|(event, _)| matches!(event, Event::Code(_) | Event::Start(Tag::CodeBlock(_))))
        .map(|(_, range)| range)
        .collect();
    let mut labels: Vec<String> = Vec::new();
    for found in FOOTNOTE.captures_iter(body) {
        let range = found.get(0).map(|whole| whole.range()).unwrap_or_default();
        let starts_line = body[..range.start]
            .rsplit('\n')
            .next()
            .is_some_and(|before| before.trim().is_empty());
        let defines = starts_line && body[range.end..].starts_with(':');
        let label = &found[1];
        if !defines
            && !code.iter().any(|block| block.contains(&range.start))
            && !labels.iter().any(|seen| seen == label)
        {
            labels.push(label.to_string());
        }
    }
    labels
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::paths::bundle_paths;
    use serde::Deserialize;

    const LINK_CORPUS: &str = include_str!("../../../src/test/fixtures/markdown-link-corpus.json");

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct Corpus {
        cases: Vec<CorpusCase>,
    }

    #[derive(Deserialize)]
    #[serde(rename_all = "camelCase")]
    struct CorpusCase {
        name: String,
        markdown: String,
        source_id: String,
        concept_ids: Vec<String>,
        expected_concepts: Vec<String>,
        expected_external: Vec<String>,
    }

    #[test]
    fn sorts_links_by_what_they_lead_to() {
        let paths = bundle_paths(
            &["metrics/revenue.md", "metrics/index.md", "sql/revenue.sql"],
            None,
        );
        let links = classify(
            concat!(
                "[a](/metrics/revenue.md) [again](revenue.md#definition) [index](index.md)\n",
                "[sql](../sql/revenue.sql) [folder](../sql/) [web](https://example.com/a.md)\n",
                "[gone](gone.md) [gone too](/sql/old.sql) [out](../../secret.md) [here](#top)\n",
                "<team@example.com> ![image](missing.png) `[code](code.md)`\n",
            ),
            "metrics/margin",
            &paths,
        );
        assert_eq!(links.concepts, ["metrics/revenue"]);
        assert_eq!(links.files, ["metrics/index.md", "sql/revenue.sql", "sql"]);
        assert_eq!(
            links.external,
            ["https://example.com/a.md", "mailto:team@example.com"]
        );
        assert_eq!(links.broken, ["gone.md", "/sql/old.sql"]);
    }

    #[test]
    fn commonmark_corpus_matches_expected_edges() {
        let corpus: Corpus = serde_json::from_str(LINK_CORPUS).expect("valid link corpus");
        for case in corpus.cases {
            let files: Vec<_> = case
                .concept_ids
                .iter()
                .map(|id| format!("{id}.md"))
                .collect();
            let files: Vec<_> = files.iter().map(String::as_str).collect();
            let links = classify(&case.markdown, &case.source_id, &bundle_paths(&files, None));
            assert_eq!(links.concepts, case.expected_concepts, "{}", case.name);
            assert_eq!(links.external, case.expected_external, "{}", case.name);
            assert!(links.broken.is_empty(), "{}", case.name);
        }
    }

    #[test]
    fn finds_the_footnotes_that_a_text_cites() {
        let body = concat!(
            "Attributed.[^policy] Twice.[^policy] Said here[^other]: yes.\n\n",
            "`[^code]`\n\n```\n[^block]\n```\n\n",
            "[^policy]: The policy, see also [^nested].\n",
            "[^unused]: Nobody cites this.\n",
        );
        assert_eq!(footnote_labels(body), ["policy", "other", "nested"]);
    }
}
