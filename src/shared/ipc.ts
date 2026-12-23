// IPC layer: the only place the frontend talks to the backend. In a Tauri
// window it calls Rust commands and plugins; in a browser or test it falls back
// to an in-memory mock, so the UI runs and tests pass without the backend.

import type {
  AttestationReport,
  Bundle,
  BundleLoadEvent,
  BundleRoot,
  CompatibilityFinding,
  CompatibilityReport,
  IgnoreReport,
  ProfileReport,
  RecentBundle,
  RemoteSource,
  Settings,
} from "@/shared/types.ts";
import type {
  GitDiff,
  GitHistoryPage,
  GitRemoteOperation,
  GitRepositorySnapshot,
} from "@/features/git/types.ts";
import type {
  ProjectionExportInput,
  ProjectionExportResult,
  ProjectionInput,
  ProjectionPlan,
} from "@/features/bundle/projection.ts";
import type {
  InteropReport,
  SemanticImportPreview,
} from "@/features/bundle/interop.ts";
import type { AgentConnection, ShowRequest, StudioView } from "@/features/agents/types.ts";
import { DEFAULT_SETTINGS } from "@/shared/types.ts";
import { assessAccessHints } from "@/shared/access.ts";
import { mockAttestationFor } from "@/features/bundle/mockAttestation.ts";
import {
  MOCK_ASSETS,
  MOCK_BUNDLE,
  MOCK_FOLDER,
  MOCK_OPENING,
  MOCK_RECENTS,
  MOCK_ROOTS,
} from "@/mock/fixture.ts";

export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

const INITIAL_GIT_SNAPSHOT: GitRepositorySnapshot = {
  availability: "ready",
  message: null,
  repositoryName: "okf-studio",
  branch: "feat/integrated-git-support",
  upstream: "origin/feat/integrated-git-support",
  ahead: 2,
  behind: 0,
  headSha: "972bdb14a0b8468df0106f639691a24e0ba9ee31",
  changes: [
    {
      path: "docs/features/integrated-git.md",
      kind: "added",
      staged: true,
      unstaged: false,
    },
    {
      path: "src/features/git/components/GitPanel.tsx",
      kind: "modified",
      staged: false,
      unstaged: true,
    },
    {
      path: "notes/review.md",
      kind: "untracked",
      staged: false,
      unstaged: true,
    },
  ],
};

let MOCK_GIT_SNAPSHOT = INITIAL_GIT_SNAPSHOT;

const MOCK_GIT_HISTORY: GitHistoryPage = {
  hasMore: false,
  commits: [
    {
      sha: "972bdb14a0b8468df0106f639691a24e0ba9ee31",
      shortSha: "972bdb1",
      subject: "Add bounded Git repository operations",
      authorName: "Sascha Becker",
      authorEmail: "sascha@example.invalid",
      timestamp: 1_774_110_000,
    },
    {
      sha: "610fb6aa3cfa8f7d69064cecd9bd25fa8f0c9124",
      shortSha: "610fb6a",
      subject: "Plan integrated Git support",
      authorName: "Sascha Becker",
      authorEmail: "sascha@example.invalid",
      timestamp: 1_774_106_400,
    },
  ],
};

const MOCK_GIT_DIFF: GitDiff = {
  title: "src/features/git/components/GitPanel.tsx",
  truncated: false,
  text: [
    "diff --git a/src/features/git/components/GitPanel.tsx b/src/features/git/components/GitPanel.tsx",
    "--- a/src/features/git/components/GitPanel.tsx",
    "+++ b/src/features/git/components/GitPanel.tsx",
    "@@ -1,3 +1,4 @@",
    " import { GitBranch } from \"lucide-react\";",
    "+import { GitChanges } from \"./GitChanges.tsx\";",
    " ",
    " export function GitPanel() {",
  ].join("\n"),
};

/** Keep browser demos legible without charging their presentation latency to tests. */
function browserMockDelay(milliseconds: number): Promise<void> {
  const delay = import.meta.env.MODE === "test" ? 0 : milliseconds;
  return new Promise((resolve) => setTimeout(resolve, delay));
}

/**
 * Diagnostic sink: mirror a message to the host terminal (`pnpm tauri dev`).
 * Best-effort and fire-and-forget — the webview console is invisible there,
 * so crash forensics (uncaught errors, heap samples) also route through this.
 */
export function logToHost(message: string): void {
  console.warn(message);
  if (!isTauri()) return;
  void import("@tauri-apps/api/core")
    .then(({ invoke }) => invoke("frontend_log", { message }))
    .catch(() => {
      /* diagnostics must never throw */
    });
}

export type ExternalEntryAction = "open" | "inspect" | "validate";
export type ExternalEntrySource = "deepLink" | "cli";

export interface ExternalEntryPreview {
  requestId: string;
  source: ExternalEntrySource;
  action: ExternalEntryAction;
  bundleRoot: string;
  conceptId?: string;
  omittedFields: string[];
}

export async function pendingExternalEntries(): Promise<ExternalEntryPreview[]> {
  if (!isTauri()) return [];
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<ExternalEntryPreview[]>("pending_external_entries");
}

