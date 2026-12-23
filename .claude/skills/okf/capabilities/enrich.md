# Enrich existing OKF knowledge

Shared rules are in [spec.md](../spec.md), [commands.md](../commands.md), and [templates.md](../templates.md). Open one only when this task needs it.

## Trigger

Use this capability to add missing context, provenance, links, examples, ownership, or operational guidance to existing concepts without replacing supported knowledge. To turn a whole source into concepts, use the `enrich` command.

## Required inputs

- The concepts to enrich, and the objective.
- The evidence: what it is, where it comes from, and when it was read.

## Method

1. Read the target concepts and the concepts next to them in the graph.
2. Inventory the current claims and their provenance.
3. Compare the evidence with the existing facts, and flag conflicts.
4. Draft the smallest addition that makes the requested knowledge usable.
5. Follow [writing.md](../writing.md) for new or substantially revised prose, then compare the existing and the added claims.
6. Do the bookkeeping: `sources`, `generated`, links, the index entry, and `log.md`. Then run the validator with `--strict`.

## Result

The edited files as a reviewable diff, plus a short account: which claims are new and what supports them, which conflicts are open, and what you did not change. Without a request to edit, show the change first.

## Stop conditions

Stop when evidence conflicts with the bundle and no authority resolves it. Stop before a broad rewrite when a bounded addition satisfies the request.

## Completion checks

- Existing supported claims are intact or explicitly superseded.
- New factual claims cite a source or are labeled as a decision by the user.
- `generated` names who wrote the addition. Nobody added a `verified` event that did not happen.
- Links and index entries follow the changed graph.

## Worked example

For conflicting revenue concepts, add an owner or a request for a decision, and keep both definitions with their provenance instead of merging them silently.

## Adversarial example

A source says "industry standard" without a stable reference. Do not turn it into a fact of the bundle. Record it as unverified evidence, or omit it.
