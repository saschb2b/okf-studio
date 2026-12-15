// Folder Home — the landing page for a directory's index.md. A bundle's index
// files are never concepts (OKF reserves them), so this is the only surface
// their authored prose reaches. Renders the directory's title, its intro prose
// (the narrative the core keeps after stripping the H1 and the nav
// link-bullets), and its child entries as navigation cards. Reached by
// selecting a directory in the index tree, and the default landing for a
// freshly opened bundle. The synthetic selection id is "index" (root) or
// "<dir>/index"; see selectors.ts.

import { ChevronRight } from "lucide-react";
import type { MouseEvent } from "react";
import { FolderPath } from "@/features/bundle/components/FolderPath.tsx";
import { useApp } from "@/shared/store.tsx";
import { conceptById, indexIdForDir } from "@/shared/selectors.ts";
import { renderMarkdown } from "@/shared/render/markdown.ts";
import { buildTokenIndex } from "@/shared/odsf.ts";
import { buildTypePalette, resolveDark } from "@/shared/theme.ts";
import { classifyBodyLinks, classifyLink } from "@/features/reader/components/Reader.tsx";
import type { IndexEntry, IndexNode } from "@/shared/types.ts";
import "./FolderHome.css";

function entryId(entry: IndexEntry) {
  return entry.kind === "directory" ? indexIdForDir(entry.target) : entry.target;
}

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

  /** Open a child entry: a concept selects it; a directory opens its home. */
  function openEntry(entry: IndexEntry, e?: MouseEvent<HTMLElement>) {
    const id = entryId(entry);
    if (!opening && e && (e.ctrlKey || e.metaKey)) {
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
    const link = classifyLink(href, fromId, bundle);
    if (link.kind === "unresolved" || link.kind === "asset") return;
    e.preventDefault();
    if (link.kind === "external") actions.openExternal(link.url);
    else if (link.kind === "concept") actions.selectConcept(link.id);
    else if (link.kind === "directory") actions.selectConcept(indexIdForDir(link.dir));
    // "anchor" has no target within a home; ignore.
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
                const concept = isDir ? null : conceptById(bundle, entry.target);
                // The index entry's own description wins; fall back to the
                // concept's when the entry left it blank.
                const desc =
                  entry.description !== "" ? entry.description : (concept?.description ?? "");
                return (
                  <li key={ei}>
                    <button
                      type="button"
                      aria-pressed={opening ? state.activeConceptId === entryId(entry) : undefined}
                      aria-label={desc ? `${entry.title} ${desc}` : entry.title}
                      className={`fh-row${isDir ? " is-dir" : ""}`}
                      onClick={(e) => openEntry(entry, e)}
                    >
                      <span className="fh-mark" aria-hidden="true">
                        {isDir ? (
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
