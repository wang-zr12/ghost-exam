import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// `base` is the public path the site is served under. On GitHub Pages the site
// lives on a project subpath, so the build takes it from SITE_BASE (for example
// "/ghost-exam/"); for local dev and root deploys it defaults to "/". The same
// value is handed to the Router in main.tsx so deep links resolve under the
// subpath. The output is a static bundle: no server code, no account, no login
// and no live model call.
export const siteBase = process.env.SITE_BASE ?? "/";

export default defineConfig({
  base: siteBase,
  plugins: [react()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
