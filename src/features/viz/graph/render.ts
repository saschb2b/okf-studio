// Paint geometry in world coordinates, then place captions in screen pixels.

import type { SimNode } from "@/features/viz/graph/forceSim.ts";
import type { Display, RenderData, View } from "@/features/viz/graph/renderModel.ts";
import type { Box, createGraphLabels } from "@/features/viz/graph/labels.ts";

/** Theme colors resolved from CSS custom properties by the caller (canvas
 *  ctx.font/fillStyle can't read them), resolved before painting. */
export interface GraphColors {
  bg: string;
  labelSurface: string;
  edge: string;
  accent: string;
  text: string;
  textDim: string;
  nodeStroke: string;
  warn: string;
}

export interface RenderParams {
  ctx: CanvasRenderingContext2D;
  size: { w: number; h: number; dpr: number };
  view: View;
  data: RenderData;
  display: Display;
  /** Active concept id, for the selection ring/label. */
  selected: string | null;
  /** Hovered node index (dims the rest of the graph while set). */
  hover: number | null;
  /** True while the layout is settling — limits the number of captions placed per frame. */
  animating: boolean;
  labels: ReturnType<typeof createGraphLabels>;
  positionVersion: number;
  controls: Box[];
  colors: GraphColors;
}

export function renderGraph({
  ctx,
  size,
  view,
  data,
  display: disp,
  selected,
  hover,
  animating,
  labels,
  positionVersion,
  controls,
  colors,
}: RenderParams): void {
  const { w, h, dpr } = size;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = colors.bg;
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.translate(view.tx, view.ty);
  ctx.scale(view.scale, view.scale);

  // Visible world rect — every pass culls to it, so a zoomed-in view only
  // draws what's on screen regardless of total graph size (the dominant cost
  // when zoomed into one cluster of a large bundle).
  const invScale = 1 / view.scale;
  const viewLeft = -view.tx * invScale;
  const viewTop = -view.ty * invScale;
  const viewRight = (w - view.tx) * invScale;
  const viewBottom = (h - view.ty) * invScale;
  // Cohen–Sutherland region code, for exact trivial-reject of off-screen edges.
  const outcode = (x: number, y: number): number =>
    (x < viewLeft ? 1 : 0) |
    (x > viewRight ? 2 : 0) |
    (y < viewTop ? 4 : 0) |
    (y > viewBottom ? 8 : 0);

  const selIdx = selected != null ? (data.indexById.get(selected) ?? null) : null;
  // Highlight the hovered node, else the selected one (so the open concept's
  // links stay visible). Only a hover *dims* the rest of the graph — selection
  // alone keeps the whole spread bright, so overview stays readable.
  const focusIdx = hover ?? selIdx;
  const hasFocus = focusIdx != null;
  const focusNeighbors = hasFocus ? data.neighbors[focusIdx] : null;
  const dimOthers = hover != null && hover !== selIdx;
  const hub = (i: number | null) => i !== null && data.neighbors[i].size > 12;
  const many = hub(focusIdx);
  const tracePair =
    selIdx !== null && hover !== null && data.neighbors[selIdx].has(hover) && (many || hub(selIdx));

  const edgeColor = colors.edge; // visible links, not faint hairlines
  const accent = colors.accent;
  const nodeStroke = colors.nodeStroke;
  const warnColor = colors.warn; // orphan ring + broken-link marker

  // Edges first, under the nodes. Each edge carries its *source* node's
  // color (the citing concept owns the link — Gephi's convention), so hub
  // fans and cluster membership read from the wiring, not just the dots.
  const baseLW = disp.linkThickness / view.scale;
  // Arrowhead into `to`, pulled back to its rim — drawn only on highlighted
  // edges, so citation direction shows exactly where the user is looking.
  const arrowInto = (from: SimNode, to: SimNode) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy);
    if (len < 1) return;
    const ux = dx / len;
    const uy = dy / len;
    const rim = to.r * disp.nodeScale + 2 / view.scale;
    const tipX = to.x - ux * rim;
    const tipY = to.y - uy * rim;
    const s = 6 / view.scale;
    ctx.beginPath();
    ctx.moveTo(tipX, tipY);
    ctx.lineTo(tipX - ux * s - uy * s * 0.45, tipY - uy * s + ux * s * 0.45);
    ctx.lineTo(tipX - ux * s + uy * s * 0.45, tipY - uy * s - ux * s * 0.45);
    ctx.closePath();
    ctx.fill();
  };
  // Batch edges by stroke color to cut per-edge state changes (a strokeStyle
  // assignment + a stroke() call each — the dominant canvas cost on a large
  // graph). Incident (highlighted) edges are collected and drawn individually
  // last, on top, with arrowheads. Overlapping edges in a batch composite
  // their opacity once rather than building up per segment — a hair cleaner,
  // the only visible difference.
  const edgeGroups = new Map<string, number[]>();
  const incidentEdges: number[] = [];
  for (let ei = 0; ei < data.edges.length; ei++) {
    const e = data.edges[ei];
    const a = data.nodes[e.a];
    const b = data.nodes[e.b];
    // Both endpoints share an off-screen half-plane → the segment can't cross
    // the viewport, so skip it (exact; never culls a visible edge).
    if ((outcode(a.x, a.y) & outcode(b.x, b.y)) !== 0) continue;
    const traced = tracePair
      ? (e.a === selIdx && e.b === hover) || (e.a === hover && e.b === selIdx)
      : hasFocus && !many && (e.a === focusIdx || e.b === focusIdx);
    if (traced) {
      incidentEdges.push(ei);
      continue;
    }
    // A single dim group while hovering, else grouped by the source's color.
    const key = dimOthers
      ? "__dim__"
      : disp.colorBy === "cluster"
        ? data.meta[e.a].clusterColor
        : data.meta[e.a].color;
    const group = edgeGroups.get(key);
    if (group) group.push(ei);
    else edgeGroups.set(key, [ei]);
  }
  ctx.lineWidth = baseLW;
  for (const [key, eis] of edgeGroups) {
    if (key === "__dim__") {
      ctx.globalAlpha = 0.06;
      ctx.strokeStyle = edgeColor;
    } else {
      ctx.globalAlpha = disp.linkOpacity * (many ? 0.38 : 1);
      ctx.strokeStyle = key;
    }
    ctx.beginPath();
    for (const ei of eis) {
      const e = data.edges[ei];
      ctx.moveTo(data.nodes[e.a].x, data.nodes[e.a].y);
      ctx.lineTo(data.nodes[e.b].x, data.nodes[e.b].y);
    }
    ctx.stroke();
  }
  // Incident edges on top: accent, thicker, with citation-direction arrowheads.
  if (incidentEdges.length > 0) {
    ctx.globalAlpha = 0.9;
    ctx.strokeStyle = accent;
    ctx.lineWidth = (disp.linkThickness * 1.6) / view.scale;
    ctx.beginPath();
    for (const ei of incidentEdges) {
      const e = data.edges[ei];
      ctx.moveTo(data.nodes[e.a].x, data.nodes[e.a].y);
      ctx.lineTo(data.nodes[e.b].x, data.nodes[e.b].y);
    }
    ctx.stroke();
    ctx.fillStyle = accent;
    for (const ei of incidentEdges) {
      const e = data.edges[ei];
      const dir = data.edgeDir[ei] ?? 0;
      if (dir & 1) arrowInto(data.nodes[e.a], data.nodes[e.b]);
      if (dir & 2) arrowInto(data.nodes[e.b], data.nodes[e.a]);
    }
  }
  ctx.globalAlpha = 1;

  // Nodes — batched by (fade, color) to cut per-node state changes. Nodes never
  // overlap (the collision pass guarantees a gap), so batched fills/strokes are
  // pixel-identical to drawing them one at a time. The selected node's accent
  // border and the orphan rings are their own small batches.
  const arcPath = (n: SimNode, r: number) => {
    ctx.moveTo(n.x + r, n.y); // start at angle 0 so arcs don't connect
    ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
  };
  const rOf = (i: number) => data.nodes[i].r * disp.nodeScale;
  const fillGroups = new Map<string, number[]>(); // "f|color" / "b|color" -> ids
  const strokeBright: number[] = [];
  const strokeFaded: number[] = [];
  const orphanRings: number[] = [];
  let selVisible = -1;
  let selFaded = false;
  for (let i = 0; i < data.nodes.length; i++) {
    const node = data.nodes[i];
    const meta = data.meta[i];
    const rr = node.r * disp.nodeScale;
    if (
      node.x + rr < viewLeft ||
      node.x - rr > viewRight ||
      node.y + rr < viewTop ||
      node.y - rr > viewBottom
    )
      continue; // fully off-screen
    const isNeighbor = focusNeighbors?.has(i) ?? false;
    const dimmedByFocus = dimOthers && i !== focusIdx && !isNeighbor;
    const faded = meta.dim || dimmedByFocus;
    const color = disp.colorBy === "cluster" ? meta.clusterColor : meta.color;
    const key = (faded ? "f|" : "b|") + color;
    const g = fillGroups.get(key);
    if (g) g.push(i);
    else fillGroups.set(key, [i]);
    if (i === selIdx) {
      selVisible = i;
      selFaded = faded;
    } else if (faded) strokeFaded.push(i);
    else strokeBright.push(i);
    if (meta.orphan && !faded) orphanRings.push(i);
  }
  // Fills, one path + one fill per (fade, color).
  for (const [key, ids] of fillGroups) {
    ctx.globalAlpha = key.startsWith("f|") ? 0.18 : 1;
    ctx.fillStyle = key.slice(2);
    ctx.beginPath();
    for (const i of ids) arcPath(data.nodes[i], rOf(i));
    ctx.fill();
  }
  // Non-selected borders (theme-bg stroke), one path per fade group.
  ctx.strokeStyle = nodeStroke;
  ctx.lineWidth = 1.2 / view.scale;
  for (const [alpha, ids] of [
    [1, strokeBright],
    [0.18, strokeFaded],
  ] as const) {
    if (ids.length === 0) continue;
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    for (const i of ids) arcPath(data.nodes[i], rOf(i));
    ctx.stroke();
  }
  // Selected node's accent border (thicker), on top.
  if (selVisible >= 0) {
    ctx.globalAlpha = selFaded ? 0.18 : 1;
    ctx.strokeStyle = accent;
    ctx.lineWidth = 3 / view.scale;
    ctx.beginPath();
    arcPath(data.nodes[selVisible], rOf(selVisible));
    ctx.stroke();
  }
  // Orphan rings — a dashed warning ring just outside each degree-0 node.
  if (orphanRings.length > 0) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.setLineDash([4 / view.scale, 3 / view.scale]);
    ctx.lineWidth = 1.5 / view.scale;
    ctx.strokeStyle = warnColor;
    ctx.beginPath();
    for (const i of orphanRings) arcPath(data.nodes[i], rOf(i) + 3 / view.scale);
    ctx.stroke();
    ctx.restore();
  }
  ctx.globalAlpha = 1;

  // Broken-link markers: a small warning dot at the node's upper-right for any
  // node with unresolved outbound hrefs. Drawn after all nodes so it sits on
  // top. Tolerant signal — never an error glyph, just a flag.
  for (let i = 0; i < data.nodes.length; i++) {
    const meta = data.meta[i];
    if (meta.broken <= 0) continue;
    const node = data.nodes[i];
    if (node.x < viewLeft || node.x > viewRight || node.y < viewTop || node.y > viewBottom)
      continue; // off-screen
    const isNeighbor = focusNeighbors?.has(i) ?? false;
    const dimmedByFocus = dimOthers && i !== focusIdx && !isNeighbor;
    if (meta.dim || dimmedByFocus) continue;
    const rr = node.r * disp.nodeScale;
    const off = rr * 0.72;
    const mr = Math.max(2.5, rr * 0.38) / 1; // marker radius in world units
    ctx.beginPath();
    ctx.arc(node.x + off, node.y - off, mr, 0, Math.PI * 2);
    ctx.fillStyle = warnColor;
    ctx.fill();
    ctx.lineWidth = 1 / view.scale;
    ctx.strokeStyle = nodeStroke;
    ctx.stroke();
  }
  ctx.globalAlpha = 1;

  ctx.restore();
  labels.draw({
    ctx,
    data,
    view,
    size,
    display: disp,
    selected: selIdx,
    hover,
    animating,
    positionVersion,
    controls,
    colors,
  });
}
