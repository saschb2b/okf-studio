import { Fragment } from "react";
import { ChevronRight, House } from "lucide-react";
import { indexIdForDir, indexNodeForId } from "@/shared/selectors.ts";
import { useApp } from "@/shared/store.tsx";
import "./FolderPath.css";

export function FolderPath({ path }: { path: string }) {
  const { state: { bundle }, actions } = useApp();
  const segments = path.split("/").slice(0, -1);
  const folders = ["", ...segments.map((_, i) => segments.slice(0, i + 1).join("/"))]
    .flatMap((dir) => {
      const id = indexIdForDir(dir);
      const node = indexNodeForId(bundle, id);
      return node ? [{ id, title: node.title }] : [];
    });

  if (!folders.length) return null;
  return (
    <nav className="folder-path" aria-label="Breadcrumb">
      {folders.map(({ id, title }, i) => (
        <Fragment key={id}>
          {i > 0 && <ChevronRight size={12} aria-hidden="true" />}
          <button
            type="button"
            aria-label={id === "index" ? "Bundle index" : undefined}
            title={title}
            onClick={(event) => {
              if (event.ctrlKey || event.metaKey) {
                actions.openInNewTab(id, { background: !event.shiftKey });
              } else {
                actions.selectConcept(id);
              }
            }}
          >
            {id === "index" ? <House size={14} aria-hidden="true" /> : title}
          </button>
        </Fragment>
      ))}
    </nav>
  );
}
