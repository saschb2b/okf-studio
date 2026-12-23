---
name: okf
description: Create, inspect, retrieve, author, revise, enrich, audit, repair, research, analyze change impact, migrate, validate, and maintain knowledge for AI agents as conformant Open Knowledge Format (OKF) bundles. Use for /okf commands; work on an existing OKF bundle; documentation of tables, datasets, views, metrics, runbooks, playbooks, APIs, schemas, or join paths; exports from catalogs, metadata, websites, URLs, or source code; and any knowledge an agent will read later. Apply implicitly when editing an OKF bundle so conformance, provenance and sources, generated and verified trust signals, freshness, log.md, indexes, and cross-links remain current. Tracks OKF v0.3, including attested computations and migration from v0.1 and v0.2.
---

# Open Knowledge Format (OKF)

OKF is an open, vendor-neutral format (v0.3) for the context an AI agent needs, represented as a *bundle*: a directory of Markdown files, each a *concept* (a table, dataset, metric, runbook, playbook, API, join path), kept in version control next to the code it describes. Just Markdown, just files, just YAML frontmatter. The format is the contract, so any producer can write a bundle and any consumer (an agent, a viewer, a search index) can read it with no SDK and no lock-in.

Use this skill two ways. Run a **command** on demand, or apply it **implicitly** whenever you shape knowledge an agent will read. The rules are in [spec.md](./spec.md), the steps per command in [commands.md](./commands.md), copy-paste starting points in [templates.md](./templates.md).

## Choose the method

Select the narrowest method that fits the intended outcome, and read its file before you start.

| User intent | Method |
| --- | --- |
| Answer a bounded question or trace known links | [inspect](./capabilities/inspect.md) |
| Gather evidence from several concepts, or explain why a search missed something | [retrieve](./capabilities/retrieve.md) |
| Plan a new bundle whose destination or concept map is unresolved | [create](./capabilities/create.md) |
| Add facts, citations, or relationships to existing knowledge | [enrich](./capabilities/enrich.md) |
| Review conformance or knowledge health without changing files | [audit](./capabilities/audit.md) |
| Fix a reproducible validation or health defect | [repair](./capabilities/repair.md) |
| Reconcile a bundle with evidence from outside | [research](./capabilities/research.md) |
| Find direct and downstream effects before a change | [change-impact](./capabilities/change-impact.md) |
| Plan a change of version, convention, layout, or identity | [migrate](./capabilities/migrate.md) |
| Turn accepted evidence into new concepts | [author](./capabilities/author.md), then [writing](./writing.md) |
| Improve existing prose without changing meaning | [revise](./capabilities/revise.md), then [writing](./writing.md) |

Load one at a time, because their boundaries differ: inspect is read-only, revise forbids knowledge changes, enrich permits sourced additions, and repair requires a reproducible defect. If a request spans several phases, run the methods in order and keep the stop conditions of each. Edits follow the scope that the user gave and the normal review of the host: a diff, a branch, a pull request.

## The one rule

**Every concept has YAML frontmatter that parses, with a non-empty `type`.** Everything else is recommended structure whose absence a consumer must tolerate.

Breaking the rule fails quietly. Since v0.3, a Markdown file without a `type` is not an error; it is simply not a concept, and readers skip it. One unquoted value with a colon and a space in it (`description: Orders: raw`) makes the YAML invalid and hides the whole page. Quote such values, and run the validator.

**What the optional fields are for.** They answer "should the agent believe this, and is it still true?": `sources` (what the knowledge derives from), `generated` and `verified` (who wrote it, who confirmed it), `status`, `superseded_by`, and `stale_after` (is it current), and the type `Attested Computation` (a computation an agent may run but never author).

**If you know v0.2**, two rules changed what a value means. A path field without a leading `/` counts from the directory of its file, no longer from the bundle root. And a confirmation counts only while its `at` is not older than `generated.at`, so rewriting a reviewed concept makes it unverified. Older bundles stay readable; `migrate` has the steps.

