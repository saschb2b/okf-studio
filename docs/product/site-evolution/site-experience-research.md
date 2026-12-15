---
type: Research Brief
title: OKF Studio Site Experience Research
description: Evidence and recommendations for evolving the one-page launch site into a scalable product site.
tags: [product, site, ux, information-architecture, research]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-15T01:36:00Z }
---

# Question

How should the OKF Studio site explain the current product and accommodate future capabilities without turning its homepage into a longer feature catalogue?

# Conclusion

The homepage should show a reader opening a bundle, tracing a link and checking the source of a claim. Product pages explain individual features. Workflow pages connect those features to tasks. Documentation, releases and downloads need permanent links.

# July 2026 homepage audit

The 2026-07-19 review covered the former one-page site at 1440 by 900 and 390 by 844. It found 29 equal-weight cards before the visualization, reader, ODSF, and download sections. At the narrow viewport the document measured 18,051 pixels, about 21 viewport heights. The page remains usable, but scanning cost rises with every shipped capability.

The structure creates several product problems:

* **The product has no dominant story.** Search, Git, graph views, tabs, hover previews, settings, and Markdown rendering receive comparable visual weight. A visitor must infer which combination defines Studio.
* **The format precedes the job.** The first substantial section explains OKF and ODSF before the site has shown why a person would use Studio. Existing users may value that detail. A new visitor first needs the product outcome.
* **Mobile navigation removes orientation.** Below 640 pixels the text links disappear, leaving the brand and Download action. The CSS describes every omitted destination as one scroll away, but the page is now too long for that assumption.
* **The page is the content database.** Feature copy, navigation, release metadata, screenshots, and page composition live together in a 518-line `index.astro`. A new capability requires another homepage decision instead of a clear choice among homepage, product detail, workflow, documentation, or changelog.

The site showed the graph, reader and ODSF views. Evidence inspection and Git appeared only in the copy.

## Visual audit findings

| Severity | Autonomy | Finding | State |
| --- | --- | --- | --- |
| Glaring | Judgment | At 640 pixels and below, primary navigation links are hidden without a replacement menu. Narrow-screen visitors lose every orientation path except Download. | Remains for the implementation pass. |
| Untidy | Judgment | Twenty-nine equal feature cards flatten the product hierarchy. Unrelated capabilities use the same container and spacing, so visual repetition substitutes for semantic grouping. | Remains; the contract replaces the grids with the knowledge-work loop and focused proof. |
| Untidy | Judgment | Evidence inspection and Git lacked screenshots. | Keep screenshot captions limited to visible features. |
| Untidy | Judgment | The narrow page becomes about 21 viewport heights because every desktop card becomes a full-width list item. The page reflows, but its information hierarchy does not adapt. | Remains; moving detail to routes removes the structural cause. |

The narrow page fit the viewport horizontally. The review did not cover 320-pixel reflow, keyboard traversal, focus or slow connections.

# What the product now needs to explain

The [product overview](../overview.md) and [reading workflows](../personas.md) define the main tasks. A reader opens a bundle, follows links and checks the evidence behind a page.
# Comparative evidence

The review used current first-party product sites and one primary UX reference. The review inspected the sites on 2026-07-19.

| Source | Observed structure | Implication for Studio |
| --- | --- | --- |
| [Zed](https://zed.dev/) | The homepage selects a few differentiators and links to dedicated AI, Git, parallel-agent, roadmap, release, extension, and documentation pages. | Keep the homepage selective. Give a coherent capability family its own destination when it needs proof or explanation. |
| [Obsidian](https://obsidian.md/) | The core product, Sync, Publish, Canvas, plugins, help, changelog, and roadmap have separate routes. Local-first trust is part of the core product story. | Separate the desktop product from adjacent formats and resources. Treat local-first behavior as a reason to choose Studio, not a minor feature. |
| [Cursor](https://cursor.com/) | The homepage leads with task outcomes and routes technical depth to product, cloud-agent, automation, model, context, changelog, and documentation surfaces. | Describe the work a visitor can finish before listing implementation detail. Keep changing technical detail out of the main narrative. |
| [GitHub Copilot](https://github.com/features/copilot) | A local product-family navigation separates editor, agent, CLI, business, tutorial, and plan surfaces. | Group features by the tasks readers perform. |
| [Raycast](https://www.raycast.com/) | The homepage routes into focused product pages, a store, a manual, developer material, and a changelog. | Extensible products scale through catalog and detail structures. Studio should reserve that pattern for future integrations without advertising a marketplace it does not have. |
| [Anytype](https://anytype.io/) | The homepage spends more space on privacy, ownership, composition, views, and performance than on a complete feature inventory. | The local-first trust model deserves a visible narrative block supported by concrete boundaries. |
| [Nielsen Norman Group, Progressive Disclosure](https://www.nngroup.com/articles/progressive-disclosure/) | The initial view should carry core information while secondary features remain reachable through a clear hierarchy. The guidance applies to information-rich sites and becomes more important on small screens. | Keep the product promise and primary actions in the first layer. Move capability detail to predictable second-level pages instead of hiding it or appending it below the fold. |

# Patterns worth adopting

## One homepage claim

The homepage should show how a concept and its links fit together. Product pages can explain validation, exports and version history in detail.

## Two ways into product depth

Capability pages and workflow pages answer different questions. Product pages explain what a system does and where its boundaries are. Workflow pages help someone recognize their own task. Both can refer to the same underlying capability record without duplicating its canonical description.

## Stable resource destinations

Documentation, releases, roadmap, and GitHub should not compete with product sections in the page body. They need stable navigation and footer locations. This gives returning users direct routes and prevents launch history from distorting the homepage.

## Real mobile navigation

Narrow screens need the same information architecture as desktop. A menu can change presentation, but it must preserve Product, Workflows, OKF, Docs, GitHub, and Download. Hiding links because sections are technically present on the page no longer meets the navigation job.

# Patterns to reject

Studio should not copy the size of the comparison sites. Pricing, enterprise, account, cloud, marketplace, and business navigation would advertise products that do not exist. A mega-menu would also be premature. One compact Product disclosure and a direct set of resource links are enough for the first structure.

The site should not turn every release into a homepage section. It should not repeat the complete feature list across the homepage, product pages, and documentation. It should not use screenshots as decoration when the adjacent claim is about another surface.

# Evidence limits

The review covered the launch site and public comparison sites. It included no analytics, interviews or task tests. A follow-up study could measure how easily newcomers find a download, understand what opening a folder permits and locate Git history.

The comparison sites are larger commercial products. Their use of dedicated pages and stable resource navigation is relevant. Their page count and business taxonomy are not.

# Research fingerprint

The local review used repository commit `c2c047b57c8f776d235c265c8dd50450852b9c3b` with a clean working tree. The review inspected external sites on 2026-07-19. The rendered screenshots used for the audit remained outside the repository. They served this review as evidence rather than curated product documentation.
