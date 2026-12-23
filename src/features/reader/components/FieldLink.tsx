// A frontmatter value that can lead somewhere: to a concept in the bundle, or to
// an address that the system browser opens. Every other value is text. Studio
// does not open a file, and nobody can follow a source such as "all queries in
// project X".

import type { MouseEvent, ReactNode } from "react";
import type { Concept } from "@/shared/types.ts";
import "@/shared/styles/chrome.css";
import "./FieldLink.css";

/** The schemes that the app may hand to the system. */
const ADDRESS = /^(?:https?:\/\/|mailto:|tel:)/i;

/** How a panel follows its links. Without a handler, the value is text. */
export interface FieldLinkHandlers {
  onOpenConcept?: (id: string, event: MouseEvent<HTMLElement>) => void;
  onOpenAddress?: (url: string) => void;
}

interface FieldLinkProps extends FieldLinkHandlers {
  concept: Concept;
  /** The key of the value, as `Concept.pathFields` names it. */
  field: string;
  value: string;
  /** What to show in place of the value. */
  children?: ReactNode;
}

export function FieldLink({
  concept,
  field,
  value,
  children = value,
  onOpenConcept,
  onOpenAddress,
}: FieldLinkProps) {
  const id = concept.pathFields.find((entry) => entry.field === field)?.conceptId;
  if (id && onOpenConcept) {
    return (
      <button
        type="button"
        className="link-btn field-link"
        onClick={(event) => onOpenConcept(id, event)}
      >
        {children}
      </button>
    );
  }
  if (onOpenAddress && ADDRESS.test(value)) {
    return (
      <button
        type="button"
        className="link-btn field-link"
        title={`Opens in your browser: ${value}`}
        onClick={() => onOpenAddress(value)}
      >
        {children}
      </button>
    );
  }
  return <span className="field-text">{children}</span>;
}
