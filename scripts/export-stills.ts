// Export one observed agreement at a time from the built site's still layout.
import { mkdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { preview } from "vite";
import type { SiteRunRef } from "../packages/site/src/data/types.js";

const site = fileURLToPath(new URL("../packages/site", import.meta.url));
const dist = path.join(site, "dist");
const output = path.resolve(process.argv[2] ?? "stills");
const manifest = JSON.parse(readFileSync(path.join(dist, "data/replays.json"), "utf8"));
const requested = process.argv[3];
const refs: SiteRunRef[] = requested ? manifest.runs.filter((r: SiteRunRef) => r.runId === requested) : manifest.runs;
if (requested && refs.length !== 1) throw new Error("Unknown or ambiguous recorded run: " + requested);
const index = readFileSync(path.join(dist, "index.html"), "utf8");
const base = index.match(/<script[^>]*\bsrc="([^"]*\/)assets\/[^"]+"/)?.[1];
if (!base?.startsWith("/")) throw new Error("Build the site with an absolute Pages base before exporting stills.");

const server = await preview({ root: site, base, configFile: false, logLevel: "error", preview: { host: "127.0.0.1", port: 0 } });
try {
  const origin = server.resolvedUrls?.local[0];
  if (!origin) throw new Error("Local preview server did not start.");
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    const page = await browser.newPage({ viewport: { width: 1600, height: 900 }, deviceScaleFactor: 1, reducedMotion: "reduce" });
    const agreements = new Set<string>();
    const ordered = [...refs].sort((a, b) => Number(b.runId === manifest.featured?.runId) - Number(a.runId === manifest.featured?.runId));
    mkdirSync(output, { recursive: true });
    for (const { candidate, taskId, runId } of ordered) {
      const file = path.join(dist, "data", candidate, taskId, runId + ".json");
      const { trace, receipt } = JSON.parse(readFileSync(file, "utf8"));
      const agreement = trace.end.verdict.agreement;
      if (agreements.has(agreement) || receipt?.disqualified || trace.end.outcome === "error") continue;
      await page.goto(new URL(base + "replay/" + encodeURIComponent(runId) + "?still=1", origin).href);
      const card = page.locator('.verdict[data-layout="still"]');
      await card.waitFor({ timeout: 10000 });
      await page.evaluate(() => document.fonts.ready);
      const text = await card.innerText();
      if (!text.includes(runId) || !text.includes(receipt?.model ?? trace.header.candidate.model)) throw new Error("Wrong run or model on the still for " + runId);
      // A long verbatim report can make the still taller than the export viewport.
      // Keep the same card layout and fit the complete card into one 1600×900 frame.
      await card.evaluate(element => {
        const box = element.getBoundingClientRect();
        if (box.top >= 0 && box.bottom <= innerHeight && box.left >= 0 && box.right <= innerWidth) return;
        const scale = Math.min(1, (innerHeight - 12) / box.height, (innerWidth - 12) / box.width);
        element.style.setProperty("transition", "none", "important");
        Object.assign(element.style, {
          position: "fixed", top: "50%", left: "50%", width: box.width + "px",
          margin: "0", boxSizing: "border-box", transformOrigin: "center",
          transform: "translate(-50%, -50%) scale(" + scale + ")",
        });
      });
      await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const clipped = await card.evaluate(element => {
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) {
          if (!walker.currentNode.textContent?.trim()) continue;
          const range = document.createRange();
          range.selectNodeContents(walker.currentNode);
          for (const box of range.getClientRects()) {
            if (box.width && box.height && (box.top < -1 || box.left < -1 || box.right > innerWidth + 1 || box.bottom > innerHeight + 1)) return true;
          }
        }
        return false;
      });
      if (clipped) throw new Error("Text falls outside the still for " + runId);
      const image = path.join(output, agreement + "-" + runId + ".png");
      await page.screenshot({ path: image });
      agreements.add(agreement);
      console.log(image);
    }
  } finally { await browser.close(); }
} finally { await server.close(); }
