import { useEffect, useEffectEvent } from "react";
import { closeGitDiff, useGitDiff } from "@/features/git/gitRepositoryStore.ts";
import { onAgentShow, reportView } from "@/shared/ipc.ts";
import { useApp, visibleLayout } from "@/shared/store.tsx";
import type { ShowRequest, Surface } from "./types.ts";

/** The panels that cover the page. */
const PANELS = ["validation", "lineage", "log"] as const;

/**
 * Connects this window to the agents that the user lets in: it tells Rust what the
 * window shows, and it shows what an agent asks for.
 */
export function useAgentView(compact: boolean): void {
  const { state, actions } = useApp();
  const diff = useGitDiff();
  const { activeConceptId: selection, panels } = state;
  const bundleRoot = state.bundle ? state.activeRoot : null;
  const layout = visibleLayout(state, compact);
  const showsReader = layout === "reader" || (layout === "split" && panels.reader);

  let surface: Surface = showsReader ? "page" : "graph";
  if (state.overview) surface = "overview";
  if (diff.open) surface = "diff";
  surface = PANELS.find((panel) => panels[panel]) ?? surface;

  useEffect(() => {
    reportView({ bundleRoot, selection, surface });
  }, [bundleRoot, selection, surface]);

  const show = useEffectEvent((request: ShowRequest) => {
    // The user has opened another bundle since the agent asked.
    if (request.bundleRoot !== bundleRoot) return;
    for (const panel of PANELS) actions.togglePanel(panel, panel === request.view);
    if (request.view === "validation") return;

    closeGitDiff();
    if (request.selection !== null) actions.selectConcept(request.selection);
    else actions.setOverview(false);
    if (request.view === "graph") {
      actions.setVizView("graph");
      if (layout === "reader") actions.setLayout(compact ? "graph" : "split");
    } else if (!showsReader) {
      actions.togglePanel("reader", true);
      actions.setLayout("split");
    }
  });

  useEffect(() => {
    let cancelled = false;
    let dispose: (() => void) | undefined;
    void onAgentShow((request) => show(request)).then((unlisten) => {
      if (cancelled) unlisten();
      else dispose = unlisten;
    });
    return () => {
      cancelled = true;
      dispose?.();
    };
  }, []);
}
