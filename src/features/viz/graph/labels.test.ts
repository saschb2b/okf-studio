import { describe, expect, it } from "vitest";
import {
  createGraphLabels,
  type Box,
  type LabelFrame,
  type LabelScene,
} from "@/features/viz/graph/labels.ts";
import {
  trackedLabels,
  type GpuLabelData,
} from "@/features/viz/graph/trackedLabels.ts";

function star(count: number): LabelScene {
  const nodes = Array.from({ length: count }, (_, i) => ({
    id: `concept-${i}`,
    x: 55 + (i % 10) * 92,
    y: 68 + Math.floor(i / 10) * 62,
    r: 4,
  }));
  return {
    nodes,
    meta: nodes.map((node, i) => ({
      title: i === 0 ? "Standards register" : node.id,
      type: "Specification",
      dim: false,
    })),
    edges: nodes.slice(1).map((_, i) => ({ a: 0, b: i + 1 })),
    edgeDir: nodes.slice(1).map((_, i) => (i === count - 2 ? 2 : 1)),
  };
}

function collides(a: Box, b: Box) {
  return (
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top
  );
}

// Capture painted geometry instead of asserting which anchor the implementation chose.
function canvas(data: LabelScene) {
  const boxes: Box[] = [],
    lines: string[] = [];
  const ctx = {
    save() {},
    restore() {},
    beginPath() {},
    stroke() {},
    fill() {},
    moveTo() {},
    lineTo() {},
    measureText: (value: string) => ({ width: Array.from(value).length * 6 }),
    fillText: (value: string) => {
      lines.push(value);
    },
    roundRect: (x: number, y: number, w: number, h: number) => {
      boxes.push({ left: x, top: y, right: x + w, bottom: y + h });
    },
  } as unknown as CanvasRenderingContext2D;
  const painter = createGraphLabels();
  const frame: LabelFrame = {
    ctx,
    data,
    size: { w: 980, h: 600 },
    view: { tx: 0, ty: 0, scale: 1 },
    display: { nodeScale: 1, labelScale: 1 },
    selected: 0,
    hover: null,
    positionVersion: 0,
    animating: false,
    controls: [],
    colors: {
      text: "black",
      textDim: "grey",
      bg: "white",
      accent: "blue",
      labelSurface: "white",
    },
  };
  const draw = () => {
    boxes.length = 0;
    lines.length = 0;
    painter.draw(frame);
  };
  return { frame, boxes, lines, draw, hit: painter.hit };
}

