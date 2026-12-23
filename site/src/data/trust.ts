// trust.ts: the product's boundary claims, shared by the homepage trust
// section and referenced by detail pages. Each claim mirrors a shipped
// product boundary; none describes planned behavior.

import { routes } from "./routes";

export interface TrustClaim {
  title: string;
  body: string;
  href: string;
  linkLabel: string;
}

export const trustClaims: TrustClaim[] = [
  {
    title: "Read offline",
    body: "Search, graph layout and validation run locally. No account is required, and Studio sends no telemetry.",
    href: routes.explore,
    linkLabel: "Explore the reader",
  },
  {
    title: "Keep the originals",
    body: "Opening a folder leaves its Markdown unchanged. A shareable bundle is saved as a separate copy.",
    href: routes.review,
    linkLabel: "How sharing works",
  },
  {
    title: "Control network access",
    body: "Remote downloads and Git transfers start from an explicit action. The optional update check can be turned off in Settings.",
    href: routes.git,
    linkLabel: "Git operations",
  },
  {
    title: "Decide about agents",
    body: "An agent on your computer can ask Studio about the open bundle once you allow it in Settings. The connection is off by default and needs a token.",
    href: routes.review,
    linkLabel: "What an agent can ask",
  },
];
