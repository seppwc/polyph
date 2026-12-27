import React, { useState } from "react";
import styles from "./landing-page.module.css";

const COPIED_MESSAGE_MS = 1600;

type CopyStatus = "idle" | "copied" | "failed";

const COPY_LABELS: Record<CopyStatus, string> = {
  idle: "Copy",
  copied: "Copied",
  failed: "Press Ctrl+C",
};

export function InstallCommand({ command }: { command: string }) {
  const [status, setStatus] = useState<CopyStatus>("idle");

  async function copy() {
    try {
      await navigator.clipboard.writeText(command);
      setStatus("copied");
    } catch {
      setStatus("failed");
    }
    setTimeout(() => setStatus("idle"), COPIED_MESSAGE_MS);
  }

  return (
    <div className={styles.install}>
      <code>{command}</code>
      <button type="button" onClick={copy} aria-live="polite">
        {COPY_LABELS[status]}
      </button>
    </div>
  );
}
