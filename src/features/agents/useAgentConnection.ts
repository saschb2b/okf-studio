import { useEffect, useState } from "react";
import {
  readAgentConnection,
  renewAgentToken,
  setAgentConnection,
} from "@/shared/ipc.ts";
import type { AgentConnection } from "./types.ts";

export interface AgentConnectionControls {
  /** Null until Rust has answered. */
  connection: AgentConnection | null;
  error: string | null;
  /** Whether agents that were set up earlier have an old address or token. */
  outdated: boolean;
  setEnabled: (enabled: boolean) => Promise<void>;
  setPort: (port: number) => Promise<void>;
  renewToken: () => Promise<void>;
}

/** Reads the agent connection while `active` is true, and changes it. */
export function useAgentConnection(active: boolean): AgentConnectionControls {
  const [connection, setConnection] = useState<AgentConnection | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [outdated, setOutdated] = useState(false);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;
    readAgentConnection().then(
      (next) => {
        if (cancelled) return;
        setConnection(next);
        setFailure(null);
        setOutdated(false);
      },
      (error: unknown) => {
        if (!cancelled) setFailure(String(error));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [active]);

  async function change(request: Promise<AgentConnection>): Promise<void> {
    try {
      const next = await request;
      if (connection && (next.port !== connection.port || next.token !== connection.token)) {
        setOutdated(true);
      }
      setConnection(next);
      setFailure(null);
    } catch (error) {
      setFailure(String(error));
    }
  }

  return {
    connection,
    error: failure ?? connection?.error ?? null,
    outdated,
    setEnabled: (enabled) => change(setAgentConnection({ enabled })),
    setPort: (port) => change(setAgentConnection({ port })),
    renewToken: () => change(renewAgentToken()),
  };
}
