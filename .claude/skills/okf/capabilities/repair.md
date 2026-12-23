# Repair deterministic OKF defects

Shared rules are in [spec.md](../spec.md) and [commands.md](../commands.md). Open one only when this task needs it.

## Trigger

Use this capability when a finding can be reproduced and its repair needs no judgment about the domain. It is not a general rewrite mode.

## Required inputs

- The findings to repair, with their evidence.
- The permission to edit the bundle.

## Method

1. Reproduce each finding, normally with the validator.
2. Decide whether the repair is mechanical. Quoting a value, correcting a path, adding the leading `/`, moving a date heading, and refreshing an index entry are. Choosing a `type`, a replacement, or a reviewer is not.
3. Leave out what needs judgment, and say what the decision is.
4. Make the smallest edit. Keep unknown keys, types that the producer defined, comments, and the form of values that you did not repair.
5. Run the validator on the whole bundle, and show the diff.

A repair of format, links, or indexes does not change what a concept says, so it does not move `generated.at`.

## Result

A diff in which every hunk belongs to a finding, and the output of the validator before and after.

## Stop conditions

Stop when a finding no longer reproduces, when the repair needs knowledge of the domain, or when it would touch a file outside the bundle.

## Completion checks

- Every edit traces to a selected finding.
- Unrelated formatting and prose are unchanged.
- The findings are gone, or the remaining ones are named.

## Worked example

Quote a `description` that contains a colon, which made the whole page unreadable, and leave its unknown `x-acme-tier` key and its producer-defined type as they are.

## Adversarial example

Do not "clean up" an entire folder while repairing one broken link. Broad rewrites hide what a reviewer has to check.
