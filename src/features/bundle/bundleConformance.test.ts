import { describe, expect, it } from "vitest";
import type { Issue } from "@/shared/types.ts";
import { getBundleConformance } from "./bundleConformance.ts";

const BROKEN_LINK: Issue = {
  code: "broken-link",
  level: "warning",
  path: "tables/orders.md",
  conceptId: "tables/orders",
  message: "The link target is not in the bundle: gone.md",
};
const DUPLICATE_KEY: Issue = {
  code: "duplicate-key",
  level: "error",
  path: "tables/orders.md",
  conceptId: "tables/orders",
  message: "A key occurs more than once.",
};

describe("getBundleConformance", () => {
  it.each([
    {
      issues: [],
      expected: { kind: "ok", label: "Conformant", detail: "No OKF issues" },
    },
    {
      issues: [BROKEN_LINK],
      expected: {
        kind: "warning",
        label: "Conformant with warnings",
        detail: "1 warning",
      },
    },
    {
      issues: [DUPLICATE_KEY, BROKEN_LINK],
      expected: {
        kind: "error",
        label: "Not conformant",
        detail: "1 error · 1 warning",
      },
    },
  ])("summarizes $expected.kind bundles", ({ issues, expected }) => {
    expect(getBundleConformance(issues)).toMatchObject(expected);
  });
});
