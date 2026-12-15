// workflows.ts: task-led entries into the product. Each workflow starts from
// a user's objective and references capability families by stable id.

import type { Family } from "./families";

export interface Workflow {
  id: string;
  title: string;
  question: string;
  steps: string[];
  families: Family["id"][];
}

export const workflows: Workflow[] = [
  {
    id: "understand",
    title: "Explore an unfamiliar bundle",
    question: "Where does this page fit?",
    steps: [
      "Open a folder or a GitHub URL and start with the authored index.",
      "Select a concept to see its immediate neighbors in the graph.",
      "Follow a link or open a second tab to keep the first page in view.",
      "Use the folder path above the title to return to the section index.",
    ],
    families: ["explore"],
  },
  {
    id: "trace",
    title: "Trace a claim",
    question: "Which other pages rely on this definition?",
    steps: [
      "Search for a phrase or filter by concept type.",
      "Open a footnote and inspect the source and date recorded with the claim.",
      "Follow incoming links or use Lineage to trace dependencies across several pages.",
    ],
    families: ["explore", "review"],
  },
  {
    id: "ship",
    title: "Review a revision",
    question: "Did an edit leave any broken references?",
    steps: [
      "Save the changed Markdown in an editor. Studio refreshes the open bundle.",
      "Open Bundle details and follow each validation issue to its page.",
      "Inspect the Git diff and stage the files that belong together.",
    ],
    families: ["review", "git"],
  },
];
