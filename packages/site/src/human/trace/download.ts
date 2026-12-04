// Local download of the recorded Human_Trace (R13.2). The trace is serialized
// with the shared `encodeTrace` (the same JSONL writer the MCP server uses) and
// validated against the contracts `Trace` schema before it leaves the browser,
// so a corrupt trace is never handed out. Nothing is sent to a backend: the
// bytes stay in the visitor's browser and download as a file (R12.5).

import { Trace as TraceSchema, encodeTrace } from "@ghost-exam/contracts";
import type { Trace } from "@ghost-exam/contracts";

/** The JSONL body plus a sensible filename, both derived from the trace. */
export interface TraceDownload {
  readonly filename: string;
  readonly body: string;
  readonly mime: string;
}

/**
 * Build the downloadable JSONL for a trace. Validates first so a malformed
 * trace throws here, not in the download, and names the run and task in the
 * filename (`ghost-exam_<task>_<runId>.jsonl`).
 */
export function buildTraceDownload(trace: Trace): TraceDownload {
  const parsed = TraceSchema.safeParse(trace);
  if (!parsed.success) {
    throw new Error(
      `Refusing to download an invalid trace: ${parsed.error.issues
        .map((i) => i.message)
        .join("; ")}`,
    );
  }
  const { taskId, runId } = parsed.data.header;
  const safe = (s: string): string => s.replace(/[^A-Za-z0-9._-]/g, "_");
  return {
    filename: `ghost-exam_${safe(taskId)}_${safe(runId)}.jsonl`,
    body: encodeTrace(parsed.data),
    mime: "application/jsonl",
  };
}

/**
 * Trigger a browser download of the trace. Uses an object URL and a transient
 * anchor; the URL is revoked after the click. Guarded so it is a no-op outside
 * a DOM (e.g. in a unit test that only checks `buildTraceDownload`).
 */
export function downloadTrace(trace: Trace): void {
  const { filename, body, mime } = buildTraceDownload(trace);
  if (typeof document === "undefined" || typeof URL.createObjectURL !== "function") {
    return;
  }
  const blob = new Blob([body], { type: mime });
  const url = URL.createObjectURL(blob);
  try {
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
  } finally {
    URL.revokeObjectURL(url);
  }
}
