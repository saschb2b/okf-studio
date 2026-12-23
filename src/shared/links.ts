// What a link in a bundle leads to. The rules are the ones of
// crates/okf-core/src/paths.rs, and the tests of both read
// src/test/fixtures/path-references.json.

import { conceptById, indexIdForDir } from "@/shared/selectors.ts";
import type { Bundle } from "@/shared/types.ts";

/** Where a reference points, from its text alone. */
export type Reference =
  | { kind: "url" }
  /** A path that leaves the bundle root. */
  | { kind: "outside" }
  /** A fragment or a query without a path. */
  | { kind: "same-page" }
  /** A path relative to the bundle root. The root itself is "". */
  | { kind: "path"; path: string };

/** What a link leads to in one bundle, so a view can style it and follow it. */
export type LinkKind =
  | { kind: "external"; url: string }
  | { kind: "concept"; id: string }
  | { kind: "directory"; dir: string }
  /** An example page or a stylesheet, which the reader shows above the text. */
  | { kind: "asset"; path: string }
  /** Any other file. Studio does not open it. */
  | { kind: "file"; path: string }
  /** A section of the same page. The top of the page is "". */
  | { kind: "anchor"; id: string }
  | { kind: "outside" }
  | { kind: "unresolved" };

const URL_START = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;
const HOST_URL_START = /^(?:[a-z][a-z0-9+.-]*:)?\/\//i;
const PERCENT_BYTES = /(?:%[0-9a-f]{2})+/gi;
const PREVIEWED = /\.(?:html|css)$/i;

/** Decode `%HH` sequences. A malformed sequence stays as it is written. */
function percentDecode(value: string): string {
  return value.replace(PERCENT_BYTES, (run) => {
    const bytes = run.match(/[0-9a-f]{2}/gi)?.map((pair) => Number.parseInt(pair, 16)) ?? [];
    return new TextDecoder("utf-8", { ignoreBOM: true }).decode(Uint8Array.from(bytes));
  });
}

/**
 * Resolve a link target or a path field in the file `from`, a path relative to
 * the bundle root. Only its directory matters, so a concept ID works as well.
 */
export function resolveReference(value: string, from: string): Reference {
  if (URL_START.test(value)) return { kind: "url" };
  const path = percentDecode(value.split(/[#?]/, 1)[0]);
  // `https%3A//` still starts a URL. Without a host, the encoded colon is part of
  // a file name.
  if (HOST_URL_START.test(path)) return { kind: "url" };
  if (!path) return { kind: "same-page" };

  const base = path.startsWith("/") ? "" : from.slice(0, from.lastIndexOf("/") + 1);
  const segments: string[] = [];
  for (const segment of `${base}${path}`.split("/")) {
    if (segment === "" || segment === ".") continue;
    if (segment !== "..") segments.push(segment);
    else if (segments.pop() === undefined) return { kind: "outside" };
  }
  return { kind: "path", path: segments.join("/") };
}

/** The bundle path of an asset that `from` refers to, or null when it is not one. */
export function assetPath(href: string, from: string): string | null {
  const reference = resolveReference(href, from);
  return reference.kind === "path" && reference.path ? reference.path : null;
}

/** Find out where a link in the text of `from` leads. */
export function classifyLink(href: string, from: string, bundle: Bundle | null): LinkKind {
  const reference = resolveReference(href, from);
  switch (reference.kind) {
    case "url":
      return { kind: "external", url: href };
    case "outside":
      return { kind: "outside" };
    case "same-page":
      return { kind: "anchor", id: percentDecode(href.split("#").slice(1).join("#")) };
    case "path":
      return classifyPath(reference.path, bundle);
  }
}

function classifyPath(path: string, bundle: Bundle | null): LinkKind {
  if (!bundle) return { kind: "unresolved" };
  const id = path.endsWith(".md") ? path.slice(0, -".md".length) : null;
  if (id !== null && conceptById(bundle, id)) return { kind: "concept", id };
  // An index is never a concept, so a link to one leads to its directory.
  const dir = path === "index.md" ? "" : path.replace(/\/index\.md$/, "");
  if (bundle.indexes.some((node) => node.dir === dir)) return { kind: "directory", dir };
  if (!bundle.linkedFiles.includes(path)) return { kind: "unresolved" };
  return { kind: PREVIEWED.test(path) ? "asset" : "file", path };
}

/** What following a link selects in the workspace, or null when it selects nothing. */
export function linkSelection(link: LinkKind): string | null {
  if (link.kind === "concept") return link.id;
  if (link.kind === "directory") return indexIdForDir(link.dir);
  return null;
}
