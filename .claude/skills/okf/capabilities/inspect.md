# Inspect an OKF bundle

Shared rules are in [spec.md](../spec.md), [commands.md](../commands.md), and [templates.md](../templates.md). Open one only when this task needs it.

## Trigger

Use this capability to answer a question about an existing bundle, explain a concept, or trace a relationship. It proposes no edits.

## Required inputs

- The bundle root.
- The question.
- A concept or a few search terms, when known.

## Method

1. Read the root `index.md`: what the bundle covers, which version it declares, and where the question belongs.
2. Find the concept by path, title, description, or tag. Search the bodies only when that finds nothing. When the answer needs evidence from several places, continue with [retrieve](./retrieve.md).
3. Read only the concepts that the answer needs, frontmatter included.
4. Follow explicit links when the question asks about lineage, dependencies, or a procedure.
5. Separate what the bundle says from what you infer, and name what is missing.

## Result

The answer first. Then the concepts it rests on, with their trust tier, status, and freshness where these limit the answer. A short question gets a short answer.

## Stop conditions

Stop when the evidence supports the answer. Ask when several concepts match and choosing one would change the answer.

## Completion checks

- Every factual claim points to a concept that you read, or to an explicit link.
- Nothing from outside the bundle is presented as if the bundle said it.
- No file changed.

## Worked example

For "How is net revenue calculated?", read the metric, follow its input link, and name the linked mismatch runbook. Report the formula and the path, not an invented owner.

## Adversarial example

If two revenue definitions conflict, do not choose the newer-looking one as authoritative. Report the conflict and what is missing to decide it.