## Commands

Invoke as `/okf <command> [target]`. Each is detailed in [commands.md](./commands.md).

| Command | What it does |
| --- | --- |
| `init` | Create a bundle: a directory, a root `index.md` with `okf_version`, title, and description, a log, and the first concept folders. |
| `add` | Write one concept: a descriptive `type`, the frontmatter you can stand behind, `sources` and `generated`, a structured body. |
| `attest` | Define a sanctioned computation that an agent can run and have checked, but cannot rewrite. |
| `retire` | Deprecate, replace, or move a concept without breaking what refers to it. |
| `migrate` | Move a bundle from v0.1 or v0.2 to v0.3. |
| `enrich` | Turn a source (a dataset, an OpenAPI spec, a wiki, a website, docstrings) into concepts: enumerate its full surface, crawl authoritative docs for schemas, joins, and citations, then give every load-bearing name its own linked concept. |
| `link` | Connect concepts with Markdown links and name the relationship in the surrounding prose. |
| `index` | Refresh the `index.md` listings so an agent can navigate by progressive disclosure. |
| `log` | Append a dated `log.md` entry, newest first, one line each, so parallel producers merge without conflicts. |
| `validate` | Run the conformance check and the producer gate. |
| `health` | Inspect connectivity, navigation, provenance, freshness, duplication, and coverage without writing. |
| `retrieve` | Select evidence for a question, and say what was left out or conflicts. |
| `export` | Convert an existing source (a catalog, a schema export, a docs site, a URL) into a bundle that covers all of it, and pass the creation gate. The producer role. |
| `consume` | Read a bundle to answer a question. Start at `index.md`, follow links, weigh trust and freshness, tolerate anything missing. |

## Implicit mode

Apply OKF without being asked whenever knowledge is being shaped for an agent to read later:

- You are documenting a data asset (table, view, dataset, metric) or a process (runbook, playbook, incident guide) an agent will consult, or writing a deprecation notice, a join path, or a business definition it needs. Write it as a concept with a `type`, not loose prose.
- You are exporting or transforming metadata, a catalog, schemas, or docstrings for agent consumption. Emit a bundle, not a JSON blob or a wiki dump.
- You are editing an existing bundle. This is where bundles silently rot if you skip the bookkeeping:
  - **`generated`.** Refresh both `by` and `at` after a meaningful change. A mechanical edit (a link form, punctuation) leaves it alone; a prose rewrite refreshes it. When a different model writes the new sentences, `by` names that model.
  - **`verified`.** Add an event only for a confirmation that happened. Leave the earlier ones: they stop counting on their own once `generated.at` is newer. Only in a bundle that still declares v0.2 or earlier, remove a confirmation whose subject you changed.
  - **`log.md` and `index.md`.** Append one line under today's heading, never editing a past entry, and regenerate the affected index. Keep the frontmatter of the root index.
  - **Links and keys.** Add a link whenever you create a relationship. Keep keys that you do not know, and the form of values that you did not change.

**Guard.** OKF is for knowledge an agent reads, not human-only prose. A README, a blog post, or a design doc for people is not a bundle. When it is unclear whether an artifact is agent-facing, ask before converting it.

## Concept document at a glance

The path without `.md` is the identity: `tables/orders.md` is the concept `tables/orders`. `index.md` and `log.md` are reserved and never concepts.

