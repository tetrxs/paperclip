import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";

const harness = join(process.cwd(), "e2e/.harness");
const secrets = JSON.parse(readFileSync(join(process.cwd(), "tests/fixtures/secrets.json"), "utf8")) as string[];

async function open(page: Page, scenario: string, theme: "light" | "dark" = "light", view = "tab") {
  await page.route("http://live.test/**", async (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\//, "") || "index.html";
    const type = name.endsWith(".js") ? "text/javascript" : "text/html";
    await route.fulfill({ body: readFileSync(join(harness, name)), contentType: type });
  });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(`http://live.test/index.html?scenario=${scenario}&theme=${theme}&view=${view}`);
  return errors;
}

test("shows one header per run and the cards in order", async ({ page }) => {
  const errors = await open(page, "history");
  const runs = page.locator("details.run");
  await expect(runs).toHaveCount(2);
  await expect(page.getByRole("heading", { name: /Läufe dieser Aufgabe/ })).toContainText("(2)");

  const newest = runs.nth(0);
  await expect(newest.locator(":scope > summary")).toContainText("Paula");
  await expect(newest.locator(":scope > summary")).toContainText("Fehlgeschlagen");
  await expect(newest.locator(":scope > summary")).toContainText("Dauer 4 Min.");
  await expect(newest.locator(":scope > summary")).toContainText("1 Test fehlgeschlagen");

  const older = runs.nth(1);
  await expect(older).not.toHaveAttribute("open", "");
  await older.locator(":scope > summary").click();
  await expect(older.locator(":scope > summary")).toContainText("Emil");
  await expect(older.locator(":scope > summary")).toContainText("Abgeschlossen");
  const kinds = await older.locator(".run-body > *").evaluateAll((nodes) =>
    nodes.filter((node) => node.matches(".say, section.card")).map((node) => (node.matches(".say") ? "text" : node.getAttribute("aria-label")?.split(":")[0])),
  );
  expect(kinds).toEqual(["text", "Bearbeitet", "Neu angelegt", "Befehl", "Bearbeitet", "Neu angelegt", "text"]);
  expect(errors).toEqual([]);
});

test("a file card shows the path, the counts and the diff", async ({ page }) => {
  await open(page, "history");
  const older = page.locator("details.run").nth(1);
  await older.locator(":scope > summary").click();
  const card = older.getByRole("region", { name: "Bearbeitet: src/greeting.ts" });
  await expect(card.locator(".path")).toHaveText("src/greeting.ts");
  await expect(card.locator(".meta")).toContainText("+1 Zeile · +25 Zeichen");
  await expect(card.locator(".meta")).toContainText("−1 Zeile · −17 Zeichen");
  await expect(card.locator(".code .l.r .t")).toHaveText('  return "Hallo";');
  await expect(card.locator(".code .l.a .t")).toHaveText("  return `Hallo ${name}`;");
  await expect(card.locator(".code .l.a .tk").first()).toHaveText("return");
  const bashCard = older.getByRole("region", { name: "Bearbeitet: config/app.yaml" });
  await expect(bashCard).toContainText("Geändert per Befehl");
});

test("a command card shows exit status, tests and folded output", async ({ page }) => {
  await open(page, "history");
  const newest = page.locator("details.run").nth(0);
  const vitest = newest.getByRole("region", { name: "Befehl: pnpm vitest run" });
  await expect(vitest.locator(".badge")).toHaveText("Exit 0");
  await expect(vitest.locator(".tests")).toContainText("24 bestanden");
  await expect(vitest.locator(".tests")).toContainText("1 übersprungen");
  await expect(vitest.locator("details.out")).not.toHaveAttribute("open", "");
  await vitest.locator("details.out > summary").click();
  await expect(vitest.locator("details.out pre")).toContainText("Test Files  2 passed");

  const failing = newest.getByRole("region", { name: "Befehl: npx playwright test e2e/live.spec.ts" });
  await expect(failing).toHaveClass(/err/);
  await expect(failing.locator(".badge")).toHaveText("Exit 1");
  await expect(failing.locator(".tests .bad")).toHaveText("1 fehlgeschlagen");
  await expect(failing.locator("details.out")).toHaveAttribute("open", "");

  const grep = newest.getByRole("region", { name: "Befehl: grep -rn TODO src" });
  await expect(grep).toContainText("No matches found");
  await expect(grep).not.toHaveClass(/err/);
});

