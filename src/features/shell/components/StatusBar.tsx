import { GitBranch, History, Waypoints } from "lucide-react";
import type { BundleProgress } from "@/shared/types.ts";
import { useApp, useBundleProgress } from "@/shared/store.tsx";
import { useGitRepository } from "@/features/git/gitRepositoryStore.ts";
import { GIT_PANEL_OPENER_ID } from "@/features/git/gitPanelFocus.ts";
import "./StatusBar.css";

const phaseLabel = {
  scanning: "Finding pages",
  reading: "Reading pages",
  linking: "Resolving links",
  finishing: "Preparing workspace",
};

export function LoadingFooter({ progress }: { progress: BundleProgress }) {
  const label = phaseLabel[progress.phase];
  const count = "total" in progress && progress.total > 0 ? progress : null;
  return (
    <footer className="status-bar status-loading">
      <span role="status">{label}</span>
      <progress
        aria-label={label}
        value={count?.done}
        max={count?.total}
        aria-valuetext={count ? `${count.done} of ${count.total}` : undefined}
      />
      {count && <span aria-hidden="true">{count.done} / {count.total}</span>}
    </footer>
  );
}

export function StatusBar() {
  const { state } = useApp();
  const progress = useBundleProgress();
  return state.loading ? <LoadingFooter progress={progress} /> : <WorkspaceFooter />;
}

function WorkspaceFooter() {
  const { state, actions } = useApp();
  const git = useGitRepository(state.activeRoot);
  const gitReady = git.snapshot?.availability === "ready" ? git.snapshot : null;
  const gitShowsCounts = gitReady !== null && (gitReady.ahead > 0 || gitReady.behind > 0);
  // The visible branch name and counts have to be part of the accessible name
  // (WCAG 2.5.3, Label in Name), so speech input can target what is on screen.
  const gitLabel = [
    "Toggle Git panel",
    gitReady?.branch ? `branch ${gitReady.branch}` : null,
    gitShowsCounts ? `${gitReady.ahead} ahead, ${gitReady.behind} behind` : null,
  ].filter(Boolean).join(", ");

  return (
    <footer className="status-bar">
      <div className="status-region">
        <button
          id={GIT_PANEL_OPENER_ID}
          type="button"
          className={`status-item status-toggle${state.panels.git ? " is-active" : ""}`}
          aria-label={gitLabel}
          aria-pressed={state.panels.git}
          title={git.snapshot?.message ?? "Git repository (Ctrl+Shift+G)"}
          onClick={() => actions.togglePanel("git")}
        >
          <span className="status-icon" aria-hidden="true">
            <GitBranch size={14} />
          </span>
          <span className="status-branch" title={gitReady?.branch ?? undefined}>
            {gitReady?.branch ?? "Git"}
          </span>
          {gitShowsCounts ? (
            <span className="status-git-counts">
              {gitReady.ahead > 0 ? `↑${gitReady.ahead}` : ""}
              {gitReady.behind > 0 ? `↓${gitReady.behind}` : ""}
            </span>
          ) : null}
        </button>
        <button
          type="button"
          className={`status-item status-toggle${state.panels.lineage ? " is-active" : ""}`}
          aria-label="Toggle lineage panel"
          aria-pressed={state.panels.lineage}
          title="Trace lineage (T)"
          onClick={() => actions.togglePanel("lineage")}
        >
          <span className="status-icon" aria-hidden="true">
            <Waypoints size={14} />
          </span>
          <span>Lineage</span>
        </button>
        <button
          type="button"
          className={`status-item status-toggle${state.panels.log ? " is-active" : ""}`}
          aria-label="Toggle log panel"
          aria-pressed={state.panels.log}
          title="Change log (L)"
          onClick={() => actions.togglePanel("log")}
        >
          <span className="status-icon" aria-hidden="true">
            <History size={14} />
          </span>
          <span>Log</span>
        </button>
      </div>
    </footer>
  );
}
