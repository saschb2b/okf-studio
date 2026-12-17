---
type: Architecture Decision
title: Build and Release
description: How the app is versioned, packaged per OS, released on two of its three platforms, and updated with one disclosed launch check and user-initiated installs.
tags: [architecture, decision, build, release, packaging]
generated: { by: codex/gpt-6.3-astra, at: 2026-12-17T23:07:45Z }
---

# Decision

The app ships as native installers for Windows and Linux, built by `tauri build` on a per-OS CI matrix. macOS builds from source; it has bundle targets but no release runner. No OS code signing for v1, which costs a dismissable prompt on Windows and Linux and a Gatekeeper refusal on macOS. The user always starts an update install, through Tauri's signed updater.

The one automatic network call the shipped binary makes is a single quiet release check shortly after launch. It feeds the update badge. [Settings](../ux/settings.md) discloses it. The check carries no identity or telemetry, and an off switch restores strictly on-demand checking.

# Packaging

`tauri build` produces the platform installers from one codebase (see [Tech Stack](tech-stack.md) and [Tauri 2.0](../reference/tauri-2.md)):

- **Windows:** `.msi` and/or NSIS `.exe`.
- **Ubuntu:** `.deb` and AppImage.
- **macOS:** `.app` bundle and `.dmg` installer, on a macOS host only. No release carries them yet, so macOS is a build-from-source platform rather than a download. See the release matrix below.

Each is a [self-contained, portable](../product/principles.md) artifact that uses the system webview. There is no bundled runtime the user must manage.

# CI and release workflows

The Rust toolchain is pinned in `rust-toolchain.toml`, and every job installs from that file rather than resolving `stable`. Both gates run clippy with `-D warnings`, so each new stable's lints can turn a green branch red with no commit behind it, and a contributor on an older compiler passes checks that CI then fails. One file covers both, since rustup reads it locally too. Raising the pin is a deliberate change that runs the gates.

The desktop app has two GitHub Actions workflows.

