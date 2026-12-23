---
type: Feature
title: Lineage
description: Trace filtered dependencies and downstream impact across bounded hops, then explain how any two concepts connect.
tags: [feature, graph, traversal, lineage, relationships, reliability]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# User job

A reader needs answers that one-hop backlinks cannot give. What does this concept depend on, and what could it affect? How does it connect to another concept? The right-docked Lineage panel keeps the active concept in view. Beside it, the panel presents a structured traversal for readers who need names and reasons beyond the graph picture.

# Filters

One control set applies to both lineage trees and path search:

- **Direction** selects upstream dependencies, downstream impact, or both. Upstream follows links from the active concept. Downstream follows concepts that cite it.
- **Relationship** selects all relationships, portable links, or one namespaced type from the active [Advisory Profiles](advisory-profiles.md). A portable link is a Markdown link in the text, or a [path in the frontmatter](../reference/okf-spec-summary.md#links-and-paths) that leads to a concept. Known and unknown relationship types remain selectable.
- **Reliability** selects every state, only current concepts, or concepts that need caution. Studio derives the state from [Reliability and Lifecycle](reliability-and-lifecycle.md) metadata. The state stays advisory, and is not an OKF validity judgment.

Portable links remain complete when the bundle declares no profile, or when a profile report is unavailable. A typed relationship can add a label and inverse to a portable link. Metadata-only or missing-target annotations remain visible as warnings instead of becoming hidden graph authority.

# Traversal states and bounds

Each tree row names the concept, relationship label, and derived reliability state. Incoming rows use the profile's inverse label when one exists.

The tree grows one level at a time, so each concept is expanded where it is closest to the active one. A concept within reach is therefore never cut off because a longer route came to it first. Traversal uses deterministic title and identity ordering with these fixed ceilings:

| Bound | Limit | Visible result |
| --- | --- | --- |
| Depth | 6 hops | The last expanded row says how many relationships were omitted by the depth limit. |
| Distinct expanded concepts | 200 per tree | The row where the budget stops names the omitted count. |
| Relationships from one hub | 40 | The hub says that its local limit was reached and names the omitted count. |
| Path search | 1,000 visited concepts | Search reports the inspected count and asks for narrower filters or a closer target. |

A relationship that returns to an ancestor renders as **Cycle**. A diamond branch already expanded elsewhere renders as **Shown**. These reference leaves do not expand again or inflate the distinct-concept count. A typed relationship whose target is absent renders a disabled **Missing target** row. No cycle, hub, missing target, or budget stop looks like a complete dead end.

# Explained paths

The target picker finds the shortest route under the current direction, relationship, and reliability filters. Each step names whether the traversal followed an outgoing or incoming edge, and shows its relationship label. For example, `Outgoing · Supports` or `Incoming · Supported by`. If no route matches, the panel says that the result is filter-specific rather than claiming the concepts are globally disconnected.

The path engine uses breadth-first search, keeps the same typed-edge overlay as the trees, and never visits a missing concept. Selecting any real row or path step opens that concept through the workspace's shared navigation.

# Unlinked mentions

The final section retains the existing bounded discovery signal: another concept's complete title appears in the active description or body without a link. It uses case-insensitive whole-title matching, excludes short names and existing links, and makes no semantic claim beyond the literal mention.

# Security and failure states

The panel derives lineage in the frontend, from the already parsed, folder-grant-bound `Bundle` and the bounded profile report. It does not read the filesystem, call the network or write. The Rust core has the same walk for the [agent connection](agent-connection.md), which works without a webview. Profile loading and failure are explicit. Portable traversal continues. Missing active concepts render an instruction state. Empty filtered sections name the filter result rather than showing an ambiguous blank panel.

# Verification

Pure tests cover upstream and downstream chains, shortest paths, cycle references, diamond reuse, and depth. They also cover hub and node budgets, typed filters, missing targets, reliability filters, directed path explanations, and exhausted path search. The core and the frontend run the same [shared cases](../architecture/testing.md#shared-test-cases) for the distance between concepts. Story states cover the complete filter and path flow, caution-only empty results, and the narrow dock. A full-app journey opens the panel from the status bar, selects a typed relationship, explains a path, changes direction, and verifies the resulting empty state.

Related behavior: [Concept Reader](concept-reader.md), [Typed Relationships](typed-relationships.md), [Graph View](graph-view.md), [Navigation](navigation.md), and the original [Lineage & Traversal proposal](../proposals/lineage-and-traversal.md).
