import type {
  Display,
  RenderData,
  View,
} from "@/features/viz/graph/renderModel.ts";
import type { GraphColors } from "@/features/viz/graph/render.ts";

// The GPU overlay passes only the points it tracks. Canvas supplies its complete render data.
export interface LabelScene {
  nodes: Pick<RenderData["nodes"][number], "id" | "x" | "y" | "r">[];
  meta: Pick<RenderData["meta"][number], "title" | "type" | "dim">[];
  edges: RenderData["edges"];
  edgeDir: number[];
}

export interface LabelFrame {
  ctx: CanvasRenderingContext2D;
  data: LabelScene;
  view: View;
  size: { w: number; h: number };
  display: Pick<Display, "nodeScale" | "labelScale">;
  selected: number | null;
  hover: number | null;
  animating: boolean;
  positionVersion: number;
  controls: Box[];
  colors: Pick<
    GraphColors,
    "labelSurface" | "accent" | "bg" | "text" | "textDim"
  >;
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
interface Point {
  x: number;
  y: number;
  r: number;
}
interface Caption {
  lines: string[];
  width: number;
  height: number;
  font: string;
  lineHeight: number;
}
interface Label {
  i: number;
  box: Box;
  anchor: number;
  gap: number;
  caption: Caption;
  active: boolean;
}

const FAMILY = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
const CELL = 48;
const anchors = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
  [1, -1],
  [-1, -1],
  [1, 1],
  [-1, 1],
];
const intersects = (a: Box, b: Box) =>
  a.left < b.right + 2 &&
  a.right + 2 > b.left &&
  a.top < b.bottom + 2 &&
  a.bottom + 2 > b.top;

// Only nearby discs and controls need testing for each candidate anchor.
class Obstacles {
  private cells = new Map<number, Box[]>();
  private columns: number;
  private rows: number;
  constructor(w: number, h: number) {
    this.columns = Math.ceil(w / CELL);
    this.rows = Math.ceil(h / CELL);
  }
  private visit(box: Box, test: (key: number) => boolean) {
    const right = Math.min(
      this.columns - 1,
      Math.floor((box.right + 2) / CELL),
    );
    const bottom = Math.min(this.rows - 1, Math.floor((box.bottom + 2) / CELL));
    for (
      let y = Math.max(0, Math.floor((box.top - 2) / CELL));
      y <= bottom;
      y++
    ) {
      for (
        let x = Math.max(0, Math.floor((box.left - 2) / CELL));
        x <= right;
        x++
      ) {
        if (test(y * this.columns + x)) return true;
      }
    }
    return false;
  }
  add(box: Box) {
    this.visit(box, (key) => {
      const list = this.cells.get(key);
      if (list) list.push(box);
      else this.cells.set(key, [box]);
      return false;
    });
  }
  blocks(box: Box) {
    return this.visit(
      box,
      (key) => this.cells.get(key)?.some((b) => intersects(b, box)) ?? false,
    );
  }
}

// Round-robin by relationship direction and type. The single incoming reference at a
// large register gets a chance even when every outgoing specification has a higher degree.
function labelOrder(data: LabelScene, selected: number | null): number[] {
  const directions = new Map<number, number>();
  for (const [i, { a, b }] of data.edges.entries()) {
    const dir = data.edgeDir[i];
    if (a === selected) directions.set(b, dir);
    if (b === selected) directions.set(a, ((dir & 1) << 1) | ((dir & 2) >> 1));
  }
  const near = new Map<string, number[]>(),
    rest = new Map<string, number[]>();
  for (const [i, meta] of data.meta.entries()) {
    if (i === selected || meta.dim) continue;
    const dir = directions.get(i),
      groups = dir ? near : rest;
    const key = `${dir ?? 0}/${meta.type}`;
    const group = groups.get(key);
    if (group) group.push(i);
    else groups.set(key, [i]);
  }
  const compare = (a: number, b: number) =>
    data.nodes[b].r - data.nodes[a].r ||
    data.nodes[a].id.localeCompare(data.nodes[b].id);
  return [...representatives(near, compare), ...representatives(rest, compare)];
}

