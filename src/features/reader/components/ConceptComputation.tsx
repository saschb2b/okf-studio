// The contract of an Attested Computation, in the Reader's rail.
//
// The type exists so a consumer can check that a reported number came from the
// sanctioned computation rather than from an agent writing plausible SQL. This
// panel shows the contract that makes the check possible: how it runs, which
// holes an agent may fill, what evidence a run must return, and what turns that
// evidence into a verdict.

import { FileCode2, Play, ShieldCheck, TriangleAlert } from "lucide-react";
import { useState } from "react";
import type { Concept } from "@/shared/types.ts";
import { AttestRunDialog } from "@/features/bundle/components/AttestRunDialog.tsx";
import { FieldLink, type FieldLinkHandlers } from "@/features/reader/components/FieldLink.tsx";
import "@/shared/styles/chrome.css";
import "./ConceptComputation.css";

interface ConceptComputationProps extends FieldLinkHandlers {
  concept: Concept;
  /** Absent in stories that render the contract alone; the check needs a
   *  bundle to read the sanctioned computation back out of. */
  bundleRoot?: string;
}

/** Whether this concept carries a computation contract worth showing. */
export function hasComputation(concept: Concept): boolean {
  return concept.computation !== null;
}

export function ConceptComputation({
  concept,
  bundleRoot,
  ...handlers
}: ConceptComputationProps) {
  const [attesting, setAttesting] = useState(false);
  const contract = concept.computation;
  if (!contract) return null;

  const receipt = contract.executor?.receipt ?? [];
  const executor = contract.executor?.resource ?? null;
  const attester = contract.attester?.resource ?? null;

  return (
    <div className="concept-computation">
      <p className="concept-computation__runtime">
        <Play size={14} aria-hidden="true" />
        {contract.runtime
          ? <span>Runs on <code>{contract.runtime}</code></span>
          : <span>No runtime declared</span>}
      </p>

      {/* The line that makes the type worth anything, stated where a reader
          weighing the contract will see it. */}
      <p className="concept-computation__rule">
        An agent may supply values for the parameters below. It must not author or
        edit the computation.
      </p>

      {/* Without a runtime or an attester nobody can check a run, so no value may
          be presented as attested. */}
      {(!contract.runtime || !attester) && (
        <p className="concept-computation__gap" role="note">
          <TriangleAlert size={14} aria-hidden="true" />
          <span>
            {`No result can count as attested: the contract declares no ${
              [!contract.runtime && "runtime", !attester && "attester"].filter(Boolean).join(" and no ")
            }.`}
          </span>
        </p>
      )}

      <div className="concept-computation__section">
        <h4>Parameters</h4>
        {contract.parameters.length === 0
          ? <p className="concept-computation__empty">None. The computation takes no inputs.</p>
          : (
            <ul className="concept-computation__parameters">
              {contract.parameters.map((parameter) => (
                <li key={parameter.name}>
                  <code>{parameter.name}</code>
                  {parameter.type && <span className="concept-computation__type">{parameter.type}</span>}
                  {parameter.required && (
                    <span className="concept-computation__required">required</span>
                  )}
                </li>
              ))}
            </ul>
          )}
      </div>

      <div className="concept-computation__section">
        <h4>Computation</h4>
        {contract.computation && (
          <p className="concept-computation__where">
            <FileCode2 size={13} aria-hidden="true" />
            <FieldLink
              concept={concept}
              field="computation"
              value={contract.computation}
              {...handlers}
            >
              <code>{contract.computation}</code>
            </FieldLink>
          </p>
        )}
        {/* Both forms land under the same heading in the reading column, so a
            reader never has to care which one the producer chose. */}
        <p className="concept-computation__empty">
          {contract.computation ? "Stored in a file, and shown" : "Inline,"} under the{" "}
          <code>#&nbsp;Computation</code> heading of the page.
        </p>
      </div>

      <div className="concept-computation__section">
        <h4>Evidence a run must return</h4>
        {receipt.length === 0
          ? (
            <p className="concept-computation__empty">
              None declared, so a run returns nothing for an attester to inspect.
            </p>
          )
          : (
            <ul className="concept-computation__receipt">
              {receipt.map((field) => <li key={field}><code>{field}</code></li>)}
            </ul>
          )}
      </div>

      {executor && (
        <div className="concept-computation__section">
          <h4>Run instructions</h4>
          <p className="concept-computation__where">
            <Play size={13} aria-hidden="true" />
            <FieldLink concept={concept} field="executor.resource" value={executor} {...handlers}>
              <code>{executor}</code>
            </FieldLink>
          </p>
        </div>
      )}

      <div className="concept-computation__section">
        <h4>Attester</h4>
        {attester
          ? (
            <>
              <p className="concept-computation__where">
                <ShieldCheck size={13} aria-hidden="true" />
                <FieldLink concept={concept} field="attester.resource" value={attester} {...handlers}>
                  <code>{attester}</code>
                </FieldLink>
              </p>
              <p className="concept-computation__empty">Deterministic code, never a model.</p>
            </>
          )
          : (
            <p className="concept-computation__empty">
              None declared, so nothing turns a receipt into a verdict.
            </p>
          )}
      </div>

      {bundleRoot && (
        <>
          <button
            type="button"
            className="btn concept-computation__check"
            onClick={() => setAttesting(true)}
          >
            Check a run…
          </button>
          <AttestRunDialog
            open={attesting}
            onOpenChange={setAttesting}
            bundleRoot={bundleRoot}
            concept={concept}
          />
        </>
      )}
    </div>
  );
}