export async function acceptExternalEntry(
  requestId: string,
): Promise<ExternalEntryPreview | null> {
  if (!isTauri()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<ExternalEntryPreview | null>("accept_external_entry", { requestId });
}

export async function dismissExternalEntry(requestId: string): Promise<boolean> {
  if (!isTauri()) return true;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<boolean>("dismiss_external_entry", { requestId });
}

export async function onExternalEntryRequested(
  handler: (entry: ExternalEntryPreview) => void,
): Promise<() => void> {
  if (!isTauri()) return () => undefined;
  const { listen } = await import("@tauri-apps/api/event");
  return listen<ExternalEntryPreview>("external-entry-requested", (event) => {
    handler(event.payload);
  });
}

export async function pickFolder(): Promise<string | null> {
  if (!isTauri()) return MOCK_FOLDER;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("pick_bundle_folder");
}

/** Inputs for the static new-bundle generator. */
export interface CreateBundleInput {
  folderName: string;
  title: string;
  description: string;
  firstConceptTitle: string;
  firstConceptType: string;
  includeGuide: boolean;
}

/**
 * Create a conformant starter bundle: Rust shows the OS parent-folder picker,
 * writes the generated tree atomically, self-checks it with okf-core, and
 * grants the new folder. Resolves the created folder, or null on cancel.
 * In a browser the mock "creates" the sample bundle so the flow is drivable.
 */
export async function createBundle(input: CreateBundleInput): Promise<string | null> {
  if (!isTauri()) return MOCK_FOLDER;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("create_bundle", { input });
}

/** Remove one exact Rust-owned folder grant. Frontend state cannot add one. */
export async function revokeBundleGrant(folder: string): Promise<boolean> {
  if (!isTauri()) return true;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<boolean>("revoke_bundle_grant", { folder });
}

/**
 * Fetch a remote bundle source into a local cache directory and return that
 * directory's path — which the caller then treats exactly like a picked folder
 * (scan → open → watch → recents). Remote retrieval begins only after the user
 * chooses Open or Refresh; the Rust command applies https-only, size-cap, and
 * archive-extraction containment guards. Other Studio network operations have
 * their own explicit actions and boundaries. Off-Tauri this resolves to the mock
 * folder after a short delay, so the dialog's fetch progress is exercised in dev.
 *
 * `token` is an optional GitHub personal access token for a private repository.
 * It is a separate argument because `source` is persisted in recents and a
 * credential must not be.
 */
export async function fetchRemoteBundle(
  source: RemoteSource,
  token?: string,
): Promise<{ folder: string }> {
  if (!isTauri()) {
    await browserMockDelay(600);
    return { folder: MOCK_FOLDER };
  }
  const { invoke } = await import("@tauri-apps/api/core");
  const folder = await invoke<string>("fetch_remote_bundle", {
    source,
    token: token ?? null,
  });
  return { folder };
}

export async function scanBundles(
  folder: string,
  maxDepth = 8,
): Promise<BundleRoot[]> {
  if (!isTauri()) return MOCK_ROOTS;
  const { invoke } = await import("@tauri-apps/api/core");
  // Tauri maps `maxDepth` to the command's `max_depth` argument.
  return invoke<BundleRoot[]>("scan_bundles", { folder, maxDepth });
}

export async function readBundle(
  root: string,
  onProgress?: (event: BundleLoadEvent) => void,
): Promise<Bundle> {
  if (!isTauri()) {
    if (onProgress) MOCK_OPENING.forEach(onProgress);
    return MOCK_BUNDLE;
  }
  const { invoke, Channel } = await import("@tauri-apps/api/core");
  const progress = onProgress ? new Channel<BundleLoadEvent>(onProgress) : null;
  return invoke<Bundle>("read_bundle", { root, progress });
}

function mockCompatibilityReport(): CompatibilityReport {
  const findings: CompatibilityFinding[] = MOCK_BUNDLE.issues.map((issue) => ({
    ruleId: issue.code === "broken-link"
      ? "okf.conformance.link-target"
      : "okf.conformance.parser",
    category: issue.code === "broken-link" ? "link" : "parser",
    level: issue.level,
    basis: "okf-conformance",
    file: issue.path,
    conceptId: issue.conceptId,
    message: issue.message,
    repair: null,
  }));
  findings.push({
    ruleId: "okf.portability.relative-link",
    category: "link",
    level: "advice",
    basis: "portability",
    file: "product/overview.md",
    conceptId: "product/overview",
    message: "OKF reads /features/graph-view.md from the bundle root. GitHub and most Markdown viewers read it from the root of the repository, so a relative link works in more places.",
    repair: {
      kind: "replace-markdown-target",
      authored: "/features/graph-view.md",
      replacement: "../features/graph-view.md",
    },
  });
  const extension = MOCK_BUNDLE.concepts.find((concept) => Object.keys(concept.extra).length > 0);
  if (extension) {
    findings.push({
      ruleId: "okf.extensions.preserved",
      category: "extension",
      level: "information",
      basis: "preservation",
      file: `${extension.id}.md`,
      conceptId: extension.id,
      message: `Studio preserved producer-defined frontmatter: ${Object.keys(extension.extra).join(", ")}.`,
      repair: null,
    });
  }
  return { schemaVersion: 1, findings, truncated: false };
}

export async function readCompatibilityReport(bundleRoot: string): Promise<CompatibilityReport> {
  if (!isTauri()) {
    await browserMockDelay(40);
    return mockCompatibilityReport();
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<CompatibilityReport>("okf_compatibility_report", { bundleRoot });
}

export async function readIgnoreReport(bundleRoot: string): Promise<IgnoreReport> {
  if (!isTauri()) {
    await browserMockDelay(40);
    return {
      schemaVersion: 1,
      source: ".okfignore",
      ruleCount: 3,
      caseSensitive: true,
      excludedCount: 4,
      excludedPaths: [
        "drafts/private-notes.md",
        "generated/cache.md",
        "private/source-dump.json",
        "tmp/research.md",
      ],
      diagnostics: [],
      truncated: false,
    };
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<IgnoreReport>("okf_ignore_report", { bundleRoot });
}

function mockProfileReport(): ProfileReport {
  return {
    schemaVersion: 1,
    profiles: [{
      namespace: "com.example.knowledge",
      version: "1.2.0",
      descriptorPath: "profiles/com.example.knowledge.json",
      status: "active",
      message: "Resolved from a version-pinned descriptor inside this bundle.",
      extra: { mode: "advisory" },
      descriptor: {
        schemaVersion: 1,
        namespace: "com.example.knowledge",
        version: "1.2.0",
        title: "Team knowledge",
        description: "Shared conventions for maintained product knowledge.",
        fields: [{
          id: "owner",
          scope: "concept",
          key: "owner",
          label: "Owner",
          description: "The team responsible for this concept.",
          valueType: "string",
          expectation: "recommended",
          conceptTypes: [],
          examples: ["Docs"],
        }],
        relationships: [{
          id: "supports",
          label: "Supports",
          inverse: "supported-by",
          description: "This concept provides evidence or implementation support.",
        }],
        checks: [{
          kind: "field-present",
          id: "owner-present",
          scope: "concept",
          field: "owner",
          level: "recommendation",
          message: "Name the team responsible for this concept.",
          conceptTypes: ["Product"],
        }],
      },
    }],
    diagnostics: [{
      namespace: "com.example.knowledge",
      ruleId: "owner-present",
      level: "recommendation",
      scope: "concept",
      file: "product/overview.md",
      conceptId: "product/overview",
      field: "owner",
      message: "Name the team responsible for this concept.",
    }],
    edges: [{
      sourceId: "product/overview",
      targetId: "features/graph-view",
      namespace: "com.example.knowledge",
      type: "supports",
      label: "Supports",
      inverse: "supported-by",
      recognized: true,
      targetExists: true,
      portableLink: true,
    }, {
      sourceId: "product/overview",
      targetId: "reference/glossary",
      namespace: "com.example.knowledge",
      type: "producer-relation",
      label: "producer-relation",
      inverse: null,
      recognized: false,
      targetExists: true,
      portableLink: true,
    }],
    truncated: false,
  };
}

export async function readProfileReport(bundleRoot: string): Promise<ProfileReport> {
  if (!isTauri()) {
    await browserMockDelay(40);
    return mockProfileReport();
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<ProfileReport>("okf_profile_report", { bundleRoot });
}

function mockProjectionPlan(input: ProjectionInput): ProjectionPlan {
  const byId = new Map(MOCK_BUNDLE.concepts.map((concept) => [concept.id, concept]));
  const audiences = new Set(input.recipientAudiences.map((value) => value.toLocaleLowerCase()));
  const maximum = ["public", "internal", "confidential", "restricted"]
    .indexOf(input.maxSensitivity);
  const included = new Map<string, ProjectionPlan["included"][number]>();
  const omittedReasons = new Map<string, ProjectionPlan["omissions"][number]["reason"]>();
  const queue = input.selectedConceptIds.map((id) => ({ id, linkedFrom: null as string | null }));

  while (queue.length > 0) {
    const next = queue.shift();
    if (!next || included.has(next.id) || omittedReasons.has(next.id)) continue;
    const concept = byId.get(next.id);
    if (!concept) continue;
    const access = assessAccessHints(concept);
    const sensitivity = access.knownSensitivity
      ? ["public", "internal", "confidential", "restricted"].indexOf(access.knownSensitivity)
      : -1;
    const audienceMismatch = audiences.size > 0 && access.audiences.length > 0 &&
      !access.audiences.some((value) => audiences.has(value.toLocaleLowerCase()));
    if (audienceMismatch) {
      omittedReasons.set(concept.id, "audience-mismatch");
      continue;
    }
    if (
      access.sensitivity !== null &&
      access.knownSensitivity === null &&
      !input.includeUnknownSensitivity
    ) {
      omittedReasons.set(concept.id, "unknown-sensitivity");
      continue;
    }
    if (access.sensitivity === null && !input.includeUnknownSensitivity) {
      omittedReasons.set(concept.id, "unknown-sensitivity");
      continue;
    }
    if (sensitivity > maximum) {
      omittedReasons.set(concept.id, "sensitivity-exceeds-maximum");
      continue;
    }
    included.set(concept.id, {
      id: concept.id,
      title: concept.title,
      reason: next.linkedFrom === null ? "explicit" : "transitive-link",
      linkedFrom: next.linkedFrom,
      access,
    });
    for (const id of concept.links) queue.push({ id, linkedFrom: concept.id });
  }
  for (const concept of MOCK_BUNDLE.concepts) {
    if (!included.has(concept.id) && !omittedReasons.has(concept.id)) {
      omittedReasons.set(concept.id, "not-selected");
    }
  }
  const omissions: ProjectionPlan["omissions"] = MOCK_BUNDLE.concepts
    .filter((concept) => omittedReasons.has(concept.id))
    .map((concept) => ({
      kind: "concept",
      id: concept.id,
      title: concept.title,
      reason: omittedReasons.get(concept.id) ?? "not-selected",
    }));
  omissions.push({
    kind: "ignored-path",
    id: "drafts/private-notes.md",
    title: "drafts/private-notes.md",
    reason: "ignored-by-rule",
  });
  const includedIds = new Set(included.keys());
  const linkConsequences: ProjectionPlan["linkConsequences"] = [];
  for (const concept of MOCK_BUNDLE.concepts.filter((item) => includedIds.has(item.id))) {
    for (const target of concept.links.filter((id) => !includedIds.has(id))) {
      linkConsequences.push({
        sourceId: concept.id,
        target,
        outcome: "rewritten-omitted",
        occurrences: 1,
      });
    }
    for (const target of concept.brokenLinks) {
      linkConsequences.push({
        sourceId: concept.id,
        target,
        outcome: "existing-broken",
        occurrences: 1,
      });
    }
  }
  const redactions = input.sensitiveTerms.flatMap((value) =>
    MOCK_BUNDLE.concepts
      .filter((concept) => includedIds.has(concept.id))
      .map((concept) => ({
        file: `${concept.id}.md`,
        category: "user-sensitive-term",
        value,
        occurrences: concept.body.toLocaleLowerCase().split(value.toLocaleLowerCase()).length - 1,
      }))
      .filter((item) => item.occurrences > 0)
  );
  const safeRecipient = input.recipient.toLocaleLowerCase().replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "recipient";
  const signature = [
    input.recipient,
    ...input.selectedConceptIds,
    ...input.recipientAudiences,
    input.maxSensitivity,
    String(input.includeUnknownSensitivity),
    ...input.sensitiveTerms,
  ].join("|");
  let hash = 2_166_136_261;
  for (const character of signature) {
    hash ^= character.charCodeAt(0);
    hash = Math.imul(hash, 16_777_619);
  }
  return {
    schemaVersion: 1,
    revision: `okf-projection-mock-${(hash >>> 0).toString(16)}`,
    sourceBundleFingerprint: "mock-bundle-fingerprint",
    recipient: input.recipient,
    recipientAudiences: input.recipientAudiences,
    maxSensitivity: input.maxSensitivity,
    includeUnknownSensitivity: input.includeUnknownSensitivity,
    destinationFolderName: `${safeRecipient}-okf`,
    included: [...included.values()],
    omissions,
    linkConsequences,
    redactions,
    ignoredRuleCount: 3,
    ignoredPathsTruncated: false,
    warnings: included.size === 0 ? ["No selected concept passed the reviewed constraints."] : [],
  };
}

export async function planOkfProjection(
  bundleRoot: string,
  input: ProjectionInput,
): Promise<ProjectionPlan> {
  if (!isTauri()) {
    await browserMockDelay(80);
    return mockProjectionPlan(input);
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<ProjectionPlan>("okf_projection_plan", { bundleRoot, input });
}

export async function exportOkfProjection(
  bundleRoot: string,
  input: ProjectionExportInput,
): Promise<ProjectionExportResult | null> {
  if (!isTauri()) {
    await browserMockDelay(120);
    const plan = mockProjectionPlan(input.projection);
    if (plan.revision !== input.planRevision) {
      throw new Error("The source bundle or projection choices changed. Review a refreshed plan.");
    }
    return {
      schemaVersion: 1,
      status: "exported",
      destination: `/mock/exports/${plan.destinationFolderName}`,
      destinationFolderName: plan.destinationFolderName,
      auditReport: `/mock/exports/${plan.destinationFolderName}.erasure-audit.json`,
      audit: {
        schemaVersion: 1,
        passed: true,
        checkedFiles: plan.included.length + 3,
        checkedBytes: 18_640,
        checkedTerms: plan.omissions.length + input.projection.sensitiveTerms.length,
        findings: [],
        truncated: false,
        diagnostics: [],
      },
      validation: { errors: 0, warnings: 0, issues: [], truncated: false },
      sourceUnchanged: true,
      replacedExistingProjection: input.overwriteConfirmed,
    };
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<ProjectionExportResult | null>("export_okf_projection", { bundleRoot, input });
}

function mockInteropReport(): InteropReport {
  return {
    schemaVersion: 1,
    multilingual: {
      groups: [{
        identity: "product/overview",
        variants: [{
          conceptId: "product/overview",
          title: "Overview",
          language: "en",
          convention: "frontmatter",
          translationOf: null,
          targetExists: true,
        }, {
          conceptId: "product/overview.de",
          title: "Überblick",
          language: "de",
          convention: "translation-reference",
          translationOf: "product/overview",
          targetExists: true,
        }],
      }],
      conventions: [{
        convention: "frontmatter",
        observed: 1,
        strengths: ["Keeps filenames stable."],
        gaps: ["A language field alone does not identify sibling variants."],
      }, {
        convention: "filename-suffix",
        observed: 0,
        strengths: ["Variant identity is visible without parsing frontmatter."],
        gaps: ["Renaming the base path can split a set."],
      }, {
        convention: "translation-reference",
        observed: 1,
        strengths: ["Variants keep ordinary concept identities and an explicit base reference."],
        gaps: ["Safe move does not rewrite the producer-defined reference yet."],
      }],
      adoptionReady: false,
      message: "Variants remain an experiment until link, search, retrieval, move, and projection fixtures pass together.",
    },
    externalBundles: [{
      alias: "upstream",
      url: "https://github.com/open-knowledge-format/open-knowledge-format",
      expectedDigest: null,
      cachePath: null,
      status: "not-resolved",
      cachedDigest: null,
      identityPrefix: "external:upstream:",
      message: "Not fetched. Resolution begins only from the named user action.",
    }],
    semanticWeb: {
      exportableRelationships: 8,
      unsupportedRelationships: 2,
      message: "JSON-LD exchange covers typed relationships backed by portable Markdown links; every other construct is reported as loss.",
    },
    sidecars: [{
      conceptId: "product/overview",
      path: "assets/example.notebook",
      mediaType: "application/x-ipynb+json",
      authoredDigest: null,
      actualDigest: "sha256:mock-sidecar",
      size: 14_280,
      status: "ready",
      openPolicy: "download-only",
      message: "The file remains exportable but Studio will not execute or render it.",
    }],
    diagnostics: [],
    truncated: false,
  };
}

export async function readInteropReport(bundleRoot: string): Promise<InteropReport> {
  if (!isTauri()) {
    await browserMockDelay(60);
    return mockInteropReport();
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<InteropReport>("okf_interop_report", { bundleRoot });
}

export async function exportSemanticWeb(bundleRoot: string): Promise<string | null> {
  if (!isTauri()) {
    await browserMockDelay(80);
    return "okf-studio-sample-relationships.jsonld";
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("export_semantic_web", { bundleRoot });
}

export async function importSemanticWeb(): Promise<SemanticImportPreview | null> {
  if (!isTauri()) {
    await browserMockDelay(80);
    return {
      schemaVersion: 1,
      relationships: [{
        sourceId: "product/overview",
        targetId: "features/graph-view",
        namespace: "com.example.knowledge",
        type: "supports",
      }],
      losses: [{
        path: "@graph[4]",
        message: "An OWL restriction is outside the declared relationship subset.",
      }],
      truncated: false,
    };
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<SemanticImportPreview | null>("import_semantic_web");
}

export async function exportOkfSidecar(
  bundleRoot: string,
  conceptId: string,
  path: string,
): Promise<string | null> {
  if (!isTauri()) {
    await browserMockDelay(80);
    return path.split("/").pop() ?? "sidecar";
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("export_okf_sidecar", { bundleRoot, conceptId, path });
}

export async function pickGitRepositoryFolder(bundleRoot: string): Promise<string | null> {
  if (!isTauri()) return MOCK_FOLDER;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("pick_git_repository_folder", { bundleRoot });
}

export async function gitRepositorySnapshot(
  bundleRoot: string,
): Promise<GitRepositorySnapshot> {
  if (!isTauri()) {
    await browserMockDelay(40);
    return structuredClone(MOCK_GIT_SNAPSHOT);
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<GitRepositorySnapshot>("git_repository_snapshot", { bundleRoot });
}

export async function gitRepositoryHistory(
  bundleRoot: string,
  skip: number,
  limit: number,
): Promise<GitHistoryPage> {
  if (!isTauri()) {
    await browserMockDelay(40);
    return {
      commits: MOCK_GIT_HISTORY.commits.slice(skip, skip + limit),
      hasMore: skip + limit < MOCK_GIT_HISTORY.commits.length,
    };
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<GitHistoryPage>("git_repository_history", {
    bundleRoot,
    skip,
    limit,
  });
}

export async function gitRepositoryDiff(
  bundleRoot: string,
  options: { path?: string; staged?: boolean; commit?: string },
): Promise<GitDiff> {
  if (!isTauri()) {
    await browserMockDelay(40);
    return {
      ...MOCK_GIT_DIFF,
      title: options.path ?? (options.commit ? `Commit ${options.commit.slice(0, 7)}` : MOCK_GIT_DIFF.title),
    };
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<GitDiff>("git_repository_diff", {
    bundleRoot,
    path: options.path ?? null,
    staged: options.staged ?? false,
    commit: options.commit ?? null,
  });
}

function mockGitChanges(
  update: (change: GitRepositorySnapshot["changes"][number]) => GitRepositorySnapshot["changes"][number] | null,
): GitRepositorySnapshot {
  MOCK_GIT_SNAPSHOT = {
    ...MOCK_GIT_SNAPSHOT,
    changes: MOCK_GIT_SNAPSHOT.changes.flatMap((change) => {
      const next = update(change);
      return next ? [next] : [];
    }),
  };
  return structuredClone(MOCK_GIT_SNAPSHOT);
}

export async function gitStagePaths(
  bundleRoot: string,
  paths: string[],
): Promise<GitRepositorySnapshot> {
  if (!isTauri()) {
    return mockGitChanges((change) =>
      paths.includes(change.path) ? { ...change, staged: true, unstaged: false } : change
    );
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<GitRepositorySnapshot>("git_stage_paths", { bundleRoot, paths });
}

export async function gitUnstagePaths(
  bundleRoot: string,
  paths: string[],
): Promise<GitRepositorySnapshot> {
  if (!isTauri()) {
    return mockGitChanges((change) =>
      paths.includes(change.path) ? { ...change, staged: false, unstaged: true } : change
    );
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<GitRepositorySnapshot>("git_unstage_paths", { bundleRoot, paths });
}

export async function gitStageAll(bundleRoot: string): Promise<GitRepositorySnapshot> {
  if (!isTauri()) {
    return mockGitChanges((change) => ({ ...change, staged: true, unstaged: false }));
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<GitRepositorySnapshot>("git_stage_all", { bundleRoot });
}

export async function gitUnstageAll(bundleRoot: string): Promise<GitRepositorySnapshot> {
  if (!isTauri()) {
    return mockGitChanges((change) => ({ ...change, staged: false, unstaged: true }));
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<GitRepositorySnapshot>("git_unstage_all", { bundleRoot });
}

export async function gitCommit(
  bundleRoot: string,
  message: string,
  includeTracked: boolean,
): Promise<GitRepositorySnapshot> {
  if (!isTauri()) {
    await browserMockDelay(40);
    const headSha = "a17c0de64b8cc0bbf352b82baeea804dde48a449";
    const snapshot = mockGitChanges((change) => {
      const included = change.staged || (includeTracked && change.kind !== "untracked");
      return included ? null : change;
    });
    MOCK_GIT_SNAPSHOT = { ...snapshot, headSha, ahead: snapshot.ahead + 1 };
    MOCK_GIT_HISTORY.commits.unshift({
      sha: headSha,
      shortSha: headSha.slice(0, 7),
      subject: message.split("\n", 1)[0],
      authorName: "Studio User",
      authorEmail: "user@example.invalid",
      timestamp: Math.floor(Date.now() / 1000),
    });
    return structuredClone(MOCK_GIT_SNAPSHOT);
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<GitRepositorySnapshot>("git_commit", {
    bundleRoot,
    message,
    includeTracked,
  });
}

export async function gitUndoCommit(
  bundleRoot: string,
  expectedHead: string,
): Promise<GitRepositorySnapshot> {
  if (!isTauri()) {
    MOCK_GIT_SNAPSHOT = {
      ...MOCK_GIT_SNAPSHOT,
      headSha: "972bdb14a0b8468df0106f639691a24e0ba9ee31",
      ahead: Math.max(0, MOCK_GIT_SNAPSHOT.ahead - 1),
      changes: [
        ...MOCK_GIT_SNAPSHOT.changes,
        { path: "docs/log.md", kind: "modified", staged: true, unstaged: false },
      ],
    };
    return structuredClone(MOCK_GIT_SNAPSHOT);
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<GitRepositorySnapshot>("git_undo_commit", { bundleRoot, expectedHead });
}

export async function gitRemoteOperation(
  bundleRoot: string,
  operation: GitRemoteOperation,
): Promise<GitRepositorySnapshot> {
  if (!isTauri()) {
    await browserMockDelay(80);
    return structuredClone(MOCK_GIT_SNAPSHOT);
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<GitRepositorySnapshot>("git_remote_operation", { bundleRoot, operation });
}

export async function exportCompatibilityDiagnostic(
  suggestedName: string,
  payload: string,
): Promise<string | null> {
  if (isTauri()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<string | null>("export_compatibility_diagnostic", { suggestedName, payload });
  }
  await browserMockDelay(80);
  return suggestedName;
}

/**
 * Read one companion asset's text (an ODSF `*.example.html` preview or a
 * `styles/*.css` it links) for the design-system renderer. `rel` is a
 * bundle-relative path; the Rust core guards against escaping the bundle root
 * and only serves text assets. Resolves to `null` when the asset is absent or
 * not permitted, so the caller degrades gracefully. Off-Tauri it serves the
 * in-memory mock so previews render in the browser and tests.
 */
export async function readAsset(
  root: string,
  rel: string,
): Promise<string | null> {
  if (!isTauri()) {
    const key = rel.replace(/^\/+/, "");
    // The backend serves only `html`, `css` and `svg` here (see
    // crates/okf-core/src/asset.rs); the mock enforces the same allowlist so it
    // is never more permissive than the app it stands in for.
    const ext = key.split(".").pop()?.toLowerCase() ?? "";
    if (!["html", "css", "svg"].includes(ext)) return null;
    return MOCK_ASSETS[key] ?? null;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("read_asset", { root, rel });
}

/**
 * Read the computation an Attested Computation concept declares in a file.
 *
 * Takes a **concept id, not a path** — deliberately. The backend reads the path
 * out of that concept's own `computation` field, so the declaration is the
 * authorization and this cannot be pointed at anything else. A computation is
 * `.sql`, `.py`, whatever the runtime takes, so the extension allowlist that
 * guards `readAsset` could not have expressed what is permitted.
 *
 * `null` for every miss: no declared computation, an inline one, a missing or
 * oversized file. Returned for display; Studio never executes it.
 */
export async function readDeclaredComputation(
  bundleRoot: string,
  conceptId: string,
): Promise<string | null> {
  if (!isTauri()) {
    const concept = MOCK_BUNDLE.concepts.find((item) => item.id === conceptId);
    const declared = concept?.pathFields.find((entry) => entry.field === "computation");
    return declared ? MOCK_ASSETS[declared.path] ?? null : null;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("read_declared_computation", { bundleRoot, conceptId });
}

/** Attest against the mock bundle. The rules live in mockAttestation.ts; this
 *  only finds the concept and its stored text. */
async function mockAttestation(
  bundleRoot: string,
  conceptId: string,
  receipt: Record<string, string>,
): Promise<AttestationReport> {
  const concept = MOCK_BUNDLE.concepts.find((item) => item.id === conceptId);
  if (!concept) {
    return {
      conceptId,
      conceptTitle: conceptId,
      runtime: null,
      source: null,
      contractError: { reason: "notAComputation" },
      attestation: null,
      verdict: "contract-unreadable",
    };
  }
  const fileText = await readDeclaredComputation(bundleRoot, conceptId);
  return mockAttestationFor(concept, fileText, receipt);
}

/**
 * Attest one run of an Attested Computation against the bundle's contract.
 *
 * Takes a concept id and a receipt — never a computation. What the run is
 * checked *against* is read from the bundle by the backend, which is the only
 * arrangement where the check means anything: a caller supplying both sides
 * could always make them agree.
 *
 * Studio does not execute anything. Fidelity always comes back `unavailable`
 * because only the executor's runtime can re-read a result by job id, and
 * `unavailable` is never `passed`.
 */
export async function attestComputationRun(
  bundleRoot: string,
  conceptId: string,
  receipt: Record<string, string>,
): Promise<AttestationReport> {
  if (!isTauri()) return mockAttestation(bundleRoot, conceptId, receipt);
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<AttestationReport>("attest_computation_run", {
    bundleRoot,
    conceptId,
    receipt,
  });
}

/**
 * Read a *local* bundle image as a `data:` URL so the reader renders it inline
 * with no network fetch (the offline stance). Resolves to `null` when the image
 * is absent, not an image type, or escapes the bundle root. Off-Tauri it encodes
 * the in-memory mock asset so images render in the browser and tests.
 */
export async function readAssetDataUrl(
  root: string,
  rel: string,
): Promise<string | null> {
  if (!isTauri()) {
    const key = rel.replace(/^\/+/, "");
    const text = MOCK_ASSETS[key];
    if (!text) return null;
    const mime = key.toLowerCase().endsWith(".svg") ? "image/svg+xml" : "image/png";
    return `data:${mime};base64,${btoa(text)}`;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<string | null>("read_asset_data_url", { root, rel });
}

/** Open an external URL in the OS browser (never fetched in-app). */
export async function openExternal(url: string): Promise<void> {
  if (!isTauri()) {
    window.open(url, "_blank", "noopener");
    return;
  }
  const { openUrl } = await import("@tauri-apps/plugin-opener");
  await openUrl(url);
}

// --- Settings & recent bundles, persisted via the store plugin ---

const STORE_FILE = "okf-viewer.json";
const RECENTS_KEY = "recentBundles";
const RECENTS_CAP = 12;

async function store() {
  const { load } = await import("@tauri-apps/plugin-store");
  return load(STORE_FILE);
}

export async function loadSettings(): Promise<Settings> {
  if (!isTauri()) return DEFAULT_SETTINGS;
  const s = await (await store()).get<Partial<Settings>>("settings");
  const settings = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(settings) as (keyof Settings)[]) {
    if (s && Object.hasOwn(s, key)) Object.assign(settings, { [key]: s[key] });
  }
  return settings;
}

export async function saveSettings(settings: Settings): Promise<void> {
  if (!isTauri()) return;
  const st = await store();
  await st.set("settings", settings);
  await st.save();
}

// Off-Tauri, recents live in memory, seeded from the fixture so the switcher's
// recent rows (pins, hover actions) render in browser dev and tests too.
let mockRecents: RecentBundle[] | null = null;

export function resetBrowserMockForTests(): void {
  mockRecents = null;
  MOCK_GIT_SNAPSHOT = INITIAL_GIT_SNAPSHOT;
  mockAgentConnection = INITIAL_AGENT_CONNECTION;
}

async function readRecents(): Promise<RecentBundle[]> {
  if (!isTauri()) return (mockRecents ??= MOCK_RECENTS.map((r) => ({ ...r })));
  return (await (await store()).get<RecentBundle[]>(RECENTS_KEY)) ?? [];
}

async function writeRecents(next: RecentBundle[]): Promise<void> {
  if (!isTauri()) {
    mockRecents = next;
    return;
  }
  const st = await store();
  await st.set(RECENTS_KEY, next);
  await st.save();
}

export async function recentBundles(): Promise<RecentBundle[]> {
  return readRecents();
}

/** Keep every pinned entry; cap the unpinned tail of a newest-first list. */
function capRecents(list: RecentBundle[]): RecentBundle[] {
  let unpinned = 0;
  return list.filter((r) => (r.pinned ? true : ++unpinned <= RECENTS_CAP));
}

/** Record a freshly-opened bundle at the top of recents (dedup by root). */
export async function pushRecentBundle(
  entry: Omit<RecentBundle, "ts" | "pinned">,
): Promise<RecentBundle[]> {
  const prev = await readRecents();
  const pinned = prev.find((r) => r.root === entry.root)?.pinned ?? false;
  const next = capRecents([
    { ...entry, ts: Date.now(), pinned },
    ...prev.filter((r) => r.root !== entry.root),
  ]);
  await writeRecents(next);
  return next;
}

export async function pinBundle(root: string): Promise<RecentBundle[]> {
  const prev = await readRecents();
  const next = prev.map((r) =>
    r.root === root ? { ...r, pinned: !r.pinned } : r,
  );
  await writeRecents(next);
  return next;
}

export async function forgetBundle(root: string): Promise<RecentBundle[]> {
  const prev = await readRecents();
  const next = prev.filter((r) => r.root !== root);
  await writeRecents(next);
  return next;
}

// --- Agent connection: a local endpoint that the user can turn on ---

const INITIAL_AGENT_CONNECTION: AgentConnection = {
  enabled: false,
  port: 47_653,
  url: "http://127.0.0.1:47653/mcp",
  token: "3f6c1a9e5b7d4c0288e1f4a2b6d9c753",
  error: null,
};

let mockAgentConnection = INITIAL_AGENT_CONNECTION;

export async function readAgentConnection(): Promise<AgentConnection> {
  if (!isTauri()) return mockAgentConnection;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<AgentConnection>("agent_connection");
}

/** Turn the connection on or off, or move it to another port. */
export async function setAgentConnection(
  change: { enabled?: boolean; port?: number },
): Promise<AgentConnection> {
  if (!isTauri()) {
    const { enabled, port } = { ...mockAgentConnection, ...change };
    const url = `http://127.0.0.1:${port}/mcp`;
    mockAgentConnection = { ...mockAgentConnection, enabled, port, url };
    return mockAgentConnection;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<AgentConnection>("set_agent_connection", change);
}

/** Replace the token. Agents that have the old one lose access. */
export async function renewAgentToken(): Promise<AgentConnection> {
  if (!isTauri()) {
    const token = crypto.randomUUID().replaceAll("-", "");
    mockAgentConnection = { ...mockAgentConnection, token };
    return mockAgentConnection;
  }
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<AgentConnection>("renew_agent_token");
}

let viewReports: Promise<void> = Promise.resolve();

/**
 * Tell Rust what this window shows. Reports go out one after the other, because the
 * last one counts.
 */
export function reportView(view: StudioView): void {
  if (!isTauri()) return;
  viewReports = viewReports
    .then(async () => {
      const { invoke } = await import("@tauri-apps/api/core");
      await invoke("report_view", { view });
    })
    .catch(() => {
      /* the next change of the view reports again */
    });
}

/** Hear what an agent asks this window to show. */
export async function onAgentShow(
  handler: (request: ShowRequest) => void,
): Promise<() => void> {
  if (!isTauri()) return () => undefined;
  // The event is for one window. The global `listen` hears it in all of them.
  const { getCurrentWebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  return getCurrentWebviewWindow().listen<ShowRequest>("agent-show", (event) => {
    handler(event.payload);
  });
}

// --- Live reload: watch the open folder ---

export interface BundleChanged {
  root: string;
  conceptIds: string[];
}

export interface GitStateChanged {
  bundleRoot: string;
}

/** Watch the active authorized repository and emit coalesced invalidations. */
export async function startGitWatch(
  bundleRoot: string,
  onChanged: (event: GitStateChanged) => void,
): Promise<() => void> {
  if (!isTauri()) {
    return () => {
      /* browser fixtures have no repository process to watch */
    };
  }
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  const unlisten = await listen<GitStateChanged>("git-state-changed", (event) =>
    onChanged(event.payload),
  );
  try {
    await invoke("git_start_watch", { bundleRoot });
  } catch (error) {
    unlisten();
    throw error;
  }
  return () => {
    unlisten();
    void invoke("git_stop_watch").catch(() => {
      /* best-effort cleanup */
    });
  };
}

/** Begin watching a folder. Returns a disposer that stops the watch. */
export async function startWatch(
  folder: string,
  onChanged: (e: BundleChanged) => void,
): Promise<() => void> {
  if (!isTauri())
    return () => {
      /* nothing to watch off-Tauri */
    };
  const { invoke } = await import("@tauri-apps/api/core");
  const { listen } = await import("@tauri-apps/api/event");
  const unlisten = await listen<BundleChanged>("bundle-changed", (ev) =>
    onChanged(ev.payload),
  );
  await invoke("start_watch", { folder });
  return () => {
    unlisten();
    void invoke("stop_watch").catch(() => {
      /* best-effort cleanup */
    });
  };
}