export function representatives(
  groups: Map<string, number[]>,
  compare: (a: number, b: number) => number,
  limit = Infinity,
): number[] {
  const result: number[] = [];
  let buckets = [...groups.values()].sort((a, b) => a.length - b.length);
  for (const group of buckets) group.sort(compare);
  for (let rank = 0; buckets.length; rank++) {
    for (const group of buckets) {
      result.push(group[rank]);
      if (result.length >= limit) return result;
    }
    buckets = buckets.filter((group) => group.length > rank + 1);
  }
  return result;
}

function compactTitle(title: string) {
  return title
    .replace(/^(\[[A-Z][A-Z0-9]*-\d+\]\s+)?(?:Func Spec|FS)\s*[—–]\s*/i, "$1")
    .replace(/^KPI Spec\s*[—–]\s*/i, "KPI · ");
}

interface Excerpt {
  title: string;
  prefix: string;
  words: string[];
  start: number;
  end: number;
}

function sceneExcerpts(data: LabelScene): Excerpt[] {
  const forms = data.meta.map((m) => compactTitle(m.title)),
    counts = new Map<string, number>();
  for (const form of forms) counts.set(form, (counts.get(form) ?? 0) + 1);
  const phrases = new Map<string, number>();
  const entries = forms.map((form, i) => {
    const title = counts.get(form) === 1 ? form : data.meta[i].title;
    const prefix =
      /^(?:KPI ·|\[[A-Z][A-Z0-9]*-\d+\]|[A-Z][A-Z0-9]*-\d+[:.]?)\s+/i.exec(
        title,
      )?.[0] ?? "";
    const words = title.slice(prefix.length).trim().split(/\s+/);
    const keys = words.map(
      (w) =>
        w.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "") || w,
    );
    const cohort = prefix.startsWith("KPI") ? "KPI/" : "/";
    const spans = [];
    for (let start = 0; start < words.length; start++) {
      for (
        let end = start + 1;
        end <= Math.min(start + 3, words.length);
        end++
      ) {
        if (
          !/^[\p{L}\p{N}]/u.test(keys[start]) ||
          /^(and|the|a|an|of|to|for|by|in|with)$/i.test(keys[start])
        )
          continue;
        spans.push({
          start,
          end,
          key: cohort + keys.slice(start, end).join(" "),
        });
      }
    }
    for (const key of new Set(spans.map((s) => s.key)))
      phrases.set(key, (phrases.get(key) ?? 0) + 1);
    return { title, prefix, words, spans };
  });
  return entries.map(({ title, prefix, words, spans }) => {
    // Prefer the shortest distinctive sequence, then keep surrounding words as space allows.
    spans.sort(
      (a, b) =>
        (phrases.get(a.key) ?? 0) - (phrases.get(b.key) ?? 0) ||
        a.end - a.start - (b.end - b.start) ||
        a.start - b.start,
    );
    return {
      title,
      prefix,
      words,
      start: spans[0]?.start ?? 0,
      end: spans[0]?.end ?? 1,
    };
  });
}

function excerptText(
  entry: Excerpt,
  limit: number,
  measure: (s: string) => number,
) {
  if (measure(entry.title) <= limit) return entry.title;
  const { prefix, words } = entry;
  let { start, end } = entry;
  const form = (a: number, b: number) =>
    prefix + words.slice(a, b).join(" ") + (b < words.length ? "…" : "");
  let text = form(start, end);
  if (measure(text) > limit)
    return (
      prefix +
      shorten(
        words.slice(start, end).join(" "),
        limit - measure(prefix),
        measure,
      )
    );
  while (start || end < words.length) {
    if (end < words.length && measure(form(start, end + 1)) <= limit) end++;
    else if (start && measure(form(start - 1, end)) <= limit) start--;
    else break;
    text = form(start, end);
  }
  return text;
}

