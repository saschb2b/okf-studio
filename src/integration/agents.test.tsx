// The view bridge of the agent connection: what this window tells Rust about itself,
// and how it answers an agent that wants to show something.
import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { ShowRequest } from "@/features/agents/types.ts";
import { MOCK_BUNDLE } from "@/mock/fixture.ts";
import * as ipc from "@/shared/ipc.ts";
import { openBundle, renderApp } from "@/test/appHarness.tsx";

const bundleRoot = MOCK_BUNDLE.root;

async function openStudio() {
  let ask: ((request: ShowRequest) => void) | undefined;
  vi.spyOn(ipc, "onAgentShow").mockImplementation((handler) => {
    ask = handler;
    return Promise.resolve(() => undefined);
  });
  const report = vi.spyOn(ipc, "reportView");
  const user = userEvent.setup();
  renderApp();
  await openBundle(user);
  return {
    user,
    report,
    view: () => report.mock.lastCall?.[0],
    show: (request: Partial<ShowRequest>) =>
      act(() => ask?.({ bundleRoot, selection: null, view: "page", ...request })),
  };
}

const page = (selection: string) => ({ bundleRoot, selection, surface: "page" });

describe("agent connection", () => {
  it("reports what the user has in front of them", async () => {
    const { user, report, view } = await openStudio();
    expect(report.mock.calls[0]).toEqual([
      { bundleRoot: null, selection: null, surface: "page" },
    ]);
    await waitFor(() => expect(view()).toEqual(page("index")));

    await user.click(screen.getByRole("treeitem", { name: "Overview" }));
    expect(view()).toEqual(page("product/overview"));

    await user.keyboard("{Control>}1{/Control}");
    expect(view()?.surface).toBe("graph");
    await user.keyboard("o");
    expect(view()?.surface).toBe("overview");
    await user.keyboard("l");
    expect(view()?.surface).toBe("log");
  });

  it("shows a page, and Back returns to the page before it", async () => {
    const { user, view, show } = await openStudio();
    await user.click(screen.getByRole("treeitem", { name: "Overview" }));
    // Neither the hidden reader nor a panel over it may hide the page.
    await user.keyboard("{Control>}1{/Control}t");
    expect(view()?.surface).toBe("lineage");

    show({ selection: "features/graph-view" });
    expect(await screen.findByRole("heading", { name: "Graph View", level: 1 })).toBeVisible();
    expect(view()).toEqual(page("features/graph-view"));

    await user.keyboard("{Alt>}{ArrowLeft}{/Alt}");
    expect(view()).toEqual(page("product/overview"));
  });

  it("shows the graph around a page, and the findings", async () => {
    const { user, view, show } = await openStudio();
    await user.keyboard("{Control>}3{/Control}");
    expect(document.querySelector(".pane.graph")).toBeNull();

    show({ selection: "features/graph-view", view: "graph" });
    expect(document.querySelector(".pane.graph")).not.toBeNull();
    expect(view()?.selection).toBe("features/graph-view");

    show({ view: "validation" });
    expect(view()).toEqual({ ...page("features/graph-view"), surface: "validation" });
  });

  it("ignores a request for a bundle that is no longer open", async () => {
    const { view, show } = await openStudio();
    await waitFor(() => expect(view()).toEqual(page("index")));
    show({ bundleRoot: "/mock/another", selection: "features/graph-view" });
    expect(view()).toEqual(page("index"));
  });
});
