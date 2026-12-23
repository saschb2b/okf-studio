// Traversal derivations for the Lineage panel. Every walk is deterministic,
// bounded, cycle-safe, and read-only. Optional profile relationships add
// meaning to portable links without replacing the ordinary graph.

import { assessReliability } from "@/shared/reliability.ts";
import type { ReliabilityState } from "@/shared/reliability.ts";
import type {
  Bundle,
  Concept,
  ProfileRelationshipEdge,
  ProfileReport,
} from "@/shared/types.ts";

export const MAX_LINEAGE_DEPTH = 6;
export const MAX_LINEAGE_NODES = 200;
export const MAX_LINEAGE_NEIGHBORS = 40;
export const MAX_PATH_VISITS = 1_000;

export type LineageDir = "up" | "down";
export type LineageDirection = LineageDir | "both";
export type LineageValidity = "all" | "current" | "caution";
export type LineageReference = "cycle" | "seen";
export type LineageTruncation = "depth" | "hub" | "budget";
export type LineageState = ReliabilityState | "missing";

export interface LineageRelation {
  namespace: string | null;
  type: string;
  label: string;
  inverse: string | null;
  recognized: boolean;
  portableLink: boolean;
}

export interface LineageNode {
  id: string;
  title: string;
  type: string;
  state: LineageState;
  direction: LineageDir | null;
  relations: LineageRelation[];
  children: LineageNode[];
  reference?: LineageReference;
  truncated?: boolean;
  truncationReason?: LineageTruncation;
  omitted?: number;
}

export interface LineageTraversalOptions {
  report?: ProfileReport | null;
  relation?: string;
  validity?: LineageValidity;
  /** The moment to judge review dates at, in milliseconds. A test pins it. */
  now?: number;
  maxNodes?: number;
  maxNeighbors?: number;
}

export interface ExplainedLineageStep {
  fromId: string;
  toId: string;
  direction: LineageDir;
  relations: LineageRelation[];
}

export interface ExplainedLineagePath {
  ids: string[];
  steps: ExplainedLineageStep[];
  visited: number;
  truncated: boolean;
}

interface GraphEdge {
  sourceId: string;
  targetId: string;
  relation: LineageRelation;
}

interface Connection {
  id: string;
  direction: LineageDir;
  relations: LineageRelation[];
}

export function profileRelationFilterKey(
  edge: Pick<ProfileRelationshipEdge, "namespace" | "type">,
): string {
  return `profile:${encodeURIComponent(edge.namespace)}/${encodeURIComponent(edge.type)}`;
}

function profileRelationFilterParts(filter: string): {
  namespace: string;
  type: string;
} | null {
  if (!filter.startsWith("profile:")) return null;
  const [namespace, type] = filter.slice("profile:".length).split("/", 2);
  if (!namespace || !type) return null;
  try {
    return {
      namespace: decodeURIComponent(namespace),
      type: decodeURIComponent(type),
    };
  } catch {
    return null;
  }
}

function relationFromProfile(edge: ProfileRelationshipEdge): LineageRelation {
  return {
    namespace: edge.namespace,
    type: edge.type,
    label: edge.label,
    inverse: edge.inverse,
    recognized: edge.recognized,
    portableLink: edge.portableLink,
  };
}

function graphEdges(bundle: Bundle, report: ProfileReport | null | undefined): GraphEdge[] {
  const edges: GraphEdge[] = [];
  for (const concept of bundle.concepts) {
    for (const targetId of concept.links) {
      edges.push({
        sourceId: concept.id,
        targetId,
        relation: {
          namespace: null,
          type: "portable",
          label: "Links to",
          inverse: "Cited by",
          recognized: true,
          portableLink: true,
        },
      });
    }
  }
  for (const edge of report?.edges ?? []) {
    edges.push({
      sourceId: edge.sourceId,
      targetId: edge.targetId,
      relation: relationFromProfile(edge),
    });
  }
  return edges;
}

function relationMatches(relation: LineageRelation, filter: string): boolean {
  if (filter === "all") return true;
  if (filter === "portable") return relation.type === "portable";
  const profile = profileRelationFilterParts(filter);
  return profile !== null
    && relation.namespace === profile.namespace
    && relation.type === profile.type;
}

function connectionKey(connection: Pick<Connection, "id" | "direction">): string {
  return `${connection.direction}\u0000${connection.id}`;
}

