// First-run surface: what a user sees before any bundle is open.
import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, within } from "storybook/test";
import { WithStore } from "@/mock/withStore.tsx";
import { EmptyState, StartScreen } from "@/features/shell/components/EmptyState.tsx";

const meta = {
  title: "Shell/EmptyState",
  component: EmptyState,
} satisfies Meta<typeof EmptyState>;

export default meta;
type Story = StoryObj<typeof meta>;

export const FirstRun: Story = {
  render: () => (
    <WithStore>
      <EmptyState />
    </WithStore>
  ),
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getAllByRole("button", { name: /open folder/i })[0]).toBeEnabled();
  },
};

const start = {
  loading: false,
  error: null,
  emptyFolder: null,
  openFolder: fn(),
  createBundle: fn(),
  openRemote: fn(),
};

export const Scanning: Story = {
  render: () => <StartScreen {...start} loading />,
};

export const Unreadable: Story = {
  render: () => <StartScreen {...start} error="Permission denied" />,
  play: async ({ canvasElement, userEvent }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: "Try another folder" }));
    await expect(start.openFolder).toHaveBeenCalled();
  },
};

export const NoBundles: Story = {
  render: () => <StartScreen {...start} emptyFolder="/data/notes" />,
  play: async ({ canvasElement, userEvent }) => {
    await userEvent.click(within(canvasElement).getByRole("button", { name: /Create a new bundle/ }));
    await expect(start.createBundle).toHaveBeenCalled();
  },
};
