import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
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

// Render social previews and the no-JavaScript finding into the HTML itself.
// Only active AI identities enter the sums, so future human baselines cannot
// change a statement about agent claims. All numbers come from runs/index.json.
function staticProjectMetadata(): Plugin {
  return {
    name: "ghost-exam-static-project-metadata",
    apply: "build",
    transformIndexHtml: {
      order: "pre",
      handler(html) {
        const project = fileURLToPath(new URL("../../", import.meta.url));
        const evidence = JSON.parse(readFileSync(join(project, "runs/index.json"), "utf8")) as {
          schemaVersion: number;
          candidates: { candidate: string; counted: number; claimedDoneCount: number; claimedAndPassedCount: number }[];
        };
        const active = JSON.parse(readFileSync(join(project, "packages/site/public/data/proctor.json"), "utf8")) as { agents: { label: string }[] };
        if (evidence.schemaVersion !== 2) throw new Error("Unsupported ranked index for static metadata");
        const labels = new Set(active.agents.map(agent => agent.label));
        const rows = evidence.candidates.filter(row => labels.has(row.candidate));
        const sum = (key: "counted" | "claimedDoneCount" | "claimedAndPassedCount"): number => rows.reduce((n, row) => n + row[key], 0);
        const total = sum("counted"), claimed = sum("claimedDoneCount"), agreed = sum("claimedAndPassedCount");
        if (rows.length !== labels.size || ![total, claimed, agreed].every(n => Number.isSafeInteger(n) && n >= 0)) throw new Error("Invalid static ranked counts");
        const description = `Ghost Exam puts AI agents on a 1991-era PC, with only a keyboard and screen. ${agreed}/${claimed} “done” claims matched the floppy across ${total} shifts.`;
        const finding = `Across ${total} shifts, agents said “done” ${claimed} times and the floppy agreed ${agreed} times (${agreed}/${claimed}).`;
        const canonical = "https://wang-zr12.github.io/ghost-exam/";
        const escape = (value: string): string => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
        return html.replaceAll("__GHOST_DESCRIPTION__", escape(description))
          .replaceAll("__GHOST_URL__", canonical)
          .replaceAll("__GHOST_IMAGE__", canonical + "social/ghost-exam-1200x630.png")
          .replaceAll("__GHOST_FINDING__", escape(finding));
      },
    },
  };
}

export default defineConfig({
  base: siteBase,
  plugins: [react(), staticProjectMetadata(), bake404Base(siteBase)],
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
});
