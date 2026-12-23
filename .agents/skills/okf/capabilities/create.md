# Create an OKF bundle plan

Shared rules are in [spec.md](../spec.md), [commands.md](../commands.md), and [templates.md](../templates.md). Open one only when this task needs it.

## Trigger

Use this capability when the user wants a new bundle, or a new bounded knowledge area, and its destination or its concepts are not settled. Do not treat an existing bundle as a writable template unless the user selected it as the destination.

## Required inputs

- The destination directory.
- The audience, and the questions that the bundle must answer.
- The sources, or a clear statement that there are none yet.

## Method

1. Confirm the destination, and keep examples separate from facts about the target.
2. Inventory the sources, what each one can support, and the questions that no source answers. When a source has many units, enumerate all of them (the coverage inventory in [templates.md](../templates.md)).
3. Propose concept paths, types, and links. A path is an identity, so choose names that can stay.
4. Plan the root `index.md` and the way from it to every section. Draft its `description`, which tells an agent when to use the bundle.
5. Check the plan against the specification before you write a file.
6. When the plan is accepted, write the concepts with [author](./author.md).

## Result

A plan: destination, scope, concept paths with types and relationships, the source inventory, and the open questions. Create the files when the user asked for the bundle, not when they asked for a plan.

## Stop conditions

Stop when the destination is ambiguous or overlaps an existing bundle unexpectedly. Stop when an essential fact has neither a source nor a decision by the user.

## Completion checks

- The plan has a root index and connected concepts.
- Proposed facts keep their provenance.
- Missing inputs are questions, not invented content.

## Worked example

Use a commerce bundle only as a structural example for a support-quality bundle. Reuse the pattern of metrics and runbooks, never the commerce facts.

## Adversarial example

"Create it somewhere convenient on my computer" does not name a destination. Ask for a directory instead of choosing one silently.
