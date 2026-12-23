# OKF commands

Each command is a verb over a bundle. They share one invariant: when a command finishes, `node okf-validate.mjs <bundle>` still passes. The rules behind the steps are in [spec.md](./spec.md), and ready-to-edit templates are in [templates.md](./templates.md).

## `init`: start a bundle

Create the skeleton an agent can navigate from the first file.

1. Choose the bundle root, ideally a directory in version control next to the code or data it describes (for example `knowledge/sales/`).
2. Write a root `index.md` with the metadata of the bundle: `okf_version: "0.3"` (quoted, or YAML reads a number), a `title`, and a `description` that says what the bundle covers and when to use it. An agent with several bundles picks one by that sentence. Add `license` when the bundle leaves your hands. This is the only `index.md` with frontmatter.
3. Create the first concept folders by domain (`tables/`, `datasets/`, `metrics/`), not by file type.
4. Add a `log.md`, without frontmatter, with a single `Creation` entry dated today.

Touches: `index.md`, `log.md`, the directory tree. Validate before moving on.

## `add`: write one concept

Add a single concept document. Resist documenting ten assets at once; one good concept beats ten stubs.

1. Pick the path. The path is the identity, so `tables/orders.md` is the orders table. Never name a concept file `index.md` or `log.md`.
2. Pick a descriptive `type` (`BigQuery Table`, `Metric`, `Runbook`). Self-explanatory beats clever; there is no registry. A file without a `type` is not a concept, and readers skip it silently.
3. Fill the recommended frontmatter you can stand behind: `title`, a one-sentence `description`, the canonical `resource` URI, and `tags` as a YAML list. Name a key of your own `x-<producer>-<name>`, because a later version of OKF can define any other name.
4. Record provenance and trust (spec sections 5 and 7).
   - `generated: { by: <actor>, at: "<now>" }` names who wrote it: `<producer>/<version>` for an agent, `human:<id>` for a person, `process:<id>` for automation. Write the time as a date-time with an offset.
   - List what it derives from under `sources`, each entry with a `resource`, plus an `id` when the body cites it.
   - Set `status` when it is not `stable`, and `stale_after` when the content has a known shelf life.
   - Add `verified` only for a confirmation that happened. Writing `human:` for agent-written content silently inflates the trust tier.
5. Body it with structural Markdown. Use `# Schema` for a column or field table and `# Examples` for a query or request. Attribute a single claim with a footnote whose label is a `sources` entry id (`...sharded daily.[^ga4-schema]`). Give each fact its sharpest form (the table in [SKILL.md](./SKILL.md)).
6. Link out to the concepts this one relates to (see `link`), and add it to the directory's `index.md` (see `index`).
7. Append a `log.md` `Creation` entry.

Touches: the new concept file, its directory `index.md`, `log.md`.

## `attest`: define a computation an agent may run but not write

Use this when a bundle backs a *number* rather than a description, and the risk is an agent inventing plausible SQL instead of running the sanctioned query. The full contract is spec section 10.

1. Give it its own concept, `type: Attested Computation`, so one definition can back a metric, a dashboard, and a report.
2. Declare `runtime` (`bigquery`, `postgres`, `dbt`, `python`, `Looker`). It is required, and it decides how everything else is interpreted.
3. Declare `parameters`, each with a `name` and a `type`. `required` is `false` unless you say otherwise. These are the only things an agent may fill.
4. Supply the computation exactly once: either one code block in the section `# Computation` (short, reviewed with its contract), or a file in `computation: /path/from/the/root.sql` (long, generated, or shared with other tools).
5. Declare the `executor` (`resource` for run instructions, `receipt` for the fields a run must return as evidence) and the `attester` (`resource` for deterministic code, **no LLM**, that turns a receipt into a verdict). Without an attester, no reader may call the value attested.
6. Add the usual trust frontmatter. `verified` says the definition matches policy; it does not say any particular run was honest. That is what attestation is for, and they are not interchangeable.

