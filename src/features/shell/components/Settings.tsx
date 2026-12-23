import { BookOpenText, Bot, ChevronRight, Download, Palette, Settings2 } from "lucide-react";
import { useEffect, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { NumberField } from "@base-ui/react/number-field";
import { AgentSettings } from "@/features/agents/components/AgentSettings.tsx";
import { useAgentConnection } from "@/features/agents/useAgentConnection.ts";
import { hasUnseenUpdate, useApp } from "@/shared/store.tsx";
import { DEFAULT_SETTINGS, type VizLabelSize } from "@/shared/types.ts";
import type { Settings as SettingsModel, ThemeMode } from "@/shared/types.ts";
import { ZOOM_EVENT } from "@/shared/platform/native.ts";
import type { ZoomIntent } from "@/shared/platform/native.ts";
import { checkForUpdate, installUpdate, restartUpdate, RELEASES_URL } from "@/shared/platform/updater.ts";
import type { UpdateStatus } from "@/shared/platform/updater.ts";
import {
  SettingRow,
  SettingsEmptyState,
  SettingsGroup,
  SettingsSelect,
  SettingsToggle,
  SettingsWorkspace,
} from "./SettingsWorkspace.tsx";
import type {
  SettingsNavigationItem,
  SettingsSectionId,
} from "./SettingsWorkspace.tsx";
import "@/shared/styles/chrome.css";
import "@/shared/styles/baseui.css";
import "./Settings.css";

const THEMES: readonly ThemeMode[] = ["system", "light", "dark"];
const THEME_LABELS: Record<ThemeMode, string> = {
  system: "System",
  light: "Light",
  dark: "Dark",
};

const LABEL_SIZES: readonly VizLabelSize[] = ["smaller", "default", "larger"];
const LABEL_SIZE_LABELS: Record<VizLabelSize, string> = {
  smaller: "Smaller",
  default: "Default",
  larger: "Larger",
};

const READER_SCALE_MIN = 0.8;
const READER_SCALE_MAX = 1.6;
const READER_SCALE_STEP = 0.1;
const SCALE_OPTIONS: readonly number[] = [0.9, 1, 1.15, 1.3];
const SCALE_LABELS: Record<string, string> = {
  "0.9": "Small",
  "1": "Default",
  "1.15": "Large",
  "1.3": "Larger",
};

const SETTINGS_SECTIONS = [
  {
    id: "general",
    label: "General",
    description: "Control how Studio discovers bundles and applies local preferences.",
    icon: Settings2,
  },
  {
    id: "appearance",
    label: "Appearance",
    description: "Choose the interface theme and motion behavior.",
    icon: Palette,
  },
  {
    id: "reading",
    label: "Reading",
    description: "Tune the concept reader without scaling the rest of the app.",
    icon: BookOpenText,
  },
  {
    id: "agents",
    label: "Agents",
    description: "Let an agent on this computer ask Studio about the open bundle.",
    icon: Bot,
  },
  {
    id: "updates",
    label: "Updates",
    description: "See the release you are on and choose when a new one installs.",
    icon: Download,
  },
] as const satisfies readonly SettingsNavigationItem[];

interface SettingsSearchItem {
  id: string;
  section: SettingsSectionId;
  title: string;
  description: string;
  keywords: string;
}

const SETTINGS_SEARCH_ITEMS: readonly SettingsSearchItem[] = [
  {
    id: "scan-depth",
    section: "general",
    title: "Bundle scan depth",
    description: "Set how far bundle discovery descends into subfolders.",
    keywords: "autodetect discovery folder nesting max depth",
  },
  {
    id: "theme",
    section: "appearance",
    title: "Theme",
    description: "Follow the operating system or choose a light or dark interface.",
    keywords: "system light dark color appearance",
  },
  {
    id: "reduce-motion",
    section: "appearance",
    title: "Reduce motion",
    description: "Limit interface transitions and animated movement.",
    keywords: "accessibility animation transition motion",
  },
  {
    id: "viz-label-size",
    section: "appearance",
    title: "Chart label size",
    description: "Make treemap, sunburst, and circle-packing labels smaller to show more names, or larger to read them more easily.",
    keywords: "treemap sunburst circle packing visualization font text labels names",
  },
  {
    id: "reader-size",
    section: "reading",
    title: "Reader text size",
    description: "Scale concept prose without changing the graph or app chrome.",
    keywords: "font zoom text scale concept reader",
  },
  {
    id: "agent-connection",
    section: "agents",
    title: "Agent connection",
    description: "Let an agent such as Claude Code or Codex ask Studio about the open bundle.",
    keywords: "mcp server ai assistant claude codex opencode grok port token connect",
  },
  {
    id: "application-updates",
    section: "updates",
    title: "Application updates",
    description: "Check the latest release and install or download it explicitly.",
    keywords: "version release install restart download github",
  },
  {
    id: "update-notify",
    section: "updates",
    title: "New release badge",
    description: "Show a quiet dot on the settings icon when a new version exists.",
    keywords: "notify automatic launch check version dot indicator badge",
  },
];

function clampScale(value: number): number {
  return Math.min(READER_SCALE_MAX, Math.max(READER_SCALE_MIN, value));
}

function roundScale(value: number): number {
  return Math.round(value * 10) / 10;
}

function scaleLabel(value: number): string {
  return SCALE_LABELS[String(value)] ?? `${Math.round(value * 100)}%`;
}

function updateHint(status: UpdateStatus): string {
  switch (status.kind) {
    case "checking":
      return "Checking the latest release…";
    case "available":
      if (status.method === "manual") {
        return `Version ${status.version} is available. This installation needs a manual download.`;
      }
      return status.method === "deb"
        ? `Version ${status.version} is available. Ubuntu will ask for permission to install it.`
        : `Version ${status.version} is available. The installer may restart Studio.`;
    case "downloading":
      return `Downloading and verifying version ${status.version}…`;
    case "installing":
      return `Installing version ${status.version}…`;
    case "ready":
      return status.restartError
        ? `Restart failed. ${status.restartError} Close and reopen Studio to finish.`
        : `Version ${status.version} is installed. Restart now or keep reading until the next launch.`;
    case "restarting":
      return "Restarting Studio…";
    case "uptodate":
      return "Studio is up to date.";
    case "error":
      return status.message;
    case "idle":
      return "Check for a newer version of OKF Studio.";
  }
}

function sectionLabel(sectionId: SettingsSectionId): string {
  return SETTINGS_SECTIONS.find((section) => section.id === sectionId)?.label ?? sectionId;
}

function GeneralSettings({
  settings,
  onUpdate,
}: {
  settings: SettingsModel;
  onUpdate: (patch: Partial<SettingsModel>) => void;
}) {
  return (
    <SettingsGroup
      title="Bundle discovery"
      description="Discovery stays bounded to the folder you opened and skips generated directories."
    >
      <SettingRow
        id="setting-scan-depth"
        title="Bundle scan depth"
        description="How many folder levels autodetect examines below the folder you opened."
        control={(
          <NumberField.Root
            value={settings.scanMaxDepth}
            min={1}
            max={64}
            onValueChange={(value) => {
              if (value != null) onUpdate({ scanMaxDepth: Math.floor(value) });
            }}
          >
            <NumberField.Group className="ui-numberfield-group">
              <NumberField.Decrement className="ui-numberfield-btn" aria-label="Decrease scan depth">
                &minus;
              </NumberField.Decrement>
              <NumberField.Input className="ui-numberfield-input" aria-label="Bundle scan depth" />
              <NumberField.Increment className="ui-numberfield-btn" aria-label="Increase scan depth">
                +
              </NumberField.Increment>
            </NumberField.Group>
          </NumberField.Root>
        )}
      />
    </SettingsGroup>
  );
}

function AppearanceSettings({
  settings,
  onUpdate,
}: {
  settings: SettingsModel;
  onUpdate: (patch: Partial<SettingsModel>) => void;
}) {
  return (
    <SettingsGroup
      title="Interface"
      description="Appearance follows the operating system by default and remains local to Studio."
    >
      <SettingRow
        id="setting-theme"
        title="Theme"
        description="Follow the operating system or keep Studio light or dark."
        control={(
          <SettingsSelect
            label="Theme"
            value={settings.theme}
            options={THEMES}
            optionLabel={(theme) => THEME_LABELS[theme]}
            onChange={(theme) => onUpdate({ theme })}
          />
        )}
      />
      <SettingRow
        id="setting-reduce-motion"
        title="Reduce motion"
        description="Limit transitions and animated movement throughout the interface."
        control={(
          <SettingsToggle
            label="Reduce motion"
            checked={settings.reduceMotion}
            onCheckedChange={(reduceMotion) => onUpdate({ reduceMotion })}
          />
        )}
      />
      <SettingRow
        id="setting-viz-label-size"
        title="Chart label size"
        description="Smaller labels fit more names in the treemap, sunburst, and circle packing. Larger labels are easier to read and leave more shapes unlabeled."
        control={(
          <SettingsSelect
            label="Chart label size"
            value={settings.vizLabelSize}
            options={LABEL_SIZES}
            optionLabel={(size) => LABEL_SIZE_LABELS[size]}
            onChange={(vizLabelSize) => onUpdate({ vizLabelSize })}
          />
        )}
      />
    </SettingsGroup>
  );
}

function ReadingSettings({
  settings,
  onUpdate,
}: {
  settings: SettingsModel;
  onUpdate: (patch: Partial<SettingsModel>) => void;
}) {
  return (
    <SettingsGroup
      title="Concept reader"
      description="Reading preferences affect concept prose. The graph and application chrome keep their size."
    >
      <SettingRow
        id="setting-reader-size"
        title="Reader text size"
        description="Ctrl/Cmd +, -, and 0 adjust the same setting when focus is outside the graph."
        control={(
          <SettingsSelect
            label="Reader text size"
            value={settings.readerScale}
            options={SCALE_OPTIONS}
            optionLabel={scaleLabel}
            onChange={(readerScale) => onUpdate({ readerScale })}
          />
        )}
      />
    </SettingsGroup>
  );
}

function UpdateControl({ status }: { status: UpdateStatus }) {
  const { actions } = useApp();
  const report = (next: UpdateStatus) => actions.setUpdateStatus(next);
  const releases = (
    <button type="button" className="btn" onClick={() => actions.openExternal(RELEASES_URL)}>
      View releases
    </button>
  );
  switch (status.kind) {
    case "available":
      return status.method === "manual" ? releases : (
        <button type="button" className="btn primary" onClick={() => void installUpdate(report, status.version)}>
          Update to v{status.version}
        </button>
      );
    case "downloading":
      return (
        <div className="settings-download">
          <progress aria-label="Update download" max={100} value={status.percent ?? undefined} />
          {status.percent !== null && <span>{status.percent}%</span>}
        </div>
      );
    case "ready":
      return (
        <button type="button" className="btn primary" onClick={() => void restartUpdate(report, status.version)}>
          Restart Studio
        </button>
      );
    case "checking":
    case "installing":
    case "restarting":
      return null;
    case "error":
      return (
        <div className="settings-update-actions">
          {releases}
          <button type="button" className="btn" onClick={() => void checkForUpdate(report)}>Try again</button>
        </div>
      );
    default:
      return <button type="button" className="btn" onClick={() => void checkForUpdate(report)}>Check for updates</button>;
  }
}

function UpdateSettings() {
  const { state: { settings, updateStatus }, actions } = useApp();
  return (
    <SettingsGroup
      title="Application updates"
      description="Studio verifies the signature of each update before installation."
    >
      <div role="status">
        <SettingRow
          id="setting-application-updates"
          title={`OKF Studio v${import.meta.env.VITE_APP_VERSION as string}`}
          description={updateHint(updateStatus)}
          control={<UpdateControl status={updateStatus} />}
        />
      </div>
      <SettingRow
        id="setting-update-notify"
        title="New release badge"
        description="Look for a new release once shortly after launch and show a quiet dot on the settings icon. Nothing downloads or installs on its own."
        control={(
          <SettingsToggle
            label="New release badge"
            checked={settings.updateNotify}
            onCheckedChange={(updateNotify) => actions.updateSettings({ updateNotify })}
          />
        )}
      />
    </SettingsGroup>
  );
}

function SettingsSearchResults({
  results,
  onSelect,
}: {
  results: readonly SettingsSearchItem[];
  onSelect: (item: SettingsSearchItem) => void;
}) {
  if (results.length === 0) {
    return (
      <SettingsEmptyState
        title="No settings found"
        description="Try a broader term such as theme, reader, or update."
      />
    );
  }

  return (
    <ul className="settings-search-results">
      {results.map((item) => (
        <li key={item.id}>
          <button type="button" className="settings-search-result" onClick={() => onSelect(item)}>
            <span>
              <small>{sectionLabel(item.section)}</small>
              <strong>{item.title}</strong>
              <span>{item.description}</span>
            </span>
            <ChevronRight size={16} aria-hidden="true" />
          </button>
        </li>
      ))}
    </ul>
  );
}

export interface SettingsProps {
  initialSection?: SettingsSectionId;
  initialQuery?: string;
}

export function Settings({
  initialSection = "general",
  initialQuery = "",
}: SettingsProps = {}) {
  const { state, actions } = useApp();
  const settings = state.settings;
  const [activeSection, setActiveSection] = useState<SettingsSectionId>(initialSection);
  const [query, setQuery] = useState(initialQuery);
  const [focusTarget, setFocusTarget] = useState<string | null>(null);
  const agents = useAgentConnection(state.settingsOpen);
  // Updater state lives in the store (fed by the quiet launch check too), so
  // this dialog and the activity-bar badge always tell the same story.
  const update = state.updateStatus;

  // The badge trail continues on the Updates nav item, and viewing that
  // section is the acknowledgment: the release counts as seen, the dots go
  // away, and they stay away for this version.
  const showUpdateBadge = hasUnseenUpdate(state);
  const sections = showUpdateBadge
    ? SETTINGS_SECTIONS.map((section) =>
        section.id === "updates" ? { ...section, badge: true } : section)
    : SETTINGS_SECTIONS;
  useEffect(() => {
    if (!state.settingsOpen || activeSection !== "updates") return;
    if (update.kind === "available" && update.version !== state.updateSeenVersion) {
      actions.markUpdateSeen(update.version);
    }
  }, [state.settingsOpen, activeSection, update, state.updateSeenVersion, actions]);

  const normalizedQuery = query.trim().toLocaleLowerCase();
  const searchResults = normalizedQuery.length === 0
    ? []
    : SETTINGS_SEARCH_ITEMS.filter((item) => {
        const category = sectionLabel(item.section);
        return `${item.title} ${item.description} ${item.keywords} ${category}`
          .toLocaleLowerCase()
          .includes(normalizedQuery);
      });

  useEffect(() => {
    const onZoom = (event: Event): void => {
      const intent = (event as CustomEvent<ZoomIntent>).detail;
      if (intent === 0) {
        actions.updateSettings({ readerScale: 1 });
        return;
      }
      const next = clampScale(settings.readerScale + intent * READER_SCALE_STEP);
      actions.updateSettings({ readerScale: roundScale(next) });
    };
    window.addEventListener(ZOOM_EVENT, onZoom);
    return () => window.removeEventListener(ZOOM_EVENT, onZoom);
  }, [settings.readerScale, actions]);

  useEffect(() => {
    if (!focusTarget || query.length > 0) return;
    const frame = window.requestAnimationFrame(() => {
      const target = document.getElementById(`setting-${focusTarget}`)
        ?? document.getElementById("settings-content-title");
      target?.focus();
      setFocusTarget(null);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [activeSection, focusTarget, query]);

  function changeSection(section: SettingsSectionId) {
    setActiveSection(section);
    setQuery("");
    setFocusTarget(null);
  }

  function selectSearchResult(item: SettingsSearchItem) {
    setActiveSection(item.section);
    setFocusTarget(item.id);
    setQuery("");
  }

  function reset() {
    actions.updateSettings(DEFAULT_SETTINGS);
    // The port and the token stay, so the agents work again when the user turns the
    // connection on again.
    if (agents.connection?.enabled) void agents.setEnabled(false);
  }

  let content;
  if (normalizedQuery.length > 0) {
    content = <SettingsSearchResults results={searchResults} onSelect={selectSearchResult} />;
  } else {
    switch (activeSection) {
      case "general":
        content = <GeneralSettings settings={settings} onUpdate={(patch) => actions.updateSettings(patch)} />;
        break;
      case "appearance":
        content = <AppearanceSettings settings={settings} onUpdate={(patch) => actions.updateSettings(patch)} />;
        break;
      case "reading":
        content = <ReadingSettings settings={settings} onUpdate={(patch) => actions.updateSettings(patch)} />;
        break;
      case "agents":
        content = <AgentSettings agents={agents} />;
        break;
      case "updates":
        content = <UpdateSettings />;
        break;
    }
  }

  return (
    <Dialog.Root open={state.settingsOpen} onOpenChange={(open) => actions.setSettingsOpen(open)}>
      <Dialog.Portal>
        <Dialog.Backdrop className="ui-backdrop" />
        <Dialog.Popup className="ui-dialog settings-dialog">
          <SettingsWorkspace
            sections={sections}
            activeSection={activeSection}
            query={query}
            resultCount={searchResults.length}
            onQueryChange={setQuery}
            onSectionChange={changeSection}
            onReset={reset}
          >
            {content}
          </SettingsWorkspace>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
