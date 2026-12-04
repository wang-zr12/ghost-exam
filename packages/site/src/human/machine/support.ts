// Capability and phone detection (R4.6, R15.1). Pure: it reads a minimal
// environment shape (a user-agent string and whether WebAssembly is present),
// not the live globals, so it carries unit tests without a browser. The React
// layer passes `navigator.userAgent` and the real `WebAssembly` check.

/** The environment facts support detection needs. */
export interface SupportEnv {
  /** The user-agent string. */
  readonly userAgent: string;
  /** Whether WebAssembly is available (the emulator needs it). */
  readonly hasWasm: boolean;
}

/** The detected support classification for Your turn. */
export type Support = "ready" | "phone" | "unsupported";

// Phones (and small touch devices) can't comfortably sit a keyboard exam, so
// they see the mobile notice instead of starting a shift.
const PHONE_UA = /\b(iphone|ipod|android.*mobile|windows phone|blackberry|iemobile)\b/i;

/** Is this user agent a phone? */
export function isPhone(userAgent: string): boolean {
  return PHONE_UA.test(userAgent);
}

/**
 * Classify the environment: `unsupported` when WebAssembly is missing (the
 * emulator can't run), `phone` on a phone UA, else `ready`. WebAssembly is
 * checked first so an incapable browser never reaches the shift even on a
 * phone-shaped UA.
 */
export function detectSupport(env: SupportEnv): Support {
  if (!env.hasWasm) return "unsupported";
  if (isPhone(env.userAgent)) return "phone";
  return "ready";
}

/** Read the live environment in the browser (impure boundary wrapper). */
export function currentEnv(): SupportEnv {
  const userAgent =
    typeof navigator !== "undefined" && typeof navigator.userAgent === "string"
      ? navigator.userAgent
      : "";
  const hasWasm = typeof WebAssembly !== "undefined";
  return { userAgent, hasWasm };
}
