// Marks each link in rendered Markdown with what it leads to.

import { classifyLink } from "@/shared/links.ts";
import type { Bundle } from "@/shared/types.ts";

/** Add a cue that only a screen reader announces. */
function appendSrOnly(anchor: HTMLAnchorElement, text: string): void {
  const span = document.createElement("span");
  span.className = "sr-only";
  span.textContent = text;
  anchor.appendChild(span);
}

/** A link that a click does not follow. */
function markInert(anchor: HTMLAnchorElement, title: string, cue: string): void {
  anchor.setAttribute("aria-disabled", "true");
  anchor.setAttribute("title", title);
  appendSrOnly(anchor, ` (${cue})`);
}

/**
 * Write what every link leads to into the HTML of a rendered text: `data-link`
 * for the style, a title, and a screen-reader cue.
 *
 * It works on the string and not on the mounted DOM, because React sets
 * `innerHTML` again and would drop anything that was added after the render.
 */
export function classifyBodyLinks(html: string, from: string, bundle: Bundle | null): string {
  const template = document.createElement("template");
  template.innerHTML = html;
  for (const anchor of template.content.querySelectorAll("a")) {
    // The permalink of a heading has its own style and label.
    if (anchor.classList.contains("heading-anchor")) continue;
    const href = anchor.getAttribute("href");
    if (!href) continue;
    const link = classifyLink(href, from, bundle);
    anchor.dataset.link = link.kind;
    switch (link.kind) {
      case "external":
        anchor.setAttribute("rel", "noopener noreferrer");
        anchor.setAttribute("title", `Opens in your browser: ${link.url}`);
        appendSrOnly(anchor, " (opens in browser)");
        break;
      case "concept":
        // No title: the peek card previews the target, and a tooltip would
        // cover it.
        break;
      case "directory":
        anchor.setAttribute("title", `Open section: ${link.dir || "bundle root"}`);
        break;
      case "asset":
        anchor.setAttribute("title", `Companion asset: ${link.path}`);
        break;
      case "anchor":
        anchor.setAttribute("title", "Jump to section");
        break;
      case "file":
        markInert(anchor, `A file in this bundle: ${link.path}`, "file in this bundle");
        break;
      case "outside":
        markInert(anchor, `Leads outside this bundle: ${href}`, "outside this bundle");
        break;
      case "unresolved":
        markInert(anchor, `Broken link (target not found in this bundle): ${href}`, "broken link");
        break;
    }
  }
  return template.innerHTML;
}
