// The agent connection, as Rust reports it and as this window reports to Rust.
// See docs/features/agent-connection.md.

/** The setting that lets agents connect. Rust owns it. */
export interface AgentConnection {
  enabled: boolean;
  port: number;
  url: string;
  token: string;
  /** Why agents cannot connect although the connection is on. */
  error: string | null;
}

/** The part of Studio that is in front of the user. */
export type Surface =
  | "page"
  | "graph"
  | "overview"
  | "validation"
  | "lineage"
  | "log"
  | "diff";

/** What this window shows. Agents that the user lets in can ask for it. */
export interface StudioView {
  bundleRoot: string | null;
  /** The ID of the open concept, or `<folder>/index` for the home of a folder. */
  selection: string | null;
  surface: Surface;
}

/** What an agent asks this window to show. */
export interface ShowRequest {
  bundleRoot: string;
  selection: string | null;
  view: "page" | "graph" | "validation";
}
