# OKF templates

Copy, fill, validate. The rules behind these shapes are in [spec.md](./spec.md). The table that picks a form for each fact (diagrams for topology, TeX for formulas, definition lists for terms) is in [SKILL.md](./SKILL.md).

Three habits hold in every example:

- **Links in a body are relative** (`customers.md`, `../tables/events.md`), because GitHub resolves a leading `/` against the repository root and serves a 404.
- **Paths in the frontmatter start with `/`** and count from the bundle root. Without the `/`, they count from the directory of the file.
- **Timestamps, versions, and actors with a colon are quoted.** Every YAML reader then sees the same text.

## Coverage inventory (the export/enrich work-list)

Before writing a single concept when producing from a source (`export`, `enrich`), enumerate the *whole* surface into a checklist and burn it down. This is what stops a producer at the front door. Enumerate the way the source lets you: a database's table list, an OpenAPI spec's `paths`, a wiki's page tree, a website's `sitemap.xml` plus its section and listing pages. One discovered unit is one row. Keep the list outside the bundle until every row is a concept or a recorded skip.

```markdown
# Coverage inventory: <source name> (<source root>), <N> units discovered
Discovery: <how the surface was enumerated, e.g. INFORMATION_SCHEMA, spec paths, sitemap.xml + section indexes>

- [ ] <unit> → <concept/path.md>          # one row per unit the source contains
- [ ] <unit> → <concept/path.md>
- [ ] <unit> → <concept/path.md>
- [~] <unit> → skipped: <reason>          # record skips; do not drop silently
```

`N` is the count of units the source actually contains, not a target you may round down. If enumeration found fifty, a bundle of a dozen files has not covered the source. The rows are whatever the source's units are (tables and views, API operations, wiki pages, or a site's articles, entries, and catalog items), grouped into concept folders by domain.

The inventory grows while you write: the entity pass (`enrich` step 4) appends a second section for the load-bearing names concepts use but never explain (technologies, organizations, products, people, standards, domain terms). Same discipline: every row ends as a concept or a recorded skip, and the mention itself is rewritten as a link.

```markdown
# Entities: <M> names mentioned but unexplained
- [ ] React → technologies/react.md              (mentioned in: expertise.md, articles/…)
- [ ] Wertarbyte GmbH → companies/wertarbyte.md  (mentioned in: career.md, projects/…)
- [ ] MCP → glossary/mcp.md                      (mentioned in: mcp-servers.md, articles/…)
- [~] GmbH → skipped: legal form, one glossary sentence at most, not load-bearing
```

## Claim ledger (for a revision)

A revision that must not change the meaning is checked claim by claim. Write one row per claim before you edit, and fill in the rest afterwards. Give it to whoever reviews the change; it does not go into the bundle.

```markdown
| Claim | Before | After | Status | Source |
| --- | --- | --- | --- | --- |
| Refund boundary | Refunds are excluded from revenue only after settlement. | Revenue excludes a refund after it settles. | reworded | net-revenue.md |
```

The status is `unchanged`, `reworded`, `added`, or `removed`. A style-only revision has only the first two. Every `added` claim names a source or a decision by the user.

## Concept document

````markdown
---
type: <descriptive, self-explanatory kind>
title: <human-readable name>
description: <one sentence>
resource: <canonical URI for the underlying asset>
tags: [<tag>, <tag>]
sources:
  - id: <stable-key>
    resource: <url, /path/in/the/bundle.md, or a description of a scope>
    title: <human-readable label>
    author: "<actor>"
    last_modified: "<YYYY-MM-DD>"
generated: { by: "<producer/version | human:id | process:id>", at: "<YYYY-MM-DDThh:mm:ssZ>" }
verified: { by: "human:<id>", at: "<YYYY-MM-DDThh:mm:ssZ>" }
status: stable
stale_after: "<YYYY-MM-DD>"
x-<producer>-<name>: <a key of your own>
---

# Schema

| Column | Type | Description |
|--------|------|-------------|
| `<col>` | `<TYPE>` | <meaning> |

# Examples

```sql
-- a representative query
```

A claim traced to one source carries a footnote keyed to that source's id.[^<stable-key>]

