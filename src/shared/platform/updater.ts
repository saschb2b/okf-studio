import { isTauri } from "@/shared/ipc.ts";

export const RELEASES_URL = "https://github.com/saschb2b/okf-studio/releases/latest";

type Checked =
  | { kind: "available"; version: string; method: "deb" | "installer" | "manual" }
  | { kind: "ready"; version: string; restartError?: string }
  | { kind: "uptodate" };

type Progress =
  | { kind: "downloading"; percent: number | null }
  | { kind: "installing" };

export type UpdateStatus =
  | { kind: "idle" }
  | { kind: "checking" }
  | Checked
  | (Progress & { version: string })
  | { kind: "restarting" }
  | { kind: "error"; message: string };

type Report = (status: UpdateStatus) => void;

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function checkRelease(): Promise<Checked> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<Checked>("check_for_update");
}

export async function checkForUpdateQuietly(): Promise<Checked | null> {
  if (!isTauri() || import.meta.env.DEV) return null;
  try {
    return await checkRelease();
  } catch {
    return null;
  }
}

export async function checkForUpdate(report: Report): Promise<void> {
  if (!isTauri() || import.meta.env.DEV) {
    report({ kind: "error", message: "Updates are available in installed desktop releases." });
    return;
  }
  report({ kind: "checking" });
  try {
    report(await checkRelease());
  } catch (error) {
    report({ kind: "error", message: message(error) });
  }
}

export async function installUpdate(report: Report, version: string): Promise<void> {
  report({ kind: "downloading", version, percent: null });
  try {
    const { Channel, invoke } = await import("@tauri-apps/api/core");
    const progress = new Channel<Progress>();
    progress.onmessage = (event) => report({ ...event, version });
    await invoke("install_update", { version, progress });
    report({ kind: "ready", version });
  } catch (error) {
    report({ kind: "error", message: message(error) });
  }
}

export async function restartUpdate(report: Report, version: string): Promise<void> {
  report({ kind: "restarting" });
  try {
    const { relaunch } = await import("@tauri-apps/plugin-process");
    await relaunch();
  } catch (error) {
    report({ kind: "ready", version, restartError: message(error) });
  }
}
