<p align="center">
  <img src="src-tauri/icons/icon.png" width="104" alt="">
</p>

<h1 align="center">OKF Studio</h1>

<p align="center"><strong>Read OKF bundles and explore how their concepts connect.</strong></p>

<p align="center">
  <a href="https://saschb2b.github.io/okf-studio/">Homepage</a>
  &nbsp;·&nbsp;
  <a href="https://saschb2b.github.io/okf-studio/download/">Download</a>
  &nbsp;·&nbsp;
  <a href="https://saschb2b.github.io/okf-studio/product/">Product</a>
  &nbsp;·&nbsp;
  <a href="docs/index.md">Docs</a>
</p>

<p align="center">
  <a href="https://saschb2b.github.io/okf-studio/">
    <img src="site/public/screenshot-graph.webp" width="840" alt="OKF Studio showing a concept graph alongside the reader">
  </a>
</p>

OKF Studio is a desktop reader for [Open Knowledge Format](https://github.com/open-knowledge-format/open-knowledge-format) bundles. It finds bundles in a folder and opens the author's index. Follow a link in the text to see the same concept highlighted in the graph.

Local reading works offline. Opening a folder leaves its Markdown and YAML untouched. No account is required.

Free and open source under the [MIT license](LICENSE). Built with [Tauri 2](https://tauri.app/): a Rust core plus the system webview.

## Download

Current builds are on the [releases page](https://github.com/saschb2b/okf-studio/releases/latest), with install options on the [download page](https://saschb2b.github.io/okf-studio/download/).

| Platform | Formats |
|----------|---------|
| Windows | `.msi` or NSIS `.exe` (x64) |
| Linux | `.deb` or AppImage (x86_64) |
| macOS | Build from source, see [Develop and run](#develop-and-run) |

There is no macOS build in the release matrix. Builds are not code-signed, so your OS may show an "unverified publisher" prompt on first launch.

## What it does

- **Read.** Adjust type, line spacing and text width. Use the outline, preview links and open references in separate tabs. The path above a page leads back to its folder index.
- **Explore.** Search titles and text, filter by type and tag, and follow backlinks. Switch between a graph, treemap, sunburst and circle packing.
- **Inspect.** View metadata, evidence and validation findings beside the original text. Saved edits in an external editor appear through live reload.
- **Share.** Export a separate copy for a recipient or inspect repository changes and history with the built-in Git tools.
- **Connect an agent.** An agent on your computer, such as Claude Code or Codex, can ask Studio which page is open, what validation reports and which pages a change affects. This [local MCP connection](docs/features/agent-connection.md) is off until you turn it on in Settings.

## Built on an open format

[Open Knowledge Format](https://github.com/open-knowledge-format/open-knowledge-format) packages linked Markdown files and YAML frontmatter in a portable folder. The files open in any text editor.

Studio follows [version 0.3](docs/reference/okf-spec-summary.md) of the format and still opens older bundles. It reads any conformant bundle from any producer, and never refuses one for soft issues. Problems surface as [validation](docs/features/validation.md) findings instead.

[Open Design System Format](https://saschb2b.github.io/Open-Design-System-Format/) is a profile of OKF for design systems. Studio renders the bundle’s tokens and HTML and CSS examples alongside the documentation.

This project's own site comes from an ODSF bundle, [`design-system/`](design-system/), which Studio can open and preview.

## Develop and run

The build uses rustup with the toolchain pinned in `rust-toolchain.toml`, Node.js 24.15 or later in the 24.x line, pnpm and the platform build tools below.

- **macOS:** the Xcode Command Line Tools (`xcode-select --install`).
- **Ubuntu/Linux:** `libwebkit2gtk-4.1-dev`, `build-essential`, `libssl-dev`, `librsvg2-dev`, and the related GTK packages.
- **Windows:** the WebView2 runtime and MSVC C++ build tools.

```bash
pnpm install
pnpm dev            # frontend only, in a browser against a mock bundle
pnpm tauri dev      # the full desktop app with hot reload
pnpm storybook      # component playground on :6006
pnpm tauri build    # installers for host platform (.app/.dmg on macOS, .deb/AppImage on Linux, .msi/.exe on Windows)
```

Before finishing a change, run the gate that mirrors CI:

```bash
pnpm lint                                       # eslint, type-aware
pnpm typecheck                                  # tsc --noEmit
pnpm check:theme                                # tokens, AA contrast, design-system sync
pnpm test                                       # unit and component lanes
pnpm test:integration                           # full-app and axe journeys
pnpm test:stories                               # every story headless in Chromium
pnpm build                                      # production frontend build
cargo clippy -p okf-core --all-targets -- -D warnings
cargo test -p okf-core                          # core tests, run against docs/
cargo clippy -p okf-viewer --all-targets -- -D warnings
cargo test -p okf-viewer --no-fail-fast         # native commands and file operations
node scripts/okf-validate.mjs docs --strict     # OKF conformance of the spec bundle
```

The site under [`site/`](site/) builds separately with `pnpm --dir site build` and deploys to GitHub Pages.

## Repository layout

| Path | Contents |
|------|----------|
| [`src/`](src/) | React 19 and TypeScript frontend, organized by domain: graph, reader, navigation, bundles, Git, shell. |
| [`src-tauri/`](src-tauri/) | Tauri 2 app shell: commands and events, plugins, capabilities, file watcher, Git. |
| [`crates/okf-core/`](crates/okf-core) | Pure-Rust core: detection, parsing, graph, validation. No GUI dependencies. |
| [`docs/`](docs/) | The OKF product bundle: features, UX, architecture, reference. The source of truth, and the app's built-in sample. |
| [`design-system/`](design-system/) | The ODSF bundle the site's visual language comes from. |
| [`site/`](site/) | Astro marketing and download site. |
| [`scripts/`](scripts/) | Repository tooling, including the command that checks a bundle with the core. |
| [`AGENTS.md`](AGENTS.md) | Architecture, conventions, and the local check gate, for human and agent contributors alike. |

## The spec lives in `docs/`

[`docs/`](docs/) is a conformant OKF bundle specifying what OKF Studio does and why. The app renders it as its built-in sample, so the product dogfoods the format it reads. It is the source of truth for humans and agents:

- Read the relevant concept before changing behavior. Start at [`docs/index.md`](docs/index.md).
- Update the spec in the same change, so it never drifts from the code. On a conflict, the bundle wins.
- Record decisions in the bundle, with a dated entry in [`docs/log.md`](docs/log.md), rather than only in a commit message.
- Validate before finishing. `node scripts/okf-validate.mjs docs --strict` must pass.

## Contributing

Issues and pull requests are welcome. See [`CONTRIBUTING.md`](CONTRIBUTING.md) for what a complete change looks like, and [`AGENTS.md`](AGENTS.md) for the full architecture and conventions. The short version:

- A user-facing change lands on three surfaces in one change: code, the `docs/` spec, and the site's copy.
- Run the local gate under Develop and run before opening a pull request. CI runs the same checks.
- Commit messages and pull request descriptions follow the house style in `AGENTS.md`: conventional-commit titles, and prose written for a reader outside the repository.

## License

[MIT](LICENSE)
