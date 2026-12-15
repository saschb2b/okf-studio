import { describe, it, expect, vi } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import * as ipc from "@/shared/ipc.ts";
import { fillText, openFolder, renderApp } from "@/test/appHarness.tsx";

describe("OKF Studio shell", () => {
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
      await screen.findByText(/link target not found/i),
    ).toBeInTheDocument();
  });
});
