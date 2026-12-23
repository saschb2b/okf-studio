// families.ts: the one owner of product capability copy. Each capability
// family has a stable id, a homepage outcome, detail-page capability groups,
// proof assets, documentation links, and related workflows. Pages compose
// these records; they do not fork the factual copy.

import { routes } from "./routes";
import { doc } from "./site";
import type { NavLink } from "./nav";

export interface Capability {
  title: string;
  body: string;
}

export interface CapabilityGroup {
  title: string;
  lede: string;
  items: Capability[];
}

export interface Family {
  id: "explore" | "review" | "git";
  title: string;
  href: string;
  /** The loop step this family owns on the homepage. */
  step: "Read" | "Check" | "Compare";
  /** Homepage outcome copy: what work this family finishes. */
  outcome: string;
  /** Detail-page lede. */
  summary: string;
  groups: CapabilityGroup[];
  docs: NavLink[];
  workflows: string[];
}

export const families: Family[] = [
  {
    id: "explore",
    title: "Explore knowledge",
    href: routes.explore,
    step: "Read",
    outcome:
      "Choose a page from the index while the bundle loads. Search the full text or follow a link and see the graph highlight the page.",
    summary:
      "The index, graph and reader share one selection. Follow a reference in the text, open its parent folder or switch to a full-width page.",
    groups: [
      {
        title: "A real reader",
        lede: "Concepts open as readable documents.",
        items: [
          {
            title: "The whole extended Markdown set",
            body: "Highlighted code, content-sized tables, math, Mermaid diagrams, footnotes, task lists, emoji, and contained embedded HTML. Plus zoomable images and keyboard-first navigation.",
          },
          {
            title: "Peek before you open",
            body: "Hover any concept link for an instant preview of its type, title, and first lines, before deciding it's worth a tab.",
          },
          {
            title: "Tabs and windows",
            body: "Ctrl+click opens a concept in a new tab with its own history. Drag to reorder, or tear one off into its own window for a second monitor.",
          },
        ],
      },
      {
        title: "Built for the deep dive",
        lede: "Orientation first, then precise questions.",
        items: [
          {
            title: "A home for active work",
            body: "Resume concepts, read the bundle-authored activity stream, handle validation and link issues, and return to current Git changes without hunting through separate panels.",
          },
          {
            title: "Read a crowded graph",
            body: "Zoom in for more titles or point to a caption to trace its connection. Click the caption to open the concept.",
          },
          {
            title: "Faceted search",
            body: "Queries like type:Table degree>5 combine text, concept type, and graph structure.",
          },
          {
            title: "Lineage across hops",
            body: "Trace upstream dependencies or downstream impact across several hops. Filter by portable or team-defined relationship and reliability state, see cycles and limits, and open a shortest path that explains every step.",
          },
          {
            title: "Meaning on portable links",
            body: "Optional team profiles can label a Markdown link as evidence, dependency, ownership, supersession, or a producer-defined relation. The reader shows known and unknown types without changing OKF validation.",
          },
          {
            title: "Know when knowledge needs caution",
            body: "Optional lifecycle, confidence, effective-time, review, contradiction, and replacement signals qualify the text on the page. Missing metadata never makes a concept invalid.",
          },
          {
            title: "Follow a claim to its source",
            body: "Optional evidence markers connect a sentence to a durable source record. The reader shows the recorded source, date and locator. Public HTTPS links open in the system browser.",
          },
        ],
      },
      {
        title: "Any conformant bundle",
        lede: "Studio opens bundles even when a page has missing metadata.",
        items: [
          {
            title: "Open the index first",
            body: "The window opens while Studio restores the last bundle. The footer tracks pages and links. Choose an entry from the opening index to go straight to that page when the reader is ready.",
          },
          {
            title: "Local folder or GitHub URL",
            body: "Open a folder on disk, or explicitly download and cache a GitHub URL on your machine. A private GitHub repository opens with the GitHub CLI sign-in or Git credentials already on the machine, or with a token pasted for that one fetch. Studio opens the downloaded copy from a local cache.",
          },
          {
            title: "One visible ignore boundary",
            body: "A root .okfignore keeps chosen paths out of parsing, file watching and exported copies. Studio reports what it excluded and makes clear that ignore rules are not encryption or access control.",
          },
          {
            title: "Bundle details stay together",
            body: "An Info action beside Share shows bundle conformance at a glance, then opens identity, format, metadata, connections, ignore rules, and local profiles in focused views. Connection work opens in its own workspace, while the footer stays quiet.",
          },
          {
            title: "Design-system aware",
            body: "ODSF bundles render their design tokens and live HTML/CSS examples right in the reader.",
          },
          {
            title: "Connections where you use them",
            body: "Resolve external bundles and exchange portable JSON-LD relationships in a dedicated workspace. Language switching and digest-checked resources stay with the active concept. The full report loads only when one of those surfaces needs it.",
          },
        ],
      },
    ],
    docs: [
      { label: "Concept reader", href: doc("features/concept-reader.md"), external: true },
      { label: "Graph view", href: doc("features/graph-view.md"), external: true },
      { label: "Search and filter", href: doc("features/search-and-filter.md"), external: true },
      { label: "Lineage", href: doc("features/lineage.md"), external: true },
      { label: "Evidence and provenance", href: doc("features/evidence-and-provenance.md"), external: true },
      { label: "Ignore rules", href: doc("features/ignore-rules.md"), external: true },
      { label: "Visualization views", href: doc("features/viz-views.md"), external: true },
      { label: "Bundle Connections", href: doc("features/interoperability-lab.md"), external: true },
    ],
    workflows: ["understand", "trace"],
  },
  {
    id: "review",
    title: "Check a bundle",
    href: routes.review,
    step: "Check",
    outcome:
      "See which pages cite a claim. Open the source details and jump from a broken link warning to the affected page.",
    summary:
      "Studio reports missing types, unresolved links and unfamiliar metadata while keeping the rest of the bundle readable.",
    groups: [
      {
        title: "Find the source of a problem",
        lede: "The status icon beside the bundle name opens the report.",
        items: [
          {
            title: "Validation",
            body: "Errors and warnings name the affected files. Select a finding to read the page in context.",
          },
          {
            title: "Compatibility",
            body: "Portability advice appears separately from format errors. Inspect the suggested link target or save a JSON report.",
          },
          {
            title: "Live reload",
            body: "Save a correction in a Markdown editor. The reader and graph refresh from the files on disk.",
          },
        ],
      },
      {
        title: "Follow the evidence",
        lede: "Optional metadata adds detail to the Markdown.",
        items: [
          {
            title: "Sources and dates",
            body: "Read the recorded source behind a claim. A review date, replacement or contradiction can explain why a page needs another look.",
          },
          {
            title: "Who confirmed a page",
            body: "The reader shows who wrote a page and who confirmed it. A confirmation that is older than the last change no longer counts, and Studio says so.",
          },
          {
            title: "Sharing",
            body: "Choose which concepts to include, inspect the omitted links and export a separate copy. The original bundle stays in place.",
          },
        ],
      },
      {
        title: "Work with an agent",
        lede: "Off until you turn it on in Settings.",
        items: [
          {
            title: "Findings and impact",
            body: "An agent such as Claude Code or Codex can ask Studio what validation reports and which pages depend on the one it is about to change. After an edit it asks again.",
          },
          {
            title: "The page in front of you",
            body: "The agent knows which page you have open, so a question like “what depends on this?” needs no path. It can also open a page or the graph around it in Studio.",
          },
          {
            title: "Your computer only",
            body: "Studio takes requests from programs on this computer that carry a token. No tool changes a file. What an agent reads can reach its AI provider, as with any file it opens.",
          },
        ],
      },
    ],
    docs: [
      { label: "Validation", href: doc("features/validation.md"), external: true },
      { label: "Compatibility", href: doc("features/compatibility-clinic.md"), external: true },
      { label: "Sharing", href: doc("features/recipient-projections.md"), external: true },
      { label: "Agent connection", href: doc("features/agent-connection.md"), external: true },
    ],
    workflows: ["trace", "ship"],
  },
  {
    id: "git",
    title: "Version with Git",
    href: routes.git,
    step: "Compare",
    outcome:
      "Read a diff beside the bundle, check the last commit and choose which files belong in the next one.",
    summary:
      "Open the Git panel to review local changes, stage files, commit and inspect repository history. Fetch, pull and push each have a separate action.",
    groups: [
      {
        title: "The repository beside the bundle",
        lede: "Enough Git to finish the work you just reviewed.",
        items: [
          {
            title: "Review and stage",
            body: "Review repository changes in the workspace and choose exactly what enters the index.",
          },
          {
            title: "Commit and history",
            body: "Commit staged or tracked files and inspect recent history without switching apps.",
          },
          {
            title: "Remotes stay explicit",
            body: "Fetch, fast-forward pull, or push happen only when you trigger them. Studio never runs a remote operation on its own.",
          },
          {
            title: "Scope you confirm",
            body: "A bundle inside a repository subfolder gets a one-time native repository confirmation before Studio touches the repo at all.",
          },
        ],
      },
    ],
    docs: [
      { label: "Integrated Git", href: doc("features/integrated-git.md"), external: true },
      { label: "Git workflow", href: doc("ux/git-workflow.md"), external: true },
    ],
    workflows: ["ship"],
  },
];

