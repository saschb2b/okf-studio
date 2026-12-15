import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, within } from "storybook/test";
import { renderMarkdown } from "@/shared/render/markdown.ts";
import "./Reader.css";

const markdown = `# Bundle inventory

| Package | Status | Contents |
| --- | --- | --- |
| Sales | Current | Daily totals by region, channel and currency, with links to the orders and refunds tables. |
| Catalog | Draft | Product names, categories and countries where each product is available. |
| Inventory | Current | The most recent stock count for each warehouse, with definitions for reserved and damaged units. |
| Reports | Archived | Monthly summaries for the previous fiscal year, including the closing exchange rate. |
| international-shipping-destinations | Experimental | Delivery windows for each warehouse and destination, measured from the date of dispatch. |`;

const html = renderMarkdown(markdown);

function MarkdownTable() {
  return (
    <article className="concept-reader">
      <div className="body markdown" dangerouslySetInnerHTML={{ __html: html }} />
    </article>
  );
}

const meta = {
  title: "Reader/MarkdownTable",
  component: MarkdownTable,
  parameters: { layout: "fullscreen" },
} satisfies Meta<typeof MarkdownTable>;

export default meta;
type Story = StoryObj<typeof meta>;

export const DenseProse: Story = {
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = canvas.getByRole("table");
    const scroll = table.parentElement;
    const packageHeader = canvas.getByRole("columnheader", { name: "Package" });

    await expect(table).toBeVisible();
    await expect(scroll).toHaveClass("markdown-table-scroll");
    await expect(scroll).toHaveAttribute("tabindex", "0");
    await expect(packageHeader.getBoundingClientRect().width).toBeGreaterThan(56);
  },
};

export const Narrow: Story = {
  globals: { viewport: { value: "mobile1", isRotated: false } },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const table = canvas.getByRole("table");
    const scroll = table.parentElement;

    await expect(table).toBeVisible();
    await expect(scroll).toHaveClass("markdown-table-scroll");
    await expect(scroll?.scrollWidth).toBeGreaterThan(scroll?.clientWidth ?? 0);
    await expect(document.body.scrollWidth).toBe(document.body.clientWidth);
  },
};
