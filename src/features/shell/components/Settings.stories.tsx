import type { Meta, StoryObj } from "@storybook/react-vite";
import { useEffect } from "react";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { WithStore } from "@/mock/withStore.tsx";
import { resetBrowserMockForTests } from "@/shared/ipc.ts";
import { useApp } from "@/shared/store.tsx";
import { Settings } from "./Settings.tsx";
import type { SettingsProps } from "./Settings.tsx";

function OpenSettings(props: SettingsProps) {
  const { actions } = useApp();
  useEffect(() => actions.setSettingsOpen(true), [actions]);
  return <Settings {...props} />;
}

const meta = {
  title: "Shell/Settings",
  component: Settings,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof Settings>;

export default meta;
type Story = StoryObj<typeof meta>;

export const General: Story = {
  render: () => (
    <WithStore>
      <OpenSettings initialSection="general" />
    </WithStore>
  ),
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const heading = await screen.findByRole("heading", { name: "General" });
    await waitFor(() => expect(heading).toBeVisible());
    await expect(screen.getByRole("textbox", { name: "Bundle scan depth" })).toHaveValue("8");
  },
};

export const AgentsAndReset: Story = {
  beforeEach: () => resetBrowserMockForTests(),
  render: () => (
    <WithStore>
      <OpenSettings initialSection="agents" />
    </WithStore>
  ),
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const toggle = await screen.findByRole("checkbox", { name: "Let agents connect" });
    await waitFor(() => expect(toggle).toBeVisible());
    await expect(toggle).not.toBeChecked();
    await userEvent.click(toggle);
    await waitFor(() => expect(toggle).toBeChecked());
    await userEvent.click(screen.getByRole("button", { name: "Reset to defaults" }));
    await waitFor(() => expect(toggle).not.toBeChecked());
  },
};

export const ReaderTextSize: Story = {
  render: () => (
    <WithStore>
      <OpenSettings initialSection="reading" />
    </WithStore>
  ),
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const size = await screen.findByRole("combobox", { name: "Reader text size" });
    await waitFor(() => expect(size).toBeVisible());
    await userEvent.click(size);
    await userEvent.click(await screen.findByRole("option", { name: "Large" }));
    await expect(size).toHaveTextContent("Large");
  },
};

export const SearchToSetting: Story = {
  render: () => (
    <WithStore>
      <OpenSettings initialQuery="reader text size" />
    </WithStore>
  ),
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const heading = await screen.findByRole("heading", { name: "Search results" });
    await waitFor(() => expect(heading).toBeVisible());
    const readerResult = screen.getByRole("button", { name: /reader text size/i });
    await userEvent.click(readerResult);
    await waitFor(() => expect(screen.getByRole("heading", { name: "Reading" })).toBeVisible());
    await expect(screen.getByRole("searchbox", { name: "Search settings" })).toHaveValue("");
  },
};

export const SearchResults: Story = {
  render: () => (
    <WithStore>
      <OpenSettings initialQuery="update" />
    </WithStore>
  ),
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const heading = await screen.findByRole("heading", { name: "Search results" });
    await waitFor(() => expect(heading).toBeVisible());
    await expect(screen.getByRole("button", { name: /application updates/i })).toBeVisible();
  },
};

export const NoSearchResults: Story = {
  render: () => (
    <WithStore>
      <OpenSettings initialQuery="satellite telemetry" />
    </WithStore>
  ),
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const empty = await screen.findByText("No settings found");
    await waitFor(() => expect(empty).toBeVisible());
    await expect(screen.getByText(/try a broader term/i)).toBeVisible();
  },
};

export const Narrow: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
  render: () => (
    <WithStore>
      <OpenSettings initialSection="appearance" />
    </WithStore>
  ),
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await expect(await screen.findByLabelText("Category")).toHaveValue("appearance");
  },
};
