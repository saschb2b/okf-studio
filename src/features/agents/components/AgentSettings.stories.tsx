import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
import type { AgentConnection } from "@/features/agents/types.ts";
import { useAgentConnection } from "@/features/agents/useAgentConnection.ts";
import type { AgentConnectionControls } from "@/features/agents/useAgentConnection.ts";
import { resetBrowserMockForTests } from "@/shared/ipc.ts";
import { AgentSettings } from "./AgentSettings.tsx";
import "@/features/shell/components/SettingsWorkspace.css";

const connection: AgentConnection = {
  enabled: true,
  port: 47_653,
  url: "http://127.0.0.1:47653/mcp",
  token: "3f6c1a9e5b7d4c0288e1f4a2b6d9c753",
  error: null,
};

function controls(change: Partial<AgentConnectionControls> = {}): AgentConnectionControls {
  return {
    connection,
    error: null,
    outdated: false,
    setEnabled: fn(),
    setPort: fn(),
    renewToken: fn(),
    ...change,
  };
}

/** The settings with the connection of the browser mock behind them. */
function LiveSettings() {
  return <AgentSettings agents={useAgentConnection(true)} />;
}

const meta = {
  title: "Agents/Settings",
  component: AgentSettings,
  args: { agents: controls() },
  beforeEach: () => resetBrowserMockForTests(),
  decorators: [
    (Story) => (
      <main className="settings-workspace__content">
        <Story />
      </main>
    ),
  ],
} satisfies Meta<typeof AgentSettings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Off: Story = {
  args: { agents: controls({ connection: { ...connection, enabled: false } }) },
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("checkbox", { name: "Let agents connect" })).not.toBeChecked();
    await expect(canvas.queryByRole("heading", { name: "Set up an agent" })).toBeNull();
    await expect(canvas.queryByRole("textbox", { name: "Port" })).toBeNull();
  },
};

export const On: Story = {
  play: async ({ canvas }) => {
    await expect(canvas.getByRole("textbox", { name: "Port" })).toHaveValue("47653");
    await expect(canvas.getByText(/^claude mcp add/)).toHaveTextContent(connection.token);
    await expect(canvas.getByRole("status")).toBeEmptyDOMElement();
  },
};

export const PortInUse: Story = {
  args: {
    agents: controls({
      connection: { ...connection, error: "Another program uses port 47653. Choose another port." },
      error: "Another program uses port 47653. Choose another port.",
    }),
  },
  play: async ({ args, canvas }) => {
    await expect(canvas.getByRole("alert")).toHaveTextContent("Choose another port");
    // No agent can use this address yet.
    await expect(canvas.queryByRole("heading", { name: "Set up an agent" })).toBeNull();

    const port = canvas.getByRole("textbox", { name: "Port" });
    await userEvent.clear(port);
    await userEvent.type(port, "47700{Enter}");
    await expect(args.agents.setPort).toHaveBeenCalledOnce();
    await expect(args.agents.setPort).toHaveBeenCalledWith(47_700);
    await expect(port).toHaveFocus();
  },
};

export const ChooseAnAgent: Story = {
  play: async ({ canvas, canvasElement }) => {
    const popup = within(canvasElement.ownerDocument.body);
    await userEvent.click(canvas.getByRole("combobox", { name: "Agent" }));
    await userEvent.click(await popup.findByRole("option", { name: "Codex" }));
    await expect(canvas.getByText("Add this to ~/.codex/config.toml:")).toBeVisible();
    await expect(canvas.getByText(/^\[mcp_servers.okf-studio\]/)).toBeVisible();
    await waitFor(() => expect(popup.queryByRole("listbox")).toBeNull());
  },
};

export const TurnOnAndRenewTheToken: Story = {
  render: () => <LiveSettings />,
  play: async ({ canvas }) => {
    await userEvent.click(canvas.getByRole("checkbox", { name: "Let agents connect" }));
    const command = await canvas.findByText(/^claude mcp add/);
    await expect(command).toHaveTextContent(connection.token);

    await userEvent.click(canvas.getByRole("button", { name: "Create a new token" }));
    await expect(await canvas.findByText(/Set them up again/)).toBeVisible();
    await expect(command).not.toHaveTextContent(connection.token);

    const port = canvas.getByRole("textbox", { name: "Port" });
    await userEvent.clear(port);
    await userEvent.type(port, "47700{Enter}");
    await waitFor(() => expect(command).toHaveTextContent("http://127.0.0.1:47700/mcp"));

    // An empty field goes back to the port in use.
    await userEvent.clear(port);
    await userEvent.tab();
    await expect(port).toHaveValue("47700");
  },
};