- `ci.yml` runs on every pull request and push to `main`. It checks the frontend, [test suite](testing.md), release metadata, update manifest generator and documentation bundles. It runs the core tests on Linux and the desktop tests on Windows and Ubuntu 24.04.
- `release.yml`: when a maintainer publishes a GitHub Release, builds the installers on a runner matrix. Each runner packages its artifacts natively, because there is no reliable cross-compilation path. The job calls the official `tauri-apps/tauri-action`, which runs `tauri build` (frontend through the config's `beforeBuildCommand`, then bundling) and uploads the artifacts to the triggering release.

  - **Ubuntu 22.04** builds both the `.deb` and the AppImage. The AppImage uses the host C library. Both the executable and the libraries that Tauri packages with it must work with glibc 2.35. Building on Ubuntu 26.04 introduced references to glibc 2.43 in GLib and WebKitGTK.
  - **Windows** builds the `.msi` and NSIS `.exe` on `windows-latest`.

  Before publishing the update manifest, the workflow downloads the same AppImage on Ubuntu 22.04 and 26.04. Each runner extracts it without FUSE, checks that `.DirIcon` resolves to a nonempty file and waits for a visible Studio window under Xvfb. The runners install EGL, OpenGL ES and Mesa to supply the graphics libraries normally provided by the desktop. The older runner catches missing glibc symbols. The newer runner checks startup with newer host libraries. Tauri's GTK hook sets `GIO_MODULE_DIR` to the bundled modules so GLib does not load incompatible host GVfs modules. The headless check does not exercise Wayland or hardware graphics drivers.

  There is no macOS runner. The bundle targets exist, so `tauri build` on a Mac produces an `.app` and a `.dmg`, but nothing builds or uploads them for a release. Adding one means a macOS runner in this matrix and a decision on signing, because the unsigned result is harder to open on macOS than on the other two platforms. Until then the download page points macOS users at the source, and says so rather than listing a build it does not have.

# Code signing

Studio assumes no code signing for v1. On Windows and Linux this costs a prompt: users may see an "unverified publisher" warning on first launch and can continue past it.

macOS is not the same cost, which is the reason it stays a build-from-source platform. Gatekeeper refuses an unsigned, unnotarized app on first open, and getting past it takes a deliberate override rather than a click through a warning. Shipping a macOS download therefore waits on an Apple Developer ID and notarization, not just on a runner.

Signing certificates (Windows Authenticode, Apple Developer ID with notarization) are a post-v1 hardening step, not a launch blocker.

# Versioning

Two version numbers stay deliberately distinct:

- **Application version**: semver (`MAJOR.MINOR.PATCH`) on the OKF Studio app itself, shown in the about/settings surface.
- `okf_version`: the version of the OKF format a bundle declares in its root `index.md` (see [OKF Spec Summary](../reference/okf-spec-summary.md)). The app reads and displays this quietly, in the [status bar](../ux/browsing-layout.md). It is a property of the data, never of the app. A new app release does not change a bundle's `okf_version`, and vice versa. A bundle that is also an [ODSF](../features/design-system-rendering.md) design system declares an `odsf_version` in the same root frontmatter. The core reads it alongside `okf_version` and the app shows both. That is equally a property of the data.

## One source of truth, one writer, one gate

Cargo, npm, the marketing site and the design system each carry the application version in their own format.

A disagreement is quiet. The installer filename, the updater manifest and the [download page](../product/site-evolution/site-experience-contract.md#download) can each claim a different number. The first symptom is a user offered an update that the updater then refuses to apply.

- `package.json` is the source of truth. The Tauri config no longer repeats it. Its `version` field is the path `../package.json`, which Tauri resolves at build time. That is one fewer literal, and `check:version` rejects a plain number reappearing in that field.
- One writer: `pnpm version:set <version>` bumps every place, including the two `Cargo.lock` entries. Nobody edits a file by hand at release time.
- One gate: `pnpm check:version` runs in [CI](testing.md) on every push and pull request. The `scripts/check-version.mjs` file holds a single table of the places and their patterns. Both the check and the writer read that table, so they always cover the same places. A pattern that stops matching is a failure, not a silent pass. The gate also reports a version literal in an undeclared file as a new place to declare. It scans the manifests, the site, the design system, the benchmarks, and the workflows.
- A bump needs release notes. The gate also requires a matching `**Release**: <version>` entry in the bundle's `log.md`. Nobody can then tag a version with nothing recorded about what it contains.
- The Rust `tauri` crate and JavaScript `@tauri-apps/api` must share a major and minor version. The gate compares both lockfiles because a mismatch can pass separate frontend and Rust builds and still prevent packaging. On Linux, `pnpm tauri build --bundles deb` exercises the complete installer build without release keys.

Not covered: the undeclared-literal scan skips `src/` and `crates/`. The app reads its own version from the build rather than a literal, and both trees carry unrelated third-party version strings. The scan also skips Markdown outside the two declared design-system files, since prose cites past releases and should.

# Updates

Studio checks GitHub’s `releases/latest/download/latest.json` in two ways.

- a quiet launch check, once per launch and in the main window only. It runs only while the on-by-default "New release badge" setting is on. Its one output is the badge on the Settings icon. Failures and offline launches show nothing, and pop-out windows and web or dev builds never check.
- the explicit **"Check for updates"** action in [Settings](../ux/settings.md).

The quiet check is the deliberate, narrow exception to the offline-by-default stance (see [Design Principles](../product/principles.md)). It reads a version file with no identity attached. It exists because releases went unnoticed while discovery required remembering to ask. Turning the badge setting off removes the automatic call entirely.

- Signing is mandatory. The updater verifies a minisign signature on each artifact, and nobody can turn that off. The public key lives in `tauri.conf.json`. The private key and password are CI secrets (`TAURI_SIGNING_PRIVATE_KEY`, `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`). This is separate from OS code-signing, which Studio still does not do.
- Signed artifacts are a release-only output. `bundle.createUpdaterArtifacts` is the flag the bundler's signing step keys off; it is `false` in `tauri.conf.json`, and a release turns it on through `src-tauri/tauri.release.conf.json`, an overlay `release.yml` merges with `--config`. A build from source therefore writes its platform installers and exits 0 rather than stopping on a key only CI holds. The public key stays in the base config regardless, because the updater plugin fails to initialize without it and a from-source build should still be able to see that a newer release exists.

The release workflow uploads each package and signature in parallel. After both launch checks pass, a single job assembles `latest.json` with `scripts/update-manifest.mjs`. It checks the release tag, asset names and signature metadata before publishing. A manual run of the Release workflow repeats the launch checks and manifest publication for an existing tag without replacing its installers or signatures. The tag must match the application version in the checkout. The manifest has separate targets for Debian, AppImage, MSI and NSIS. The generic Linux and Windows keys stay mapped to AppImage and MSI for older clients.

## Installing a release

The [native updater](ipc-and-security.md) retains the offer for the running package. Selecting Update downloads that exact version. Tauri verifies both the signature and the signed version against the advertised release. A failed check leaves the installed version in place.

On Ubuntu, the official `.deb` installs `/usr/bin/okf-viewer`. Studio checks the package name, version and architecture with `dpkg-deb` and asks PolicyKit to run `dpkg --install` on the verified package in a private temporary directory. Cancellation ends that attempt. Studio never collects a password. A missing package tool, an unknown installation or a different package format leads to a release link. This also covers a Debian client receiving a generic AppImage entry.

Tauri handles AppImage replacement and the two Windows installers. On Linux, [Settings](../ux/settings.md#updates) offers Restart Studio only after installation succeeds. Closing and reopening Studio also launches the installed version. Windows installers control their own restart.

# Install and uninstall

Installers target a per-user install where the platform allows. The user then needs no admin rights and no reboot. An existing OKF Viewer installation upgrades in place because Studio retains the application identifier, app-data location, updater repository, and store name. The [migration notes](../product/migration-notes.md) list every compatibility name and retained data surface.

Uninstalling removes the app binaries. Preferences, recent folders and cached remote bundles can remain for a later installation. [Migration notes](../product/migration-notes.md) describe local data on upgrade.

# Offline build, no phone-home

The [local-first / offline principle](../product/principles.md) extends to the build. The shipped binary sends no telemetry and makes no license call. Its one automatic network path is the quiet launch release check under Updates. That check reads a public static version file, carries no identity, and one setting turns it off. The user starts everything else that touches the network.

An air-gapped install stays fully functional. The failed launch check is silent, and turning the badge setting off stops every outbound call.
