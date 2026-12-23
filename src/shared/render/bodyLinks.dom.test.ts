import { describe, expect, it } from "vitest";
import { mockBundle, mockConcept } from "@/mock/conceptFixtures.ts";
import { classifyBodyLinks } from "@/shared/render/bodyLinks.ts";

const bundle = mockBundle({
  concepts: [mockConcept({ id: "tables/orders" })],
  indexes: [{ dir: "tables", title: "tables", intro: "", synthesized: true, sections: [] }],
  linkedFiles: ["sql/orders.sql", "sql/plan.html"],
});

function classified(href: string, attributes = ""): HTMLAnchorElement {
  const template = document.createElement("template");
  template.innerHTML = classifyBodyLinks(
    `<p><a href="${href}"${attributes}>Text</a></p>`,
    "notes/today",
    bundle,
  );
  const anchor = template.content.querySelector("a");
  if (!anchor) throw new Error("The link is missing.");
  return anchor;
}

describe("classifyBodyLinks", () => {
  it.each([
    ["../tables/orders.md", "concept", null],
    ["../tables/", "directory", "Open section: tables"],
    ["../sql/plan.html", "asset", "Companion asset: sql/plan.html"],
    ["#why", "anchor", "Jump to section"],
    ["https://example.com", "external", "Opens in your browser: https://example.com"],
  ])("marks %s as a link that a click follows", (href, kind, title) => {
    const anchor = classified(href);
    expect(anchor.dataset.link).toBe(kind);
    expect(anchor.getAttribute("title")).toBe(title);
    expect(anchor.hasAttribute("aria-disabled")).toBe(false);
  });

  it.each([
    ["../sql/orders.sql", "file", "Text (file in this bundle)"],
    ["../../elsewhere.md", "outside", "Text (outside this bundle)"],
    ["gone.md", "unresolved", "Text (broken link)"],
  ])("marks %s as inert and says why", (href, kind, text) => {
    const anchor = classified(href);
    expect(anchor.dataset.link).toBe(kind);
    expect(anchor.getAttribute("aria-disabled")).toBe("true");
    expect(anchor.textContent).toBe(text);
  });

  it("leaves the permalink of a heading alone", () => {
    expect(classified("#why", ' class="heading-anchor"').dataset.link).toBeUndefined();
  });
});