test("a running run shows the running command and live status", async ({ page }) => {
  await open(page, "running");
  const run = page.locator("details.run").nth(0);
  await expect(run.locator(":scope > summary")).toContainText(/Läuft seit \d+:\d\d Min\./);
  await expect(run.locator(":scope > summary")).toContainText("Tests: noch keine");
  const last = run.getByRole("region", { name: "Befehl: pnpm test" });
  await expect(last.locator(".badge")).toHaveText("Läuft");
  await expect(last).toContainText("Warte auf Ergebnis.");
  await expect(page.getByRole("status").filter({ hasText: "Aktualisiert vor" })).toBeVisible();
});

test("never shows a secret and hides sensitive files", async ({ page }) => {
  await open(page, "secrets");
  const run = page.locator("details.run").nth(0);
  await expect(run.locator("section.card").first()).toBeVisible();
  for (const output of await run.locator("details.out").all()) {
    if ((await output.getAttribute("open")) === null) await output.locator(":scope > summary").click();
  }
  const html = await page.content();
  for (const secret of secrets) expect(html, secret).not.toContain(secret);
  await expect(run.getByRole("region", { name: "Neu angelegt: .env" })).toContainText("Inhalt verborgen: sensible Datei.");
  await expect(run).toContainText("••••");
});

test("empty, error, forbidden and other adapters", async ({ page }) => {
  await open(page, "empty");
  await expect(page.locator(".state")).toContainText("Noch keine Läufe");
  await open(page, "error");
  await expect(page.getByRole("alert")).toContainText("Die Läufe konnten nicht geladen werden.");
  await expect(page.getByRole("button", { name: "Erneut laden" })).toBeVisible();
  await open(page, "forbidden");
  await expect(page.getByRole("alert")).toContainText("Du darfst die Läufe dieser Aufgabe nicht sehen.");
  await expect(page.getByRole("button", { name: "Erneut laden" })).toHaveCount(0);
  await open(page, "other");
  await expect(page.locator(".note")).toContainText("Protokollformat, das Live noch nicht anzeigt");
});

for (const theme of ["light", "dark"] as const) {
  test(`renders without horizontal page scroll in ${theme} mode`, async ({ page }, info) => {
    await open(page, "history", theme);
    await page.locator("details.run").nth(1).locator(":scope > summary").click();
    await expect(page.locator("section.card").first()).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const background = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    expect(background).toBe(theme === "dark" ? "oklch(0.205 0 0)" : "oklch(1 0 0)");
    await page.screenshot({ path: `e2e/screenshots/history-${theme}-${info.project.name}.png`, fullPage: true });
  });
}

test("running screenshot", async ({ page }, info) => {
  await open(page, "running");
  await expect(page.locator("details.run").first().locator("section.card").first()).toBeVisible();
  await page.screenshot({ path: `e2e/screenshots/running-light-${info.project.name}.png`, fullPage: true });
});

test("the panel is one closed line for finished runs and opens on click", async ({ page }) => {
  await open(page, "history", "light", "panel");
  const panel = page.locator("details.panel");
  await expect(panel).not.toHaveAttribute("open", "");
  await expect(panel.locator(":scope > summary")).toContainText("2 Läufe · zuletzt Paula: fehlgeschlagen");
  await expect(page.locator("details.run")).toHaveCount(0);
  await panel.locator(":scope > summary").click();
  await expect(page.locator("details.run")).toHaveCount(2);
  await page.reload();
  await expect(page.locator("details.panel")).toHaveAttribute("open", "");
});

test("the panel opens by itself while an agent works", async ({ page }, info) => {
  await open(page, "running", "light", "panel");
  const panel = page.locator("details.panel");
  await expect(panel).toHaveAttribute("open", "");
  await expect(panel.locator(":scope > summary")).toContainText(/Emil arbeitet seit \d+:\d\d Min\./);
  await expect(panel.getByRole("region", { name: "Befehl: pnpm test" })).toBeVisible();
  await page.screenshot({ path: `e2e/screenshots/panel-running-${info.project.name}.png`, fullPage: true });
});
