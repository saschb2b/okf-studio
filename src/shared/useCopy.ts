import { useState } from "react";

const COPIED_MS = 1_200;

/** Copies text to the clipboard. `copied` stays true for a moment afterwards. */
export function useCopy() {
  const [copied, setCopied] = useState(false);

  async function copy(text: string): Promise<void> {
    // Undefined outside a secure context, whatever the DOM types say.
    const clipboard = navigator.clipboard as Clipboard | undefined;
    if (!clipboard) return;
    try {
      await clipboard.writeText(text);
    } catch {
      return;
    }
    setCopied(true);
    window.setTimeout(() => setCopied(false), COPIED_MS);
  }

  return { copied, copy };
}
