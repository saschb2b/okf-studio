# Audit OKF knowledge health

The steps are under `health` in [commands.md](../commands.md), with the findability audit. Open [spec.md](../spec.md) only when a finding depends on a rule of the format.

## Trigger

Use this capability for a read-only review of conformance, navigation, connectivity, provenance, freshness, duplication, or coverage.

## Required inputs

- The bundle root and the scope of the audit.
- The version that the bundle declares, because it decides which rules apply.

## Method

1. Run the validator with `--strict --drift`. Its findings are the deterministic part.
2. Read the indexes and the frontmatter in scope, and open only the bodies that a suspicion needs.
3. Look for what a script cannot see: duplicate definitions, claims without a source, sections that no index explains.
4. Group the findings by rule, and rank them by what they cost a reader.
5. Separate errors of conformance from judgments. Change nothing.

## Result

A list of findings. Each one has the file, the evidence, its kind (fact or judgment), its effect on a reader, and the repair if there is an obvious one.

## Stop conditions

Stop and start again when the bundle changes during the audit. Stop before you present a speculative repair as a fact.

## Completion checks

- Somebody else can reproduce every finding from the evidence.
- Unknown types and unknown keys are not reported as defects.
- Broken links and disconnected concepts are separate findings.
- No file changed.

## Worked example

Report a missing dashboard target and an unlinked retention note as separate findings. The first is a fact. Whether the second needs a link depends on how the bundle wants to be navigated.

## Adversarial example

An old `generated.at` is not an error. A passed `stale_after` is what the producer said about the concept, so report it as their statement and not as your judgment. Report the trust tier as the bundle records it: unverified means that nobody confirmed the current text, not that it is wrong. Never add a `verified` event, or move a date, to make a finding go away.