function connectionFor(
  edges: readonly GraphEdge[],
  id: string,
  direction: LineageDirection,
  relation: string,
): Connection[] {
  const grouped = new Map<string, Connection>();
  const add = (
    neighborId: string,
    edgeDirection: LineageDir,
    edgeRelation: LineageRelation,
  ): void => {
    if (!relationMatches(edgeRelation, relation)) return;
    const next: Connection = {
      id: neighborId,
      direction: edgeDirection,
      relations: [edgeRelation],
    };
    const key = connectionKey(next);
    const existing = grouped.get(key);
    if (!existing) {
      grouped.set(key, next);
      return;
    }
    const relationKey = `${edgeRelation.namespace ?? ""}\u0000${edgeRelation.type}`;
    if (!existing.relations.some((item) =>
      `${item.namespace ?? ""}\u0000${item.type}` === relationKey
    )) {
      existing.relations.push(edgeRelation);
    }
  };

  for (const edge of edges) {
    if ((direction === "up" || direction === "both") && edge.sourceId === id) {
      add(edge.targetId, "up", edge.relation);
    }
    if ((direction === "down" || direction === "both") && edge.targetId === id) {
      add(edge.sourceId, "down", edge.relation);
    }
  }
  return [...grouped.values()];
}

function stateFor(
  concept: Concept | undefined,
  report: ProfileReport | null | undefined,
  now: number | undefined,
): LineageState {
  return concept ? assessReliability(concept, report, now).state : "missing";
}

function stateMatches(state: LineageState, validity: LineageValidity): boolean {
  if (validity === "all") return true;
  if (validity === "current") return state === "current";
  return state !== "current";
}

function truncate(node: LineageNode, reason: LineageTruncation, omitted: number): void {
  node.truncated = true;
  node.truncationReason = reason;
  node.omitted = omitted;
}

/** A row whose own relationships are still to be added. */
interface PendingRow {
  node: LineageNode;
  depth: number;
  /** The ids on the way from the root to this row, both ends included. */
  path: ReadonlySet<string>;
}

/**
 * A bounded tree of transitive relatives in one direction.
 *
 * The tree grows one level at a time, so every concept is expanded where it is
 * closest to the root. That keeps the depth limit exact: a concept within reach
 * is never cut off because a longer route came to it first. A row that repeats a
 * concept is a labelled reference and does not expand again. Hubs, depth and the
 * node budget say how much they left out.
 */
export function lineageTree(
  bundle: Bundle | null,
  rootId: string | null,
  dir: LineageDir,
  maxDepth = MAX_LINEAGE_DEPTH,
  options: LineageTraversalOptions = {},
): LineageNode | null {
  if (!bundle || !rootId) return null;
  const byId = new Map(bundle.concepts.map((concept) => [concept.id, concept] as const));
  if (!byId.has(rootId)) return null;

  const edges = graphEdges(bundle, options.report);
  const relation = options.relation ?? "all";
  const validity = options.validity ?? "all";
  const maxNodes = Math.max(1, options.maxNodes ?? MAX_LINEAGE_NODES);
  const maxNeighbors = Math.max(1, options.maxNeighbors ?? MAX_LINEAGE_NEIGHBORS);
  const stateOf = (id: string): LineageState =>
    stateFor(byId.get(id), options.report, options.now);
  const titleOf = (id: string): string => byId.get(id)?.title ?? id;

  const makeNode = (
    id: string,
    direction: LineageDir | null = null,
    relations: LineageRelation[] = [],
  ): LineageNode => ({
    id,
    title: titleOf(id),
    type: byId.get(id)?.type ?? "",
    state: stateOf(id),
    direction,
    relations,
    children: [],
  });

  const root = makeNode(rootId);
  const expanded = new Set([rootId]);
  const pending: PendingRow[] = [{ node: root, depth: 0, path: new Set([rootId]) }];
  let rows = 1;

  // `pending` grows while it is walked, which visits the rows level by level.
  for (const { node, depth, path } of pending) {
    const candidates = connectionFor(edges, node.id, dir, relation)
      .filter((connection) => stateMatches(stateOf(connection.id), validity))
      .sort((left, right) =>
        titleOf(left.id).localeCompare(titleOf(right.id))
        || left.id.localeCompare(right.id)
        || left.direction.localeCompare(right.direction)
      );
    if (candidates.length === 0) continue;
    if (depth >= maxDepth) {
      truncate(node, "depth", candidates.length);
      continue;
    }

    const selected = candidates.slice(0, maxNeighbors);
    if (selected.length < candidates.length) {
      truncate(node, "hub", candidates.length - selected.length);
    }
    for (const [index, connection] of selected.entries()) {
      if (rows >= maxNodes) {
        truncate(node, "budget", (node.omitted ?? 0) + selected.length - index);
        break;
      }
      rows += 1;
      const child = makeNode(connection.id, connection.direction, connection.relations);
      node.children.push(child);
      if (path.has(connection.id)) {
        child.reference = "cycle";
      } else if (expanded.has(connection.id)) {
        child.reference = "seen";
      } else {
        expanded.add(connection.id);
        pending.push({
          node: child,
          depth: depth + 1,
          path: new Set([...path, connection.id]),
        });
      }
    }
  }
  return root;
}

