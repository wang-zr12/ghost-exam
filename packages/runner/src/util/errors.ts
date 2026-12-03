// RunnerError: every user-facing failure in the runner is one of these, with a
// message that says what to do about it. The CLI is the single catch site; it
// prints `message` to stderr and prints the stack only when DEBUG=1 (R20.3).

export class RunnerError extends Error {
  // Marks this error so cli.ts can suppress the stack unless DEBUG=1.
  readonly isRunnerError = true;

  constructor(message: string) {
    super(message);
    this.name = "RunnerError";
  }
}

export function isRunnerError(value: unknown): value is RunnerError {
  return (
    value instanceof RunnerError ||
    (typeof value === "object" &&
      value !== null &&
      (value as { isRunnerError?: unknown }).isRunnerError === true)
  );
}
