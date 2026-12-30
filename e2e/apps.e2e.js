import { expect, test } from "@playwright/test";

/** Errors of the page, which must stay empty. */
function watch(page) {
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (message) => {
    // The examples have no icon, which some browsers ask for
    const icon = message.location().url.endsWith("/favicon.ico");
    if (message.type() === "error" && !icon) errors.push(message.text());
  });
  return errors;
}

for (const [name, port] of [
  ["Vue", 4301],
  ["React", 4302],
]) {
  test(`${name} example switches the language and remembers it`, async ({ page }) => {
    const errors = watch(page);
    await page.goto(`http://localhost:${port}`);
    const title = page.getByRole("heading");
    await expect(title).toHaveText("Shop");
    await page.getByRole("button", { name: "uk" }).click();
    await expect(title).toHaveText("Крамниця");
    await expect(page.locator("html")).toHaveAttribute("lang", "uk");
    await expect(page.getByRole("link")).toHaveText("умови використання");

    await page.reload();
    await expect(title).toHaveText("Крамниця");
    expect(errors).toEqual([]);
  });
}

test.describe("a browser from Hong Kong", () => {
  test.use({ locale: "zh-HK" });

  test("preloads and shows traditional Chinese", async ({ page }) => {
    const errors = watch(page);
    await page.goto("http://localhost:4303");
    await expect(page.locator("#text")).toHaveText("繁體中文");
    // Only the file that is shown was loaded ahead
    const preloaded = await page.locator('link[rel="modulepreload"]').getAttribute("href");
    expect(preloaded).toContain("zh-TW");
    expect(errors).toEqual([]);
  });
});

test("sets the direction of a right-to-left language", async ({ page }) => {
  await page.goto("http://localhost:4303");
  await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
  await page.getByRole("button").click();
  await expect(page.locator("#text")).toHaveText("العربية");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
});
