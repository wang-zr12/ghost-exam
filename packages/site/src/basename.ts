// The Router basename is derived from the Vite build base (import.meta.env.BASE_URL,
// which Vite sets from `base`, itself read from SITE_BASE). Vite's base always has a
// trailing slash; React Router wants no trailing slash except for the root "/". This
// keeps the Router on the same subpath as the build, so /replay/:runId resolves on
// the Pages subpath.
export function routerBasename(base: string): string {
  if (base === "/" || base === "") return "/";
  return base.endsWith("/") ? base.slice(0, -1) : base;
}
