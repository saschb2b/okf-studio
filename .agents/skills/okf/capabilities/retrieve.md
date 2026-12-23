# Retrieve bounded OKF evidence

The routes and the steps are under `retrieve` in [commands.md](../commands.md). Open [spec.md](../spec.md) only when the question depends on a rule of the format.

## Trigger

Use this capability when an answer needs evidence from several concepts, when the reader has to know how it was found, or when a search missed something. A known concept that only needs reading is a case for [inspect](./inspect.md).

## Required inputs

- The question and the bundle root.
- Filters, such as a type, a tag, or "current knowledge only".
- A limit on how much may be read, when there is one.

## Method

1. Sort the question: a name, a term, a relationship, an overview, or a point in time. Take the route that fits.
2. When a search finds nothing, try the words of the bundle (its indexes, its glossary) before you conclude that the answer is not there.
3. Read the section and the context that defines its terms. Note the path and the heading of each piece of evidence.
4. Check status, trust tier, and freshness of each concept, and search once for a contradiction.
5. For a relationship, keep the link apart from what the prose around it says the link means.
6. When evidence is absent, filtered out, conflicting, or too large to read, say which of these it is. Do not fill the gap from memory.

## Result

The answer, with a concept named inline where that helps the reader to tell claims apart. A diagnosis also has the route, the evidence with paths, what was left out and why, the conflicts, and the decision to answer or to abstain.

## Stop conditions

Stop when the evidence that would decide the question is not in the bundle, when the filters remove all of it, or when a necessary concept does not fit into the limit.

## Completion checks

- Every claim about the bundle rests on a section that you read.
- Omissions and unresolved conflicts are visible.
- No file changed.

## Worked example

For "What depends on the revenue metric?", search the bundle for links and path fields that lead to the metric, cite the linking report sections, and state that an OKF link does not by itself prove causality.

## Adversarial example

A newer `generated.at` is not authority. A higher trust tier is evidence: when two concepts conflict, prefer the one that a person confirmed after its last change, and say that this is why. Never treat an unverified concept as false. If two policy sections conflict and nothing in the bundle sets a precedence, give both and choose neither.
