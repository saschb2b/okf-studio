// The computation contract across the shapes a bundle produces, including the
// incomplete ones — a contract missing its attester or receipt cannot gate
// anything, and the panel has to say so rather than render a tidy blank.

import type { Meta, StoryObj } from "@storybook/react-vite";
import { expect, fn } from "storybook/test";
import { mockConcept } from "@/mock/conceptFixtures.ts";
import { ConceptComputation } from "./ConceptComputation.tsx";

function Rail({ children }: { children: React.ReactNode }) {
  return (
    <div style={{ width: 320, padding: "var(--space-12)", background: "var(--bg-elev)" }}>
      {children}
    </div>
  );
}

const COMPLETE = {
  runtime: "bigquery",
  parameters: [
    { name: "year", type: "integer", required: true },
    { name: "region", type: "string", required: false },
  ],
  computation: null,
  executor: {
    resource: "/runbooks/run-on-bigquery.md",
    receipt: ["job_id", "executed_sql", "result"],
  },
  attester: { resource: "https://example.com/attesters/revenue.py" },
};

const meta = {
  title: "Reader/ConceptComputation",
  component: ConceptComputation,
  args: { onOpenConcept: fn(), onOpenAddress: fn() },
  render: (args) => (
    <Rail>
      <ConceptComputation {...args} />
    </Rail>
  ),
} satisfies Meta<typeof ConceptComputation>;

export default meta;
type Story = StoryObj<typeof meta>;

/** Everything declared, with the computation inline under its heading. */
export const InlineComputation: Story = {
  args: {
    concept: mockConcept({
      type: "Attested Computation",
      title: "Revenue for fiscal year",
      computation: COMPLETE,
      pathFields: [
        {
          field: "executor.resource",
          path: "runbooks/run-on-bigquery.md",
          conceptId: "runbooks/run-on-bigquery",
        },
      ],
    }),
  },
  play: async ({ args, canvas, userEvent }) => {
    await expect(canvas.getByText("bigquery")).toBeVisible();
    // The constraint the type exists to enforce.
    await expect(canvas.getByText(/must not author or\s+edit the computation/)).toBeVisible();
    await expect(canvas.getByText("required")).toBeVisible();
    await expect(canvas.getByText("job_id")).toBeVisible();
    // The instructions are a page of the bundle, and the attester is not.
    await userEvent.click(canvas.getByRole("button", { name: "/runbooks/run-on-bigquery.md" }));
    await expect(args.onOpenConcept).toHaveBeenCalledWith(
      "runbooks/run-on-bigquery",
      expect.anything(),
    );
    await userEvent.click(canvas.getByRole("button", { name: /attesters\/revenue.py/ }));
    await expect(args.onOpenAddress).toHaveBeenCalledWith(
      "https://example.com/attesters/revenue.py",
    );
    await expect(canvas.queryByText(/No result can count as attested/)).toBeNull();
  },
};

/**
 * Stored in a file. The panel names the path; the reading column renders its
 * text under the same `# Computation` heading the inline form uses, so a reader
 * cannot tell which form the producer chose.
 */
export const FileComputation: Story = {
  args: {
    concept: mockConcept({
      type: "Attested Computation",
      computation: {
        ...COMPLETE,
        computation: "/computations/revenue.sql",
      },
      pathFields: [
        { field: "computation", path: "computations/revenue.sql", conceptId: null },
      ],
    }),
  },
  play: async ({ canvas }) => {
    // The query is already on the page, so its path is text and not a link.
    await expect(canvas.getByText("/computations/revenue.sql")).toBeVisible();
    await expect(canvas.queryByRole("button", { name: /revenue.sql/ })).toBeNull();
    await expect(canvas.getByText(/Stored in a file/)).toBeVisible();
  },
};

/**
 * No receipt fields and no attester. The contract parses, and gates nothing. The
 * panel says so and does not leave a tidy blank where the checks should be.
 */
export const CannotGate: Story = {
  args: {
    concept: mockConcept({
      type: "Attested Computation",
      computation: {
        runtime: "python",
        parameters: [],
        computation: null,
        executor: { resource: null, receipt: [] },
        attester: { resource: null },
      },
    }),
  },
  play: async ({ canvas }) => {
    await expect(
      canvas.getByText(/nothing for an attester to inspect/),
    ).toBeVisible();
    await expect(
      canvas.getByText(/nothing turns a receipt into a verdict/),
    ).toBeVisible();
    await expect(
      canvas.getByText(/No result can count as attested: the contract declares no attester/),
    ).toBeVisible();
    await expect(canvas.getByText(/takes no inputs/)).toBeVisible();
  },
};

/** Nobody can tell how this would run, so nobody can check a result either. */
export const NoRuntime: Story = {
  args: {
    concept: mockConcept({
      type: "Attested Computation",
      computation: { ...COMPLETE, runtime: "", attester: null },
    }),
  },
  play: async ({ canvas }) => {
    await expect(canvas.getByText("No runtime declared")).toBeVisible();
    await expect(canvas.getByText(/declares no runtime and no attester/)).toBeVisible();
  },
};

/** An ordinary concept carries no contract, and the panel renders nothing. */
export const NotAComputation: Story = {
  args: { concept: mockConcept() },
  play: async ({ canvasElement }) => {
    await expect(canvasElement.querySelector(".concept-computation")).toBeNull();
  },
};

/** Long paths and many parameters, which is where the rail gives out. */
export const LongValues: Story = {
  args: {
    concept: mockConcept({
      type: "Attested Computation",
      computation: {
        runtime: "bigquery",
        parameters: [
          { name: "fiscal_year", type: "integer", required: true },
          { name: "reporting_region_code", type: "string", required: true },
          { name: "include_intercompany", type: "boolean", required: false },
        ],
        computation:
          "/references/computations/finance/recognized-revenue-by-fiscal-year-and-region.sql",
        executor: {
          resource: "/references/skills/run-on-bigquery-with-service-account.md",
          receipt: ["job_id", "executed_sql", "result", "bytes_processed"],
        },
        attester: {
          resource: "https://example.com/finance/attesters/revenue-sql-equality.py",
        },
      },
    }),
  },
};
