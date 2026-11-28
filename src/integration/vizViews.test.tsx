import { describe, it, expect } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { fillText, openBundle, renderApp } from "@/test/appHarness.tsx";

// The visualization switcher: four views in the graph pane (graph, treemap,
// sunburst, circle packing), the persisted preference, and the graph-only
// chrome unmounting when a hierarchy view is active. Driven over the mock
// backend like features.test.tsx.

function switcher() {
  return screen.getByRole("group", { name: "Visualization" });
}

describe("visualization switcher", () => {
  it("offers all four views and defaults to the graph", async () => {
    const user = userEvent.setup();
    renderApp();
    await openBundle(user);

    const seg = switcher();
    const graphBtn = within(seg).getByRole("button", { name: /^graph:/i });
    expect(graphBtn).toHaveAttribute("aria-pressed", "true");
    for (const name of [/^treemap:/i, /^sunburst:/i, /^circle packing:/i]) {
      expect(within(seg).getByRole("button", { name })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
    }
  });

  it("opens a concept from the canvas with the keyboard, including captions hidden visually", async () => {
    const user = userEvent.setup();
    renderApp();
    await openBundle(user);
    const graph = screen.getByRole("listbox", { name: /concept graph/i });
    graph.focus();
    await user.keyboard("{ArrowRight}");
    const id = graph.getAttribute("aria-activedescendant");
    const option = within(graph).getAllByRole("option").find((item) => item.id === id);
    if (!option?.textContent) throw new Error("Missing the focused concept");
    await user.keyboard("{Enter}");
    expect(await screen.findByRole("heading", { level: 1, name: option.textContent })).toBeInTheDocument();
  });

  it("switching to treemap swaps the pane and drops graph-only chrome", async () => {
    const user = userEvent.setup();
    const { container } = renderApp();
    await openBundle(user);

    // Graph chrome present first.
    expect(
      screen.getByRole("button", { name: /overview: show the whole graph/i }),
    ).toBeInTheDocument();

    await user.click(within(switcher()).getByRole("button", { name: /^treemap:/i }));

    // The canvas graph and its mode toggle unmount with it.
    expect(container.querySelector(".graph-canvas")).toBeNull();
    expect(
      screen.queryByRole("button", { name: /overview: show the whole graph/i }),
    ).toBeNull();
    // The switcher survives the swap (it's part of every view's toolbar).
    expect(
      within(switcher()).getByRole("button", { name: /^treemap:/i }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("zooms the hierarchy view to a folder when its folder home is opened", async () => {
    const user = userEvent.setup();
    renderApp();
    await openBundle(user);

    // Switch to a hierarchy view first, then open a subfolder's home: the
    // selection change drills the view into that folder's group (the same
    // recenter-on-select the views already do for a concept).
    await user.click(within(switcher()).getByRole("button", { name: /^treemap:/i }));
    // No drill trail at the whole-bundle root.
    expect(
      screen.queryByRole("navigation", { name: /drill-down path/i }),
    ).not.toBeInTheDocument();

    await user.click(screen.getByRole("treeitem", { name: /^design\// }));

    const crumbs = await screen.findByRole("navigation", { name: /drill-down path/i });
    expect(within(crumbs).getByText("Design")).toBeInTheDocument();
  });

  it("keeps the selected section when switching into a hierarchy view", async () => {
    const user = userEvent.setup();
    // StrictMode on purpose: the mount-drill vs. reset-on-root effects race, and
    // only StrictMode's double-invoke exposed the reset winning (the app runs in
    // StrictMode). A plain render would pass even with the bug present.
    renderApp({ strictMode: true });
    await openBundle(user);

    // Select a folder while on the default graph view (the graph zooms to it).
    await user.click(screen.getByRole("treeitem", { name: /^design\// }));
    // Switching to the treemap must mount already drilled into that section,
    // not reset to the whole-bundle root.
    await user.click(within(switcher()).getByRole("button", { name: /^treemap:/i }));

    const crumbs = await screen.findByRole("navigation", { name: /drill-down path/i });
    expect(within(crumbs).getByText("Design")).toBeInTheDocument();
  });

  it("persists the chosen view and restores it on next launch", async () => {
    const user = userEvent.setup();
    const first = renderApp();
    await openBundle(user);
    await user.click(within(switcher()).getByRole("button", { name: /^sunburst:/i }));

    const saved = JSON.parse(localStorage.getItem("okf-viewer:layout")!);
    expect(saved.viz).toBe("sunburst");

    // A fresh mount (next launch) boots straight into the persisted view.
    first.unmount();
    const second = renderApp();
    await openBundle(user);
    expect(
      within(switcher()).getByRole("button", { name: /^sunburst:/i }),
    ).toHaveAttribute("aria-pressed", "true");
    expect(second.container.querySelector(".graph-canvas")).toBeNull();
  });

  it("falls back to the graph for an unknown persisted value", async () => {
    localStorage.setItem(
      "okf-viewer:layout",
      JSON.stringify({ mode: "split", sizes: { sidebar: null, reader: null }, viz: "spiral" }),
    );
    const user = userEvent.setup();
    const { container } = renderApp();
    await openBundle(user);
    expect(container.querySelector(".graph-canvas")).not.toBeNull();
    expect(
      within(switcher()).getByRole("button", { name: /^graph:/i }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("cycles the views with the V key", async () => {
    const user = userEvent.setup();
    renderApp();
    await openBundle(user);

    await user.keyboard("v");
    expect(
      within(switcher()).getByRole("button", { name: /^treemap:/i }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("v");
    expect(
      within(switcher()).getByRole("button", { name: /^sunburst:/i }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("v");
    expect(
      within(switcher()).getByRole("button", { name: /^circle packing:/i }),
    ).toHaveAttribute("aria-pressed", "true");
    await user.keyboard("v");
    expect(
      within(switcher()).getByRole("button", { name: /^graph:/i }),
    ).toHaveAttribute("aria-pressed", "true");
  });

  it("offers the views as command-palette actions", async () => {
    const user = userEvent.setup();
    renderApp();
    await openBundle(user);

    await user.keyboard("{Control>}k{/Control}");
    const input = await screen.findByPlaceholderText(/run a command/i);
    await fillText(user, input, "View: Circle");
    const option = await screen.findByText("View: Circle packing");
    await user.click(option);
    expect(
      within(switcher()).getByRole("button", { name: /^circle packing:/i }),
    ).toHaveAttribute("aria-pressed", "true");
  });
});

describe("GPU graph renderer", () => {
  // A webview without hardware acceleration hands out 2D contexts but no WebGL
  // one. cosmos.gl creates its device asynchronously, so that failure arrives
  // after mount and still has to reach the error boundary.
  it("falls back with a way back to the canvas when WebGL cannot start", async () => {
    const proto = HTMLCanvasElement.prototype as unknown as {
      getContext: (this: HTMLCanvasElement, type: string) => object | null;
    };
    const stub2d = proto.getContext;
    proto.getContext = function (type) {
      if (type !== "2d") return null;
      const ctx = stub2d.call(this, type);
      return { ...ctx, getImageData: () => ({ data: new Uint8ClampedArray(4) }) };
    };
    try {
      const user = userEvent.setup();
      const { container } = renderApp();
      await openBundle(user);

      await user.click(screen.getByRole("button", { name: "Controls" }));
      await user.click(screen.getByRole("button", { name: "GPU" }));
      await screen.findByRole("button", { name: "Fit graph to view" });
      // luma.gl defers device creation to the window load event, which jsdom
      // has already fired by the time a test runs.
      window.dispatchEvent(new Event("load"));

      expect(await screen.findByText("GPU renderer unavailable")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Use Canvas renderer" }));
      expect(container.querySelector(".graph-canvas")).not.toBeNull();
    } finally {
      proto.getContext = stub2d;
    }
  });
});
