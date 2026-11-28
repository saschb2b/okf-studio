import type { Box } from "@/features/viz/graph/labels.ts";

const chrome =
  ".graph-toolbar-left, .graph-toolbar-right, .graph-mode, .graph-chips, .graph-controls, .cosmos-fit";

/** Measure occluding UI only when it moves. The Controls popup lives outside the pane in a portal. */
export function observeGraphControls(
  pane: HTMLElement,
  popup: HTMLElement | null,
  changed: (boxes: Box[]) => void,
) {
  let frame = 0;
  let observed = new Set<Element>();
  let previous: Box[] | undefined;
  function measure() {
    frame = 0;
    const next = new Set(pane.querySelectorAll(chrome));
    next.add(pane);
    if (popup) next.add(popup);
    for (const el of observed) if (!next.has(el)) sizes.unobserve(el);
    for (const el of next) if (!observed.has(el)) sizes.observe(el);
    observed = next;
    const origin = pane.getBoundingClientRect();
    const boxes: Box[] = [];
    for (const el of next) {
      if (el === pane) continue;
      const b = el.getBoundingClientRect();
      if (b.width && b.height)
        boxes.push({
          left: b.left - origin.left,
          top: b.top - origin.top,
          right: b.right - origin.left,
          bottom: b.bottom - origin.top,
        });
    }
    if (
      previous?.length === boxes.length &&
      previous.every(
        (b, i) =>
          b.left === boxes[i].left &&
          b.top === boxes[i].top &&
          b.right === boxes[i].right &&
          b.bottom === boxes[i].bottom,
      )
    )
      return;
    previous = boxes;
    changed(boxes);
  }
  function schedule() {
    if (!frame) frame = requestAnimationFrame(measure);
  }
  const sizes = new ResizeObserver(schedule);
  const content = new MutationObserver(schedule);
  content.observe(pane, { childList: true, subtree: true });
  const positioner = popup?.parentElement;
  if (positioner) {
    content.observe(positioner, {
      attributes: true,
      attributeFilter: ["style", "data-side", "data-align"],
    });
    positioner.addEventListener("transitionend", schedule);
  }
  measure();
  return () => {
    cancelAnimationFrame(frame);
    sizes.disconnect();
    content.disconnect();
    positioner?.removeEventListener("transitionend", schedule);
  };
}
