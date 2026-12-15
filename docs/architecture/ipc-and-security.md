---
type: Reference
title: IPC and Security
description: Typed desktop commands, native folder grants, local rendering and explicit file operations.
tags: [architecture, tauri, security, ipc]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-15T10:58:00Z }
---

# Command and event surface

The frontend never touches the filesystem directly. It calls a small set of [Rust](tech-stack.md) commands and listens for events. It is a thin client over this surface. [Frontend Architecture](frontend-architecture.md) covers how it consumes these commands and events.

| Surface operation | Purpose |
|---------|---------|
| `pick_bundle_folder()` / `revoke_bundle_grant(folder)` | Open the Rust-owned native folder dialog and register its canonical result, or remove one exact remembered scope. The frontend cannot add a grant. |
| `scan_bundles(folder, max_depth)` / `read_bundle(root, progress?)` | Require an exact Rust folder grant, register the roots detected below it for this run, then parse only an exact detected root into a full [`Bundle`](data-model.md). The optional channel sends the [index preview and stage counts](performance.md) only to the requesting window. |
| `okf_compatibility_report(bundle_root)` / `export_compatibility_diagnostic(suggested_name, payload)` | Analyze one exact granted bundle off the UI thread, then optionally save a bounded JSON report through a user-chosen native destination. The report contains relative files and rules, not the absolute root, concept bodies, or frontmatter values. |
| `okf_profile_report(bundle_root)` | Resolve exact-version [advisory profiles](../features/advisory-profiles.md) and their bounded typed-relationship annotations for one exact granted bundle off the UI thread. Descriptors are bounded JSON files whose canonical paths remain inside that bundle. The command performs no registry lookup, network request, code execution, or write. |
| `okf_interop_report(bundle_root)` | Analyze optional [Interoperability Lab](../features/interoperability-lab.md) declarations inside one exact granted bundle. It inventories language variants, external references and existing contained caches, profile-backed semantic-web edges, and contained sidecars without fetching, executing, opening, or writing. |
| `export_semantic_web(bundle_root)` / `import_semantic_web()` | Export the exact portable typed-relationship subset through a native save dialog, or parse an explicitly selected JSON-LD file into a bounded read-only relationship and loss preview. Exports are refused inside the open bundle; imports never write. |
| `export_okf_sidecar(bundle_root, concept_id, path)` | Rederive one exact declared sidecar, require a present digest-matching contained file no larger than 64 MiB, and copy it only after a native save choice outside the open bundle. |
| `okf_projection_plan(bundle_root, input)` | Reauthorize one exact bundle and compute a read-only [recipient projection](../features/recipient-projections.md) plan off the UI thread. The response lists every inclusion, omission, link consequence, and exact redaction with a source-bound revision. |
| `export_okf_projection(bundle_root, input)` | Reauthorize and recompute the reviewed plan, then open a native parent picker. Rust writes and validates a temporary separate bundle, runs the [erasure audit](../features/erasure-audit.md), verifies the source fingerprint, and moves the complete copy into place. Existing folders require explicit confirmation and the exact Studio projection marker. |
| `create_bundle` | Create the [starter files](../features/create-bundle.md) in a new directory under a chosen parent. |
| `okf_ignore_report` | Summarize excluded files for a granted bundle. |
| `read_declared_computation` / `attest_computation_run` | Inspect a local definition and check a supplied receipt without running it. |
| `pending_external_entries` / `accept_external_entry` / `dismiss_external_entry` | Preview and resolve [incoming requests](../features/external-entry-points.md). |
| `git_repository_snapshot(bundle_root)` / `git_repository_history(bundle_root, skip, limit)` / `git_repository_diff(bundle_root, path, staged, commit)` | Discover only an enclosing repository inside the persisted folder grant, then return bounded status, history, or unified-diff DTOs without absolute paths. |
| `pick_git_repository_folder(bundle_root)` | When the active bundle's enclosing repository is above its current grant, open a native confirmation at the discovered root and grant only that exact selected folder. The root does not cross IPC before confirmation. |
| `git_stage_paths(...)` / `git_unstage_paths(...)` / `git_stage_all(...)` / `git_unstage_all(...)` | Mutate the index through validated repository-relative paths and return a fresh snapshot. |
| `git_commit(bundle_root, message, include_tracked)` / `git_undo_commit(bundle_root, expected_head)` | Commit the current index or tracked modifications without hooks or an editor, or soft-reset only the exact HEAD Studio just created. |
| `git_remote_operation(bundle_root, operation)` | Run one explicit Fetch, fast-forward-only Pull, or Push with prompts disabled. Repository reads and watches never call it. |
| `git_start_watch(bundle_root)` / `git_stop_watch()` | Watch the authorized work tree and Git metadata roots while the panel is active, coalesce changes, and emit invalidation rather than file contents. |
| `fetch_remote_bundle(source, token?)` | Fetch a [remote bundle](../features/bundle-switcher.md) (a GitHub repo tarball or a direct archive URL) into a local cache dir, register that canonical cache root, and return its path. `token` is an optional GitHub personal access token. It is a separate argument because the frontend persists `source` in recents. Blocking I/O runs off the UI thread. |
| `read_asset(root, rel)` | Read one companion asset's text (an ODSF `*.example.html` preview or a `styles/*.css` it links) for the design-system renderer; returns `null` when absent or not permitted. |
| `read_asset_data_url(root, rel)` | Read a *local* bundle image as a `data:` URL so the reader inlines it without a network fetch; returns `null` when absent, not an image, or escaping the root. |
| Store plugin recent-bundle helpers | Read/update the recent-**bundles** list for the [Bundle Switcher](../features/bundle-switcher.md). Each entry stores the bundle root and selected folder. Store contents locate a remembered grant but cannot create one. |
| Store plugin settings helpers | Read and persist [appearance, reader, discovery and update settings](../ux/settings.md). |
| `start_watch(folder)` / `stop_watch()` | Begin/end [file watching](../features/live-reload.md). |
| `check_for_update()` | Read the configured [release manifest](build-and-release.md#updates). Keep the selected package and signature in Rust and return the version and installation method. |
| `install_update(version, progress)` | Require the selected version, serialize installs across windows and report progress. Verify the signed package before invoking its installer. The webview supplies no URL, filesystem path, credentials or command. |
| `frontend_log(message)` | Mirror one frontend diagnostic to the host terminal during development as a control-free line capped at 16,384 characters. It does not persist a transcript. |

Commands that open native dialogs run asynchronously so the window continues to process events.

| Event | Payload |
|-------|---------|
| `bundle-changed` | The Concept ID(s) and bundle root affected by a filesystem change. |
| `git-state-changed` | The exact active bundle root whose repository snapshot may have changed. |
| `external-entry-requested` | An inert desktop request awaiting confirmation. |

# Security model

Studio implements [read-only folder opening and explicit external activity](../product/principles.md) through a small webview capability set and Rust-owned mediation:

- **Read-only folder opening.** Scanning, reading and watching a folder leave its contents unchanged. A destination picker controls explicit exports.
- **Recipient export is a separate copy transaction.** Planning writes nothing. Export requires its named action and a native parent choice. It never writes inside or above the source, rejects a stale reviewed revision, and verifies the source fingerprint again before install. Rust removes a temporary output when validation or erasure fails. Audit evidence remains beside the chosen parent. Studio limits replacement to an exact marked prior projection and uses a guarded rename, so confirmation cannot overwrite an arbitrary folder.
- **Interoperability is inspect-first.** Language fields, external registries, semantic-web exchange, and sidecar maps remain producer metadata outside OKF conformance. Analysis is local and network-free. External resolution reuses the existing explicit URL preview. An authored URL grants nothing. JSON-LD import produces no write authority. JSON-LD and sidecar exports require native destinations outside the bundle. Sidecars must resolve canonically inside the granted root, remain below 64 MiB, and match an authored digest when present. Unknown media is download-only and never executed or trusted-rendered.
- **Diagnostics.** Rust strips controls and line breaks from frontend messages and caps them at 16,384 characters before writing to the development terminal.
- **Scoped bundle mediation.** A Rust-only registry remembers canonical folders chosen in the picker or created by a remote fetch. A scan registers the bundle roots detected inside the grant. Commands require a matching root. A recent entry cannot add a grant. Removing the last inactive recent for a folder revokes its grant and runtime roots.
- **Git stays inside an explicit folder grant.** The [Integrated Git](git-integration.md) panel begins from an exact detected bundle. It accepts the enclosing work tree only when one persisted grant contains both. A narrower bundle-only grant returns `scopeDenied`. A separate native confirmation can grant only the exact enclosing repository root. Rust invokes Git directly with fixed operations, validated repository-relative paths, and bounded output. Hooks, pagers, external diff programs, optional locks, and interactive prompts stay disabled. Read operations and repository watching are local. Fetch, fast-forward Pull, and Push require their named user action. Git metadata and unconfirmed absolute repository paths never enter the webview.
- **External requests.** A desktop link can propose a local bundle and concept. A path in a request cannot grant access.
- **Network access.** Opening local content makes no network request. Fetching a bundle, using a Git remote and following an external link are separate actions. The optional release check runs once after launch in the main window. Studio sends no telemetry.
- **Window capabilities.** The webview has store, opener, restart and window permissions. It receives no general filesystem or HTTP capability.
- **Asset reads are doubly contained.** Two commands read assets: `read_asset` for text and `read_asset_data_url` for images. Both resolve the requested path against the bundle root and canonicalize it, which collapses `..` and symlinks. Both refuse anything that lands outside the root. Both also refuse an extension that is not on a small allowlist (text: `.html`/`.css`/`.svg`; images: `.png`/`.jpg`/`.gif`/`.webp`/`.avif`/`.svg`/…). Neither reads `.md`, which `read_bundle` handles, or any other arbitrary file. So even a hand-crafted bundle linking `../../etc/passwd` from an example reads as a clean miss, not a leak.
- **Images, and all embedded media, render offline.** The reader renders a body image by **inlining a local bundle file** as a `data:` URL. It calls `read_asset_data_url` and never fetches a URL. A **remote** image does *not* auto-load, because that would be an automatic network call. It degrades to an "open in browser" affordance, like a `resource` link. The render step strips every fetching attribute up front. That covers `<img src>` (to `data-mdsrc`) and `srcset`, plus `src`/`srcset`/`poster` on embedded `<video>`/`<audio>`/`<source>`/`<track>`. Those embedded elements have no offline resolver and render inert. So the webview never even attempts a fetch, whether the media came from markdown syntax or [embedded raw HTML](../features/concept-reader.md). The render step also contains embedded HTML's inline styles. It drops out-of-flow positioning, so bundle content cannot overlay the app's UI.
- **Heavy work in Rust.** The core parses untrusted markdown. The webview only renders sanitized output. That reduces the attack surface of opening an unknown bundle.
- **Example previews are sandboxed and script-free.** An ODSF [example asset](../features/design-system-rendering.md) renders in a `sandbox`ed iframe with **no** `allow-scripts`. So even a bundle whose example HTML carries a `<script>` runs no JavaScript. The app grants `allow-same-origin` only so it can size the frame to its content. The app CSP allows the frame (`frame-src 'self' blob: data:`) while its inline styles stay under the existing `style-src 'unsafe-inline'`.
