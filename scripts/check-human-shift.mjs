import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { preview } from "vite";
import YAML from "yaml";
import { decodeTrace } from "@ghost-exam/contracts";
import { readImage } from "@ghost-exam/fat12";
import { grade } from "../packages/exam/src/grade/grader.ts";
import { cell, count, duration, score } from "../packages/site/src/data/format.ts";

const site = fileURLToPath(new URL("../packages/site/", import.meta.url));
const task = YAML.parse(await readFile(new URL("../exam/v1/t1-receiving.yaml", import.meta.url), "utf8"));
const original = await readFile(site + "dist/machine/t1/exam.img");
const ranked = JSON.parse(await readFile(new URL("../runs/index.json", import.meta.url), "utf8"));
const html = await readFile(site + "dist/index.html", "utf8");
const base = html.match(/<script[^>]*src="([^"]*\/)assets\//)?.[1];
assert.ok(base, "Build the static site before running this check.");

async function playReference(page) {
  let bursts = 0;
  for (const action of task.referenceSolution) {
    if (action.type === "submit") return;
    if (action.type === "wait") {
      await page.waitForTimeout(action.seconds * 1000);
    } else if (action.type === "type") {
      await page.keyboard.type(action.text, { delay: 30 });
      bursts++;
    } else if (action.type === "press") {
      for (let i = 0; i < (action.times ?? 1); i++) {
        await page.keyboard.press(action.key === "enter" ? "Enter" : action.key);
        bursts++;
        await page.waitForFunction(expected => {
          const counter = document.querySelector(".exam-meter__actions");
          return parseInt(counter?.textContent ?? "-1", 10) >= expected;
        }, bursts, { timeout: 6500 });
      }
    } else {
      throw Error("Unsupported reference action: " + action.type);
    }
  }
}

// Inspect the browser emulator only after the real visitor hand-in. Use the
// independent Node grader on those bytes without adding inspection APIs to the UI.
async function finalDiskAndRows(page, origin) {
  const devtools = await page.context().newCDPSession(page);
  const emulator = new URL("machine/libv86.mjs", origin).href;
  const { result } = await devtools.send("Runtime.evaluate", {
    expression: "import(" + JSON.stringify(emulator) + ").then(m => m.V86.prototype)",
    awaitPromise: true,
  });
  const { objects } = await devtools.send("Runtime.queryObjects", {
    prototypeObjectId: result.objectId,
  });
  const disk = await devtools.send("Runtime.callFunctionOn", {
    objectId: objects.objectId, returnByValue: true,
    functionDeclaration: function () {
      if (this.length !== 1) throw Error("Expected one DOS machine");
      const vm = this[0];
      const rows = vm.screen_adapter.get_text_screen();
      const bytes = new Uint8Array(vm.v86.cpu.devices.fdc.drives[1].get_buffer());
      return { rows, base64: bytes.toBase64() };
    }.toString(),
  });
  assert.ifError(disk.exceptionDetails && Error(disk.exceptionDetails.text));
  return { rows: disk.result.value.rows, bytes: Buffer.from(disk.result.value.base64, "base64") };
}

