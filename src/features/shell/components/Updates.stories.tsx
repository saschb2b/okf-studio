import { useEffect } from "react";
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, waitFor, within } from "storybook/test";
import { MOCK_UBUNTU_UPDATE } from "@/mock/fixture.ts";
import { WithStore } from "@/mock/withStore.tsx";
import { useApp } from "@/shared/store.tsx";
import type { UpdateStatus } from "@/shared/platform/updater.ts";
import { Settings } from "@/features/shell/components/Settings.tsx";

function Updates({ status }: { status: UpdateStatus }) {
  const { actions } = useApp();
  useEffect(() => {
    actions.setUpdateStatus(status);
    actions.setSettingsOpen(true);
  }, [actions, status]);
  return <Settings initialSection="updates" />;
}

const meta = {
  title: "Shell/Updates",
  component: Updates,
  parameters: { layout: "fullscreen" },
  decorators: [(Story) => <WithStore><Story /></WithStore>],
} satisfies Meta<typeof Updates>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Ubuntu: Story = {
  args: { status: MOCK_UBUNTU_UPDATE },
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const button = await screen.findByRole("button", { name: "Update to v1.2.3" });
    await waitFor(() => expect(button).toBeVisible());
    await expect(screen.getByRole("heading", { name: /^OKF Studio v[0-9]+\./ })).toBeVisible();
  },
};

export const Downloading: Story = {
  args: { status: { kind: "downloading", version: "1.2.3", percent: 42 } },
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    await expect(await screen.findByRole("progressbar", { name: "Update download" })).toHaveValue(42);
  },
};

export const Installing: Story = {
  args: { status: { kind: "installing", version: "1.2.3" } },
};

export const Ready: Story = {
  args: { status: { kind: "ready", version: "1.2.3" } },
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const button = await screen.findByRole("button", { name: "Restart Studio" });
    await waitFor(() => expect(button).toBeVisible());
  },
};

export const Manual: Story = {
  args: { status: { kind: "available", version: "1.2.3", method: "manual" } },
};

export const Declined: Story = {
  args: { status: { kind: "error", message: "Ubuntu did not authorize installation." } },
  play: async ({ canvasElement }) => {
    const screen = within(canvasElement.ownerDocument.body);
    const button = await screen.findByRole("button", { name: "Try again" });
    await waitFor(() => expect(button).toBeVisible());
  },
};
