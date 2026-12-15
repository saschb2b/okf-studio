import { describe, expect, it, vi } from "vitest";
import * as ipc from "@/shared/ipc.ts";

it("restores recognized preferences and ignores retired settings", async () => {
  vi.stubGlobal("__TAURI_INTERNALS__", {});
  vi.doMock("@tauri-apps/plugin-store", () => ({
    load: () => ({ get: () => ({ theme: "dark", retiredPreference: true }) }),
  }));
  try {
    const settings = await ipc.loadSettings();
    expect(settings.theme).toBe("dark");
    expect(settings).not.toHaveProperty("retiredPreference");
  } finally {
    vi.doUnmock("@tauri-apps/plugin-store");
    vi.unstubAllGlobals();
  }
});

describe("browser IPC mock", () => {
  it("resets repository changes and recent bundles between reader sessions", async () => {
    const [recent] = await ipc.recentBundles();
    const snapshot = await ipc.gitRepositorySnapshot(recent.root);
    await ipc.forgetBundle(recent.root);
    await ipc.gitStageAll(recent.root);
    expect(await ipc.recentBundles()).not.toContainEqual(recent);
    expect(await ipc.gitRepositorySnapshot(recent.root)).not.toEqual(snapshot);

    ipc.resetBrowserMockForTests();

    expect(await ipc.recentBundles()).toContainEqual(recent);
    expect(await ipc.gitRepositorySnapshot(recent.root)).toEqual(snapshot);
  });
});