[^<stable-key>]: <source title>
````

`type` is the only required field. Drop any recommended field you cannot stand behind rather than guessing.

The trust fields are the ones most often filled in wrongly, so be strict about three of them. `generated.by` is the actor that actually wrote the content, which for agent-written knowledge is `<producer>/<version>` and never `human:<id>`. `verified` records a confirmation that happened, and it counts only while it is not older than `generated.at`; omit it rather than seeding it, because it is the sole input to the trust tier. `stale_after` is a real shelf life, not decoration; put it on the concepts that genuinely expire, or readers learn to ignore it everywhere.

## Bundle-root index.md

The one `index.md` with frontmatter. It describes the bundle, not a concept. Keep it when you regenerate the list below it.

```markdown
---
okf_version: "0.3"
title: Sales knowledge
description: Tables, metrics, and runbooks of the sales warehouse. Use it for questions about orders, customers, and activity.
license: CC-BY-4.0
---

# Datasets

* [orders_db](datasets/orders_db.md) - The transactional sales database.

# Tables

* [Orders](tables/orders.md) - One row per completed customer order.
* [Customers](tables/customers.md) - One row per customer account.

# Metrics

* [Weekly active users](metrics/weekly_active_users.md) - Distinct users with at least one qualifying event in a trailing 7-day window.
```

## Sub-directory index.md

No frontmatter below the root.

```markdown
# Tables

* [Orders](orders.md) - One row per completed customer order.
* [Customers](customers.md) - One row per customer account.
```

## log.md

No frontmatter, newest date first, one line per entry. The log is append-only: a correction is a new entry that supersedes the old one, never a rewrite. The merge-safe write protocol is under the `log` command in [commands.md](./commands.md).

```markdown
# Log

## 2026-06-03
* **Update**: Supersedes 2026-05-28; the column shipped as `loyalty_level`, not `loyalty_tier`.

## 2026-05-28
* **Update**: Added the `loyalty_tier` column to the orders schema.

## 2026-05-22
* **Creation**: Documented the orders table and its join to customers.
```

## Retired or moved concept

What stays at the old path, so that links and stored references keep working. `superseded_by` leads a reader to the current concept.

```markdown
---
type: Metric
title: Active customers (retired)
description: Replaced by weekly active users, which counts users and not accounts.
status: deprecated
superseded_by: /metrics/weekly_active_users.md
generated: { by: reference_agent/gemini-2.5-pro, at: "2026-06-01T09:30:00Z" }
---

Retired on 2026-06-01. It counted accounts, so a company with fifty users counted once.
Use [weekly active users](weekly_active_users.md).
```

For a concept that only moved, one sentence in the body is enough: where it is now.

## Worked example: a BigQuery table

`tables/orders.md`

````markdown
---
type: BigQuery Table
title: Orders
description: One row per completed customer order.
resource: https://console.cloud.google.com/bigquery?p=acme&d=sales&t=orders
tags: [sales, revenue]
sources:
  - id: dictionary
    resource: https://wiki.acme.example/sales/orders
    title: Sales warehouse data dictionary
    author: "team:data-platform"
    last_modified: "2026-05-20"
generated: { by: reference_agent/gemini-2.5-pro, at: "2026-05-28T14:30:00Z" }
verified: { by: "human:dpatel", at: "2026-06-02T10:15:00Z" }
---

# Schema

| Column | Type | Description |
|--------|------|-------------|
| `order_id` | STRING | Globally unique order identifier. |
| `customer_id` | STRING | Foreign key to [customers](customers.md). |
| `amount_usd` | NUMERIC | Order total in USD, tax included. |
| `created_at` | TIMESTAMP | When the order was placed (UTC). |

# Joins

Joined with [customers](customers.md) on `customer_id`. One customer has many orders.[^dictionary]

```mermaid
erDiagram
  customers ||--o{ orders : "customer_id"
```

# Examples

```sql
SELECT customer_id, SUM(amount_usd) AS lifetime_value
FROM `acme.sales.orders`
GROUP BY customer_id;
```

[^dictionary]: Sales warehouse data dictionary
````

