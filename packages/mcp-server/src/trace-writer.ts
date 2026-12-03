// The sole, append-only trace writer (R6).
//
// One header, one step per accepted action, one end, then nothing. Every line
// is validated against the contract Trace schema and encoded with the contract
// JSONL encoder before it is written, so the file on disk is always a valid
// trace. No other module writes under `GHOST_EXAM_RUNS_DIR`, and the client
// never writes a trace line (R6.1). Token usage, cost and API keys are never
// written (R6.8). English throughout (R13.4).

import { mkdirSync, appendFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { TraceEnd, TraceHeader, TraceStep } from "@ghost-exam/contracts";

/** The one writer per session. Implementations are the file sink and a test sink. */
export interface TraceWriter {
  /** Write the single header line. Throws if a header was already written. */
  writeHeader(header: TraceHeader): void;
  /** Append one step line. Throws after the end line or close. */
  writeStep(step: TraceStep): void;
  /** Write the single end line. Throws if already ended. */
  writeEnd(end: TraceEnd): void;
  /** Close the writer. Idempotent. No line may be written afterward. */
  close(): void;
}

/** Validate one line against its contract schema, throwing an actionable error. */
function validate<T>(
  schema: { safeParse(v: unknown): { success: boolean; data?: T; error?: { issues: { message: string }[] } } },
  value: T,
  kind: string,
): T {
  const result = schema.safeParse(value);
  if (!result.success) {
    const reason = (result.error?.issues ?? []).map((i) => i.message).join("; ");
    throw new Error(`trace ${kind} line failed contract validation: ${reason}`);
  }
  return result.data as T;
}

/**
 * Enforce the header -> steps -> end -> closed order shared by every writer, and
 * expose the three write hooks each sink implements. The state machine lives
 * here so the file sink and the memory sink cannot diverge.
 */
abstract class BaseTraceWriter implements TraceWriter {
  #headerWritten = false;
  #ended = false;
  #closed = false;

  protected abstract emit(line: string): void;

  writeHeader(header: TraceHeader): void {
    this.#assertOpen();
    if (this.#headerWritten) {
      throw new Error("trace header already written; a trace has exactly one header");
    }
    const valid = validate(TraceHeader, header, "header");
    this.emit(JSON.stringify(valid));
    this.#headerWritten = true;
  }

  writeStep(step: TraceStep): void {
    this.#assertOpen();
    if (!this.#headerWritten) {
      throw new Error("trace step written before the header");
    }
    if (this.#ended) {
      throw new Error("trace step written after the end line");
    }
    const valid = validate(TraceStep, step, "step");
    this.emit(JSON.stringify(valid));
  }

  writeEnd(end: TraceEnd): void {
    this.#assertOpen();
    if (!this.#headerWritten) {
      throw new Error("trace end written before the header");
    }
    if (this.#ended) {
      throw new Error("trace end already written; a trace has exactly one end");
    }
    const valid = validate(TraceEnd, end, "end");
    this.emit(JSON.stringify(valid));
    this.#ended = true;
  }

  close(): void {
    this.#closed = true;
  }

  #assertOpen(): void {
    if (this.#closed) {
      throw new Error("trace writer is closed; nothing may be written after close");
    }
  }
}

/** The file-backed writer: appends newline-delimited JSON to one path. */
class FileTraceWriter extends BaseTraceWriter {
  readonly #path: string;

  constructor(path: string) {
    super();
    this.#path = path;
    mkdirSync(dirname(path), { recursive: true });
  }

  protected override emit(line: string): void {
    appendFileSync(this.#path, line + "\n");
  }
}

/** The in-memory writer used by unit tests. Exposes the accumulated lines. */
export interface MemoryTraceWriter extends TraceWriter {
  /** The lines written so far, without the trailing newline. */
  lines(): string[];
  /** The whole trace as newline-delimited text with a trailing newline. */
  text(): string;
}

class InMemoryTraceWriter extends BaseTraceWriter implements MemoryTraceWriter {
  readonly #lines: string[] = [];

  protected override emit(line: string): void {
    this.#lines.push(line);
  }

  lines(): string[] {
    return [...this.#lines];
  }

  text(): string {
    return this.#lines.length === 0 ? "" : this.#lines.join("\n") + "\n";
  }
}

/** Open a file-backed trace writer at `path`, creating parent directories. */
export function createFileTraceWriter(path: string): TraceWriter {
  return new FileTraceWriter(path);
}

/** Create an in-memory trace writer for tests. */
export function createMemoryTraceWriter(): MemoryTraceWriter {
  return new InMemoryTraceWriter();
}

/**
 * Reduce a candidate label to one safe path segment: lowercase, with runs of
 * non-alphanumeric characters collapsed to a single hyphen, trimmed of leading
 * and trailing hyphens. Keeps the trace path a single `<candidate>` directory
 * even when the label carries spaces or slashes (R6.1).
 */
export function candidateSegment(label: string): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug.length > 0 ? slug : "candidate";
}

/**
 * Build the trace path `runs/<candidate>/<taskId>/<runId>.jsonl` under the runs
 * directory (R6.1). `candidate` is sanitized into one path segment.
 */
export function traceFilePath(
  runsDir: string,
  candidate: string,
  taskId: string,
  runId: string,
): string {
  return join(runsDir, candidateSegment(candidate), taskId, `${runId}.jsonl`);
}
