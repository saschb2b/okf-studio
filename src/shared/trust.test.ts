import { describe, expect, it } from "vitest";
import { mockConcept } from "@/mock/conceptFixtures.ts";
import {
  freshnessNotice,
  isCurrent,
  isStale,
  sourceSignals,
  tierMeaning,
  trustTier,
} from "@/shared/trust.ts";
import type { Source, Verification } from "@/shared/types.ts";

const NOW = Date.parse("2026-06-01T12:00:00Z");
const NIGHTLY: Verification = {
  by: "process:finance-nightly",
  at: "2026-06-26T02:00:00Z",
  current: true,
};
const REVIEW: Verification = { by: "human:ahormati", at: "2026-06-25T09:00:00Z", current: true };

/** A concept with a `stale_after`, parsed as the core does it. */
function staleAfter(value: string) {
  const at = Date.parse(value);
  return mockConcept({ staleAfter: value, staleAt: Number.isNaN(at) ? null : at });
}

describe("trust tiers", () => {
  it("come from who confirmed the concept, and one person is enough", () => {
    expect(trustTier(mockConcept())).toBe("unverified");
    expect(trustTier(mockConcept({ verified: [NIGHTLY] }))).toBe("machine-confirmed");
    expect(trustTier(mockConcept({ verified: [NIGHTLY, REVIEW] }))).toBe("human-reviewed");
  });

  it("do not count the author as a confirmation", () => {
    const generated = mockConcept({
      generated: { by: "human:ahormati", at: "2026-06-20T22:53:05Z" },
    });
    expect(trustTier(generated)).toBe("unverified");
  });

  it("ignore a confirmation that is older than the content", () => {
    const review = { ...REVIEW, current: false };
    expect(trustTier(mockConcept({ verified: [review] }))).toBe("unverified");
    expect(trustTier(mockConcept({ verified: [review, NIGHTLY] }))).toBe("machine-confirmed");
    expect(tierMeaning(mockConcept({ verified: [review] }))).toContain("No confirmation is as new");
    expect(tierMeaning(mockConcept())).toContain("Nobody has confirmed this");
  });
});

describe("freshness", () => {
  it("ends at the instant that the concept names", () => {
    const concept = staleAfter("2026-06-01T12:00:00Z");
    expect(isStale(concept, NOW - 1)).toBe(false);
    expect(isStale(concept, NOW)).toBe(true);
    expect(isStale(mockConcept(), NOW)).toBe(false);
  });

  it("is never assumed for a date that cannot be read", () => {
    const concept = staleAfter("next quarter");
    expect(isStale(concept, NOW)).toBe(true);
    expect(freshnessNotice(concept, NOW)).toContain("“next quarter” is not a date");
  });

  it("has one line for a reader, and a retired concept comes first", () => {
    expect(freshnessNotice(mockConcept(), NOW)).toBeNull();
    expect(freshnessNotice(mockConcept({ status: "experimental" }), NOW)).toBeNull();
    expect(freshnessNotice(mockConcept({ status: "draft" }), NOW)).toContain("Not yet reviewed");
    expect(freshnessNotice(mockConcept({ status: "Live" }), NOW)).toContain("“Live”");
    expect(freshnessNotice(staleAfter("2026-01-01"), NOW)).toContain("Stale since 2026-01-01");
    expect(freshnessNotice({ ...staleAfter("2026-01-01"), status: "deprecated" }, NOW))
      .toContain("Deprecated");
  });

  it("decides together with the status whether a concept is current", () => {
    expect(isCurrent(mockConcept(), NOW)).toBe(true);
    expect(isCurrent(mockConcept({ status: "draft" }), NOW)).toBe(true);
    expect(isCurrent(mockConcept({ status: "deprecated" }), NOW)).toBe(false);
    expect(isCurrent(mockConcept({ status: "Live" }), NOW)).toBe(false);
    expect(isCurrent(staleAfter("2026-01-01"), NOW)).toBe(false);
  });
});

describe("source credibility signals", () => {
  const source: Source = {
    resource: "https://example.com/ga4",
    id: "ga4",
    title: "GA4 schema",
    author: null,
    usageCount: null,
    usageWindow: null,
    lastModified: null,
  };
  const june = { from: "2026-06-01", to: "2026-06-30" };
  // The count is formatted for the reader's locale, so the separator varies.
  const count = new Intl.NumberFormat().format(5000);

  it("frame a use count with its period", () => {
    const concept = mockConcept({ usageWindow: june });
    expect(
      sourceSignals(concept, {
        ...source,
        author: "team:ga4-docs",
        usageCount: 5000,
        lastModified: "2026-05-30",
      }),
    ).toEqual([
      "by team:ga4-docs",
      `used ${count}× (2026-06-01 to 2026-06-30)`,
      "source changed 2026-05-30",
    ]);
  });

  it("prefer the period of the source over the one of the concept", () => {
    const usageWindow = { from: "2026-01-01", to: null };
    expect(
      sourceSignals(mockConcept({ usageWindow: june }), { ...source, usageCount: 5000, usageWindow }),
    ).toEqual([`used ${count}× (since 2026-01-01)`]);
  });

  it("keep a count without a period, and say nothing without a signal", () => {
    expect(sourceSignals(mockConcept(), { ...source, usageCount: 12 })).toEqual(["used 12×"]);
    expect(sourceSignals(mockConcept(), source)).toEqual([]);
  });
});
