# Architecture

How OKF Studio is built. These decisions and contracts are enough to implement against without re-deriving the system.

# Core and rendering

* [Tech Stack](tech-stack.md) - Tauri 2.0 with a Rust core and a React + TypeScript frontend: the chosen stack and the reasoning behind it.
* [Bundle Detection](bundle-detection.md) - The algorithm that finds OKF bundles in a folder.
* [OKF Parsing](okf-parsing.md) - How a bundle root is turned into concepts, resolved links, backlinks, and an index tree.
* [Data Model](data-model.md) - Bundle, Concept, and Graph shapes shared across the IPC boundary.
* [Frontend Architecture](frontend-architecture.md) - How the React and TypeScript frontend is organized as a thin client over the Rust command and event surface.

# Safety and operations

* [IPC and Security](ipc-and-security.md) - Typed desktop commands, native folder grants, the local agent endpoint and explicit file operations.
* [Performance and Scale](performance.md) - How bounded scanning and rendering keep the app responsive.
* [Testing and Dogfooding](testing.md) - How the app checks parsing, reader behavior, accessibility and desktop integration.
* [Build and Release](build-and-release.md) - How the app is versioned, packaged per OS, released on two of its three platforms, and updated with one disclosed launch check and user-initiated installs.

# Repository systems

* [Git Integration](git-integration.md) - A bounded installed-Git service, repository watcher, and typed frontend state.