describe("graph captions", () => {
  it("keeps a rare incoming reference and the selection readable without touching captions, points or controls", () => {
    const view = canvas(star(80));
    const toolbar = { left: 130, top: 25, right: 740, bottom: 66 };
    view.frame.controls = [toolbar];
    view.draw();
    expect(view.lines).toContain("Standards register");
    expect(view.lines).toContain("concept-79");
    expect(view.boxes.length).toBeGreaterThan(5);
    expect(view.boxes.length).toBeLessThan(view.frame.data.nodes.length);
    const nodes = view.frame.data.nodes.map(({ x, y, r }) => ({
      left: x - r,
      top: y - r,
      right: x + r,
      bottom: y + r,
    }));
    view.boxes.forEach((b, i) => {
      expect(b.left).toBeGreaterThanOrEqual(0);
      expect(b.top).toBeGreaterThanOrEqual(0);
      expect(b.right).toBeLessThanOrEqual(view.frame.size.w);
      expect(b.bottom).toBeLessThanOrEqual(view.frame.size.h);
      expect(
        [...nodes, toolbar, ...view.boxes.slice(0, i)].some((other) =>
          collides(b, other),
        ),
      ).toBe(false);
    });
    const settled = view.boxes.length;
    view.frame.animating = true;
    view.draw();
    expect(view.boxes.length).toBeLessThan(settled);
    expect(view.lines).toContain("Standards register");
  });

  it("recomputes placement when Studio mutates its camera or changes the visibility slider", () => {
    const view = canvas(star(80));
    view.frame.display.labelScale = 0.5;
    view.draw();
    const few = view.boxes.length;
    const old = view.boxes[0];
    view.frame.view.tx += 15;
    view.draw();
    expect(view.boxes[0].left).toBe(old.left + 15);
    expect(view.hit(old.left + 16, old.top + 2, "")).toBe(0);
    view.frame.display.labelScale = 3;
    view.draw();
    expect(view.boxes.length).toBeGreaterThan(few);
    view.frame.view.tx += 4000;
    view.draw();
    expect(view.boxes).toHaveLength(0);
    expect(view.hit(old.left + 16, old.top + 2, "")).toBeUndefined();
  });

  it("recovers the complete hovered title and keeps the caption reachable across its width", () => {
    const graph = star(16);
    const index = 7;
    graph.meta[index].title =
      "DEC-107: Reconcile supplier reference values and distribution center exceptions";
    const view = canvas(graph);
    view.draw();
    const before = [...view.boxes];
    const short = before.find(
      (b) =>
        view.hit((b.left + b.right) / 2, (b.top + b.bottom) / 2, "") === index,
    );
    if (!short) throw new Error("missing abbreviated caption");
    const entry = {
      x: (short.left + short.right) / 2,
      y: (short.top + short.bottom) / 2,
    };
    view.frame.hover = index;
    view.draw();
    expect(view.lines.join(" ")).toContain(graph.meta[index].title);
    const caption = view.boxes.at(-1);
    if (!caption) throw new Error("missing hovered caption");
    const node = graph.nodes[index];
    for (const fraction of [0.1, 0.5, 0.9]) {
      const x = caption.left + (caption.right - caption.left) * fraction;
      const y = (caption.top + caption.bottom) / 2;
      for (let step = 0; step <= 10; step++) {
        expect(
          view.hit(
            entry.x + ((x - entry.x) * step) / 10,
            entry.y + ((y - entry.y) * step) / 10,
            node.id,
          ),
        ).toBe(index);
      }
      expect(view.hit(x, y, "")).toBe(index);
      expect(view.hit((x + node.x) / 2, (y + node.y) / 2, node.id)).toBe(index);
    }
    view.frame.hover = null;
    view.draw();
    expect(view.boxes).toEqual(before);
  });
});

it("bounds GPU tracking while preserving incoming, outgoing and reciprocal links", () => {
  const scene = star(80);
  const ids = scene.nodes.map((n) => n.id);
  const neighbors = ids.slice(1).map((_, i) => i + 1);
  const directions = neighbors.map((i) => (i === 79 ? 2 : i === 78 ? 3 : 1));
  const data: GpuLabelData = {
    ids,
    index: new Map(ids.map((id, i) => [id, i])),
    titles: ids,
    types: ids.map(() => "Spec"),
    sizes: new Float32Array(ids.length),
    neighborsOf: [neighbors, ...neighbors.map(() => [0])],
    linksOf: [neighbors.map((i) => i - 1), ...neighbors.map((i) => [i - 1])],
    directions: [
      directions,
      ...directions.map((dir) => [((dir & 1) << 1) | (dir >> 1)]),
    ],
  };
  const sample = trackedLabels(data, 0, 77);
  expect(sample.tracked.length).toBeLessThanOrEqual(34);
  expect(sample.tracked).toEqual(expect.arrayContaining([0, 77, 78, 79]));
  const direction = (target: number) =>
    sample.scene.edgeDir[
      sample.scene.edges.findIndex(
        (e) => e.a === sample.local.get(0) && e.b === sample.local.get(target),
      )
    ];
  expect(direction(79)).toBe(2);
  expect(direction(78)).toBe(3);
  expect(direction(77)).toBe(1);
  expect(trackedLabels(data, null, null).tracked).toEqual([]);
});
