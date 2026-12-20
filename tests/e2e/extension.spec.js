const { test, expect, chromium } = require("@playwright/test");
const http = require("node:http");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");

const root = path.resolve(__dirname, "../..");
const extensionPath = path.join(root, "extension");
const mockPage = path.join(extensionPath, "mock", "fantasy-page.html");
let server;
let baseUrl;
let context;
let profilePath;
let page;

test.beforeAll(async () => {
  const html = await fs.readFile(mockPage);
  server = http.createServer((request, response) => {
    response.writeHead(200, { "content-type": "text/html; charset=utf-8" });
    response.end(html);
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  baseUrl = `http://127.0.0.1:${server.address().port}/?uc-e2e=1`;
});

test.afterAll(async () => {
  if (server) await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test.beforeEach(async () => {
  profilePath = await fs.mkdtemp(path.join(os.tmpdir(), "umpires-call-e2e-"));
  context = await chromium.launchPersistentContext(profilePath, {
    headless: false,
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
    ],
  });
  page = await context.newPage();
  await page.goto(baseUrl);
  await page.waitForFunction(() => {
    const host = document.querySelector("#umpires-call-shadow-host");
    return Boolean(host?.shadowRoot?.querySelector(".dock"));
  });
});

test.afterEach(async () => {
  if (context) await context.close();
  if (profilePath) await fs.rm(profilePath, { recursive: true, force: true });
});

function dockLocator() {
  return page.locator("#umpires-call-shadow-host").locator(".dock");
}

test("Auto-Pick honors imported contest rules and keeps the page footer in sync", async () => {
  const dock = dockLocator();
  const matchSelect = dock.locator("#match-sel");
  const labels = await matchSelect.locator("option").allTextContents();
  const target = labels.find((label) => label.includes("05-27") && label.includes("RR") && label.includes("SRH"));
  expect(target).toBeTruthy();
  await matchSelect.selectOption({ label: target });
  await expect(page.locator(".match-teams")).toContainText("Rajasthan");

  const roster = await page.locator(".player-item").evaluateAll((rows) => rows.map((row) => ({
    name: row.querySelector(".player-name").textContent.trim(),
    team: row.dataset.team,
    role: row.dataset.role,
  })));
  const roleMinimums = { WK: 1, BAT: 3, AR: 1, BWL: 3 };
  const roleAvailability = roster.reduce((counts, player) => {
    counts[player.role] += 1;
    return counts;
  }, { WK: 0, BAT: 0, AR: 0, BWL: 0 });
  const expensivePlayer = roster.find((player) => roleAvailability[player.role] > roleMinimums[player.role]);
  expect(expensivePlayer).toBeTruthy();
  const metadata = {
    formatVersion: 1,
    rules: {
      creditCap: 88,
      maxPlayersPerTeam: 7,
      roles: {
        WK: { min: 1, max: 4 },
        BAT: { min: 3, max: 6 },
        AR: { min: 1, max: 4 },
        BWL: { min: 3, max: 6 },
      },
    },
    players: roster.map((player) => ({
      ...player,
      credits: player.name === expensivePlayer.name ? 12 : 8,
    })),
  };
  await page.locator("#metadata-upload").setInputFiles({
    name: "contest.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(metadata)),
  });
  await expect(page.locator("#metadata-status")).toContainText("Imported");

  await dock.locator('[data-tab="xi"]').click();
  await dock.locator("#auto-pick-btn").click();
  await expect(dock.locator(".auto-pick-status")).toContainText("Credits: 88.0 / 88");
  await expect(page.locator("#progress-label")).toHaveText("11 of 11 picked");
  await expect(page.locator("#review-btn")).toBeEnabled();
  await expect(page.locator("#credit-summary")).toContainText("88.0 / 88");

  const counts = await page.locator(".player-item.selected").evaluateAll((rows) => {
    const roles = { WK: 0, BAT: 0, AR: 0, BWL: 0 };
    const teams = new Map();
    rows.forEach((row) => {
      roles[row.dataset.role] += 1;
      teams.set(row.dataset.team, (teams.get(row.dataset.team) || 0) + 1);
    });
    return { selected: rows.length, roles, maxTeam: Math.max(...teams.values()) };
  });
  expect(counts.selected).toBe(11);
  expect(counts.roles.WK).toBeGreaterThanOrEqual(1);
  expect(counts.roles.BAT).toBeGreaterThanOrEqual(3);
  expect(counts.roles.AR).toBeGreaterThanOrEqual(1);
  expect(counts.roles.BWL).toBeGreaterThanOrEqual(3);
  expect(counts.maxTeam).toBeLessThanOrEqual(7);
  const selectedNames = await page.locator(".player-item.selected .player-name").allTextContents();
  expect(selectedNames).not.toContain(expensivePlayer.name);

  await page.locator(".player-item.selected .pick-btn").first().click();
  await expect(page.locator("#progress-label")).toHaveText("10 of 11 picked");
  await expect(page.locator("#review-btn")).toBeDisabled();
  await expect(page.locator("#selection-guidance")).toContainText("Valid final picks");
});

test("dragging the extension dock persists its position across reloads", async () => {
  const dock = dockLocator();
  const header = dock.locator(".hdr");
  const box = await header.boundingBox();
  await page.mouse.move(box.x + 45, box.y + 16);
  await page.mouse.down();
  await page.mouse.move(box.x + 165, box.y + 100, { steps: 8 });
  await page.mouse.up();

  await expect.poll(() => dock.evaluate((element) => element.style.left)).not.toBe("");
  const savedPosition = await dock.evaluate((element) => ({
    left: element.style.left,
    top: element.style.top,
  }));
  await page.reload();
  await page.waitForFunction(() => Boolean(document.querySelector("#umpires-call-shadow-host")?.shadowRoot?.querySelector(".dock")));
  const restoredPosition = await dockLocator().evaluate((element) => ({
    left: element.style.left,
    top: element.style.top,
  }));
  expect(restoredPosition).toEqual(savedPosition);
});

test("invalid contest metadata shows an error without enabling credit validation", async () => {
  const roster = await page.locator(".player-item").evaluateAll((rows) => rows.map((row) => ({
    name: row.querySelector(".player-name").textContent.trim(),
    team: row.dataset.team,
    role: row.dataset.role,
    credits: 9,
  })));
  roster[0].role = "UNKNOWN";
  const metadata = {
    formatVersion: 1,
    rules: {
      creditCap: 100,
      maxPlayersPerTeam: 7,
      roles: {
        WK: { min: 1, max: 4 },
        BAT: { min: 3, max: 6 },
        AR: { min: 1, max: 4 },
        BWL: { min: 3, max: 6 },
      },
    },
    players: roster,
  };
  await page.locator("#metadata-upload").setInputFiles({
    name: "invalid-contest.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(metadata)),
  });

  await expect(page.locator("#metadata-status")).toContainText("Import failed: Invalid role");
  await expect(page.locator("#credit-summary")).toContainText("Credit cap off");
});

test("the one-minute verdict routes close calls and records decision time", async () => {
  const dock = dockLocator();
  const matchSelect = dock.locator("#match-sel");
  const labels = await matchSelect.locator("option").allTextContents();
  const closeCall = labels.find((label) => label.includes("05-17") && label.includes("RR") && label.includes("DC"));
  const clearLock = labels.find((label) => label.includes("05-29") && label.includes("RR") && label.includes("GT"));
  expect(closeCall).toBeTruthy();
  expect(clearLock).toBeTruthy();

  await matchSelect.selectOption({ label: closeCall });
  await expect(dock.locator(".v-pill")).toHaveText("CLOSE CALL");
  await expect(dock.locator('[data-tab="why"]')).toHaveClass(/active/);
  await expect(dock.locator("#why-select")).toHaveValue("V Suryavanshi");

  await matchSelect.selectOption({ label: clearLock });
  await expect(dock.locator(".v-pill")).toHaveText("LOCK IT");
  await expect(dock.locator("#share-card-btn")).toHaveText(/Lock & Copy/);

  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: new URL(baseUrl).origin,
  });
  await dock.locator("#share-card-btn").click();
  const confirmation = dock.locator("#share-card-btn");
  await expect(confirmation).toHaveText(/Locked in \d+s/);
  const elapsedSeconds = Number((await confirmation.textContent()).match(/(\d+)s/)[1]);
  expect(elapsedSeconds).toBeLessThanOrEqual(60);
});
