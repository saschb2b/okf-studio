//! What a concept leads to and what leads to it, several links out.
//!
//! `src/features/reader/lineage.ts` draws the same relatives as a tree. Both are
//! tested against `src/test/fixtures/lineage-levels.json`, so they agree on how
//! far away each concept is.

use crate::model::Bundle;
use crate::profile::ProfileRelationshipEdge;
use std::collections::{BTreeMap, HashMap, HashSet, VecDeque};

/// Which way to follow the edges of the bundle graph.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Direction {
    /// What the concept depends on.
    Up,
    /// What depends on the concept.
    Down,
}

impl Direction {
    /// An edge as (the end closer to the start, the end further away).
    fn orient<'a>(self, source: &'a str, target: &'a str) -> (&'a str, &'a str) {
        match self {
            Self::Up => (source, target),
            Self::Down => (target, source),
        }
    }
}

/// How far a walk goes.
#[derive(Debug, Clone, Copy)]
pub struct Limits {
    pub depth: usize,
    pub concepts: usize,
}

/// A concept that the walk reached, on its shortest route.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Relative {
    pub id: String,
    /// How many edges lie between the start and this concept.
    pub depth: usize,
    /// The concept one edge closer to the start.
    pub via: String,
    /// The profile relationship types on that edge. Empty for a plain link.
    pub relationships: Vec<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Lineage {
    /// Nearest first, then in the order of `via`, then by title.
    pub relatives: Vec<Relative>,
    /// Whether a limit left something out.
    pub truncated: bool,
}

/// Walk the links and the typed relationships of a bundle, breadth first, so that
/// every concept is reported at its shortest distance.
pub fn trace(
    bundle: &Bundle,
    typed: &[ProfileRelationshipEdge],
    start: &str,
    direction: Direction,
    limits: Limits,
) -> Lineage {
    let titles: HashMap<&str, &str> = bundle
        .concepts
        .iter()
        .map(|concept| (concept.id.as_str(), concept.title.as_str()))
        .collect();
    let edges = edges(bundle, typed, direction);
    let mut lineage = Lineage::default();
    let mut seen = HashSet::from([start]);
    let mut queue = VecDeque::from([(start, 0)]);

    while let Some((via, depth)) = queue.pop_front() {
        let mut next: Vec<_> = edges
            .get(via)
            .into_iter()
            .flatten()
            .filter(|(id, _)| titles.contains_key(*id) && !seen.contains(*id))
            .collect();
        if depth == limits.depth {
            lineage.truncated |= !next.is_empty();
            continue;
        }
        next.sort_by_key(|(id, _)| (titles[*id], **id));
        for (id, relationships) in next {
            if lineage.relatives.len() == limits.concepts {
                lineage.truncated = true;
                return lineage;
            }
            seen.insert(id);
            queue.push_back((id, depth + 1));
            lineage.relatives.push(Relative {
                id: (*id).to_owned(),
                depth: depth + 1,
                via: via.to_owned(),
                relationships: relationships.iter().map(ToString::to_string).collect(),
            });
        }
    }
    lineage
}

/// For each concept, the ones next to it and the relationship types on the way.
type Edges<'a> = HashMap<&'a str, BTreeMap<&'a str, Vec<&'a str>>>;