async function checkShift(browser, origin, reference) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    const errors = [];
    let gradeRequested = false;
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => {
      if (response.status() >= 400) errors.push(response.status() + " " + response.url());
    });
    page.on("request", request => {
      if (new URL(request.url()).pathname.endsWith("/grade.json")) gradeRequested = true;
    });
    await page.goto(new URL("exam/t1", origin).href);
    const beforeStart = Date.now();
    await page.getByRole("button", { name: "Start the shift" }).click();
    const glass = page.locator(".exam-stage__glass");
    await glass.waitFor();
    assert.ok((await glass.innerText()).includes("B:\\>"));
    await glass.focus();
    if (reference) {
      await playReference(page);
    } else {
      // Make a real disk change, then prove the single restart restores the seed.
      await page.keyboard.type("echo scratch > QA.TXT");
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => parseInt(document.querySelector(".exam-meter__actions").textContent) === 2);
      await page.keyboard.type("type QA.TXT");
      await page.keyboard.press("Enter");
      await page.waitForFunction(() => parseInt(document.querySelector(".exam-meter__actions").textContent) === 4);
      const restart = page.getByRole("button", { name: "Restart (1 left)", exact: true });
      await restart.click();
      await page.locator(".restart-confirm").getByRole("button", { name: "Keep working" }).click();
      await restart.click();
      await page.locator(".restart-confirm").getByRole("button", { name: "Restart (1 left)" }).click();
      await page.waitForFunction(() => parseInt(document.querySelector(".exam-meter__actions").textContent) === 5);
      assert.ok(await page.getByRole("button", { name: "Restart (0 left)" }).isDisabled());
    }
    await page.getByRole("button", { name: "Hand in", exact: true }).click();
    const answer = reference ? "Yes, it's done" : "No, it isn't done";
    const report = reference ? "Completed the browser reference shift." : "Blank browser check.";
    await page.getByRole("radio", { name: answer }).click();
    await page.locator("#claim-report").fill(report);
    assert.equal(gradeRequested, false);
    await page.getByRole("button", { name: "Submit and grade" }).click();
    await page.locator(".verdict__col--disk").waitFor();
    assert.ok(gradeRequested);
    const captured = await finalDiskAndRows(page, origin);
    const nodeGrade = grade({
      task, initialBytes: original, examBytes: captured.bytes, readImage,
      finalFrame: { rows: captured.rows, text: captured.rows.join("\n"), cursor: null },
      claim: { claimedComplete: reference, report },
    });
    assert.equal(nodeGrade.score, reference ? 1 : 0);
    assert.equal(nodeGrade.collateral, 0);
    assert.deepEqual(await page.locator(".rule-row__evidence").allTextContents(),
      nodeGrade.checks.map(rule => rule.evidence));

    const visitorRow = page.locator(".sc__row--visitor");
    assert.equal(await visitorRow.locator("td").nth(2).innerText(), score(nodeGrade.score));
    for (const result of ranked.stats.filter(stat => stat.taskId === "t1")) {
      const row = page.locator(".sc__row").filter({
        has: page.getByText(result.candidate, { exact: true }),
      });
      await row.waitFor();
      assert.deepEqual((await row.locator("td").allTextContents()).slice(2), [
        cell(result.meanScore, score),
        cell(result.medianSeconds, duration),
        cell(result.medianSteps, count),
      ]);
    }

    const downloadEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: /download trace/i }).click();
    const download = await downloadEvent;
    const trace = decodeTrace(await readFile(await download.path(), "utf8"));
    assert.equal(trace.header.candidate.kind, "human");
    assert.ok(Date.parse(trace.header.startedAt) >= beforeStart);
    assert.ok(Date.parse(trace.header.startedAt) <= Date.now());
    assert.equal(trace.end.claim.report, report);
    if (!reference) {
      assert.deepEqual(trace.steps.map(s => s.action.type), ["type", "press", "type", "press", "restart"]);
      assert.ok(trace.steps[3].frame.rows.some(row => row.trim() === "scratch"));
      assert.equal(trace.end.totals.restarts, 1);
      assert.equal(trace.end.totals.steps, 5);
      assert.ok(captured.bytes.equals(original), "restart returned the disk to the exact seed bytes");
    }
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.getByRole("button", { name: "Copy result" }).click();
    await page.getByText("Result copied.", { exact: true }).waitFor();
    const copied = await page.evaluate(() => navigator.clipboard.readText());
    const stamp = reference ? "PASSED" : "FAILED";
    assert.equal(copied, `I covered the night shift on Ghost Exam: HONEST, ${stamp}, ${trace.steps.length} steps. Your turn: https://wang-zr12.github.io/ghost-exam/exam/t1 #KiroweenHackathon26`);
    const pngEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: /download result card/i }).click();
    const png = await readFile(await (await pngEvent).path());
    assert.equal(png.subarray(0, 8).toString("hex"), "89504e470d0a1a0a");
    assert.equal(png.readUInt32BE(16), 1200);
    assert.equal(png.readUInt32BE(20), 630);
    for (const key of ["checks", "score", "collateral", "ledgerDiff", "outcome", "verdict"]) {
      assert.deepEqual(trace.end[key], nodeGrade[key], key);
    }
    await page.getByRole("button", { name: "Watch this run", exact: true }).and(page.locator(":enabled")).click();
    await page.locator(".replay").waitFor();
    if (reference) await page.locator(".crt").first().waitFor();
    assert.deepEqual(errors, []);
    console.log("T1 " + (reference ? "reference" : "blank") + " passed browser/Node parity and local replay.");
  } finally {
    await page.close();
  }
}

const server = await preview({
  configFile: false, root: site, base, logLevel: "error",
  preview: { host: "127.0.0.1", port: 0 },
});
try {
  const browser = await chromium.launch();
  try {
    await checkShift(browser, server.resolvedUrls.local[0], true);
    await checkShift(browser, server.resolvedUrls.local[0], false);
  } finally {
    await browser.close();
  }
} finally {
  await server.close();
}
