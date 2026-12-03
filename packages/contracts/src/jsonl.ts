import { z } from "zod";
import { TraceEnd, TraceHeader, TraceStep } from "./trace.js";

// Trace JSONL encode/decode (R7.14). A Trace on disk is newline-delimited JSON:
// one header line, zero or more step lines in order, one end line. These pure
// helpers move between that text form and a validated in-memory Trace. The
// bytes are written only by the MCP server (see trace.ts); these helpers are
// the shared reader and writer every stream uses.

// The whole-trace value: a validated header, its steps in order, and the end
// line (R7.14). decodeTrace returns this shape; encodeTrace consumes it.
export const Trace = z.object({
  header: TraceHeader,
  steps: z.array(TraceStep),
  end: TraceEnd,
});
// eslint-disable-next-line no-redeclare -- value + inferred-type share one name (TS declaration merge).
export type Trace = z.infer<typeof Trace>;

// Parse one JSONL line against a schema, turning any failure into an actionable
// message that names the 1-based line number and the reason.
function parseLine<T>(
  schema: z.ZodType<T>,
  raw: string,
  lineNo: number,
  what: string,
): T {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    throw new Error(`Invalid trace: line ${lineNo} is not valid JSON`);
  }
  const result = schema.safeParse(json);
  if (!result.success) {
    const reason = result.error.issues
      .map((issue) => issue.message)
      .join("; ");
    throw new Error(`Invalid trace: line ${lineNo} is not a valid ${what} (${reason})`);
  }
  return result.data;
}

// encodeTrace (R7.14): emit the header line, each step line in order, then the
// end line, newline-delimited with a trailing newline so the file is a clean
// append target.
export function encodeTrace(trace: Trace): string {
  const lines = [
    JSON.stringify(trace.header),
    ...trace.steps.map((step) => JSON.stringify(step)),
    JSON.stringify(trace.end),
  ];
  return lines.join("\n") + "\n";
}

// decodeTrace (R7.14): split on newlines (ignoring blank trailing lines), parse
// the first line as a header, the last as an end, and the middle lines as steps.
// A line that is not valid JSON, a first line that is not a header, or a last
// line that is not an end is rejected with a message naming its 1-based line
// number.
export function decodeTrace(text: string): Trace {
  const rawLines = text.split("\n");
  // Drop trailing blank lines (the trailing newline encodeTrace writes, and any
  // incidental blank lines at the end). Blank lines in the middle are kept so
  // their line number is reported truthfully.
  while (rawLines.length > 0 && rawLines[rawLines.length - 1] === "") {
    rawLines.pop();
  }
  if (rawLines.length < 2) {
    throw new Error(
      "Invalid trace: expected at least a header line and an end line",
    );
  }

  const firstLine = rawLines[0] as string;
  const lastIndex = rawLines.length - 1;
  const lastLine = rawLines[lastIndex] as string;
  const header = parseLine(TraceHeader, firstLine, 1, "header");
  const end = parseLine(TraceEnd, lastLine, lastIndex + 1, "end");
  const steps = rawLines
    .slice(1, lastIndex)
    .map((raw, i) => parseLine(TraceStep, raw, i + 2, "step"));

  return { header, steps, end };
}
