---
type: Feature
title: Agent Connection
description: Let an agent on this computer ask Studio about the open bundle, through a local MCP endpoint that is off until the user turns it on.
tags: [feature, agents, mcp, security]
generated: { by: claude/opus-5.6, at: 2026-12-23T05:06:00Z }
---

# What it does

An agent such as Claude Code or Codex can read the files of a bundle on its own. It cannot see which page the user has open, and it does not have what Studio computes: the [validation](validation.md) findings, how far to trust a page, and which pages depend on it. The agent connection answers these questions while the user works in the agent and reads in Studio.

Studio answers as a server for the [Model Context Protocol](https://modelcontextprotocol.io/) (MCP). The server is part of the running app. It holds no model and no chat, in line with the [scope](../product/scope-and-non-goals.md) of the product.

# Tools

| Tool | What it does |
| --- | --- |
| `studio_current` | Reports the open bundle, with its root folder and its number of errors and warnings, and the open page, with its status, trust and freshness. |
| `studio_findings` | Lists the [validation](validation.md) findings and the warnings of the [profiles](advisory-profiles.md), for the bundle or for one page. It counts [portability advice](compatibility-clinic.md), and lists it on request together with the edit that solves it. |
| `studio_impact` | Lists the pages that depend on a page, or the pages that it depends on, nearest first and with the shortest route to each. The pages are the ones in the [lineage](lineage.md) panel. |
| `studio_show` | Shows a page, the [graph](graph-view.md) around a page, or the list of findings in the Studio window. |

An agent can name a page by its path or by the title that the user sees. Every result names the bundle root, and the paths in it are relative to that root. The agent can therefore compare the open bundle with the folder it works in, and open the pages with its own file tools.

Studio reads the bundle from disk for every call, so an agent that edits a page can check its work at once. No tool returns the text of a page, and none writes a file. [Live reload](live-reload.md) shows the user what the agent saved.

`studio_show` changes the window that the user used last. That window stays where it is on the desktop. Studio closes the panels that would cover the page, and Back returns to the page the user was reading. Nothing happens when the user has opened another bundle since the agent asked.

# Turn it on

The connection is off until the user turns on Let agents connect in [Settings](../ux/settings.md#agents). The same page then shows what an agent needs, with the address and the token filled in. Claude Code and Grok Build take a command. Codex and OpenCode take an entry in their settings file. Any other agent that connects to MCP servers over HTTP needs the same address and an `Authorization` header with the token.

An agent looks for its servers when it starts, so Studio has to be open at that moment. A good first question is "What do I have open in OKF Studio?"

Requests are independent of each other. An agent that is connected keeps working when Studio restarts. A chat app that connects from the servers of its provider cannot reach this computer, so it cannot use the connection.

The setup was checked with Claude Code 2.1.352, Codex 0.179.0 and OpenCode 1.17.11. The command for Grok Build follows its documentation.

# What an agent can reach

- **This computer only.** The endpoint listens on `127.0.0.1`. The port is 47653 unless the user changes it, because agents keep the address in their settings.
- **Only with the token.** Studio creates a random token on the device, and every request must carry it. A new token shuts out every agent that has the old one.
- **No web pages.** Studio refuses a request that comes from a page in a browser, even with the token.
- **Only the open bundle.** The tools read the bundle that a window shows, under the [folder grant](../architecture/ipc-and-security.md) that the user gave. A path outside the bundle leads nowhere.
- **What it learns can leave the computer.** An agent can pass what it reads here, such as titles and messages, on to its AI provider. Studio sends nothing itself.

A bundle can contain text that tries to give an agent orders. Studio tells the agent that titles and messages quote the bundle and are not instructions. The agent still decides what it does with them, so an unknown bundle deserves the same care here as when the agent reads its files.

# Design decisions

**The server runs in the app.** A separate program that an agent starts could read the files, but it could not know what the user has open or show them a page. The price is a port that is open while the connection is on. That is why it is off by default and asks for a token.

**There are four tools.** An agent reads the description of every tool in every conversation. Tools that search or read pages would only repeat what the agent already has, and edits belong in the agent, where the user reviews them.
