import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { WithStore } from "@/mock/withStore.tsx";
import { dirForIndexId } from "@/shared/selectors.ts";
import { useApp } from "@/shared/store.tsx";
import { FolderPath } from "@/features/bundle/components/FolderPath.tsx";

function PathPreview({ path }: { path: string }) {
  const { state } = useApp();
  const parent = state.activeConceptId === "index" ? null : dirForIndexId(state.activeConceptId);
  return <FolderPath path={parent ?? path} />;
}

const meta = {
  title: "Bundle/FolderPath",
  component: FolderPath,
  args: { path: "product/overview" },
} satisfies Meta<typeof FolderPath>;

export default meta;
type Story = StoryObj<typeof meta>;

export const ParentIndex: Story = {
  render: (args) => (
    <WithStore withBundle>
      <PathPreview {...args} />
    </WithStore>
  ),
  play: async ({ canvasElement, userEvent }) => {
    const canvas = within(canvasElement);
    await userEvent.click(await canvas.findByRole("button", { name: "Product" }));
    await expect(canvas.queryByRole("button", { name: "Product" })).not.toBeInTheDocument();
    await expect(canvas.getByRole("button", { name: "Bundle index" })).toBeVisible();
  },
};
