// The deep-link restore contract, shared as documentation and test surface for
// the two inline scripts in public/404.html and index.html. GitHub Pages serves
// 404.html for any unknown path; for a single-page app a deep link such as
// /ghost-exam/replay/:runId would otherwise 404 on reload.
//
// The scheme (mirrored by the inline scripts, which can't import this module
// because they run before the bundle):
//   - 404.html encodes the complete same-origin path (pathname + search + hash,
//     including the configured base) into a single `redirect` query param and
//     forwards to the SPA entry at the configured base.
//   - index.html decodes `redirect` and restores it with history.replaceState,
//     accepting it only when it is a same-origin absolute path, so it can never
//     send the browser off-origin.
//
// These pure functions let a test assert the round-trip for both a root deploy
// ("/") and a project subpath ("/ghost-exam/"), preserving pathname, query and
// fragment exactly.

// The URL 404.html redirects to: the SPA entry at `base` carrying the complete
// path as a single encoded param. `base` is the configured base, slash-wrapped.
export function encodeRedirect(base: string, fullPath: string): string {
  return `${base}?redirect=${encodeURIComponent(fullPath)}`;
}

// The same-origin path index.html restores from a `redirect` param value, or
// null when the value is absent or not a same-origin absolute path (so a
// protocol-relative "//evil" or an absolute URL is rejected).
export function decodeRedirect(redirect: string | null): string | null {
  if (!redirect) return null;
  let decoded: string;
  try {
    decoded = decodeURIComponent(redirect);
  } catch {
    return null;
  }
  if (decoded.charAt(0) !== "/" || decoded.charAt(1) === "/") return null;
  return decoded;
}
