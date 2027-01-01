// Browser test of the judge demo against the production build, driven over the
// Chrome DevTools Protocol so it needs no extra dependency.
// Run `npm run build` first. Set CHROME_PATH if Chrome is somewhere unusual.
import { spawn } from "node:child_process";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";

const chromePath = [
  process.env.CHROME_PATH,
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/usr/bin/google-chrome",
  "/usr/bin/chromium",
].find((candidate) => candidate && existsSync(candidate));
assert.ok(chromePath, "Chrome not found. Set CHROME_PATH.");

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const freePort = () =>
  new Promise((resolve) => {
    const server = createServer().listen(0, () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
const retry = async (what, attempt, ms = 30_000) => {
  const until = Date.now() + ms;
  for (;;) {
    const result = await attempt().catch(() => null);
    if (result) return result;
    assert.ok(Date.now() < until, `Timed out waiting for ${what}`);
    await sleep(100);
  }
};

const appPort = await freePort();
const debugPort = await freePort();
const profile = mkdtempSync(path.join(tmpdir(), "desk-e2e-"));
const app = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "-p", String(appPort)], { stdio: "ignore" });
const chrome = spawn(
  chromePath,
  ["--headless=new", `--remote-debugging-port=${debugPort}`, `--user-data-dir=${profile}`, "--no-first-run", "about:blank"],
  { stdio: "ignore" },
);
const errors = [];
const hosts = new Set();
let socket;

try {
  const origin = `http://localhost:${appPort}`;
  await retry("the app", async () => (await fetch(origin)).ok);
  const page = await retry("Chrome", async () =>
    (await (await fetch(`http://127.0.0.1:${debugPort}/json`)).json()).find((t) => t.type === "page"),
  );
  socket = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve) => (socket.onopen = resolve));

  let nextId = 0;
  const pending = new Map();
  socket.onmessage = (message) => {
    const data = JSON.parse(message.data);
    if (data.id) return pending.get(data.id)?.(data);
    if (data.method === "Runtime.exceptionThrown") errors.push(data.params.exceptionDetails.text);
    if (data.method === "Runtime.consoleAPICalled" && data.params.type === "error") errors.push("console.error");
    if (data.method === "Network.requestWillBeSent") hosts.add(new URL(data.params.request.url).host);
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      pending.set(++nextId, (data) => (data.error ? reject(new Error(`${method}: ${data.error.message}`)) : resolve(data.result)));
      socket.send(JSON.stringify({ id: nextId, method, params }));
    });
  const js = async (expression) => {
    const { result, exceptionDetails } = await send("Runtime.evaluate", { expression, returnByValue: true });
    assert.ok(!exceptionDetails, `${expression}: ${exceptionDetails?.exception?.description}`);
    return result.value;
  };
  await send("Runtime.enable");
  await send("Network.enable");
  await send("Page.enable");

  const helpers = `
    window.card = () => document.querySelector('section[aria-label="Resilience-improving coaching comparison"]');
    window.button = (label, scope = document) => [...scope.querySelectorAll("button")].find((b) => b.textContent.includes(label));
    window.decision = () => card()?.querySelector('[data-testid="coach-decision"]')?.innerText ?? "";
    window.counts = () => [...card().innerText.matchAll(/(\\d+) breaking \\/ (\\d+) valid sets/g)].map((m) => m[1] + "/" + m[2]);
    window.bard = (label) => button(label, card().querySelector('[aria-label="Readiness for Bard, support"]'));
    window.stress = () => document.querySelector("#stress-heading").closest("section").innerText;
    window.note = () => document.querySelector('[data-testid="readiness-note"]')?.textContent ?? "";
    true`;
  const until = (expression) => retry(expression, () => js(expression));
  const click = async (expression) => {
    await until(`(() => { const b = ${expression}; return !!b && !b.disabled; })()`);
    await js(`${expression}.click()`);
  };
  const open = async () => {
    await send("Page.navigate", { url: origin });
    await until(`document.readyState === "complete" && !!document.querySelector("button")`);
    await js(helpers);
    // Buttons exist in the server HTML before React attaches to them.
    await until(`(() => { const b = button("See how a Game 1 pick"); return !!b && Object.keys(b).some((k) => k.startsWith("__reactProps")); })()`);
    await click(`button("See how a Game 1 pick")`);
    await until(`!!card()`);
  };
  const step = (name) => console.log(`ok  ${name}`);

  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await open();
  await click(`button("Run counterfactual search", card())`);
  await until(`decision().includes("Change G1 Karma → Bard")`);
  step("search recommends Karma to Bard");

  const unrestricted = await js(`stress()`);
  await click(`bard("Can’t play")`);
  await until(`decision().includes("No tested change helps")`);
  assert.equal(await js(`note()`), "Readiness applied: excluding Bard support.");
  assert.notEqual(await js(`stress()`), unrestricted);
  step("ruling out Bard leaves no swap, and the stress panel agrees");

  await click(`bard("Can’t play")`);
  await until(`decision().includes("Change G1 Karma → Bard")`);
  await click(`bard("Needs practice")`);
  await until(`decision().includes("Conditional")`);
  await click(`button("Apply G1 Karma → Bard", card())`);
  await until(`counts().at(-1) === "0/17"`);
  assert.match(await js(`note()`), /Conditional on practice: Bard support/);
  step("the conditional repair applies and leaves no breaking response");

  await click(`button("Restore G1 Karma", card())`);
  await until(`!note().includes("Conditional")`);
  step("restoring drops the practice assumption");

  await open();
  await until(`note() === "Readiness applied: excluding Bard support."`);
  step("the answer survives a reload");
  await js(`localStorage.clear()`);

  for (const [width, height] of [[1440, 900], [1280, 800], [1024, 768], [768, 1024], [390, 844], [375, 812]]) {
    await send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: width < 768 });
    await open();
    assert.equal(await js(`document.documentElement.scrollWidth - document.documentElement.clientWidth`), 0, `horizontal overflow at ${width}`);
  }
  step("no horizontal overflow at six sizes");

  await send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await open();
  await click(`button("Run counterfactual search", card())`);
  await js(`window.print = () => {}; true`);
  await click(`button("Print coaching handoff", card())`);
  for (const [paperWidth, paperHeight] of [[8.27, 11.69], [8.5, 11]]) {
    const { data } = await send("Page.printToPDF", { paperWidth, paperHeight, marginTop: 0.5, marginBottom: 0.5, marginLeft: 0.5, marginRight: 0.5 });
    assert.equal(Buffer.from(data, "base64").toString("latin1").match(/\/Type\s*\/Page[^s]/g).length, 1);
  }
  step("handoff is one page on A4 and Letter");

  assert.deepEqual(errors, []);
  assert.deepEqual([...hosts], [`localhost:${appPort}`]);
  step("no console errors and no off-site requests");
} finally {
  await new Promise((resolve) => {
    chrome.once("exit", resolve);
    chrome.kill();
  });
  app.kill();
  socket?.close();
  // Chrome's helper processes can still be writing here. Leftovers in the temp
  // directory are harmless, and must not replace the test's own result.
  try {
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  } catch (error) {
    console.warn(`Could not remove ${profile}: ${error.code}`);
  }
}
