// Shared concept and bundle fixtures.
//
// The core always serializes every OKF field: an empty `sources` is `[]` and an
// absent `generated` is `null`. That is right for the contract and tedious for a
// fixture, so one builder holds the neutral shape and every caller names only
// what its test is about.

import type { Bundle, Concept } from "@/shared/types.ts";

/**
 * A concept that declares none of the optional OKF fields: no provenance, no
 * confirmation, stable, never stale. A page with only a `type` parses to this.
 */
export const NO_PROVENANCE = {
  changedAt: null,
  sources: [],
  usageWindow: null,
  generated: null,
  verified: [],
  status: "stable",
  supersededBy: null,
  staleAfter: null,
  staleAt: null,
  computation: null,
  pathFields: [],
} as const satisfies Partial<Concept>;

export function mockConcept(overrides: Partial<Concept> = {}): Concept {
  return {
    id: "tables/orders",
    type: "Table",
    title: "Orders",
    description: "One row per order.",
    tags: [],
    timestamp: null,
    resource: null,
    ...NO_PROVENANCE,
    extra: {},
    body: "",
    links: [],
    externalLinks: [],
    brokenLinks: [],
    citedBy: [],
    degree: 0,
    ...overrides,
  };
}

export function mockBundle(overrides: Partial<Bundle> = {}): Bundle {
  return {
    root: "/bundle",
    name: "Test bundle",
    description: null,
    license: null,
    okfVersion: "0.3",
    odsfVersion: null,
    extra: {},
    concepts: [],
    indexes: [],
    log: [],
    linkedFiles: [],
    issues: [],
    confidence: "confident",
    ...overrides,
  };
}