/** Count distinct expanded nodes; cycle and diamond reference leaves do not inflate the total. */
export function lineageSize(node: LineageNode | null): number {
  if (!node) return 0;
  return (node.reference ? 0 : 1)
    + node.children.reduce((count, child) => count + lineageSize(child), 0);
}

export function explainedPathBetween(
  bundle: Bundle | null,
  aId: string,
  bId: string,
  direction: LineageDirection = "both",
  options: LineageTraversalOptions = {},
): ExplainedLineagePath | null {
  if (!bundle) return null;
  const byId = new Map(bundle.concepts.map((concept) => [concept.id, concept] as const));
  if (!byId.has(aId) || !byId.has(bId)) return null;
  if (aId === bId) return { ids: [aId], steps: [], visited: 1, truncated: false };

  const edges = graphEdges(bundle, options.report);
  const relation = options.relation ?? "all";
  const validity = options.validity ?? "all";
  const maxVisits = Math.max(1, options.maxNodes ?? MAX_PATH_VISITS);
  const previous = new Map<string, {
    id: string | null;
    connection: Connection | null;
  }>([[aId, { id: null, connection: null }]]);
  const queue: string[] = [aId];
  let truncated = false;
  let cursor = 0;

  while (cursor < queue.length) {
    const current = queue[cursor];
    cursor += 1;
    if (current === bId) break;
    const connections = connectionFor(edges, current, direction, relation)
      .filter((connection) => byId.has(connection.id))
      .filter((connection) =>
        connection.id === bId
        || stateMatches(
          stateFor(byId.get(connection.id), options.report, options.now),
          validity,
        )
      )
      .sort((left, right) => left.id.localeCompare(right.id));
    for (const connection of connections) {
      if (previous.has(connection.id)) continue;
      if (previous.size >= maxVisits) {
        truncated = true;
        break;
      }
      previous.set(connection.id, { id: current, connection });
      queue.push(connection.id);
    }
    if (truncated) break;
  }
  if (!previous.has(bId)) {
    return truncated
      ? { ids: [], steps: [], visited: previous.size, truncated: true }
      : null;
  }

  const ids: string[] = [];
  const steps: ExplainedLineageStep[] = [];
  let current: string | null = bId;
  while (current !== null) {
    ids.unshift(current);
    const entry = previous.get(current);
    if (entry?.id && entry.connection) {
      steps.unshift({
        fromId: entry.id,
        toId: current,
        direction: entry.connection.direction,
        relations: entry.connection.relations,
      });
    }
    current = entry?.id ?? null;
  }
  return { ids, steps, visited: previous.size, truncated };
}

/** Backward-compatible identity-only shortest path over the ordinary graph. */
export function pathBetween(
  bundle: Bundle | null,
  aId: string,
  bId: string,
): string[] | null {
  return explainedPathBetween(bundle, aId, bId)?.ids ?? null;
}

const MIN_MENTION_LEN = 4;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function unlinkedMentions(bundle: Bundle | null, concept: Concept | null): string[] {
  if (!bundle || !concept) return [];
  const text = `${concept.description} ${concept.body}`.toLowerCase();
  if (!text.trim()) return [];
  const linked = new Set(concept.links);
  const output: string[] = [];
  for (const candidate of bundle.concepts) {
    if (candidate.id === concept.id || linked.has(candidate.id)) continue;
    const title = candidate.title.trim().toLowerCase();
    if (title.length < MIN_MENTION_LEN) continue;
    const expression = new RegExp(`(?<![a-z0-9])${escapeRegExp(title)}(?![a-z0-9])`);
    if (expression.test(text)) output.push(candidate.id);
  }
  return output;
}