export const familyById = Object.fromEntries(families.map((f) => [f.id, f])) as Record<
  Family["id"],
  Family
>;

/** Visualization proof assets owned by the explore family. */
export interface VizView {
  src: string;
  title: string;
  body: string;
  alt: string;
}

const base = import.meta.env.BASE_URL;

export const vizzes: VizView[] = [
  {
    src: `${base}screenshot-viz-graph.webp`,
    title: "Graph",
    body: "The force-directed network: what cites what, hubs and clusters at a glance. Double-click a node to expand its neighborhood.",
    alt: "OKF Studio's force-directed graph of a documentation bundle, nodes colored by concept type",
  },
  {
    src: `${base}screenshot-viz-treemap.webp`,
    title: "Treemap",
    body: "Nested rectangles sized by how much is written: what's big, what's inside what. Click a group to drill in.",
    alt: "OKF Studio's treemap view: nested rectangles grouped by section, sized by content",
  },
  {
    src: `${base}screenshot-viz-sunburst.webp`,
    title: "Sunburst",
    body: "Every ring adds an authored level, and All keeps every concept in view. Click a sector to focus; the center takes you back up.",
    alt: "OKF Studio's sunburst view with authored bundle sections as concentric rings",
  },
  {
    src: `${base}screenshot-viz-pack.webp`,
    title: "Circle packing",
    body: "Groups within groups as nested circles, with a smooth zoom as you drill down and out.",
    alt: "OKF Studio's circle-packing view: concepts as nested circles grouped by section",
  },
];
