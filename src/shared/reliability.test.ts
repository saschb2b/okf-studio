import { mockConcept } from "@/mock/conceptFixtures.ts";
import { describe, expect, it } from "vitest";
import { assessReliability, reliabilityFindings } from "@/shared/reliability.ts";
import type { Concept, ProfileReport } from "@/shared/types.ts";

const NOW = Date.parse("2026-07-23T12:00:00Z");

function concept(id: string, extra: Record<string, unknown>): Concept {
  return mockConcept({ id, type: "Policy", title: id, extra });
}

function stateOf(overrides: Partial<Concept>): string {
  return assessReliability(mockConcept(overrides), null, NOW).state;
}

const report: ProfileReport = {
  schemaVersion: 1,
  profiles: [],
  diagnostics: [],
  edges: [
    {
      sourceId: "current",
      targetId: "old",
      namespace: "io.okf.reliability",
      type: "supersedes",
      label: "Supersedes",
      inverse: "superseded-by",
      recognized: true,
      targetExists: true,
      portableLink: true,
    },
    {
      sourceId: "old",
      targetId: "current",
      namespace: "io.okf.reliability",
      type: "supersedes",
      label: "Supersedes",
      inverse: "superseded-by",
      recognized: true,
      targetExists: true,
      portableLink: true,
    },
  ],
  truncated: false,
};

describe("reliability assessment", () => {
  it("derives qualified states without making missing metadata an error", () => {
    expect(assessReliability(concept("plain", {}), null, NOW)).toMatchObject({
      hasMetadata: false,
      state: "current",
      diagnostics: [],
    });
    expect(assessReliability(concept("old", {
      lifecycle: "active",
      confidence: 0.6,
      review_after: "2026-01-01",
    }), report, NOW)).toMatchObject({
      hasMetadata: true,
      state: "superseded",
      confidence: 0.6,
      supersededBy: ["current"],
      diagnostics: ["An active concept also declares a replacement."],
    });
    expect(assessReliability(
      concept("malformed", { confidence: { score: 0.8 } }),
      null,
      NOW,
    ).diagnostics).toContain("Confidence must be a number from 0 to 1.");
  });

  it("reads the lifecycle that OKF defines", () => {
    expect(stateOf({ status: "draft" })).toBe("current");
    expect(stateOf({ status: "deprecated" })).toBe("deprecated");
    expect(stateOf({ status: "archived" })).toBe("unknown-status");
    expect(stateOf({ staleAfter: "2026-07-23", staleAt: Date.parse("2026-07-23") }))
      .toBe("review-overdue");
    expect(stateOf({ staleAfter: "2026-07-24", staleAt: Date.parse("2026-07-24") }))
      .toBe("current");
    expect(stateOf({ staleAfter: "next summer", staleAt: null })).toBe("review-overdue");
  });

  it("names the replacement of a deprecated concept", () => {
    const old = mockConcept({
      status: "deprecated",
      supersededBy: "../policies/new.md",
      pathFields: [{
        field: "superseded_by",
        path: "policies/new.md",
        conceptId: "policies/new",
      }],
    });
    expect(assessReliability(old, null, NOW)).toMatchObject({
      state: "superseded",
      supersededBy: ["policies/new"],
      hasMetadata: false,
    });
    expect(assessReliability({ ...old, pathFields: [] }, null, NOW).supersededBy)
      .toEqual(["../policies/new.md"]);
    // OKF: the field has a meaning only with `status: deprecated`.
    expect(assessReliability({ ...old, status: "stable" }, null, NOW)).toMatchObject({
      state: "current",
      supersededBy: [],
    });
  });

  it("reads a list of replacements from the profile", () => {
    expect(assessReliability(
      concept("old", { lifecycle: "superseded", superseded_by: ["b", "a", "b"] }),
      null,
      NOW,
    )).toMatchObject({ hasMetadata: true, state: "superseded", supersededBy: ["a", "b"] });
  });

  it("reports malformed ranges and supersession cycles as advisory findings", () => {
    const findings = reliabilityFindings([
      concept("old", {
        lifecycle: "superseded",
        confidence: 4,
        effective_from: "2027-01-01",
        effective_until: "2026-01-01",
      }),
      concept("current", {}),
    ], report, NOW);

    expect(findings.some((finding) => finding.message.includes("Confidence"))).toBe(true);
    expect(findings.some((finding) => finding.message.includes("effective_from"))).toBe(true);
    expect(findings).toContainEqual(expect.objectContaining({
      ruleId: "reliability.supersession-cycle",
      conceptIds: ["current", "old"],
    }));
  });
});
