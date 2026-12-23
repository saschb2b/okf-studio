use crate::Bundle;
use serde_json::json;

/// Stable revision shared by projections and semantic exports. The prefix is
/// part of the serialized format.
///
/// It covers what the authors wrote and leaves out the findings, because the
/// wording of a check says nothing about the content.
pub fn bundle_fingerprint(bundle: &Bundle) -> String {
    let mut state = String::new();
    push_part(&mut state, &bundle.name);
    push_part(
        &mut state,
        bundle.okf_version.as_deref().unwrap_or_default(),
    );
    let mut concepts = bundle.concepts.iter().collect::<Vec<_>>();
    concepts.sort_by(|left, right| left.id.cmp(&right.id));
    for concept in concepts {
        for value in [
            concept.id.as_str(),
            concept.concept_type.as_str(),
            concept.title.as_str(),
            concept.description.as_str(),
            concept.timestamp.as_deref().unwrap_or_default(),
            concept.resource.as_deref().unwrap_or_default(),
            concept.body.as_str(),
        ] {
            push_part(&mut state, value);
        }
        for value in concept
            .tags
            .iter()
            .chain(&concept.links)
            .chain(&concept.external_links)
            .chain(&concept.broken_links)
        {
            push_part(&mut state, value);
        }
        for value in [
            json!(concept.extra),
            json!([concept.sources, concept.usage_window]),
            json!([concept.generated, concept.verified]),
            json!([concept.status, concept.superseded_by, concept.stale_after]),
            json!(concept.computation),
        ] {
            push_part(&mut state, &value.to_string());
        }
    }
    for index in &bundle.indexes {
        push_part(&mut state, &index.dir);
        push_part(
            &mut state,
            if index.synthesized {
                "synthesized"
            } else {
                "authored"
            },
        );
        for entry in index.sections.iter().flat_map(|section| &section.entries) {
            push_part(&mut state, &entry.target);
            push_part(&mut state, &entry.title);
        }
    }
    format!("okf-health-revision-{:016x}", fnv1a(state.as_bytes()))
}

fn push_part(state: &mut String, value: &str) {
    state.push_str(&value.len().to_string());
    state.push(':');
    state.push_str(value);
    state.push('|');
}

fn fnv1a(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf29ce484222325, |hash, byte| {
        (hash ^ u64::from(*byte)).wrapping_mul(0x100000001b3)
    })
}
