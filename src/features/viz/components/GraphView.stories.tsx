import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { WithStore } from "@/mock/withStore.tsx";
import { GraphView } from "@/features/viz/components/GraphView.tsx";

const meta = {
  title: "Viz/GraphView",
  component: GraphView,
  parameters: { layout: "fullscreen" },
  decorators: [
    (Story) => (
      <WithStore withBundle>
        <Story />
      </WithStore>
    ),
  ],
} satisfies Meta<typeof GraphView>;

export default meta;
type Story = StoryObj<typeof meta>;

export const BundleGraph: Story = {};

export const NarrowKeyboardInspection: Story = {
  render: () => (
    <div
      style={{
        position: "relative",
        width: "min(360px, 100vw)",
        height: "100vh",
      }}
    >
      <GraphView />
    </div>
  ),
  play: async ({ canvas, userEvent }) => {
    const graph = await canvas.findByRole("listbox", {
      name: /concept graph/i,
    });
    graph.focus();
    await userEvent.keyboard("{ArrowRight}");
    await expect(within(graph).getByRole("option")).toHaveAttribute(
      "aria-posinset",
      "2",
    );
  },
};
