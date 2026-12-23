import type { AgentConnection } from "./types.ts";

export const AGENTS = ["claude", "codex", "opencode", "grok", "other"] as const;
export type AgentId = (typeof AGENTS)[number];

type Endpoint = Pick<AgentConnection, "url" | "token">;

interface AgentSetup {
  label: string;
  /** Where the text goes. */
  instruction: string;
  text: (endpoint: Endpoint) => string;
  /** The command that removes an older entry. Without one, the text replaces it. */
  remove?: string;
}

const json = (value: unknown): string => JSON.stringify(value, null, 2);

/** What each agent needs to find Studio. */
export const AGENT_SETUPS: Record<AgentId, AgentSetup> = {
  claude: {
    label: "Claude Code",
    instruction: "Run this command in a terminal:",
    // `--header` takes every value that follows it, so it comes last.
    text: ({ url, token }) =>
      `claude mcp add --scope user --transport http okf-studio ${url} --header "Authorization: Bearer ${token}"`,
    remove: "claude mcp remove --scope user okf-studio",
  },
  codex: {
    label: "Codex",
    instruction: "Add this to ~/.codex/config.toml:",
    text: ({ url, token }) =>
      [
        "[mcp_servers.okf-studio]",
        `url = "${url}"`,
        `http_headers = { Authorization = "Bearer ${token}" }`,
      ].join("\n"),
  },
  opencode: {
    label: "OpenCode",
    instruction: "Add this to ~/.config/opencode/opencode.json:",
    // The format of version 1. Version 2 reads it too, while the options of its
    // `mcp add` command differ from those of version 1.
    text: ({ url, token }) =>
      json({
        mcp: {
          "okf-studio": {
            type: "remote",
            url,
            headers: { Authorization: `Bearer ${token}` },
            oauth: false,
          },
        },
      }),
  },
  grok: {
    label: "Grok Build",
    instruction: "Run this command in a terminal:",
    text: ({ url, token }) =>
      `grok mcp add --transport http okf-studio ${url} --header "Authorization: Bearer ${token}"`,
    remove: "grok mcp remove okf-studio",
  },
  other: {
    label: "Another agent",
    instruction:
      "Add this to the file in which the agent keeps its MCP servers. Some agents use other names for the keys.",
    text: ({ url, token }) =>
      json({
        mcpServers: {
          "okf-studio": {
            type: "http",
            url,
            headers: { Authorization: `Bearer ${token}` },
          },
        },
      }),
  },
};
