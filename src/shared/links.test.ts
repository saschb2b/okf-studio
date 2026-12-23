import { describe, expect, it } from "vitest";
import pathCorpusJson from "@/test/fixtures/path-references.json?raw";
import { mockBundle, mockConcept } from "@/mock/conceptFixtures.ts";
import {
  assetPath,
  classifyLink,
  linkSelection,
  resolveReference,
  type LinkKind,
} from "@/shared/links.ts";
import type { IndexNode } from "@/shared/types.ts";

interface PathCorpusCase {
  value: string;
  from: string;
  kind: string;
  path?: string;
}

const pathCorpus = JSON.parse(pathCorpusJson) as { cases: PathCorpusCase[] };

describe("resolveReference", () => {
  it.each(pathCorpus.cases)("reads $value in $from as the core does", ({ value, from, ...expected }) => {
    expect(resolveReference(value, from)).toEqual(expected);
  });
});

describe("assetPath", () => {
  it("is the path in the bundle, and null for everything else", () => {
    expect(assetPath("../styles/tokens.css#top", "components/button")).toBe("styles/tokens.css");
    expect(assetPath("https://example.com/x.css", "a/b")).toBeNull();
    expect(assetPath("../../etc/passwd", "a/b")).toBeNull();
    expect(assetPath("/", "a/b")).toBeNull();
    expect(assetPath("", "a/b")).toBeNull();
  });
});

function directory(dir: string): IndexNode {
  return { dir, title: dir, intro: "", synthesized: true, sections: [] };
}

describe("classifyLink", () => {
  const bundle = mockBundle({
    concepts: [mockConcept({ id: "tables/orders" }), mockConcept({ id: "notes/v1.2" })],
    indexes: [directory(""), directory("tables"), directory("notes")],
    linkedFiles: ["tables", "sql/orders.sql", "sql/plan.html", "Makefile"],
  });

  it.each<[href: string, link: LinkKind, selection: string | null]>([
    ["orders.md", { kind: "concept", id: "tables/orders" }, "tables/orders"],
    ["../notes/v1.2.md#why", { kind: "concept", id: "notes/v1.2" }, "notes/v1.2"],
    ["/tables/", { kind: "directory", dir: "tables" }, "tables/index"],
    ["index.md", { kind: "directory", dir: "tables" }, "tables/index"],
    ["../index.md", { kind: "directory", dir: "" }, "index"],
    ["/", { kind: "directory", dir: "" }, "index"],
    ["../sql/plan.html", { kind: "asset", path: "sql/plan.html" }, null],
    ["../sql/orders.sql", { kind: "file", path: "sql/orders.sql" }, null],
    ["../Makefile", { kind: "file", path: "Makefile" }, null],
    ["https://example.com/a.md", { kind: "external", url: "https://example.com/a.md" }, null],
    ["#caf%C3%A9", { kind: "anchor", id: "café" }, null],
    ["#", { kind: "anchor", id: "" }, null],
    ["../../elsewhere.md", { kind: "outside" }, null],
    // A concept has the ending .md, and a file with a different case is another file.
    ["orders", { kind: "unresolved" }, null],
    ["Orders.md", { kind: "unresolved" }, null],
    ["gone.md", { kind: "unresolved" }, null],
  ])("follows %s", (href, link, selection) => {
    expect(classifyLink(href, "tables/orders", bundle)).toEqual(link);
    expect(linkSelection(link)).toBe(selection);
  });

  it("resolves no path before the bundle is there", () => {
    expect(classifyLink("orders.md", "tables/orders", null)).toEqual({ kind: "unresolved" });
  });
});