function shorten(text: string, limit: number, measure: (s: string) => number) {
  if (measure(text) <= limit) return text;
  const letters = Array.from(text);
  let lo = 0,
    hi = letters.length - 1;
  const middle = (n: number) => {
    const lead = Math.ceil(n * 0.65),
      tail = n - lead;
    return (
      letters.slice(0, lead).join("").trimEnd() +
      "…" +
      (tail ? letters.slice(-tail).join("").trimStart() : "")
    );
  };
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (measure(middle(mid)) <= limit) lo = mid;
    else hi = mid - 1;
  }
  return middle(lo);
}

function caption(
  ctx: CanvasRenderingContext2D,
  title: string,
  active: boolean,
  small: boolean,
  limit: number,
  maxLines: number,
  excerpt: Excerpt,
): Caption {
  const font = (active ? "600 12" : small ? "12" : "11") + "px " + FAMILY;
  ctx.font = font;
  const measure = (s: string) => ctx.measureText(s).width;
  const lineHeight = active || small ? 16 : 14;
  const text = title.replace(/\s+/g, " ").trim();
  const lines: string[] = [];
  if (active || small) {
    let line = "";
    for (const word of text.split(" ")) {
      const next = line ? line + " " + word : word;
      if (line && measure(next) > limit) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    // Pathological titles still have their full accessible name and reader entry.
    if (lines.length > maxLines)
      lines.splice(maxLines - 1, Infinity, lines.slice(maxLines - 1).join(" "));
  } else lines.push(excerptText(excerpt, limit, measure));
  const fitted = lines.map((line) => shorten(line, limit, measure));
  return {
    lines: fitted,
    font,
    lineHeight,
    width: Math.ceil(Math.max(...fitted.map(measure))) + 10,
    height: fitted.length * lineHeight + 4,
  };
}

function anchorBox(p: Point, cap: Caption, anchor: number, gap: number): Box {
  const [dx, dy] = anchors[anchor];
  const x = p.x + dx * (p.r + gap),
    y = p.y + dy * (p.r + gap);
  const left = x - ((1 - dx) * cap.width) / 2,
    top = y - ((1 - dy) * cap.height) / 2;
  return { left, top, right: left + cap.width, bottom: top + cap.height };
}

function onWayToCaption(
  start: { x: number; y: number },
  x: number,
  y: number,
  box: Box,
) {
  const dx = x - start.x,
    dy = y - start.y;
  if (Math.hypot(dx, dy) <= 3) return true;
  function interval(origin: number, delta: number, min: number, max: number) {
    if (!delta)
      return origin >= min && origin <= max
        ? [-Infinity, Infinity]
        : [Infinity, -Infinity];
    const a = (min - origin) / delta,
      b = (max - origin) / delta;
    return [Math.min(a, b), Math.max(a, b)];
  }
  // The ray must meet both slabs at or beyond the pointer (t = 1).
  const [x1, x2] = interval(start.x, dx, box.left - 3, box.right + 3);
  const [y1, y2] = interval(start.y, dy, box.top - 3, box.bottom + 3);
  return Math.max(1, x1, y1) <= Math.min(x2, y2);
}

export function createGraphLabels() {
  let scene: LabelScene | undefined,
    selection: number | null = null,
    order: number[] = [];
  let excerpts: Excerpt[] = [];
  const captions = new Map<string, Caption>(),
    last = new Map<number, { anchor: number; gap: number }>();
  let drawn: Label[] = [],
    positions: (Point | undefined)[] = [];
  let saved:
    | {
        view: View;
        version: number;
        controls: Box[];
        moving: boolean;
        w: number;
        h: number;
        nodeScale: number;
        labelScale: number;
        obstacles: Obstacles;
        points: (Point | undefined)[];
        labels: Label[];
      }
    | undefined;
  function draw({
    ctx,
    data,
    view,
    size: { w, h },
    display: { nodeScale, labelScale },
    selected,
    hover,
    animating: moving,
    positionVersion: version,
    controls,
    colors,
  }: LabelFrame) {
    drawn = [];
    positions = [];
    if (w < 26 || h < 22) return;
    if (scene !== data || selection !== selected) {
      if (scene !== data) {
        captions.clear();
        excerpts = sceneExcerpts(data);
      }
      scene = data;
      selection = selected;
      order = labelOrder(data, selected);
      saved = undefined;
      last.clear();
    }
    const small = data.nodes.length <= 12;
    function getCaption(i: number, active: boolean) {
      const wide =
        active && small ? Math.min(440, w * 0.82) : Math.min(330, w * 0.58);
      const limit = Math.max(
        12,
        Math.floor(
          Math.min(
            w - 20,
            active || small ? Math.max(160, wide) : Math.min(168, w * 0.34),
          ),
        ),
      );
      const maxLines = active
        ? Math.max(1, Math.min(8, Math.floor((h - 24) / 16)))
        : 3;
      const key = [i, active, limit, maxLines].join("/");
      let value = captions.get(key);
      if (!value) {
        if (captions.size > 4096) captions.clear();
        value = caption(
          ctx,
          data.meta[i].title,
          active,
          small,
          limit,
          maxLines,
          excerpts[i],
        );
        captions.set(key, value);
      }
      return value;
    }
    function place(
      i: number,
      active: boolean,
      point: Point,
      barriers: Obstacles,
      labels: Label[],
    ): Label | undefined {
      const cap = getCaption(i, active);
      function fits(box: Box) {
        return (
          box.left >= 3 &&
          box.top >= 3 &&
          box.right <= w - 3 &&
          box.bottom <= h - 3 &&
          !barriers.blocks(box) &&
          !labels.some((l) => l.i !== i && intersects(l.box, box))
        );
      }
      function tryAnchor(anchor: number, gap: number) {
        const box = anchorBox(point, cap, anchor, gap);
        if (fits(box)) return { i, active, box, caption: cap, anchor, gap };
      }
      const previous = last.get(i);
      if (previous && previous.anchor >= 0) {
        const preferred = tryAnchor(previous.anchor, previous.gap);
        if (preferred) return preferred;
      }
      for (const gap of active ? [5, 17, 36, 64, 96] : [5, 12]) {
        for (let a = 0; a < anchors.length; a++) {
          const found = tryAnchor(a, gap);
          if (found) return found;
        }
      }
      // In a dense cluster, dock an active name in free space and connect it to its point.
      if (active) {
        let best: Box | undefined,
          distance = Infinity;
        for (let y = 4; y <= h - cap.height - 3; y += cap.lineHeight) {
          for (let x = 4; x <= w - cap.width - 3; x += 20) {
            const d =
              (x + cap.width / 2 - point.x) ** 2 +
              (y + cap.height / 2 - point.y) ** 2;
            const box = {
              left: x,
              top: y,
              right: x + cap.width,
              bottom: y + cap.height,
            };
            if (d < distance && fits(box)) {
              best = box;
              distance = d;
            }
          }
        }
        if (best)
          return { i, active, box: best, caption: cap, anchor: -1, gap: 0 };
      }
    }
    if (
      saved?.version !== version ||
      saved.view.scale !== view.scale ||
      saved.view.tx !== view.tx ||
      saved.view.ty !== view.ty ||
      saved.controls !== controls ||
      saved.nodeScale !== nodeScale ||
      saved.labelScale !== labelScale ||
      saved.moving !== moving ||
      saved.w !== w ||
      saved.h !== h
    ) {
      const obstacles = new Obstacles(w, h),
        labels: Label[] = [];
      for (const b of controls) obstacles.add(b);
      const points = data.nodes.map((node) => {
        const x = view.tx + node.x * view.scale,
          y = view.ty + node.y * view.scale;
        const r = node.r * nodeScale * view.scale + 1;
        if (
          !Number.isFinite(x) ||
          !Number.isFinite(y) ||
          x + r < 0 ||
          y + r < 0 ||
          x - r > w ||
          y - r > h
        )
          return;
        obstacles.add({ left: x - r, top: y - r, right: x + r, bottom: y + r });
        if (x >= 0 && y >= 0 && x <= w && y <= h) return { x, y, r };
      });
      const budget = small
        ? data.nodes.length
        : Math.max(
            5,
            Math.min(
              moving ? 10 : 90,
              Math.round(
                ((w * h) / 16500) * labelScale * Math.min(2, 0.65 + view.scale),
              ),
            ),
          );
      const names = new Set<string>();
      const add = (i: number, active: boolean) => {
        const point = points[i];
        if (!point) return;
        const cap = getCaption(i, active),
          name = cap.lines.join(" ");
        if (names.has(name)) return;
        const label = place(i, active, point, obstacles, labels);
        if (label) {
          labels.push(label);
          names.add(name);
          last.set(i, { anchor: label.anchor, gap: label.gap });
        }
      };
      if (selected !== null) add(selected, true);
      let tried = 0;
      for (const i of order) {
        if (labels.length >= budget || (moving && tried >= 64)) break;
        if (points[i]) {
          tried++;
          add(i, false);
        }
      }
      saved = {
        view: { ...view },
        version,
        controls,
        moving,
        w,
        h,
        nodeScale,
        labelScale,
        obstacles,
        points,
        labels,
      };
    }
    const { points, obstacles } = saved;
    let labels = saved.labels;
    const point = hover === null ? undefined : points[hover];
    if (hover !== null && hover !== selected && point) {
      // Give a full title its nearest free anchor, even if it temporarily replaces a secondary caption.
      const extra = place(
        hover,
        true,
        point,
        obstacles,
        labels.filter((l) => l.active),
      );
      if (extra)
        labels = [
          ...labels.filter(
            (l) => l.i !== hover && !intersects(l.box, extra.box),
          ),
          extra,
        ];
    }
    drawn = labels;
    positions = points;
    ctx.save();
    ctx.lineWidth = 1;
    for (const { i, box, active, gap } of labels) {
      if (!active && gap <= 5) continue;
      const p = points[i];
      if (!p) continue;
      const x = Math.min(box.right, Math.max(box.left, p.x)),
        y = Math.min(box.bottom, Math.max(box.top, p.y));
      const length = Math.hypot(x - p.x, y - p.y);
      if (length <= p.r) continue;
      ctx.strokeStyle = active ? colors.accent : colors.textDim;
      ctx.beginPath();
      ctx.moveTo(
        p.x + ((x - p.x) * p.r) / length,
        p.y + ((y - p.y) * p.r) / length,
      );
      ctx.lineTo(x, y);
      ctx.stroke();
    }
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    for (const { box, caption: c, active } of labels) {
      ctx.fillStyle = active ? colors.labelSurface : colors.bg;
      ctx.beginPath();
      ctx.roundRect(box.left, box.top, c.width, c.height, 4);
      ctx.fill();
      if (active) {
        ctx.strokeStyle = colors.accent;
        ctx.stroke();
      }
      ctx.font = c.font;
      ctx.fillStyle = active ? colors.text : colors.textDim;
      for (const [line, text] of c.lines.entries())
        ctx.fillText(
          text,
          box.left + 5,
          box.top + 2 + (line + 0.5) * c.lineHeight,
        );
    }
    ctx.restore();
  }
  // A shortened caption can expand on the other side of its point. Keep the route
  // from the actual pointer entry to the full title usable, even across other captions.
  let entry: { id: string; x: number; y: number } | undefined;
  function hit(x: number, y: number, current: string) {
    const active = drawn.find(
      (label) => label.active && scene?.nodes[label.i].id === current,
    );
    if (active) {
      const node = positions[active.i];
      if (
        (entry?.id === current && onWayToCaption(entry, x, y, active.box)) ||
        (node && onWayToCaption(node, x, y, active.box))
      )
        return active.i;
    }
    for (const label of drawn) {
      const { i, box } = label;
      if (x < box.left || x > box.right || y < box.top || y > box.bottom)
        continue;
      if (!label.active && scene) entry = { id: scene.nodes[i].id, x, y };
      return i;
    }
    entry = undefined;
  }
  return { draw, hit };
}
