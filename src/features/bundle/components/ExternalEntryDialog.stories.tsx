import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { ExternalEntryPreviewDialog } from "@/features/bundle/components/ExternalEntryDialog.tsx";

const inspectEntry = {
  requestId: "external-story-inspect",
  source: "deepLink" as const,
  action: "inspect" as const,
  bundleRoot: "C:\\Knowledge\\product-spec",
  conceptId: "features/concept-reader",
  omittedFields: ["attachment", "callback"],
};

const meta = {
  title: "Bundle/External entry preview",
  component: ExternalEntryPreviewDialog,
  args: {
    entry: inspectEntry,
    busy: false,
    continueDisabled: false,
    error: null,
    onDismiss: fn(),
    onContinue: fn(),
  },
} satisfies Meta<typeof ExternalEntryPreviewDialog>;

export default meta;
type Story = StoryObj<typeof meta>;

export const InspectWithUnknownFields: Story = {
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await expect(await canvas.findByRole("dialog", { name: "Review external request" })).toBeVisible();
    await expect(canvas.getByText("features/concept-reader")).toBeVisible();
    await expect(canvas.getByText("attachment, callback")).toBeVisible();
    await userEvent.click(canvas.getByRole("button", { name: "Continue" }));
    await expect(args.onContinue).toHaveBeenCalledOnce();
  },
};

export const ExistingGrant: Story = {
  args: {
    entry: {
      ...inspectEntry,
      requestId: "external-story-open",
      source: "cli",
      action: "open",
      omittedFields: [],
    },
  },
};

export const AwaitingSystemConfirmation: Story = {
  args: { busy: true },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await expect(await canvas.findByRole("button", { name: /Waiting for confirmation/i })).toBeDisabled();
  },
};

export const ConfirmationError: Story = {
  args: { error: "The selected folder is no longer available." },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("no longer available");
  },
};

export const ApprovedTargetUnavailable: Story = {
  args: {
    error: "The approved folder does not contain an OKF bundle.",
    continueDisabled: true,
  },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement.ownerDocument.body);
    await expect(await canvas.findByRole("alert")).toHaveTextContent("does not contain an OKF bundle");
    await expect(canvas.getByRole("button", { name: "Continue" })).toBeDisabled();
    await expect(canvas.getByRole("button", { name: "Dismiss" })).toBeEnabled();
  },
};

export const Narrow: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
};