Read the frontmatter as a consumer would. `generated.by` is an agent, so nothing here is hand-written. A `human:` actor confirmed it after the last change, which puts the concept in the **human-reviewed** tier. If an agent rewrites the concept tomorrow, `generated.at` moves past that confirmation, and the concept is **unverified** again without anyone touching `verified`. The source last changed before the table was documented, so the description still rests on its current text. The footnote is a join key into `sources`, not prose.

## Worked example: a metric

`metrics/weekly_active_users.md`. A metric is a concept whose body is its definition, not a schema.

````markdown
---
type: Metric
title: Weekly active users
description: Distinct users with at least one qualifying event in a trailing 7-day window.
tags: [engagement, growth]
sources:
  - id: defs
    resource: https://wiki.acme.example/metrics/engagement
    title: Engagement metrics definitions
generated: { by: reference_agent/gemini-2.5-pro, at: "2026-06-01T09:00:00Z" }
status: stable
stale_after: "2027-06-01"
---

# Definition

A user is "active" on a day if they emit at least one event in [events](../tables/events.md)
whose `event_name` is in the qualifying set. WAU on date D counts users active anywhere
in the trailing window:

$$
\mathrm{WAU}(D) = \left|\{\, u \mid \exists\, d \in [D-6,\, D] : \mathrm{active}(u, d) \,\}\right|
$$

The formula is the contract; the prose above says what "active" means.

# Examples

```sql
SELECT COUNT(DISTINCT user_id) AS wau
FROM `acme.app.events`
WHERE event_date BETWEEN DATE_SUB(@d, INTERVAL 6 DAY) AND @d
  AND event_name IN ('app_open', 'screen_view');
```

# Notes

Bot traffic is excluded upstream in [events](../tables/events.md). Do not re-filter here.[^defs]

[^defs]: Engagement metrics definitions
````

No `verified` key, so a reader places this in the **unverified** tier. That is the honest state for a definition an agent wrote and nobody has signed off, and it is exactly the signal that would be destroyed by adding a `verified` entry to make the bundle look better. `stale_after` says when somebody should check the definition again. It does not say that the definition is wrong from that day on.

## Worked example: a runbook

`runbooks/orders_pipeline_failure.md`. A process is a concept too.

```markdown
---
type: Runbook
title: Orders pipeline failure
description: Recover the orders ingestion pipeline when the daily load fails.
tags: [oncall, pipeline]
generated: { by: "human:rkm", at: "2026-06-10T17:45:00Z" }
verified: { by: "process:runbook-drill", at: "2026-07-01T03:00:00Z" }
status: stable
---

# When this fires

The `orders_daily_load` job reports a non-zero exit, or [orders](../tables/orders.md)
is missing yesterday's partition.

# Preflight

Confirm before touching anything:

- [ ] The job logs identify the failing stage
- [ ] The source export for yesterday actually completed
- [ ] No schema-change PR merged since the last green run

# Steps

1. If the source export is late, wait and re-run; do not backfill by hand.[^backfill]
2. If the schema changed, update [orders](../tables/orders.md) and the load config together.
3. Re-run `orders_daily_load` for the missing partition only.

# Escalation

Page the data-platform on-call if the partition is still missing after one re-run.

[^backfill]: Hand backfills bypass the dedupe stage and have produced double-counted revenue twice; see the 2026-03 incident review.
```

A human *wrote* this, but the only confirmation is by a process, so the tier is **machine-confirmed**, not human-reviewed. The tier is calculated from who confirmed, never from who wrote, because self-authorship is not review. `[^backfill]` matches nothing in `sources`, which is fine: a footnote is still an ordinary footnote in a concept that does not use keyed attribution. The validator in the OKF repository warns about it all the same.

## Worked example: a glossary

`glossary.md`. Term meanings are definition lists, not bullet prose; a caveat too small for its own `sources` entry is a footnote. The glossary is the home for a term whose whole story is one or two sentences; an entity with its own facts, history, or relationships graduates to its own concept (next example).