- **Frontmatter.** `type`, then `title`, `description` (one sentence), `resource` (URI of the asset), `tags` (a YAML list), `sources` (each with a `resource`, plus an `id` when the body cites it), `generated: { by, at }`, `verified` (events with `by` and `at`), `status` (`draft|stable|deprecated`, absent means stable), `superseded_by`, and `stale_after`. Name keys of your own `x-<producer>-<name>`.
- **Timestamps.** A date-time with an offset (`"2026-06-30T14:00:00Z"`) or a date. Use the date-time for `generated.at` and `verified[].at`, because readers compare them.
- **Actors.** `<producer>/<version>` for an agent or tool, `human:<id>` for a person, `team:<id>` for a group, `process:<id>` for automation. Only `human:` gives the human-reviewed tier, so never write it for content an agent produced. That rule is what keeps the trust layer meaningful.
- **Body.** Headings, lists, tables, and fenced code over loose prose. Conventional headings are `# Schema`, `# Examples`, and `# Computation`. Attribute one claim with a footnote whose label is a source `id` (`...sharded daily.[^ga4-schema]`).
- **Links.** Relative in a body (`../tables/customers.md`), because GitHub resolves a leading `/` against the repository root and serves a 404. In path fields of the frontmatter, a leading `/` counts from the bundle root and reads the same in every version. The link is the edge; the prose around it says what the edge means.
- **External material.** A webpage becomes a concept under `references/<slug>.md` with `type: Reference` and its URL in `resource`. Absorb its *content*, not just its URL. A summary that defers to the live link is a stub.

## Pick the sharpest Markdown form

For a fact with inherent structure, a structured form is easier for an agent to read than prose, and it renders richly on GitHub and in OKF viewers. OKF bodies are CommonMark with GitHub tables and footnotes, and must not *depend* on more than that, so use the other forms where the source also reads well unrendered.

| The fact | Write it as | Not as |
| --- | --- | --- |
| Topology: joins, lineage, pipeline flow, states | A ` ```mermaid ` block; the edges are the data | A paragraph describing arrows |
| A formal definition: metric formula, threshold, window | TeX, `$…$` or `$$…$$`, with the meaning in words beside it | Pseudo-math in prose |
| Term meanings: a glossary, enum values, status codes | A definition list (`Term` then `: definition`) | Bullets shaped like "X - means Y" |
| A checklist with state | A task list (`- [x]` / `- [ ]`) | "Steps 1 to 3 are done" |
| Attribution of one claim to one source | A footnote whose label is a source `id` | A parenthetical URL, or a bare `[^1]` |
| Field-by-field facts: schemas, parameters | A table | Key-value prose |

Keep prose for meaning and reasoning. The worked examples in [templates.md](./templates.md) show each form in place.

## Validate

```sh
node okf-validate.mjs path/to/bundle --strict
```

Without `--strict` it fails only on what breaks conformance. With it, it is the producer gate: it also fails on broken links, orphans, pages that readers skip, and fields that readers have to ignore, each held to the version that the bundle declares. `--drift` compares index entries with descriptions after an edit. The levels and the rules are under `validate` in [commands.md](./commands.md).

**Validation checks form, not coverage.** A thin stub of a fifty-page site passes it clean. When you *produce* a bundle from a source, also pass the creation gate in [commands.md](./commands.md): every section covered, concepts with real depth, every load-bearing name decomposed into its own linked concept, and any crawl boundary recorded in `log.md`.

## With OKF Studio

[OKF Studio](https://github.com/saschb2b/okf-studio) is a desktop reader for bundles. This skill needs only files, but if tools named `studio_*` are present, the user has let agents connect (Settings, Agents; off by default). `studio_current` says which bundle and page the user has open, `studio_findings` what validation reports, `studio_impact` which pages depend on a page, and `studio_show` opens a page or its graph for the user. They read and show; edits stay ordinary file edits. Without them, use the files and do not mention Studio.

## Files and source

[spec.md](./spec.md) (the v0.3 reference), [commands.md](./commands.md), [templates.md](./templates.md), [writing.md](./writing.md) (how concept prose helps its reader), [capabilities/](./capabilities/) (the methods above), and [okf-validate.mjs](./okf-validate.mjs) (the checker, without dependencies).

The specification is published at [open-knowledge-format/open-knowledge-format](https://github.com/open-knowledge-format/open-knowledge-format/blob/main/SPEC.md), started by Google Cloud. The copies in the `GoogleCloudPlatform` organization are older versions. OKF is before 1.0 and may still change; re-check the specification rather than inventing what it defers.
