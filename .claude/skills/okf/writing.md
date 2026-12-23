# Writing OKF concepts

Use this file only when you write or revise the prose of a concept. The OKF specification still decides conformance. These rules decide whether the prose helps its intended reader.

## Establish the reader job

Name the reader and the question or decision the concept supports. Open with the answer or governing fact. Do not announce that an explanation follows.

Match the bundle's language and established register. Keep exact terminology from standards, APIs, legal text, formulas, code, and attributed quotations. When the bundle has no clear house style, use plain professional prose with concrete subjects and verbs.

## Preserve knowledge

Inventory claims before drafting or revision. Keep each fact, number, qualifier, uncertainty marker, citation, link, formula, code sample, and domain term unless the accepted task explicitly changes it. Distinguish sourced facts, user decisions, inferences, and unknowns.

Carry that distinction into the frontmatter rather than only into the prose. A sourced fact gets a `sources` entry and, where one sentence rests on one source, a footnote keyed to that entry's `id`. An inference or something you supplied from your own knowledge gets its own `sources` entry whose `resource` is a scope descriptor rather than a link, so a reader can tell recalled from read. Refresh `generated` when you change what the text says.

Leave the `verified` events in place. A reader of v0.3 counts only the events that are not older than `generated.at`, so an outdated confirmation stops counting on its own and stays as history. A bundle that still declares v0.2 or earlier has no such rule. There, remove an event whose subject you changed, because it vouches for text that nobody checked.

A style-only revision cannot add or remove a factual claim. Route either change through enrichment and attach evidence. A shorter result that loses knowledge is wrong.

## Choose the information shape

Use prose for reasoning and causal explanation. Use a table for field-by-field facts, a definition list for terms, a task list for stateful steps, a Mermaid diagram for topology, and TeX for formal definitions. Do not turn connected reasoning into a decorative list. Do not add a heading or bold label merely to make a short concept look substantial.

## Edit the draft

- Start at the point. Remove throat-clearing and chatbot narration.
- Prefer a named subject and active verb over abstract claims of value.
- Replace vague authority with a named source or remove the claim. "Widely regarded" is not a `sources` entry; a URL, a bundle path, or an explicit scope descriptor is.
- Remove repeated conclusions, summary echoes, inflated significance, and generic closing claims.
- Use transitions only when they carry logic.
- Vary sentence length without clipping the prose into fragments.
- Avoid em dashes, decorative tricolons, and the inflated "not just X, but Y" cadence.

Phrase matches are clues, not bans. A quotation or established term stays exact. Technical density is acceptable when the reader job requires it.

## Reconcile the result

Compare the final draft with the claim inventory. Classify every claim as unchanged, reworded, added, or removed. Confirm that citations and links still support the same claims and targets. Surface any semantic change instead of hiding it as editing.

## Examples

Weak:

> This powerful feature provides a robust and seamless way to manage knowledge. It is important to note that it also improves collaboration.

Useful:

> A pull request keeps an agent's edits out of the main branch until a person has read the diff. The bundle on that branch never holds a claim that nobody accepted.

Wrong revision:

> Refunds are excluded from revenue.

The source says refunds are excluded only after settlement. Removing that qualifier changes the metric and fails the preservation check.

Correct revision:

> Revenue excludes refunds after settlement.
