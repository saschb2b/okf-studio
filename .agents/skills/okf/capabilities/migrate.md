# Plan an OKF migration

The steps for a new OKF version are under `migrate` in [commands.md](../commands.md), and the changes between versions in [spec.md](../spec.md), section 13.

## Trigger

Use this capability for a change of schema, convention, layout, or identity that affects many concepts: a new OKF version, a new directory layout, a new key. Small defects belong to [repair](./repair.md).

## Required inputs

- The current and the target version or convention.
- How many concepts there are, and who reads them.
- What must keep working meanwhile, and how to go back.

## Method

1. Establish the current state from the files, not from what the root index declares.
2. Count the affected concepts by searching the frontmatter, without reading every body.
3. Define the transformation, what it must not change, and the exceptions.
4. Plan bounded batches. After each one, compare the number of concepts, their paths, and the output of the validator.
5. Rehearse on a branch or a copy.
6. Follow [writing.md](../writing.md) only for prose that the migration changes, not for mechanical edits.

## Result

A plan: the source and the target version, the affected concepts, old and new paths, the batches, the checks after each batch, the exceptions, and the way back.

## Stop conditions

Stop when the target rules are unavailable, when a path cannot be mapped to its new one, or when there is no way back.

## Completion checks

- Every path that changes leaves a stub, or a reason why it does not.
- A mechanical batch does not move `generated.at`, and adds no `verified` event.
- The checks before and after can be run by somebody else.
- The plan does not assume that all bodies fit into one context.

## Worked example

For 10,000 concepts, derive the affected sets from the frontmatter, migrate in batches on a branch, and compare counts, paths, links, and validation after each batch.

## Adversarial example

"Move everything to the latest format" names no target. Name the version, and say what changes for the readers, before anything moves.
