// Folder Home — the landing page for a directory's index.md. A bundle's index
// files are never concepts (OKF reserves them), so this is the only surface
// their authored prose reaches. Renders the directory's title, its intro prose
// (the narrative the core keeps after stripping the H1 and the nav
// link-bullets), and its child entries as navigation cards. Reached by
// selecting a directory in the index tree, and the default landing for a
// freshly opened bundle. The synthetic selection id is "index" (root) or
// "<dir>/index"; see selectors.ts.

import { ChevronRight, FileCode2 } from "lucide-react";
import type { MouseEvent } from "react";
import { FolderPath } from "@/features/bundle/components/FolderPath.tsx";
import { classifyLink, linkSelection } from "@/shared/links.ts";
import { useApp } from "@/shared/store.tsx";
import {
  closedEntryReason,
  conceptById,
  entrySelection,
  indexIdForDir,
} from "@/shared/selectors.ts";
import { classifyBodyLinks } from "@/shared/render/bodyLinks.ts";
import { renderMarkdown } from "@/shared/render/markdown.ts";
import { buildTokenIndex } from "@/shared/odsf.ts";
import { buildTypePalette, resolveDark } from "@/shared/theme.ts";
import type { IndexNode } from "@/shared/types.ts";
import "./FolderHome.css";

export function FolderHome({ node, opening = false }: { node: IndexNode; opening?: boolean }) {
  const { state, actions } = useApp();
  const bundle = state.bundle;
  const dark = resolveDark(state.settings.theme);
  const palette = buildTypePalette(bundle?.concepts.map((c) => c.type) ?? [], dark);

  // Resolve the intro's markdown, routing its links against this folder's own
  // position (fromId = the folder-home id) so relative hrefs anchor correctly.
  const fromId = indexIdForDir(node.dir);
  const tokenIndex = buildTokenIndex(bundle);
  const intro = node.intro ? renderMarkdown(node.intro, tokenIndex) : "";
  const introHtml = intro && !opening ? classifyBodyLinks(intro, fromId, bundle) : intro;

  function openEntry(id: string, e: MouseEvent<HTMLElement>) {
    if (!opening && (e.ctrlKey || e.metaKey)) {
      actions.openInNewTab(id, { background: !e.shiftKey });
    } else {
      actions.selectConcept(id);
    }
  }

  // Route intro-body link clicks like the reader does: concepts select, section
  // links open that folder's home, external links go to the OS browser.
  function onIntroClick(e: MouseEvent<HTMLDivElement>) {
    const anchor = (e.target as HTMLElement).closest("a");
    const href = anchor?.getAttribute("href");
    if (!href) return;
    e.preventDefault();
    const link = classifyLink(href, fromId, bundle);
    const id = linkSelection(link);
    if (link.kind === "external") actions.openExternal(link.url);
    else if (id !== null) actions.selectConcept(id);
  }

  return (
    <article className="folder-home" aria-label={`${node.title} folder home`}>
      <header className="fh-header">
        {node.dir && node.dir !== "." ? <FolderPath path={node.dir} /> : null}
        <h1 className="fh-title">
          {node.title}
          {node.synthesized && (
            <span className="fh-synth" title="No index.md in this folder; this listing is synthesized">
              auto
            </span>
          )}
        </h1>
      </header>

      {introHtml && (
        // eslint-disable-next-line jsx-a11y/no-static-element-interactions, jsx-a11y/click-events-have-key-events -- delegated routing for in-body <a>s, which are natively keyboard-accessible
        <div
          className="fh-intro markdown"
          inert={opening}
          onClick={onIntroClick}
          dangerouslySetInnerHTML={{ __html: introHtml }}
        />
      )}

      {opening && node.sections.length > 0 && (
        <p className="fh-opening muted">Choose a page to open when the bundle is ready.</p>
      )}
      {node.sections.length > 0 ? (
        node.sections.map((sec, si) => (
          <section className="fh-section" key={si}>
            {sec.heading && <h2 className="fh-section-title">{sec.heading}</h2>}
            <ul className="fh-list">
              {sec.entries.map((entry, ei) => {
                const isDir = entry.kind === "directory";
                const id = entrySelection(bundle, entry);
                const concept = entry.kind === "concept" ? conceptById(bundle, entry.target) : null;
                // The index entry's own description wins; fall back to the
                // concept's when the entry left it blank.
                const desc =
                  entry.description !== "" ? entry.description : (concept?.description ?? "");
                const reason = id === null ? closedEntryReason(entry) : null;
                return (
                  <li key={ei}>
                    <button
                      type="button"
                      aria-pressed={opening && id !== null ? state.activeConceptId === id : undefined}
                      aria-disabled={id === null || undefined}
                      aria-label={[entry.title, desc, reason && `(${reason})`].filter(Boolean).join(" ")}
                      title={reason ?? undefined}
                      className={`fh-row${isDir ? " is-dir" : ""}${id === null ? " is-closed" : ""}`}
                      onClick={(e) => {
                        if (id !== null) openEntry(id, e);
                      }}
                    >
                      <span className="fh-mark" aria-hidden="true">
                        {entry.kind === "file" ? (
                          <FileCode2 size={15} />
                        ) : isDir ? (
                          <ChevronRight size={15} />
                        ) : (
                          <span
                            className="fh-dot"
                            style={{ background: palette.color(concept?.type ?? "") }}
                          />
                        )}
                      </span>
                      <span className="fh-row-text">
                        <span className="fh-row-title">{entry.title}</span>
                        {desc && <span className="fh-row-desc">{desc}</span>}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        ))
      ) : opening ? null : (
        <p className="fh-empty muted">This folder holds no concepts.</p>
      )}
    </article>
  );
}
