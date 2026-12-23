// How much to believe a concept, and whether it still holds (OKF section 5).
//
// A bundle records who confirmed a concept and when. It cannot declare the
// result, so every surface derives it here, by the rules of
// crates/okf-core/src/model.rs.

import type { Concept, Source, TrustTier } from "@/shared/types.ts";

/** The statuses of a concept that is still in use, from OKF and from ODSF. */
const CURRENT_STATUSES = ["draft", "stable", "experimental"];

/** Whether an actor is a person. */
export function isHuman(actor: string): boolean {
  return actor.startsWith("human:");
}

/**
 * The tier from the confirmations that are as new as the content. An older one
 * says nothing about the text that is there now.
 */
export function trustTier(concept: Concept): TrustTier {
  const current = concept.verified.filter((event) => event.current);
  if (current.length === 0) return "unverified";
  return current.some((event) => isHuman(event.by)) ? "human-reviewed" : "machine-confirmed";
}

export const TIER_LABEL: Record<TrustTier, string> = {
  "unverified": "Unverified",
  "machine-confirmed": "Machine-confirmed",
  "human-reviewed": "Human-reviewed",
};

/** What the tier of a concept means for someone who wants to use it. */
export function tierMeaning(concept: Concept): string {
  switch (trustTier(concept)) {
    case "human-reviewed":
      return "A person has confirmed this against its sources.";
    case "machine-confirmed":
      return "Confirmed by an automated process, with no human sign-off.";
    case "unverified":
      return concept.verified.length > 0
        ? "No confirmation is as new as the content. Treat it as generated, not reviewed."
        : "Nobody has confirmed this. Treat it as generated, not reviewed.";
  }
}

/**
 * Whether someone must check the content again. A `stale_after` that Studio
 * cannot read never counts as fresh.
 */
export function isStale(concept: Concept, now = Date.now()): boolean {
  return concept.staleAfter !== null && (concept.staleAt === null || now >= concept.staleAt);
}

/** Whether a status is one that OKF or ODSF defines. */
export function isKnownStatus(status: string): boolean {
  return status === "deprecated" || CURRENT_STATUSES.includes(status);
}

/** Whether the concept is still meant to be used. */
export function isCurrent(concept: Concept, now = Date.now()): boolean {
  return CURRENT_STATUSES.includes(concept.status) && !isStale(concept, now);
}

/**
 * The one line a reader needs about the lifecycle, or null when there is nothing
 * to say. A retired concept comes first: checking it again would not bring it
 * back.
 */
export function freshnessNotice(concept: Concept, now = Date.now()): string | null {
  if (concept.status === "deprecated") {
    return "Deprecated. Kept for links and history, no longer current.";
  }
  if (!isKnownStatus(concept.status)) {
    return `OKF does not define the status “${concept.status}”, so this does not count as current.`;
  }
  if (concept.staleAfter !== null && concept.staleAt === null) {
    return `Its stale_after value “${concept.staleAfter}” is not a date, so this does not count as fresh.`;
  }
  if (isStale(concept, now)) {
    return `Stale since ${concept.staleAfter}. Someone must check it again.`;
  }
  if (concept.status === "draft") {
    return "Draft. Not yet reviewed, and possibly incomplete.";
  }
  return null;
}

/**
 * A source's credibility signals, as short labels. A use count comes with its
 * period, because 5,000 views in a week and in five years mean opposite things.
 */
export function sourceSignals(concept: Concept, source: Source): string[] {
  const signals: string[] = [];
  if (source.author) signals.push(`by ${source.author}`);
  if (source.usageCount !== null) {
    const count = new Intl.NumberFormat().format(source.usageCount);
    const { from = null, to = null } = source.usageWindow ?? concept.usageWindow ?? {};
    const period = from && to ? ` (${from} to ${to})` : from ? ` (since ${from})` : "";
    signals.push(`used ${count}×${period}`);
  }
  if (source.lastModified) signals.push(`source changed ${source.lastModified}`);
  return signals;
}
