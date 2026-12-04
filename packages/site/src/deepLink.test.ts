// @vitest-environment node
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join, resolve } from "node:path";
import { encodeRedirect, decodeRedirect } from "./deepLink.js";

const here = dirname(fileURLToPath(import.meta.url));
const pkgRoot = resolve(here, "..");

describe("deep-link restore (R1.4)", () => {
  it("R1.4 round-trips a deep link with query and fragment on a root deploy", () => {
    const full = "/replay/run-123?x=1#step-14";
    const url = encodeRedirect("/", full);
    const redirect = new URLSearchParams(url.split("?").slice(1).join("?")).get(
      "redirect",
    );
    expect(decodeRedirect(redirect)).toBe(full);
  });

  it("R1.4 round-trips a deep link that includes the project subpath base", () => {
    const base = "/ghost-exam/";
    const full = "/ghost-exam/replay/run-abc?speed=4#step-2";
    const url = encodeRedirect(base, full);
    expect(url.startsWith("/ghost-exam/?redirect=")).toBe(true);
    const redirect = new URLSearchParams(url.slice(base.length)).get("redirect");
    // The restored path keeps the full base, query and fragment intact.
    expect(decodeRedirect(redirect)).toBe(full);
  });

  it("R1.4 preserves a literal encoded ampersand (%26) in the query on a root deploy", () => {
    // URLSearchParams.get decodes the `redirect` value once; decodeRedirect must
    // not decode again, or the literal "%26" would collapse into a real "&" and
    // split the original query. The encoded ampersand must survive the round-trip.
    const full = "/replay/run-9?q=a%26b&speed=4#step-3";
    const url = encodeRedirect("/", full);
    const redirect = new URLSearchParams(url.split("?").slice(1).join("?")).get(
      "redirect",
    );
    expect(decodeRedirect(redirect)).toBe(full);
    expect(decodeRedirect(redirect)).toContain("a%26b");
  });

  it("R1.4 preserves a literal encoded ampersand (%26) on the project subpath base", () => {
    const base = "/ghost-exam/";
    const full = "/ghost-exam/replay/run-9?q=a%26b&speed=4#step-3";
    const url = encodeRedirect(base, full);
    const redirect = new URLSearchParams(url.slice(base.length)).get("redirect");
    expect(decodeRedirect(redirect)).toBe(full);
    expect(decodeRedirect(redirect)).toContain("a%26b");
  });

  it("R1.4 rejects an off-origin or protocol-relative redirect", () => {
    expect(decodeRedirect(encodeURIComponent("//evil.example/x"))).toBeNull();
    expect(decodeRedirect(encodeURIComponent("https://evil.example/x"))).toBeNull();
    expect(decodeRedirect(null)).toBeNull();
    expect(decodeRedirect("")).toBeNull();
  });

  it("R1.4 404.html carries the bakeable base token and index.html restores it", () => {
    const notFound = readFileSync(join(pkgRoot, "public", "404.html"), "utf8");
    expect(notFound).toContain("__SITE_BASE__");
    expect(notFound).toContain("encodeURIComponent");
    expect(notFound).toContain("redirect=");
    const index = readFileSync(join(pkgRoot, "index.html"), "utf8");
    // index.html reads the already-decoded `redirect` param and restores it with
    // history.replaceState; it must NOT decode a second time (double decode would
    // corrupt a literal "%26" in the original query).
    expect(index).toContain("history.replaceState");
    expect(index).not.toContain("decodeURIComponent");
    // The build config bakes the configured base into the emitted 404.html.
    const vite = readFileSync(join(pkgRoot, "vite.config.ts"), "utf8");
    expect(vite).toContain("__SITE_BASE__");
  });
});
