---
type: Reference
title: Data Model
description: The Bundle, Concept, graph, index, and log shapes the Rust core computes and the frontend renders.
tags: [architecture, data-model, schema]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# Shapes

The [Rust core](tech-stack.md) computes these from [parsing](okf-parsing.md) and serializes them across the [IPC boundary](ipc-and-security.md) as JSON. These are the shared TypeScript types. The [React + TypeScript frontend](frontend-architecture.md) consumes that JSON directly against them:

```ts
interface Bundle {
  root: string;                // absolute path of the bundle root
  name: string;                // title of the root index.md, else its H1, else the directory name
  description: string | null;  // what the bundle covers and when to use it
  license: string | null;      // an SPDX expression, or the path of a license file
  okfVersion: string | null;
  odsfVersion: string | null;  // version of the design-system profile, if the root declares one
  extra: Record<string, unknown>;  // other root index frontmatter, preserved
  concepts: Concept[];
  indexes: IndexNode[];        // one per directory, parsed or generated
  log: LogEntry[];             // parsed log.md, newest first
  linkedFiles: string[];       // link targets that exist and are not concepts
  issues: Issue[];             // validation results
  confidence: "confident" | "candidate";
}

interface Concept {
  id: string;                  // path without .md, relative to the root, e.g. "tables/orders"
  type: string;                // a file without one is not a concept
  title: string;               // frontmatter title, else derived from the ID
  description: string;
  tags: string[];
  resource: string | null;
  changedAt: string | null;    // generated.at, else the timestamp of OKF 0.1
  timestamp: string | null;    // the OKF 0.1 field; read changedAt instead

  // Provenance, trust and lifecycle. Always in the payload: an absent family is
  // [] or null, so a consumer never branches on undefined.
  sources: Source[];               // where claims came from, with credibility signals
  usageWindow: UsageWindow | null; // frames every sources[].usageCount
  generated: Attribution | null;   // { by, at }: who wrote it, and when it last changed
  verified: Verification[];        // { by, at, current }: who has confirmed it
  status: string;                  // "stable" when absent; an unknown value stays as written
  supersededBy: string | null;     // as written; pathFields says where it leads
  staleAfter: string | null;       // as written
  staleAt: number | null;          // staleAfter in milliseconds, null when it does not parse
  computation: ComputationContract | null;  // only on type: Attested Computation

  extra: Record<string, unknown>;  // any other frontmatter keys, preserved
  body: string;                // raw markdown (rendered in the frontend)
  links: string[];             // concepts it leads to, from the body and from path fields
  externalLinks: string[];     // URLs, as written
  brokenLinks: string[];       // links that lead to nothing in the bundle, as written
  pathFields: PathField[];     // { field, path, conceptId }: frontmatter values that lead somewhere
  citedBy: string[];           // reverse of links (backlinks)
  degree: number;              // links.length + citedBy.length, for node sizing
}

interface GraphEdge { source: string; target: string; }  // derived from concepts[].links

interface Issue {
  code: string;                // the rule, such as "broken-link"; the names are stable
  level: "error" | "warning";
  path: string;                // the file, relative to the bundle root
  conceptId: string | null;    // present when the file is a concept
  message: string;
}

interface IndexNode {
  dir: string;                 // directory path relative to root ("" = bundle root)
  title: string;               // index.md H1, else the directory name; the root uses Bundle.name
  intro: string;               // the prose of the index without its title and list
  synthesized: boolean;        // true if no index.md existed and the core built one
  sections: IndexSection[];    // the index's headed groups, in document order
}
interface IndexSection { heading: string; entries: IndexEntry[]; }
interface IndexEntry {
  title: string;               // link text
  target: string;              // a Concept ID, or the path of a directory or a file
  description: string;         // the short blurb after the link, if any
  kind: "concept" | "directory" | "file";
}

// One date-grouped block of a parsed log.md, in file order (newest first).
interface LogEntry {
  date: string;                // the "## " heading verbatim, even if not ISO YYYY-MM-DD
  entries: string[];           // the bullet lines under that date, as raw markdown
}
```

# Notes

- **The core settles what older bundles mean.** OKF 0.2 replaced `timestamp` with `generated: { by, at }`, and the `# Citations` section with `sources`. The parser fills `changedAt` and `sources` from the older form when the newer one is absent. Everything downstream reads one field and never learns which version a bundle targets.
- **Studio derives trust and staleness rather than storing them.** A bundle cannot declare itself trusted. It records who confirmed a concept in `verified`, and Studio computes the tier (unverified, machine-confirmed, human-reviewed) from the `human:` prefix of the actor. Only a verification that is `current` counts: one from before the last change says nothing about the text a reader now sees. When either date cannot be read, the verification does not count. `generated` is authorship, not confirmation. The staleness check takes the time as an argument rather than reading the clock, so a test can pin it.
- **`status` is text, not a closed set.** OKF defines `draft`, `stable` and `deprecated`. The design-system profile adds `experimental`. Any other value stays as the author wrote it and does not count as current, so a filter for current knowledge never includes a state that Studio does not understand.
- **A path field keeps two forms.** The field itself holds the text of the author, and `pathFields` says where it leads. The reader can therefore show what is written and open the right page.
- **`linkedFiles` tells a file from a broken link.** A page may link to a query or an image in the bundle. The frontend has no file access, so the core lists the targets that exist.
- **A computation contract belongs to its type.** The parser assembles `runtime`, `parameters`, `computation`, `executor` and `attester` into `Concept.computation` only for `type: Attested Computation`. On any other concept they stay ordinary producer keys, and promoting them would invent a computation the bundle never declared. See [OKF parsing](okf-parsing.md) for what Studio checks about a run.
- **`extra` preserves producer keys** rather than dropping them, per the spec's extension contract. `Bundle.extra` contains the root `index.md` fields that the bundle has no field for, and `Concept.extra` does the same for a concept. Nested maps and lists retain their parsed order. A known key whose value has an unexpected shape, such as a `title` with a list in it, goes to `extra` too, so nothing that a page declares disappears.
- The frontend derives the edge list and the type-to-color map from `concepts`. The core does not dictate presentation (see [Frontend Architecture](frontend-architecture.md) for these derived/computed stores).
- IDs are the join key everywhere: links, backlinks, selection, and [navigation history](../features/navigation.md) all reference Concept IDs.
- **`indexes` carry `synthesized`** so the [navigation](../features/navigation.md) sidebar can mark which listings the core built for directories that lacked an `index.md`. The spec permits synthesizing one on the fly.
- **`log` preserves each date heading verbatim**, even a non-ISO one, so the [Log View](../features/log-view.md) renders it while [Validation](../features/validation.md) reports it separately. Tolerance and reporting stay decoupled.
