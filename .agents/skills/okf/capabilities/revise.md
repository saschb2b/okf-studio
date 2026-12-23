# Revise OKF writing without changing meaning

Read [writing.md](../writing.md) before you edit. Open [spec.md](../spec.md) or [templates.md](../templates.md) only when structure or conformance is in scope.

## Trigger

Use this capability when an existing concept contains the needed knowledge but its prose is indirect, repetitive, vague, or poorly shaped. Use [enrich](./enrich.md) when the user wants new facts, decisions, citations, or relationships.

## Required inputs

- The concepts to revise.
- The reader job, and what about the writing should improve.
- Examples of the house style, when the bundle has one.

## Method

1. Read the target concepts, and only as much around them as the style needs.
2. Inventory every claim, qualifier, citation, link, formula, code block, and exact term. The claim ledger in [templates.md](../templates.md) has the form.
3. Revise structure and prose without adding or removing meaning.
4. Compare the claims before and after, and give each one a status.
5. Edit the accepted concepts, run the validator, and show the diff with the ledger.

A rewrite of the prose is a change to the content, so it refreshes `generated`, and `generated.by` names who wrote the new sentences. Earlier confirmations then no longer count, and that is right: nobody confirmed the new sentences.

## Result

The revised concepts, and a ledger in which every claim is `unchanged` or `reworded`.

## Stop conditions

Stop and continue with [enrich](./enrich.md) when the edit needs a new fact, removes a supported claim, resolves a contradiction, or changes the target of a citation. Stop when neither the bundle nor the user settles the language or the style.

## Completion checks

- Facts, numbers, qualifiers, citations, links, formulas, code, and domain terms are all still there.
- The opening answers the reader job directly.
- The ledger accounts for every claim before and after.

## Worked example

Replace a generic introduction of a retention job with what it deletes and when, and keep the exact statement that a legal hold stops it.

## Adversarial example

The original says a timeout is usually 30 seconds. Do not rewrite it as a 30-second guarantee. The qualifier carries operational meaning.
