// The docked status strip over the real store and mock bundle: one compact
// cluster of workspace-panel toggles.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, userEvent, waitFor, within } from "storybook/test";
import { WithStore } from "@/mock/withStore.tsx";
import { MOCK_OPENING } from "@/mock/fixture.ts";
import { OpeningIndex } from "@/features/shell/components/EmptyState.tsx";
import { LoadingFooter, StatusBar } from "@/features/shell/components/StatusBar.tsx";

const meta = {
  title: "Shell/StatusBar",
  component: StatusBar,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof StatusBar>;

export default meta;
type Story = StoryObj<typeof meta>;

/** With the mock bundle open: bundle panel toggles. */
export const BundleOpen: Story = {
  render: () => (
    <WithStore withBundle>
      <StatusBar />
    </WithStore>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await waitFor(() =>
      expect(canvas.getByRole("button", { name: /^Toggle Git panel/ })).toBeVisible(),
    );
    const git = canvas.getByRole("button", { name: /^Toggle Git panel/ });
    await expect(git).toBeVisible();
    await userEvent.click(git);
    await expect(git).toHaveAttribute("aria-pressed", "true");
    await expect(canvas.getByRole("button", { name: "Toggle lineage panel" })).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /validation/i })).not.toBeInTheDocument();
    await expect(canvas.queryByText(/^\d+ concepts$/)).not.toBeInTheDocument();
  },
};

export const Reading: Story = {
  render: () => (
    <WithStore>
      <div className="app" style={{ height: "calc(100vh - var(--space-32))" }}>
        <OpeningIndex index={MOCK_OPENING[0].index} />
        <LoadingFooter progress={MOCK_OPENING[1]} />
      </div>
    </WithStore>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const bar = canvas.getByRole("progressbar", { name: "Reading pages" });
    await expect(bar).toHaveAttribute("value", String(MOCK_OPENING[1].done));
    await expect(bar).toHaveAttribute("max", String(MOCK_OPENING[1].total));
    const page = canvas.getByRole("button", { name: /^Overview/ });
    await userEvent.click(page);
    await expect(page).toHaveAttribute("aria-pressed", "true");
  },
};

export const Scanning: Story = {
  render: () => <LoadingFooter progress={{ phase: "scanning" }} />,
  play: async ({ canvasElement }) => {
    const progress = within(canvasElement).getByRole("progressbar", { name: "Finding pages" });
    await expect(progress).not.toHaveAttribute("value");
  },
};
