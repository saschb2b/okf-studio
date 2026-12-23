// "Should I believe this, and is it still true?", in the Reader's rail.
//
// The order is the argument. The lifecycle comes first, because a retired or
// stale concept should stop a reader before they weigh how well-sourced it is.
// Then the trust tier, then who wrote it and who confirmed it, then the sources
// those confirmations rest on. A reader who stops after the first line has still
// learned the thing most likely to change their mind.
//
// A concept that declares none of it gets no panel. An empty one would read as
// an accusation and not as an absence.

import {
  AlertTriangle,
  BadgeCheck,
  CircleSlash,
  Clock,
  ShieldQuestion,
  UserCheck,
} from "lucide-react";
import type { Concept } from "@/shared/types.ts";
import {
  freshnessNotice,
  isHuman,
  isStale,
  sourceSignals,
  TIER_LABEL,
  tierMeaning,
  trustTier,
} from "@/shared/trust.ts";
import { FieldLink, type FieldLinkHandlers } from "@/features/reader/components/FieldLink.tsx";
import "@/shared/styles/chrome.css";
import "./ConceptTrust.css";

const TIER_ICON = {
  "unverified": ShieldQuestion,
  "machine-confirmed": BadgeCheck,
  "human-reviewed": UserCheck,
} as const;

interface ConceptTrustProps extends FieldLinkHandlers {
  concept: Concept;
  /** The moment to judge staleness at, in milliseconds. A story or a test pins it. */
  now?: number;
}

/** Whether this concept says anything a trust panel would show. */
export function hasTrustSignals(concept: Concept): boolean {
  return (
    concept.generated !== null ||
    concept.verified.length > 0 ||
    concept.sources.length > 0 ||
    concept.staleAfter !== null ||
    concept.supersededBy !== null ||
    concept.status !== "stable"
  );
}

export function ConceptTrust({ concept, now, ...handlers }: ConceptTrustProps) {
  if (!hasTrustSignals(concept)) return null;

  const tier = trustTier(concept);
  const TierIcon = TIER_ICON[tier];
  const notice = freshnessNotice(concept, now);
  const deprecated = concept.status === "deprecated";
  const NoticeIcon = deprecated ? CircleSlash : isStale(concept, now) ? Clock : AlertTriangle;

  return (
    <div className="concept-trust">
      {notice && (
        <p
          className="concept-trust__notice"
          data-severity={deprecated ? "deprecated" : "warning"}
          // A notice a reader must not miss, but not an error in the bundle:
          // status is a fact about the knowledge, not a defect in the file.
          role="note"
        >
          <NoticeIcon size={14} aria-hidden="true" />
          {notice}
        </p>
      )}

      {concept.supersededBy && (
        <dl className="concept-trust__facts">
          <div className="concept-trust__fact">
            <dt>Replacement</dt>
            <dd>
              <FieldLink
                concept={concept}
                field="superseded_by"
                value={concept.supersededBy}
                {...handlers}
              />
            </dd>
          </div>
        </dl>
      )}

      <p className="concept-trust__tier" data-tier={tier}>
        <TierIcon size={14} aria-hidden="true" />
        <span className="concept-trust__tier-label">{TIER_LABEL[tier]}</span>
      </p>
      <p className="concept-trust__meaning">{tierMeaning(concept)}</p>

      {(concept.generated !== null || concept.verified.length > 0) && (
        <dl className="concept-trust__facts">
          {concept.generated && (
            <div className="concept-trust__fact">
              <dt>Written by</dt>
              <dd>
                <code>{concept.generated.by}</code>
                {concept.changedAt && (
                  <>
                    {" "}
                    <time dateTime={concept.changedAt}>{concept.changedAt}</time>
                  </>
                )}
              </dd>
            </div>
          )}
          {concept.verified.length > 0 && (
            <div className="concept-trust__fact">
              <dt>Confirmed by</dt>
              <dd>
                <ul className="concept-trust__verifiers">
                  {concept.verified.map((event, index) => (
                    <li key={index} data-outdated={event.current ? undefined : "true"}>
                      {/* The sign-off of a person raises the tier, so it is worth
                          seeing which entry did it. */}
                      <code data-human={event.current && isHuman(event.by) ? "true" : undefined}>
                        {event.by}
                      </code>{" "}
                      <time dateTime={event.at}>{event.at}</time>
                      {!event.current && (
                        <span className="concept-trust__outdated">Not as new as the content</span>
                      )}
                    </li>
                  ))}
                </ul>
              </dd>
            </div>
          )}
        </dl>
      )}

      {concept.sources.length > 0 && (
        <div className="concept-trust__sources">
          <h4>Sources</h4>
          <ul>
            {concept.sources.map((source, index) => {
              const signals = sourceSignals(concept, source);
              const resource = (
                <FieldLink
                  concept={concept}
                  field={`sources[${index}].resource`}
                  value={source.resource}
                  {...handlers}
                />
              );
              return (
                <li key={index}>
                  <span className="concept-trust__source-title">{source.title ?? resource}</span>
                  {source.title && (
                    <span className="concept-trust__source-resource">{resource}</span>
                  )}
                  {signals.length > 0 && (
                    <span className="concept-trust__signals">{signals.join(" · ")}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
