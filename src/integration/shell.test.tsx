import { describe, it, expect, vi } from "vitest";
import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MOCK_BUNDLE, MOCK_OPENING } from "@/mock/fixture.ts";
import type { Bundle, BundleLoadEvent } from "@/shared/types.ts";
import * as nativeWindow from "@/shared/platform/window.ts";
import * as ipc from "@/shared/ipc.ts";
import { fillText, openFolder, renderApp } from "@/test/appHarness.tsx";

function pendingRead<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((finish) => { resolve = finish; });
  return { promise, resolve };
}

describe("OKF Studio shell", () => {
  it("reveals the shell before settings or a hidden window animation frame", async () => {
    const show = vi.spyOn(nativeWindow, "showReadyWindow");
    const settings = pendingRead<Awaited<ReturnType<typeof ipc.loadSettings>>>();
    const saved = await ipc.loadSettings();
    vi.spyOn(ipc, "loadSettings").mockReturnValueOnce(settings.promise);
    renderApp();
    expect(show).toHaveBeenCalledOnce();
    await act(async () => {
      settings.resolve(saved);
      await settings.promise;
    });
  });

  it("opens the page chosen in the index while the remaining files load", async () => {
    const pending = pendingRead<Bundle>();
    let update: ((event: BundleLoadEvent) => void) | undefined;
    vi.spyOn(ipc, "readBundle").mockImplementationOnce((_root, report) => {
      update = report;
      report?.(MOCK_OPENING[0]);
      report?.(MOCK_OPENING[1]);
      return pending.promise;
    });
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: /open folder/i })[0]);
    const progress = await screen.findByRole("progressbar", { name: "Reading pages" });
    expect(progress).toHaveAttribute("value", "16");
    const page = screen.getByRole("button", { name: /^Overview/ });
    await user.click(page);
    expect(page).toHaveAttribute("aria-pressed", "true");
    act(() => update?.(MOCK_OPENING[2]));
    expect(screen.getByRole("progressbar", { name: "Resolving links" })).toHaveAttribute("value", "8");
    act(() => update?.(MOCK_OPENING[3]));
    expect(screen.getByRole("progressbar", { name: "Preparing workspace" })).not.toHaveAttribute("value");
    await act(async () => {
      pending.resolve(MOCK_BUNDLE);
      await pending.promise;
    });
    expect(await screen.findByRole("heading", { name: "Overview", level: 1 })).toBeVisible();
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
  });

  it("ignores late progress and results after a second folder opens", async () => {
    const first = pendingRead<Bundle>();
    let update: ((event: BundleLoadEvent) => void) | undefined;
    vi.spyOn(ipc, "readBundle").mockImplementationOnce((_root, report) => {
      update = report;
      report?.(MOCK_OPENING[1]);
      return first.promise;
    });
    const remember = vi.spyOn(ipc, "pushRecentBundle");
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: /open folder/i })[0]);
    await screen.findByRole("progressbar", { name: "Reading pages" });
    await user.keyboard("{Control>}o{/Control}");
    await screen.findByRole("button", { name: "Switch bundle" });
    await act(async () => {
      update?.(MOCK_OPENING[0]);
      first.resolve({ ...MOCK_BUNDLE, name: "Superseded bundle" });
      await first.promise;
    });
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByText("Superseded bundle")).not.toBeInTheDocument();
    expect(remember).toHaveBeenCalledOnce();
  });

  it("clears the preview and progress on read failure", async () => {
    vi.spyOn(ipc, "readBundle").mockImplementationOnce((_root, report) => {
      report?.(MOCK_OPENING[0]);
      throw new Error("The bundle moved");
    });
    const user = userEvent.setup();
    renderApp();
    await user.click(screen.getAllByRole("button", { name: /open folder/i })[0]);
    expect(await screen.findByRole("alert")).toHaveTextContent("The bundle moved");
    expect(screen.queryByRole("progressbar")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Overview/ })).not.toBeInTheDocument();
  });

  it("shows the first-run empty state", async () => {
    const recentBundles = vi.spyOn(ipc, "recentBundles");
    renderApp();
    await waitFor(() => expect(recentBundles).toHaveBeenCalledOnce());
    expect(
      screen.getByText(/Read OKF bundles and follow the links between concepts\./i),
    ).toBeInTheDocument();
  });

  it("names Studio in the empty-folder recovery state", async () => {
    vi.spyOn(ipc, "scanBundles").mockResolvedValueOnce([]);
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getAllByRole("button", { name: /open folder/i })[0]);

    const heading = await screen.findByRole("heading", { name: "No OKF bundles found" });
    expect(heading.parentElement).toHaveTextContent(
      "Point Studio at a folder that contains one.",
    );
  });

  it("explains the remote-open network boundary before fetching", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: /^Open from URL…/ }));

    expect(screen.getByRole("dialog", { name: "Open from URL" })).toBeInTheDocument();
    expect(
      screen.getByText(/No request is sent until you choose Open\./),
    ).toBeInTheDocument();
  });

  it("keeps a remote fetch failure visible and retryable", async () => {
    vi.spyOn(ipc, "fetchRemoteBundle").mockRejectedValueOnce(
      new Error("The remote bundle could not be fetched securely."),
    );
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: /^Open from URL…/ }));
    await fillText(
      user,
      screen.getByLabelText("Paste a GitHub URL or a link to an archive"),
      "https://github.com/owner/repo",
    );
    await user.click(screen.getByRole("button", { name: /^Open$/ }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "The remote bundle could not be fetched securely.",
    );
    expect(screen.getByRole("button", { name: /^Open$/ })).toBeEnabled();
  });

  it("sends a private-repository token beside the source and keeps it out of recents", async () => {
    const fetchRemote = vi.spyOn(ipc, "fetchRemoteBundle");
    const pushRecent = vi.spyOn(ipc, "pushRecentBundle");
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: /^Open from URL…/ }));
    await fillText(
      user,
      screen.getByLabelText("Paste a GitHub URL or a link to an archive"),
      "https://github.com/owner/private-repo",
    );
    await user.click(screen.getByText("Private repository?"));
    await fillText(
      user,
      screen.getByLabelText("Personal access token (optional)"),
      "  ghp_example  ",
    );
    await user.click(screen.getByRole("button", { name: /^Open$/ }));

    await waitFor(() => expect(pushRecent).toHaveBeenCalled());
    expect(fetchRemote).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "github", repo: "private-repo" }),
      "ghp_example",
    );
    expect(JSON.stringify(fetchRemote.mock.calls[0][0])).not.toContain("ghp_example");
    expect(JSON.stringify(pushRecent.mock.calls)).not.toContain("ghp_example");
  });

  it("offers no token field for an archive on another host", async () => {
    const user = userEvent.setup();
    renderApp();

    await user.click(screen.getByRole("button", { name: /^Open from URL…/ }));
    await fillText(
      user,
      screen.getByLabelText("Paste a GitHub URL or a link to an archive"),
      "https://example.com/bundle.tar.gz",
    );

    expect(screen.getByText("Archive")).toBeInTheDocument();
    expect(screen.queryByText("Private repository?")).not.toBeInTheDocument();
  });

  it("filters multi-hop lineage and explains a relationship path", async () => {
    const user = userEvent.setup();
    renderApp();
    await openFolder(user);
    await user.click(screen.getByRole("button", {
      name: /Overview What OKF Studio is and who it's for/i,
    }));

    await user.click(screen.getByRole("button", { name: "Toggle lineage panel" }));
    const panel = await screen.findByRole("dialog", { name: "Lineage" });
    const supports = await within(panel).findByRole("option", { name: "Supports" });
    await user.selectOptions(
      within(panel).getByLabelText("Path target concept"),
      "features/graph-view",
    );
    expect(within(panel).getByText(/Outgoing · Links to/)).toBeInTheDocument();

    await user.selectOptions(within(panel).getByLabelText("Relationship"), supports);
    expect(within(panel).getByText("Supports")).toBeInTheDocument();
    await user.click(within(panel).getByRole("radio", { name: "Downstream" }));
    expect(within(panel).getByText("No relationships match the current filters."))
      .toBeInTheDocument();
  });

  it("opens a repository change in the dedicated diff workspace", async () => {
    const user = userEvent.setup();
    renderApp();
    await openFolder(user);
    await user.click(screen.getByRole("button", { name: /^Toggle Git panel/ }));

    await user.click(await screen.findByRole("button", { name: /GitPanel\.tsx/ }));

    expect(await screen.findByRole("main", { name: "Git diff" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Back to workspace" })).toBeInTheDocument();
    expect(screen.getByLabelText("src/features/git/components/GitPanel.tsx"))
      .toHaveTextContent("GitChanges");
  });

  it("moves focus into and out of the Git panel with its shortcut", async () => {
    const user = userEvent.setup();
    renderApp();
    await openFolder(user);

    await user.keyboard("{Control>}{Shift>}g{/Shift}{/Control}");
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Changes 3" })).toHaveFocus(),
    );

    await user.keyboard("{Control>}{Shift>}g{/Shift}{/Control}");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: /^Toggle Git panel/ })).toHaveFocus(),
    );
  });

  it("opens a folder and lists the bundle's concepts in the sidebar", async () => {
    const user = userEvent.setup();
    const { container } = renderApp();
    await openFolder(user);

    const sidebar = container.querySelector<HTMLElement>(".sidebar")!;
    expect(within(sidebar).getByRole("treeitem", { name: /Overview/i })).toBeInTheDocument();
    expect(within(sidebar).getByRole("treeitem", { name: /Graph View/i })).toBeInTheDocument();
  });

  it("lands on the bundle's folder home and syncs selection into the reader", async () => {
    const user = userEvent.setup();
    const { container } = renderApp();
    await openFolder(user);

    const reader = container.querySelector<HTMLElement>(".reader")!;
    // Default landing is the bundle root's folder home (its index.md), not a
    // concept — its title is the bundle name and its authored intro renders.
    expect(
      within(reader).getByRole("heading", { name: "OKF Studio (sample)" }),
    ).toBeInTheDocument();
    expect(container.querySelector(".folder-home")).not.toBeNull();

    // Selecting a concept in the sidebar updates the reader.
    const sidebar = container.querySelector<HTMLElement>(".sidebar")!;
    await user.click(within(sidebar).getByRole("treeitem", { name: /Graph View/i }));
    expect(
      await within(reader).findByRole("heading", { name: "Graph View" }),
    ).toBeInTheDocument();
  });

  it("surfaces the fixture's broken-link warning through Bundle details", async () => {
    const user = userEvent.setup();
    renderApp();
    await openFolder(user);
    // The mock bundle carries one broken cross-link. The title-bar Info action
    // marks that warning; Bundle details explains it and routes to the report.
    const details = screen.getByRole("button", {
      name: /open bundle details.*conformant with warnings/i,
    });
    await user.click(details);
    const dialog = await screen.findByRole("dialog", { name: "Bundle details" });
    const status = within(dialog).getByRole("button", {
      name: /open validation report.*1 warning/i,
    });
    await user.click(status);
    expect(
      await screen.findByText(/link target is not in the bundle/i),
    ).toBeInTheDocument();
  });
});
