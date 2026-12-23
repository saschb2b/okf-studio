# Map change impact

Shared rules are in [spec.md](../spec.md) and [commands.md](../commands.md). Open one only when this task needs it.

## Trigger

Use this capability before you rename, move, deprecate, or materially change a concept, field, metric, relationship, or operational instruction.

## Required inputs

- The concept that changes, by its path.
- The proposed change, in meaning or in structure.

## Method

1. Read the target. Its path is its identity: links, path fields, and references from outside the bundle depend on it.
2. Find the direct dependents: every link and every path field (`resource`, `sources[].resource`, `computation`, `executor.resource`, `attester.resource`, `superseded_by`) that leads to the target. A search for its filename finds both forms of a path.
3. Follow the dependents one step further where the change reaches them.
4. Search for mentions without a link: the title, a column, a formula, a term, an index entry.
5. Separate what you observed from consumers that you only infer.
6. List the changes that have to follow, in order. Do not make them yet.

OKF Studio can answer steps 2 and 3 through its agent connection ([SKILL.md](../SKILL.md) says how to tell whether it is there).

## Result

The target and the change, the direct dependents, the dependents behind them with the path that leads there, mentions without a link, inferred risks, and the indexes to regenerate.

## Stop conditions

Stop when the target is ambiguous. Stop before you edit until the user has accepted the extent of the change.

## Completion checks

- Links and inferred effects are visibly distinct.
- Runbooks and indexes are included, not only schemas.
- A path that disappears has a stub that points to its replacement (the `retire` command).
- Nothing changed before the map was complete.

## Worked example

Before renaming `refunded_usd`, name the net-revenue formula and the refund-audit runbook as separate dependents.

## Adversarial example

A search without matches does not prove that nobody uses the concept. Say where you looked and what you could not see.