**The line that makes this worth anything.** An agent MAY supply values for the declared parameters. It MUST NOT author or edit the computation. The attester checks *provenance* (what ran equals the stored computation bound with the claimed parameters) and *fidelity* (the reported number matches the source of the receipt, read again by job ID and not trusted from the agent's prose).

Touches: one new concept, the computation file if external, `index.md`, `log.md`.

## `retire`: deprecate, replace, or move a concept

Deleting a file breaks every link and every stored reference to it. Leave something at the old path instead.

- **Replace.** Keep the file, set `status: deprecated`, and set `superseded_by: /path/to/replacement.md`. Say in the body what changed and why. Without a replacement, leave `superseded_by` out.
- **Move or rename.** Write the concept at the new path. At the old path, keep a short concept with `status: deprecated` and `superseded_by` set to the new path ([templates.md](./templates.md) has the stub).
- **Delete** only what nothing refers to, or what must not exist.

Then point the links of current concepts at the replacement, regenerate the affected `index.md` files, and append a `**Deprecation**` entry to `log.md`.

Touches: the retired concept, its replacement, the concepts that link to it, `index.md`, `log.md`.

## `migrate`: move a bundle to v0.3

An older bundle stays readable, so this is not urgent. It is worth doing, because a v0.1 bundle lacks the fields that let a reader decide whether to believe it, and because the paths of a v0.2 bundle resolve only by a fallback.

**From v0.2:**

1. Declare `okf_version: "0.3"` in the root `index.md`, and add a `title` and a `description`.
2. Run `node okf-validate.mjs <bundle> --strict`. It names each path field that resolves only from the bundle root. Add the leading `/`.
3. Give each date-time an offset. If the time zone is unknown, ask instead of assuming UTC.
4. Turn a scalar `tags: sales, orders` into the list `[sales, orders]`. Remove frontmatter from every `log.md`.
5. Add `superseded_by` to each deprecated concept that has a replacement.
6. Leave `verified` alone. Where every confirmation is older than `generated.at`, the concept is now unverified, and the validator lists it. That is a finding for whoever reviews the bundle, not something to repair by moving a date.

**From v0.1, first:**

1. Every `timestamp: <ISO>` becomes `generated: { by: <actor>, at: "<the same time>" }`. The work is naming the actor honestly: `<producer>/<version>` if an agent wrote the content, not `human:<id>`. Where the model was never recorded, say so in the version slot (`agent/unknown`) and do not guess one.
2. Every `# Citations` section becomes `sources` entries, each with `resource` and `title`, plus an `id` for the ones that the body cites. Turn the citations in the text into footnotes, then delete the section.
3. Do not backfill `verified`. A confirmation that never happened is worse than none, because it is the field that separates reviewed knowledge from generated knowledge.
4. Add `status` and `stale_after` only where they are real. A blanket review date teaches readers to ignore the field.

Then do the steps for v0.2, and record the migration in `log.md`, including what you left unverified. The migration itself does not change what a concept says, so it does not move `generated.at`.

Touches: every concept that has an old form, the root `index.md`, `log.md`.

## `enrich`: turn a source into concepts

Follow the pattern of the reference producer: an inventory, then three passes over it (metadata, web, entity). Use this when pointing the skill at a real dataset, an OpenAPI spec, a wiki space, a website, or a tree of docstrings.

1. **Walk the source exhaustively, before writing anything.** Enumerate *every* unit the source contains, not the ones that happen to be linked from its front door: every table and view in a dataset, every path in an OpenAPI spec, every page in a wiki. For a website, the landing page is an entry point, never the scope. Discover the full surface from `sitemap.xml` and `robots.txt`, then from every section and listing page (a blog index, a projects index, an archive, a catalog), following pagination to the end.

   Write the enumeration down as an explicit inventory (a checklist of unit and intended concept path; see [templates.md](./templates.md)) and burn it down. A source with fifty pages yields an inventory of fifty rows; ending with three is the signature of stopping at the front door. The inventory is not frozen: the entity pass (step 4) appends a second section for the names that surface while writing, and both sections must be burned down before the gate.
2. **Metadata pass.** For each unit in the inventory, write one concept from the source's own metadata alone: a `type`, the frontmatter you can derive mechanically (`title`, `description`, `resource`), and a `# Schema`.
3. **Web pass.** Treat the inventory's URLs (and any seed URLs) as authoritative documentation. Fetch each, follow outbound links that look authoritative for the concepts you have, and for each page either enrich one or more existing concepts, or mint a standalone `references/<slug>.md` concept (`type: Reference`), or skip it *and record the skip*. Record what you read as `sources` entries, giving each an `id` and, where the page reports them, the signals `author`, `last_modified`, and `usage_count`.

   Completeness is the goal and the bounds are guardrails, not stopping points. Cap the page count and restrict the hosts so the crawl cannot wander, and when a limit leaves inventory rows uncovered, list what remains in `log.md` and do not call the source done. Silent truncation is the failure this command exists to prevent.
4. **Entity pass: every name gets a home.** Coverage follows the source's own units, so it inherits the source's depth, and sources routinely *name* things they never *explain*. A CV lists thirty technologies and seven employers in a table; a docs site drops terms like "MCP" or "agent skill" and moves on. Sweep every concept body for those load-bearing names (technologies, organizations, products, people, standards, domain terms), record each in a second inventory section, and give each its own concept in a domain folder (`technologies/`, `companies/`, `glossary/`).

   - *Fill the gap.* The source's silence about an entity is the reason this pass exists, never a reason to skip it. Use the rest of the source, the entity's own authoritative home (its official site or spec, whose URL is the concept's `resource`), and your own knowledge. `sources` names what each contributed. Producer knowledge gets its own entry whose `resource` describes a scope and is not a URL, so a reader can tell sourced from recalled.
   - *Explain the entity in the source's context*, not as an encyclopedia entry: what it is in a paragraph or two, then its role here, linked both ways. The career concept's "Wertarbyte GmbH" cell links to the company concept, and the company concept links back to the roles, projects, and articles that involve it.
   - *Rewrite the mentions as you go.* A bare name in a table or list becomes a link. Check at write time that every path you link is a real file, by listing the directory and not from memory. A deliberate link to a concept you are about to write is fine.
   - *Granularity.* A term whose whole story is one sentence lives in a definition list inside a glossary concept. Anything with its own facts, history, or relationships gets its own file.
   - *Recursion.* The entity set is the closure over names the *source* uses. Names that only appear inside minted entity concepts stay plain prose unless the concept is unintelligible without them (then one more ring, recorded in `log.md`).
5. **Wire the graph.** Add cross-links between concepts you now know are related (foreign keys, derivations, dependencies), naming each relationship in prose.
6. **Generate indexes and a log**, then validate, and run the creation gate under `export` before calling the bundle done.

Touches: many concept files, a `references/` subtree, `index.md` at each level, `log.md`. This is the heaviest command; do it in slices and validate between slices.

## `link`: assert a relationship

Connect two concepts and say what the connection means.

1. In a body, default to a relative target, counted from the linking file's directory: `customers.md` for a sibling, `../tables/customers.md` across directories. A leading `/` counts from the bundle root and is just as valid, but GitHub resolves it against the repository root and serves a 404. After moving a file, run the validator; it reports the links that the move broke.
2. In a path field of the frontmatter (`superseded_by`, `computation`, `executor.resource`, a `sources[].resource` inside the bundle), default to a leading `/`. Nobody clicks these on GitHub, and a value with a `/` reads the same in v0.2 and v0.3. Without it, the value counts from the directory of the file.
3. Put the relationship in the prose around the link, not in the link. ``Joined with [customers](customers.md) on `customer_id` `` says what the edge means; the link alone does not.
4. Link to *concepts*. A link to an `index.md`, a directory, or an image is valid, but it is no edge of the graph, so it does not rescue an orphan.
5. Percent-encode a space (`my%20concept.md`), and match the case of the filename. Paths are case-sensitive.
6. A broken link is tolerated, not an error, so linking ahead of a concept you have not written yet is fine. Note it in `log.md` if you want to come back.

Touches: the source concept's body.

## `index`: refresh progressive disclosure

Keep each directory's `index.md` current so an agent can choose where to descend without reading everything.

1. For each directory, list its concepts as a bulleted set of links, grouped under headings, each with the `description` from the concept's frontmatter.
2. An `index.md` has no frontmatter, except the one at the bundle root. When you regenerate that one, keep its frontmatter exactly as it is. The format requires this, because it holds the version, the title, and the description of the bundle.
3. Regenerate the affected `index.md` whenever you add, rename, retire, or re-describe a concept in that directory. A stale index is the most common drift.

Touches: one or more `index.md` files.

## `log`: record a change

Append a dated entry so readers can see what moved. This skill treats the log as append-only history, and writes it so that parallel producers (branches, worktrees, concurrent agents) can touch the same `log.md` without merge conflicts.

1. Use a `## YYYY-MM-DD` heading (required), newest first. If today's heading already exists, add your bullet under it and do not mint a second one; otherwise insert the heading at the top of the file, directly below the `#` title when there is one. A log has no frontmatter.
2. Lead the entry with a bold word by convention: `**Creation**`, `**Update**`, `**Deprecation**`.
3. Keep each entry to a single self-contained line. Git merges line by line, so a one-line entry survives any merge whole, while a multi-line entry can be split between the two sides.
4. Write one batched entry per unit of work, at the end of it, not a bullet per file touched. Fewer writes into the contended top of the file means fewer chances to collide.
5. Never edit or delete a past entry, and never reflow or re-wrap existing lines while you are in the file. A correction is a new dated entry that names and supersedes the earlier statement (`**Update**: supersedes 2026-05-22; the join key is customer_id, not email.`).
6. Log meaningful changes (a new concept, a schema change, a deprecation), not every typo.

Because past entries never change, the only contended region is the top of the file, and git can resolve concurrent additions there mechanically. In a repo where parallel work touches the same bundle, declare a union merge for logs once, in the repo root `.gitattributes`:

```
log.md merge=union
```

Union merging keeps both sides' lines with no conflict markers, which is exactly right for one-line append-only entries, but it is line-based: when both sides minted the same date heading it leaves a duplicate, and it can leave date headings out of order. After a merge, repair structure without touching history: fold bullets under one heading per date and re-sort headings newest first, moving lines but never rewording or dropping them. The validator warns about both.

Touches: `log.md`, plus `.gitattributes` once per repo.

## `validate`: check conformance

Run the script, then read the findings with judgment.

```sh
node okf-validate.mjs path/to/bundle            # what a tolerant reader needs
node okf-validate.mjs path/to/bundle --strict   # the producer gate
node okf-validate.mjs path/to/bundle --drift    # after editing descriptions
```

| Level | Meaning | Exit code |
| --- | --- | --- |
| `error` | The bundle does not conform | 1 |
| `gate` | A producer has to act on it. Without `--strict`, the same finding is a `warn` | 1 with `--strict` |
| `warn` | Worth a look | 0 |
| `info` | True, and not a mistake | 0 |

**Errors** are the few things that break conformance: frontmatter that is not valid YAML, a key that occurs twice, a missing closing `---`, frontmatter in a `log.md` or in an index below the root, and a log heading that is not a date. The usual cause of the first is an unquoted value with a colon and a space in it. One such value hides the whole page from every reader.

**Gates**, with `--strict`:

- *Connectivity.* A **broken link** or index entry (the target is not in the bundle) and an **orphan** (a concept without a link to or from another concept). Readers tolerate both. A producer resolves them, because an agent that follows links cannot cross the first or arrive at the second. A path field that leads to a concept counts as a link.
- *Not a concept.* A Markdown file without a `type`. The bundle conforms, but no reader sees the page, and it is nearly always a mistake. A name in capitals, such as `README.md`, only warns.
- *Unusable fields.* What readers have to ignore: a source without `resource`, `generated` without `by`, an event in `verified` without `by` and `at`, an unknown `status`, a timestamp that is none, a path field that leads nowhere, `superseded_by` without `status: deprecated`, and an `Attested Computation` without a `runtime` or a computation. Each rule applies only from the version that introduced it, so a bundle that declares `"0.2"` is not held to 0.3, and one that declares `"0.1"`, or nothing, to neither.

**Warnings** point at values that readers see differently than you wrote them (text cut off by ` #`, an unquoted number as a title, `tags` that are not a list), at an identity that is not an actor, at a footnote that matches no source, and at log dates that are double or out of order.

**Information** needs a decision, not a repair: a concept is past its `stale_after`, or it is unverified because every confirmation is older than the last change. Do not fix either by moving a date.

**Drift** (`--drift`) compares each index entry with the concept's `description`. It is an option because an entry may paraphrase. Its moment is right after you changed a description, when a stale entry keeps advertising the old claim.

### Validate against more than one reader

Passing this script is not the same as rendering everywhere. Two differences bite in practice:

1. **Link form.** GitHub resolves a leading `/` against the repository root and serves a 404. Write relative targets in bodies (see `link`).
2. **Version.** A reader that still follows v0.2 counts every confirmation, whenever it happened, and resolves bare path fields from the bundle root. A leading `/` satisfies both versions.

Before publishing, open the bundle in the GitHub web view and in one OKF viewer, and click a link in each.

## `health`: inspect knowledge quality

Use this when the question goes beyond conformance: is the bundle complete, connected, current, and easy to find things in? It reads and reports; it changes nothing.

1. Run the validator with `--strict --drift` and keep its output as the deterministic part.
2. Read the root `index.md`, the section indexes, and the frontmatter of the concepts in scope. Open a body only to verify a suspicion.
3. Look for what a script cannot decide: two concepts that define the same thing, a section that the index does not explain, a claim without a source, a confirmation that nobody renewed after a rewrite, a term that many concepts use and none defines.
4. Report each finding with the file, the evidence, and its kind: a **fact** (the validator or the file shows it) or a **judgment** (a reader could disagree). Do not call a judgment an error.

### The findability audit

Connectivity says an agent *can* reach every concept. It does not say a reader with a question *will*. To audit findability, construct questions from distinct personas (the sceptic with an existing tool, the newcomer, the security reviewer, the lawyer, the operator) and walk each one mechanically: match the persona's own vocabulary against the routing text a stranger sees, hop only where that text points, and check whether the destination answers. Do not walk it from memory of where things are; the author's knowledge of the bundle is exactly what the audit must exclude.

Classify every failure as one of three, because each has a different fix:

1. **An answer with no inbound trail.** The content exists, and no concept on the persona's natural path links toward it. Fix the linking concept, not the answer.
2. **An answer with no routing vocabulary.** The content exists and the index lines never use the words the persona would scan for. Fix the index descriptions.
3. **No answer.** The question is in scope and nothing covers it. Write the concept.

Keep the root index lean while doing this: it routes to sections, and the section indexes carry the persona vocabulary. Stuffing every keyword into the root defeats progressive disclosure without helping anyone.

## `retrieve`: select evidence and explain the route

Use this when a question needs evidence from more than one place, or when a search missed something that you expected.

1. **Pick the route by the kind of question.** A name or a path: open it. A term: search titles, descriptions, and tags first, then bodies. A relationship ("what depends on", "where does this come from"): start at the concept and follow links and path fields in both directions; a search for its filename finds the inbound ones. An overview: read the indexes. A point in time: read `log.md` and the version history.
2. **Read enough.** A section that lacks its context (a unit, a scope, an exception) is not evidence yet. Read the whole concept, and the concept that defines its terms.
3. **Check whether it counts** (see `consume`): the status, the trust tier, and the review date.
4. **Look once for a contradiction** by searching for other concepts on the same subject.
5. **Answer with paths.** Cite the concept and the section behind each claim. Name what you left out, what conflicts, and what the bundle does not say. When the necessary evidence is missing, say so and do not fill the gap from memory.

## `export`: produce a bundle from a source

The producer role: turn an existing source into a bundle. The source can be structured (a data catalog, a metadata export, a schema registry) or prose (an internal docs site, a wiki, a webpage, or a set of external URLs).

**Structured sources.**

1. Map each entity to a concept path and a `type`.
2. Translate the entity's metadata into frontmatter (`resource` is the link back into the source system) and a `# Schema` body.
3. Run `enrich` to add what the raw export lacks.
4. Emit the tree, indexes, and a `log.md`, then validate.

**External URLs and webpages.** `/okf export <url>` is a supported path, and it is what the web pass of the reference agent does. OKF fits it well: `resource` holds the page URL, `sources` records provenance with its signals, and the body is just Markdown.

1. **Map the whole surface first, then fetch.** `export <url>` means the *source behind that URL*, not only the single page at it. When the URL is one page (a lone article), one page becomes one concept. When it is a site or section root (a homepage, a docs root, a blog, a portfolio), it is the entry point to many concepts: enumerate the full surface the way `enrich`'s first step does (`sitemap.xml`, `robots.txt`, and every section and listing page) into an explicit inventory before writing anything, then drive the fetch from that inventory. A multi-section site captured as a handful of concepts from the homepage's featured links is a *failed* export, not a small one: it silently drops most of the knowledge the user asked to preserve.
2. **Place it the canonical way.** Mirrored external material lives at `references/<slug>.md` with `type: Reference` (other descriptive types like `Web Page` or `API Reference` are fine). Set `resource` to the canonical URL and `generated.at` to when you fetched it, with `generated.by` naming the agent that did. Where the page states them, carry `last_modified` and any usage figures onto the matching `sources` entry; they are what let a reader weigh one mirrored page against another. If the page is documentation for a concept you already have, enrich that concept instead of, or in addition to, minting a new `references/` concept.
3. **Extract the substance; do not summarize-and-link.** The bundle must stand on its own, because an agent reads it *instead of* the live site, so the knowledge has to be *in* the concept. Fetch the unit's own page (a section listing gave you the inventory, not the content) and pull the actual material across: the enumerated points, the steps, the definitions, the tables, the numbers, the code, the argument. A body that is a one-sentence summary plus a link back to the source is a **stub**. The knowledge still lives on the web, and the concept is a bookmark. The `resource` URL and the `sources` entries are provenance for re-checking a moving target, never a substitute for the content. (Copyright still applies: re-express the substance in your own structure and do not copy a third party's full prose verbatim, but "four patterns exist, see the link" is not extraction; name and explain the four patterns.)
4. **Transform while you extract.** Re-express as structural Markdown, not raw HTML-to-Markdown noise, and upgrade form: a paragraph describing a flow becomes a ` ```mermaid ` fence, a formula written out in words becomes TeX, a terms section becomes a definition list, an enumerated set becomes a list or table.
5. **Decompose what you extracted.** Run `enrich`'s entity pass: every load-bearing name the concepts now use (each listed skill, employer, product, standard, or undefined domain term) gets its own linked concept, enriched past the source when the source never explains it.
6. Record the source URL as a `sources` entry, and link related pages to each other so the result is a graph, not a pile.
7. Generate indexes and a `log.md`, then validate.

**Caveats to record in the bundle itself.** A webpage is a moving target, so the concept is a dated snapshot; `generated.at`, the source's own `last_modified`, and a `stale_after` when the material has a known shelf life are how a reader re-checks it later. Bound a multi-URL crawl with a page cap and an allowed-hosts list, so it cannot wander the open web. Respect the source's terms and copyright: prefer summarizing and citing over copying a third party's full text, and keep provenance explicit so a reader can tell what is original and what is borrowed.

**The creation gate: pass it before you call an export done.** Conformance is not completeness. The validator will happily pass a three-file stub of a fifty-page site. Run this review yourself before declaring the bundle finished, and if any line fails, the export is not done: widen the crawl from the inventory and fill the gaps.

- **Coverage.** Every row of the discovery inventory is either a concept or a recorded skip with a reason. The concept count is in the same order of magnitude as the discovered-unit count; a large multi-section source that yielded a dozen files did not cover the source. Every top-level section is represented. For a site that means its profile or CV, every project, every article, and every entry of each listing or catalog, not only the items featured on the front page.
- **Depth (self-contained).** Each concept carries the source's actual substance, re-expressed as structural Markdown (the enumerated points, steps, schema, definitions, data, and code), so an agent can answer a real question about the unit from the concept alone, offline. Test each concept: could an agent act on it without opening `resource`? If the honest answer is "no, follow the link," extract more. A folder of stubs is a bookmark list, not a bundle.
- **Decomposition (every name has a home).** No concept leaves the names it relies on bundled and unexplained. Pick any entity a body names (a technology in a skills table, an employer in a CV row, a product, a standard, a domain term the source never defines) and the bundle answers "what is this, and what is its role here?" one link away, in that entity's own concept. A list of thirty bare technology names with no links is the signature failure: coverage reproduced the source's *breadth*, but the bundle stopped exactly where the source stopped instead of supplying the depth the source itself lacks. The entity section of the inventory is burned down, and the mentions themselves are rewritten as links.
- **Graph, with no dead ends.** Concepts that relate are cross-linked with the relationship named in prose. `node okf-validate.mjs <bundle> --strict` passes, so there is no orphan, no broken link, and no page that readers skip.
- **Provenance.** Every mirrored page has its `resource` URL, a `generated: { by, at }` recording who fetched it and when, and a `sources` entry. Nothing carries a `verified` event that did not happen.
- **Navigation.** Each directory's `index.md` lists its concepts, the root `index.md` reaches every section, and its `description` tells an agent when to use the bundle.
- **Boundary recorded.** If bounds (page cap, host allowlist, `robots.txt` exclusions, paywalled or JS-only pages) left parts of the source uncovered, name them in `log.md` so the gap is visible instead of implied-complete.

The output of either path is a plain directory you can commit, tar, or drop into a larger repo.

## `consume`: read a bundle to answer a question

The consumer role. Be forgiving by design (the format requires it).

1. Start at the root `index.md`. Its `description` says whether this is the right bundle, and its `okf_version` which fallbacks apply (spec section 12.1). Descend from there, opening only the branches the question needs.
2. Follow links to assemble the relationships (a metric to its source tables, a table to its joins).
3. Tolerate everything optional: missing fields, unknown `type` values, unknown keys, broken links, missing indexes. Never refuse a bundle over them.
4. Read the trust and lifecycle signals before relying on a concept, and pass them on:
   - **Trust.** Count only confirmations whose `at` is not older than `generated.at`. None means unverified, only non-`human:` actors mean machine-confirmed, and a `human:<id>` means human-reviewed. Older ones are history: "reviewed before the last change".
   - **Status.** `deprecated` is history. Follow `superseded_by` and answer from the replacement. A value that OKF does not define is not current either; show it as it is.
   - **Freshness.** Past `stale_after`, or with a date that does not parse, say that the content is due for a check. That does not make it false.
5. **When two concepts disagree**, prefer a current one over a deprecated one, then the higher trust tier, then the one that is not stale. Say that they disagree and why you chose. If that decides nothing, give both and do not pick the newer one on its date alone.
6. **When the answer is a number from an `Attested Computation`**, supply parameter values, run it through its executor, and run its attester. Do not write a query of your own, not even to repair one. If you cannot run it, show the computation with the values and say that it did not run. If the attestation fails, give the reason and not the number.
7. If you also modify the bundle while answering (correcting a fact, adding a source), you have become a producer too: refresh `generated`, append to `log.md`, update the `index.md`, and validate.
