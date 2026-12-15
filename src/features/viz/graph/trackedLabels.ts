import {
  representatives,
  type LabelScene,
} from "@/features/viz/graph/labels.ts";

export interface GpuLabelData {
  ids: string[];
  titles: string[];
  types: string[];
  sizes: Float32Array;
  index: Map<string, number>;
  linksOf: number[][];
  neighborsOf: number[][];
  directions: number[][];
}

// Reading all GPU positions stalls the simulation. Track the active points and a bounded
// sample of their context, sharing the Canvas placement and direction/type priorities.
export function trackedLabels(
  data: GpuLabelData,
  selected: number | null,
  hovered: number | null,
) {
  const center = selected ?? hovered;
  const indices = new Set<number>();
  if (selected !== null) indices.add(selected);
  if (hovered !== null) indices.add(hovered);
  if (center !== null) {
    const groups = new Map<string, number[]>();
    data.neighborsOf[center].forEach((neighbor, i) => {
      const key = `${data.directions[center][i]}/${data.types[neighbor]}`;
      const group = groups.get(key);
      if (group) group.push(neighbor);
      else groups.set(key, [neighbor]);
    });
    for (const i of representatives(
      groups,
      (a, b) => data.sizes[b] - data.sizes[a] || a - b,
      32,
    ))
      indices.add(i);
  }
  const tracked = [...indices];
  const local = new Map(tracked.map((i, j) => [i, j]));
  const scene: LabelScene = {
    nodes: tracked.map((i) => ({
      id: data.ids[i],
      x: NaN,
      y: NaN,
      r: data.sizes[i],
    })),
    meta: tracked.map((i) => ({
      title: data.titles[i],
      type: data.types[i],
      dim: false,
    })),
    edges: [],
    edgeDir: [],
  };
  tracked.forEach((i, a) =>
    data.neighborsOf[i].forEach((other, k) => {
      const b = local.get(other);
      if (b !== undefined && b > a) {
        scene.edges.push({ a, b });
        scene.edgeDir.push(data.directions[i][k]);
      }
    }),
  );
  return { data, selected, hovered, tracked, local, scene };
}
