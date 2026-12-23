# Author an OKF concept

Read [writing.md](../writing.md) before you draft. Open [spec.md](../spec.md), [commands.md](../commands.md), or [templates.md](../templates.md) only when the task needs it.

## Trigger

Use this capability when accepted evidence or an accepted plan is ready to become one or more new concepts. Use [create](./create.md) first when the destination, the concepts, or the sources are still unresolved.

## Required inputs

- The path of each new concept.
- The reader job of each concept: who reads it, and to decide or do what.
- A source or a decision by the user for every factual claim.
- The relationships, and the place in the navigation.

## Method

1. Read the concepts next to the destination, so that you neither repeat nor contradict them.
2. Inventory the required claims, qualifiers, citations, links, and exact terms.
3. Choose the shape of the information, and draft the smallest complete set of concepts.
4. Compare every final claim with the inventory. A gap without support becomes a question, not a sentence.
5. Write the files, the index entries, and the log entry. Run the validator with `--strict`, and give the user the diff.

## Result

The new concepts with their frontmatter, links, index entries, and a log entry, and a list of what stayed open.

## Stop conditions

Stop before drafting when the destination, the reader job, or the authority for a fact is unclear. Stop before writing when the concept would duplicate existing knowledge and nobody decided which one stays.

## Completion checks

- Each concept answers its reader job from the opening.
- Every factual claim maps to evidence or to a decision by the user.
- `generated.by` names the actor that wrote the text, and `verified` is absent unless somebody confirmed it.
- No new concept is an orphan.

## Worked example

Turn an accepted refund-audit plan and cited operational evidence into a runbook that states the mismatch condition first, keeps the settlement qualifier, and links the revenue metric. Add its index entry in the same change.

## Adversarial example

A source calls a workflow "industry leading" without comparative evidence. Do not copy that claim into the concept. Keep the observable facts about the workflow and omit the promotion.
