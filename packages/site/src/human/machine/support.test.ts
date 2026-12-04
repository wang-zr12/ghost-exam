import { describe, expect, it } from "vitest";
import { detectSupport, isPhone } from "./support.js";

// R4.6 / R15.1: classify a capable desktop, an unsupported env, and a phone UA.

const DESKTOP =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";
const IPHONE =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1";
const ANDROID =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36";

describe("support detection (R4.6, R15.1)", () => {
  it("classifies a capable desktop as ready", () => {
    expect(detectSupport({ userAgent: DESKTOP, hasWasm: true })).toBe("ready");
  });

  it("classifies a missing-WebAssembly env as unsupported (R4.6)", () => {
    expect(detectSupport({ userAgent: DESKTOP, hasWasm: false })).toBe("unsupported");
    // Unsupported wins even on a phone UA.
    expect(detectSupport({ userAgent: IPHONE, hasWasm: false })).toBe("unsupported");
  });

  it("classifies phone UAs as phone (R15.1)", () => {
    expect(detectSupport({ userAgent: IPHONE, hasWasm: true })).toBe("phone");
    expect(detectSupport({ userAgent: ANDROID, hasWasm: true })).toBe("phone");
    expect(isPhone(DESKTOP)).toBe(false);
  });
});