```markdown
---
type: Glossary
title: Sales terms
description: What the sales bundle's recurring terms mean, in one place.
tags: [sales, terminology]
generated: { by: reference_agent/gemini-2.5-pro, at: "2026-06-12T08:00:00Z" }
---

# Terms

Order
: A completed checkout. Draft carts are not orders.[^carts]

Lifetime value
: A customer's summed order totals, $\mathrm{LTV} = \sum_i \mathrm{amount\_usd}_i$,
  over [orders](tables/orders.md).

Active user
: Defined by [weekly active users](metrics/weekly_active_users.md); do not redefine
  per report.

[^carts]: Carts live in the app database and never reach the warehouse export.
```

## Worked example: an entity concept (the entity pass)

`technologies/react.md`. The shape the entity pass (`enrich` step 4) mints for a name the source uses but never explains, here one of thirty technologies a CV listed as bare text. What the source lacks, the concept supplies: a self-contained explanation from the entity's authoritative home and producer knowledge, then the entity's role *in this bundle*, linked both ways so the skills table's "React" cell now points here and this concept points back. `sources` says what each input contributed, and the footnotes show which sentence rests on which.

```markdown
---
type: Technology
title: React
description: The declarative UI library most of the portfolio's frontend work builds on.
resource: https://react.dev
tags: [frontend, library, javascript]
sources:
  - id: reactdev
    resource: https://react.dev
    title: react.dev, official documentation
  - id: cv
    resource: https://www.saschb2b.com/work
    title: Work, saschb2b.com, where the source names it
  - id: recalled
    resource: producer knowledge at 2026-07-16, not read from a source
    title: Producer knowledge
generated: { by: reference_agent/gemini-2.5-pro, at: "2026-07-16T09:00:00Z" }
---

React is a declarative JavaScript library for building component-based user
interfaces, maintained by Meta and a large open-source community. Components
describe their UI as a function of state; React reconciles changes against the
DOM.[^reactdev] Since React 19, the React Compiler handles memoization
automatically.[^recalled]

# Role in this bundle

The primary frontend library in [technical expertise](../expertise.md), used
across most [projects](../projects/synthwave-drive.md) and examined in articles
such as [React state management in 2026](../articles/react-state-management-2026.md)
and [React structure, then and now](../articles/react-structure-then-and-now.md).[^cv]

[^reactdev]: react.dev, official documentation
[^cv]: Work, saschb2b.com
[^recalled]: Producer knowledge, unverified against a source
```

The `recalled` entry is the pattern that matters here. The `resource` of a source may describe a scope that nobody can follow, which is what lets producer knowledge be declared and not quietly blended into sourced text. A reader can see which sentence came from the official docs and which came from the agent, and re-check only the second.

## Worked example: an external page mirrored as a reference

`references/ga4-export-schema.md`. The canonical shape for turning a webpage or external URL into a bundle concept (`/okf export <url>`). `resource` is the live URL, `generated.at` is when you fetched it, `generated.by` is what fetched it, and the body is a transformed summary, not a paste. Other concepts cite it.

```markdown
---
type: Reference
title: GA4 BigQuery Export schema
description: Google's reference for the tables and columns GA4 exports to BigQuery.
resource: https://support.google.com/analytics/answer/7029846
tags: [ga4, external, documentation]
sources:
  - id: ga4-schema
    resource: https://support.google.com/analytics/answer/7029846
    title: BigQuery Export schema
    author: "team:ga4-docs"
    last_modified: "2026-05-30"
    usage_count: 5000
usage_window: { from: "2026-06-01", to: "2026-06-30" }
generated: { by: reference_agent/gemini-2.5-pro, at: "2026-06-18T11:00:00Z" }
stale_after: "2027-06-18"
---

# Summary

GA4 exports one `events_YYYYMMDD` table per day into a per-property dataset.
Each row is one event, with nested `event_params` and `user_properties` records.

# Key points

* The export is append-only; intraday data lands in `events_intraday_YYYYMMDD`.[^ga4-schema]
* `event_timestamp` is microseconds since the Unix epoch (UTC).
* Cited by [events](../tables/events.md) and [weekly active users](../metrics/weekly_active_users.md).

[^ga4-schema]: BigQuery Export schema
```