fn edges<'a>(
    bundle: &'a Bundle,
    typed: &'a [ProfileRelationshipEdge],
    direction: Direction,
) -> Edges<'a> {
    let mut edges = Edges::new();
    for concept in &bundle.concepts {
        for target in &concept.links {
            let (near, far) = direction.orient(&concept.id, target);
            edges.entry(near).or_default().entry(far).or_default();
        }
    }
    for edge in typed {
        let (near, far) = direction.orient(&edge.source_id, &edge.target_id);
        let types = edges.entry(near).or_default().entry(far).or_default();
        if !types.contains(&edge.relationship_type.as_str()) {
            types.push(&edge.relationship_type);
        }
    }
    edges
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::model::{Concept, Confidence};
    use serde::Deserialize;

    const EVERYTHING: Limits = Limits {
        depth: usize::MAX,
        concepts: usize::MAX,
    };

    fn bundle(links: &BTreeMap<String, Vec<String>>) -> Bundle {
        let mut ids: Vec<&String> = links.keys().chain(links.values().flatten()).collect();
        ids.sort();
        ids.dedup();
        Bundle {
            root: String::new(),
            name: String::new(),
            description: None,
            license: None,
            okf_version: None,
            odsf_version: None,
            extra: BTreeMap::new(),
            concepts: ids
                .into_iter()
                .map(|id| Concept {
                    id: id.clone(),
                    title: id.clone(),
                    links: links.get(id).cloned().unwrap_or_default(),
                    ..Concept::default()
                })
                .collect(),
            indexes: Vec::new(),
            log: Vec::new(),
            linked_files: Vec::new(),
            issues: Vec::new(),
            confidence: Confidence::Confident,
        }
    }

    fn links(pairs: &[(&str, &[&str])]) -> BTreeMap<String, Vec<String>> {
        pairs
            .iter()
            .map(|(id, targets)| {
                let targets = targets.iter().map(ToString::to_string).collect();
                (id.to_string(), targets)
            })
            .collect()
    }

    fn typed(source: &str, target: &str, relationship_type: &str) -> ProfileRelationshipEdge {
        ProfileRelationshipEdge {
            source_id: source.into(),
            target_id: target.into(),
            namespace: "com.example".into(),
            relationship_type: relationship_type.into(),
            label: relationship_type.into(),
            inverse: None,
            recognized: true,
            target_exists: true,
            portable_link: true,
        }
    }

    #[derive(Deserialize)]
    struct Case {
        name: String,
        links: BTreeMap<String, Vec<String>>,
        root: String,
        direction: String,
        depth: usize,
        levels: BTreeMap<String, usize>,
    }

    #[test]
    fn reports_every_relative_at_its_shortest_distance() {
        const CASES: &str = include_str!("../../../src/test/fixtures/lineage-levels.json");
        let cases: Vec<Case> = serde_json::from_str(CASES).unwrap();
        assert!(!cases.is_empty());
        for case in cases {
            let direction = match case.direction.as_str() {
                "up" => Direction::Up,
                "down" => Direction::Down,
                other => panic!("{}: unknown direction {other}", case.name),
            };
            let limits = Limits {
                depth: case.depth,
                ..EVERYTHING
            };
            let lineage = trace(&bundle(&case.links), &[], &case.root, direction, limits);
            let levels: BTreeMap<_, _> = lineage
                .relatives
                .into_iter()
                .map(|relative| (relative.id, relative.depth))
                .collect();
            assert_eq!(levels, case.levels, "{}", case.name);
        }
    }

    #[test]
    fn names_the_route_and_the_relationship_types() {
        let bundle = bundle(&links(&[("report", &["metric"]), ("metric", &["table"])]));
        let edges = [
            typed("metric", "table", "derives-from"),
            typed("metric", "table", "derives-from"),
            typed("policy", "table", "governs"),
        ];
        let lineage = trace(&bundle, &edges, "table", Direction::Down, EVERYTHING);
        assert_eq!(
            lineage.relatives,
            [
                Relative {
                    id: "metric".into(),
                    depth: 1,
                    via: "table".into(),
                    relationships: vec!["derives-from".into()],
                },
                Relative {
                    id: "report".into(),
                    depth: 2,
                    via: "metric".into(),
                    relationships: Vec::new(),
                },
            ],
            "a relationship of a concept that is not in the bundle leads nowhere"
        );
    }

    #[test]
    fn says_when_a_limit_left_something_out() {
        let bundle = bundle(&links(&[("a", &["b", "c"]), ("b", &["d"])]));
        let trace = |depth, concepts| {
            let limits = Limits { depth, concepts };
            let lineage = trace(&bundle, &[], "a", Direction::Up, limits);
            let ids: Vec<_> = lineage.relatives.into_iter().map(|r| r.id).collect();
            (ids.join(" "), lineage.truncated)
        };
        assert_eq!(trace(2, 3), ("b c d".into(), false));
        assert_eq!(trace(1, 3), ("b c".into(), true));
        assert_eq!(trace(2, 2), ("b c".into(), true));
        assert_eq!(trace(2, 1), ("b".into(), true));
    }
}
