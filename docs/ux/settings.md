---
type: Reference
title: Settings and preferences
description: Search and adjust discovery, appearance, reading and update preferences, and let agents connect.
tags: [ux, settings, preferences]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# Opening Settings

Settings opens from the Settings action at the foot of the [Activity Bar](browsing-layout.md). It also opens with `Ctrl/Cmd + ,` from the [keyboard map](keyboard-shortcuts.md), or from the [command palette](../features/command-palette.md). The workspace is a large bounded dialog rather than a separate application window, so closing it returns focus to the previous workspace context.

Preferences take effect immediately and persist on this device. The fixed footer states that Studio saves changes automatically, and keeps Reset to defaults and Done in reach.

# Information architecture

| Category | User job | Settings and surfaces |
| --- | --- | --- |
| General | Control bundle discovery | Scan depth |
| Appearance | Control the interface | Theme, reduce motion, chart label size |
| Reading | Control concept prose and its pace | Reader text size, speed-reading pace |
| Agents | Connect an agent on this computer | Agent connection, port, token, setup text for each agent |
| Updates | Notice and apply a new release | New release badge, check, install and restart, or download |

These categories describe tasks that Studio supports. The workspace does not show account scopes, project overrides, or a settings file because Studio has no account, cloud preference layer, or editable settings document.

# Search and navigation

The desktop layout has a search field and persistent category rail on the left. Selecting a category updates the title, description, and scrollable content pane without moving the workspace frame.

Search returns compact results instead of mounting every matching settings panel at once. Each result names its category, setting, and effect. Selecting it opens the owning category and moves focus to the exact row or panel. If no setting matches, the empty state suggests broader terms and leaves the search field available.

At narrow widths the category rail becomes a labelled category selector. Setting rows stack their controls under the description, the footer stays fixed, and the content pane remains the only scroll owner. The layout reflows to 320 CSS pixels without horizontal scrolling.

# Setting behavior

## General

Bundle scan depth controls how far [folder autodetect](../features/folder-autodetect.md) descends below the folder the user opened. The fixed ignore list still skips `.git`, `node_modules`, `target`, `dist`, `build`, `.venv`, and hidden directories. An editable ignore list remains a [later refinement](../product/scope-and-non-goals.md).

The [Bundle Switcher](../features/bundle-switcher.md) manages recent bundles, where they are part of the context-switching job rather than a global preference.

## Appearance

Theme supports System, Light, and Dark, and follows the operating system by default. See [Theming](theming.md). Reduce motion overrides the operating-system motion preference for Studio and applies the contract in [Accessibility](accessibility.md).

Chart label size (Smaller, Default, Larger) scales the font range of the labels in the treemap, sunburst, and circle packing by 0.8, 1, or 1.3. Smaller fits more names into small shapes, and larger reads more easily but leaves more shapes unlabeled. See [Visualization Views](../features/viz-views.md#labels). The setting does not affect the force-directed graph.

## Reading

Reader text size scales the [concept reader](../features/concept-reader.md) without scaling the graph or application chrome. `Ctrl/Cmd +`, `-`, and `0` change the same value when focus is outside the graph. Browser page zoom remains suppressed, including the GTK gesture path described in [Theming](theming.md).

The reader's `Aa` control owns measure width, line spacing, font choice, and dyslexia-friendly reading aids. Those preferences use the same local settings store but remain next to the content they change.

[Speed reading](../features/speed-reading.md) keeps its pace, frame size, and word-start cue in the same store. Its *mode* is deliberately absent from that store. Text that advances on its own has to follow a press every time, so no setting can leave a player armed for the next concept.

## Agents

Let agents connect turns on the [agent connection](../features/agent-connection.md), which is off by default. The page then shows the port, the token, and the text that sets up the chosen agent, with a button that copies it.

A new port or a new token cuts off every agent that was set up before. The page says so, and it names the command that removes the older entry when the agent needs one. When another program uses the port, an error appears below the switch, and the setup text is hidden because no agent could use it.

## Updates

Installing or downloading a release is always an explicit user action. Once shortly after launch, Studio quietly reads GitHub's release manifest to learn whether a newer version exists. The only surface of that check is a small warning-colored dot. It sits on the Settings icon in the [Activity Bar](browsing-layout.md) and on the Updates category inside this workspace. A new release therefore gets noticed without a dialog, toast, or sound.

The dot animates once on arrival and then rests still. Reduce motion removes the animation. A failed or offline check reports nothing, so an offline launch looks identical to an up-to-date one. The New release badge setting turns the launch check off entirely, restoring strictly on-demand checking.

Opening Updates acknowledges the version and clears its badge. Check for updates remains available when the launch check is off. A late launch response cannot overwrite a manual check or installation.

Update downloads the displayed release. Progress shows a percentage when the size is known. Closing Settings leaves the download running. Ubuntu requests system authorization for a Debian package. On Linux, Restart Studio becomes available after installation. Reading can continue until the next launch. Windows installers can restart the app automatically.

A failed download, verification or authorization leaves the error visible with a retry action and a release link. An unsupported installation offers View releases. Web and development builds skip the launch check. See [Build and release](../architecture/build-and-release.md#updates).

# States and accessibility

The workspace uses the Base UI dialog contract for focus containment, Escape, backdrop, scroll lock, and focus return. Search, category buttons, category selector, toggles, selects, number controls, reset, and close actions have accessible names and visible focus indicators.

A search with no matching preferences offers a way to clear the query. Release results and failures appear in Updates. A failure of the agent connection appears in Agents.

# Persistence and reset

Preferences persist through Tauri's local store plugin. See [IPC and security](../architecture/ipc-and-security.md) and [Tauri 2](../reference/tauri-2.md). Rust keeps the agent connection in a file of its own, because that setting opens a port and comes with a token. No account or cloud sync exists, following the [local-first principle](../product/principles.md).

Reset restores the defaults for discovery, appearance, reading and updates, and turns the agent connection off. The port and the token stay, so an agent that is set up works again as soon as the user turns the connection back on. Recent bundles and the files on disk stay as they are.

# Out of scope

User-configurable keybindings remain post-v1 work. See [Scope and non-goals](../product/scope-and-non-goals.md).