A `references/` concept is an ordinary concept (it just happens to mirror something external), so it validates like any other and shows up in the graph. Keep the snapshot honest: `generated.at` plus the source URL tell a reader how to re-check it, `last_modified` says when the upstream page last changed, and `stale_after` puts a date on when the mirror should be fetched again. Summarize and cite rather than copying a third party's full text.

## Worked example: an attested computation

`computations/revenue_fy.md`. The shape to reach for whenever the bundle backs a *number* rather than a description. The point is the asymmetry: an agent may fill `parameters` and run this, but may not write or edit the SQL, and a deterministic attester checks afterwards that it did neither.

````markdown
---
type: Attested Computation
title: Revenue for fiscal year
description: Recognized revenue for a fiscal year, per Finance's definition.
sources:
  - id: rev-policy
    resource: https://wiki.acme.example/finance/revenue-recognition
    title: Revenue recognition policy
runtime: bigquery
parameters:
  - { name: year, type: integer, required: true }
executor:
  resource: /references/skills/run-on-bq.md
  receipt: [job_id, executed_sql, result]
attester:
  resource: /references/attesters/revenue.py
generated: { by: reference_agent/gemini-2.5-pro, at: "2026-06-20T22:53:05Z" }
verified: { by: "human:ahormati", at: "2026-06-25T09:00:00Z" }
status: stable
stale_after: "2027-06-20"
---

Recognized revenue follows the shipment date, not the order date.[^rev-policy]
Used by [monthly revenue](../metrics/monthly_revenue.md).

# Computation

```sql
SELECT SUM(amount_usd) AS revenue
FROM `acme.finance.recognized_revenue`
WHERE fiscal_year = @year;
```

[^rev-policy]: Revenue recognition policy
````

Long or generated SQL goes in a file instead: set `computation: /references/computations/revenue.sql` and drop the code block. Use one form or the other, never both.

`verified` says a human agreed the *definition* matches Finance's policy; it says nothing about any particular run, which is what the attester is for. The attester checks both halves: *provenance*, that the executed SQL equals this computation bound with the claimed `year`; and *fidelity*, that the number on display matches the receipt's result, read again by `job_id` and not copied out of the agent's prose.

## Worked example: a field report (a dated snapshot)

`ecosystem/adoption.md`. The shape for measured, time-sensitive knowledge: an ecosystem survey, a benchmark, a market reading, a dependency audit. Durable concepts state what is true; a field report states what was *measured*, so three things are load-bearing that other concepts omit: `status: draft` plus a `stale_after` on the date the reading should be retaken, the measurement date and the **instrument** named in the body, and claims phrased as readings rather than facts. State the instrument because it bounds the error: a count taken from self-announcements in a forum thread can undercount an ecosystem tenfold against a count taken from a topic index or registry, and a reader who knows which instrument produced the number knows what it can miss.

```markdown
---
type: Field Report
title: State of adoption
description: Who builds on the format as of August 2026, measured rather than claimed.
sources:
  - id: topic
    resource: "GitHub topic <format-topic> and per-repository metadata, read 2026-08-05"
    title: Repository metadata, read per project
    last_modified: "2026-08-05"
generated: { by: survey_agent/model-x, at: "2026-08-05T16:00:00Z" }
status: draft
stale_after: "2026-11-05"
---

# Read this as a dated snapshot

Every number below comes from a measurement taken on **2026-08-05**. Re-measure
before quoting; that is what the `stale_after` is for.

# The measured numbers

| Signal | Value on 2026-08-05 |
| --- | --- |
| Repositories on the topic | 108 |
| Registry entries | 479, from 395 authors |

# What the numbers do not support

Counting from self-announcements missed roughly an order of magnitude of this
ecosystem.[^topic] State which instrument produced a count, and expect it to
still be a floor.

[^topic]: Repository metadata, read per project
```

A reader filters field reports out of durable facts in one predicate (`status: draft` with a `stale_after`), and the expiry turns "is this still true?" into a date comparison. When the reading is retaken, replace the concept's numbers and move `generated.at` and `stale_after` forward; the old reading survives in git, not in the bundle.
