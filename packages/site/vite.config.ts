import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { join } from "node:path";

// `base` is the public path the site is served under. On GitHub Pages the site
// lives on a project subpath, so the build takes it from SITE_BASE (for example
// "/ghost-exam/"); for local dev and root deploys it defaults to "/". The same
// value is handed to the Router in main.tsx so deep links resolve under the
// subpath. The output is a static bundle: no server code, no account, no login
// and no live model call.
export const siteBase = process.env.SITE_BASE ?? "/";

// Bake the configured base into the static 404.html. Files in public/ are copied
// verbatim, so 404.html ships with a "__SITE_BASE__" token that this plugin
// replaces in the emitted output with the real base (always slash-wrapped). That
// lets 404.html forward a deep link to the SPA entry at the correct base for both
// a root deploy and a project subpath, without guessing the base from the path.
function bake404Base(base: string): Plugin {
  return {
    name: "ghost-exam-bake-404-base",
    apply: "build",
    writeBundle(options) {
      const dir = options.dir ?? "dist";
      const file = join(dir, "404.html");
      if (!existsSync(file)) return;
      const html = readFileSync(file, "utf8");
      writeFileSync(file, html.replaceAll("__SITE_BASE__", base));
      const entry = readFileSync(join(dir, "index.html"), "utf8");
      const replayIndex = JSON.parse(readFileSync(join(dir, "data/replays.json"), "utf8")) as { runs: { runId: string }[]; tasks: { id: string }[] };
      const routes = ["replay", "exam", "tasks", "results", "byo", "about",
        ...replayIndex.runs.map(run => `replay/${run.runId}`),
        ...replayIndex.tasks.map(task => `exam/${task.id}`)];
      for (const route of routes) {
        mkdirSync(join(dir, route), { recursive: true });
        writeFileSync(join(dir, route, "index.html"), entry);
      }
    },
  };
}

export default defineConfig({
  base: siteBase,
  plugins: [react(), bake404Base(siteBase)],
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
