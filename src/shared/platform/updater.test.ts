import { afterEach, describe, expect, it, vi } from "vitest";
import { invoke } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { checkForUpdate, checkForUpdateQuietly, installUpdate, restartUpdate } from "@/shared/platform/updater.ts";

vi.mock("@/shared/ipc.ts", () => ({ isTauri: () => true }));
vi.mock("@tauri-apps/api/core", () => ({ invoke: vi.fn(), Channel: vi.fn() }));
vi.mock("@tauri-apps/plugin-process", () => ({ relaunch: vi.fn() }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

describe("desktop updates", () => {
  it("reports the signed package offer without downloading it", async () => {
    vi.stubEnv("DEV", false);
    const available = { kind: "available", version: "1.2.3", method: "deb" };
    vi.mocked(invoke).mockResolvedValue(available);
    const report = vi.fn();
    await checkForUpdate(report);
    expect(invoke).toHaveBeenCalledExactlyOnceWith("check_for_update");
    expect(report.mock.calls).toEqual([[{ kind: "checking" }], [available]]);
  });

  it("keeps development and offline launch checks quiet", async () => {
    vi.stubEnv("DEV", true);
    await expect(checkForUpdateQuietly()).resolves.toBeNull();
    expect(invoke).not.toHaveBeenCalled();
    vi.stubEnv("DEV", false);
    vi.mocked(invoke).mockRejectedValue(new Error("offline"));
    await expect(checkForUpdateQuietly()).resolves.toBeNull();
    expect(invoke).toHaveBeenCalledOnce();
  });

  it("reports progress for the selected version and waits for an explicit restart", async () => {
    const report = vi.fn();
    vi.mocked(invoke).mockImplementation((_command, args) => {
      const { progress } = args as { progress: { onmessage: (event: unknown) => void } };
      progress.onmessage({ kind: "downloading", percent: 42 });
      progress.onmessage({ kind: "installing" });
      return Promise.resolve();
    });
    const version = "1.2.3";
    await installUpdate(report, version);
    expect(invoke).toHaveBeenCalledExactlyOnceWith("install_update", { version, progress: expect.anything() });
    expect(report.mock.calls).toEqual([
      [{ kind: "downloading", percent: null, version }],
      [{ kind: "downloading", percent: 42, version }],
      [{ kind: "installing", version }],
      [{ kind: "ready", version }],
    ]);
    expect(relaunch).not.toHaveBeenCalled();
    await restartUpdate(report, version);
    expect(relaunch).toHaveBeenCalledOnce();
  });

  it("never signals a restart after a failed verification or declined install", async () => {
    const report = vi.fn();
    vi.mocked(invoke).mockRejectedValue(new Error("Installation cancelled."));
    await installUpdate(report, "1.2.3");
    expect(report).toHaveBeenLastCalledWith({ kind: "error", message: "Installation cancelled." });
    expect(relaunch).not.toHaveBeenCalled();
  });

  it("keeps a completed installation available after a restart error", async () => {
    const report = vi.fn();
    vi.mocked(relaunch).mockRejectedValue(new Error("Restart failed"));
    await restartUpdate(report, "1.2.3");
    expect(report).toHaveBeenLastCalledWith({ kind: "ready", version: "1.2.3", restartError: "Restart failed" });
    expect(invoke).not.toHaveBeenCalled();
  });
});
