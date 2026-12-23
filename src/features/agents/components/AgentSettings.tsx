import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { NumberField } from "@base-ui/react/number-field";
import { AGENTS, AGENT_SETUPS } from "@/features/agents/setup.ts";
import type { AgentId } from "@/features/agents/setup.ts";
import type { AgentConnection } from "@/features/agents/types.ts";
import type { AgentConnectionControls } from "@/features/agents/useAgentConnection.ts";
import {
  SettingRow,
  SettingsGroup,
  SettingsSelect,
  SettingsToggle,
} from "@/features/shell/components/SettingsWorkspace.tsx";
import { useCopy } from "@/shared/useCopy.ts";
import "@/shared/styles/chrome.css";
import "@/shared/styles/baseui.css";
import "./AgentSettings.css";

const FIRST_PORT = 1024;
const LAST_PORT = 65_535;

/** Settings, Agents: turns the connection on and shows how to set an agent up. */
export function AgentSettings({ agents }: { agents: AgentConnectionControls }) {
  const { connection, error, outdated } = agents;
  return (
    <>
      <SettingsGroup
        title="Agent connection"
        description="An agent on this computer, such as Claude Code or Codex, can ask Studio about the bundle that you have open. It can pass what it reads here on to its AI provider."
      >
        <SettingRow
          id="setting-agent-connection"
          title="Let agents connect"
          description="Agents see the open page, the validation findings and how pages depend on each other. They can show you a page here. They cannot change files through Studio."
          control={(
            <SettingsToggle
              label="Let agents connect"
              checked={connection?.enabled ?? false}
              onCheckedChange={(enabled) => void agents.setEnabled(enabled)}
            />
          )}
        />
        {error && <p className="settings-inline-error" role="alert">{error}</p>}
        {connection?.enabled && (
          <>
            <SettingRow
              title="Port"
              description="Part of the address that agents keep. Change it when another program uses the same one."
              control={<PortField port={connection.port} onChange={agents.setPort} />}
            />
            <SettingRow
              title="Token"
              description="Studio answers only agents that send it. A new token shuts out every agent that has the old one."
              control={(
                <button type="button" className="btn" onClick={() => void agents.renewToken()}>
                  Create a new token
                </button>
              )}
            />
          </>
        )}
      </SettingsGroup>
      {connection?.enabled && !connection.error && (
        <AgentSetup connection={connection} outdated={outdated} />
      )}
    </>
  );
}

function PortField({
  port,
  onChange,
}: {
  port: number;
  onChange: (port: number) => Promise<void>;
}) {
  const [draft, setDraft] = useState<number | null>(port);
  return (
    <NumberField.Root
      value={draft}
      min={FIRST_PORT}
      max={LAST_PORT}
      format={{ useGrouping: false }}
      onValueChange={setDraft}
      onValueCommitted={(value) => {
        if (value === null) setDraft(port);
        else if (value !== port) void onChange(value);
      }}
    >
      <NumberField.Group className="ui-numberfield-group">
        <NumberField.Input
          className="ui-numberfield-input agent-port"
          aria-label="Port"
          onKeyDown={(event) => {
            if (event.key !== "Enter") return;
            // The field commits its value when it loses the focus.
            event.currentTarget.blur();
            event.currentTarget.focus();
          }}
        />
      </NumberField.Group>
    </NumberField.Root>
  );
}

function AgentSetup({
  connection,
  outdated,
}: {
  connection: AgentConnection;
  outdated: boolean;
}) {
  const [agent, setAgent] = useState<AgentId>("claude");
  const { copied, copy } = useCopy();
  const setup = AGENT_SETUPS[agent];
  const text = setup.text(connection);

  return (
    <SettingsGroup
      title="Set up an agent"
      description="Each agent needs this once. Studio must be open when the agent starts."
    >
      <SettingRow
        title="Agent"
        description="Choose the agent that you work with."
        control={(
          <SettingsSelect
            label="Agent"
            value={agent}
            options={AGENTS}
            optionLabel={(id) => AGENT_SETUPS[id].label}
            onChange={setAgent}
          />
        )}
      />
      <div role="status">
        {outdated && (
          <p className="agent-setup__outdated">
            Agents that you set up earlier no longer reach Studio. Set them up again.
            {setup.remove && (
              <> Remove the older entry first: <code>{setup.remove}</code></>
            )}
          </p>
        )}
      </div>
      <div className="agent-setup">
        <p>{setup.instruction}</p>
        <div className="agent-setup__text">
          <pre><code>{text}</code></pre>
          <button type="button" className="btn" onClick={() => void copy(text)}>
            {copied
              ? <Check size={14} aria-hidden="true" />
              : <Copy size={14} aria-hidden="true" />}
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
        <p>Then start the agent and ask: <q>What do I have open in OKF Studio?</q></p>
      </div>
    </SettingsGroup>
  );
}
