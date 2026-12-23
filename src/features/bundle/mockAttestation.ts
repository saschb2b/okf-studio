// The browser stand-in for `attest_computation_run`.
//
// Mirrors crates/okf-core/src/attest.rs closely on purpose. This is what the
// browser build and every component and integration test attest through, so a
// mock that passed runs the real engine would fail would make each of those
// tests a test of nothing — and this is a gate, where "looks like it works" is
// exactly the failure being guarded against.
//
// Two invariants are load-bearing and must not drift:
//   - `unavailable` is never `passed`; and
//   - a contract that cannot be read is a bundle defect, not a failed run.

import type {
  AttestationReport,
  CheckOutcome,
  ComputationContract,
  ComputationSource,
  Concept,
  ContractError,
} from "@/shared/types.ts";
import { isStale } from "@/shared/trust.ts";

/** The comparable shape of a query: no comments, one space, one case. */
export function canonicalize(computation: string): string {
  return computation
    .split("\n")
    .flatMap((line) => line.split("--", 1)[0].split(/\s+/))
    .filter((word) => word.length > 0)
    .join(" ")
    .toLowerCase();
}

const NUMBER = String.raw`[-+]?[0-9]+(?:\.[0-9]+)?(?:e[-+]?[0-9]+)?`;
const QUOTED = String.raw`'(?:[^']|'')*'|"(?:[^"]|"")*"`;
const LITERAL = `(?:${QUOTED}|${NUMBER}|null|true|false)`;
const LIST = `${LITERAL}(?: ?, ?${LITERAL})*`;
/** One bound value at the start of a canonical text. A query is not a value. */
const BOUND_VALUE = new RegExp(
  String.raw`^(?:(?:[a-z_]+ )?(?:${QUOTED})|[a-z_]*[(\[] ?${LIST}(?: as [a-z0-9_]+)? ?[)\]]|${LITERAL}|[@$:][a-z0-9_]+|\?)`,
);

/** Whether the executed text is the stored one with a value in each placeholder. */
function matchesWithBoundValues(
  stored: string,
  executed: string,
  { parameters }: ComputationContract,
): boolean {
  if (parameters.length === 0) return false;
  const names = parameters
    .map(({ name }) => canonicalize(name).replace(/[\\^$.*+?()[\]{}|]/g, String.raw`\$&`))
    .join("|");
  const placeholder = new RegExp(
    String.raw`[@$:](${names})\b|\{\{ ?(${names}) ?\}\}|\$?\{ ?(${names}) ?\}`,
    "g",
  );

  const values = new Map<string, string>();
  let rest = executed;
  let compared = 0;
  for (const found of stored.matchAll(placeholder)) {
    // In `x::date` the colons cast a value to a type.
    if (found[0].startsWith(":") && stored[found.index - 1] === ":") continue;
    const name = found.slice(1).find(Boolean) ?? "";
    const text = stored.slice(compared, found.index);
    if (!rest.startsWith(text)) return false;
    const value = BOUND_VALUE.exec(rest.slice(text.length))?.[0];
    // A parameter that occurs again has the same value.
    if (value === undefined || (values.get(name) ?? value) !== value) return false;
    values.set(name, value);
    rest = rest.slice(text.length + value.length);
    compared = found.index + found[0].length;
  }
  return values.size > 0 && rest === stored.slice(compared);
}

function provenanceCheck(
  stored: string,
  contract: ComputationContract,
  receipt: Record<string, string>,
): CheckOutcome {
  const field = Object.keys(receipt)
    .sort()
    .find((name) => name === "executed" || name.endsWith("_sql"));
  if (!field) {
    return {
      state: "unavailable",
      detail: "The receipt carries no executed-computation field to compare.",
    };
  }
  if (!receipt[field].trim()) {
    return { state: "unavailable", detail: `The receipt's ${field} is empty.` };
  }
  const storedShape = canonicalize(stored);
  const executedShape = canonicalize(receipt[field]);
  if (
    storedShape === executedShape ||
    matchesWithBoundValues(storedShape, executedShape, contract)
  ) {
    return { state: "passed" };
  }
  return {
    state: "failed",
    detail:
      `The ${field} does not match the stored computation. ` +
      "An agent may supply parameter values and must not author the computation.",
  };
}

/** The first fenced block in the section `Computation`, at any heading level. */
export function inlineComputation(body: string): string | null {
  let section: number | null = null;
  let fence: string | null = null;
  let block: string[] = [];
  for (const line of body.split("\n")) {
    const mark = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1];
    if (fence !== null) {
      if (mark?.startsWith(fence)) {
        if (section !== null) return block.join("\n");
        fence = null;
      } else {
        block.push(line);
      }
    } else if (mark) {
      fence = mark;
      block = [];
    } else {
      const heading = /^ {0,3}(#{1,6})\s+(.*?)\s*#*$/.exec(line);
      if (!heading) continue;
      const level = heading[1].length;
      if (section !== null && level <= section) return null;
      if (section === null && heading[2].toLowerCase() === "computation") section = level;
    }
  }
  // A block without its closing line runs to the end of the body.
  return section !== null && fence !== null ? block.join("\n") : null;
}

/** The computation of a contract, or why it cannot be read. */
function resolveComputation(
  concept: Concept,
  contract: ComputationContract | null,
  fileText: string | null,
): ComputationSource | ContractError {
  if (!contract) return { reason: "notAComputation" };
  if (!contract.runtime) return { reason: "missingRuntime" };
  const path = contract.computation;
  if (path !== null) {
    return fileText === null
      ? { reason: "unreadableComputation", detail: path }
      : { kind: "file", path, text: fileText };
  }
  const text = inlineComputation(concept.body);
  return text === null ? { reason: "noComputation" } : { kind: "inline", text };
}

/** Attest a run. `fileText` is the content of the file that the contract names. */
export function mockAttestationFor(
  concept: Concept,
  fileText: string | null,
  receipt: Record<string, string>,
): AttestationReport {
  const contract = concept.computation;
  const source = resolveComputation(concept, contract, fileText);
  if (!contract || "reason" in source) {
    return {
      conceptId: concept.id,
      conceptTitle: concept.title,
      runtime: null,
      source: null,
      contractError: "reason" in source ? source : { reason: "notAComputation" },
      attestation: null,
      verdict: "contract-unreadable",
    };
  }

  const missingReceiptFields = (contract.executor?.receipt ?? []).filter(
    (field) => !Object.hasOwn(receipt, field) || receipt[field].trim() === "",
  );
  const provenance = provenanceCheck(source.text, contract, receipt);
  return {
    conceptId: concept.id,
    conceptTitle: concept.title,
    runtime: contract.runtime,
    source,
    contractError: null,
    attestation: {
      missingReceiptFields,
      provenance,
      // Never `passed`: only the executor's runtime can re-read the result by job
      // id. Saying "unavailable" is the difference between a gate and a rubber
      // stamp.
      fidelity: {
        state: "unavailable",
        detail:
          "Fidelity is checked by the executor's runtime, by re-reading the result by job id.",
      },
      // Always false, exactly as in the engine: fidelity is unavailable by
      // construction, so the spec's full bar is never met. `verdict` is what a
      // consumer renders.
      attested: false,
      stale: isStale(concept),
    },
    verdict:
      missingReceiptFields.length === 0 && provenance.state === "passed"
        ? "provenance-established"
        : "failed",
  };
}
