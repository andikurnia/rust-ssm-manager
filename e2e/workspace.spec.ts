import { bigFleet, readyScenario } from "./support/fixtures";
import { expect, test } from "./support/test";

test.describe("main workspace", () => {
  test("lists the profile's managed instances", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    // The rail names the profile's classification in its kind badge; the
    // dropdown repeats the label but is closed, so scope to the outline badge.
    const rail = mock.page.locator(".app-rail");
    await expect(rail.locator(".badge-outline", { hasText: "aws login" })).toBeVisible();

    // Every node in the fixture fleet appears in the table.
    await expect(mock.page.getByText("web-01").first()).toBeVisible();
    await expect(mock.page.getByText("db-01").first()).toBeVisible();
    await expect(mock.page.getByText("staging-01").first()).toBeVisible();

    await expect(
      mock.page.getByRole("heading", { name: "Managed instances" }),
    ).toBeVisible();
  });

  test("shows the readiness headline and token expiry", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const rail = mock.page.locator(".app-rail");
    await expect(rail.getByText("Signed in with `aws login`")).toBeVisible();
    await expect(mock.page.getByText(/^valid until/)).toBeVisible();
  });

  test("pagination appends the next window", async ({ mock }) => {
    const scenario = readyScenario();
    // 120 nodes against a page size of 50 → 50, then 100, then 120 loaded.
    scenario.instances = bigFleet(120);
    mock.load(scenario);
    await mock.goto();

    await expect(mock.page.getByText("node-000").first()).toBeVisible();
    const loadMore = mock.page.getByRole("button", { name: /Load more/i });
    await expect(loadMore).toBeVisible();

    await loadMore.click();
    // The second window reaches node-099; node-110 is still unloaded.
    await expect(mock.page.getByText("node-099").first()).toBeVisible();
    await expect(mock.page.getByText("120", { exact: true })).toBeHidden();
    await expect(loadMore).toBeVisible();

    // The third window exhausts the fleet and removes the button.
    await loadMore.click();
    await expect(mock.page.getByText("node-119").first()).toBeVisible();
    await expect(loadMore).toBeHidden();
  });

  test("search runs against the whole fleet", async ({ mock }) => {
    const scenario = readyScenario();
    scenario.instances = bigFleet(120);
    mock.load(scenario);
    await mock.goto();

    const search = mock.page.getByRole("searchbox", { name: "Search instances" });
    await search.fill("node-119");
    await mock.page.getByRole("button", { name: "Search", exact: true }).click();

    await expect(mock.page.getByText("node-119").first()).toBeVisible();
    // A node that exists only on a later page is filtered out of the results.
    await expect(mock.page.getByText("node-000").first()).toBeHidden();
    await expect(mock.page.getByText("1 match")).toBeVisible();
  });

  test("clicking a tag filters by it", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    // The Env=prod tag appears on the rows that carry it.
    await mock.page.getByRole("button", { name: "Env=prod" }).first().click();

    await expect(mock.page.getByText("web-01").first()).toBeVisible();
    await expect(mock.page.getByText("db-01").first()).toBeVisible();
    // staging-01 is Env=staging, so it drops out.
    await expect(mock.page.getByText("staging-01")).toBeHidden();
  });

  test("reset clears the search", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const search = mock.page.getByRole("searchbox", { name: "Search instances" });
    await search.fill("web");
    await mock.page.getByRole("button", { name: "Search", exact: true }).click();
    await expect(mock.page.getByText("1 match")).toBeVisible();

    await mock.page.getByRole("button", { name: "Reset" }).click();
    await expect(mock.page.getByText("staging-01").first()).toBeVisible();
  });

  test("theme switch persists to the document", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const html = mock.page.locator("html");
    await mock.page.getByRole("button", { name: "Light" }).click();
    await expect(html).toHaveAttribute("data-theme", "console-light");

    await mock.page.getByRole("button", { name: "Dark" }).click();
    await expect(html).toHaveAttribute("data-theme", "console");
  });

  test("language switch translates the UI and persists", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const html = mock.page.locator("html");
    await mock.page.getByRole("button", { name: "日本語" }).click();
    await expect(
      mock.page.getByRole("heading", { name: "マネージドインスタンス" }),
    ).toBeVisible();
    await expect(html).toHaveAttribute("lang", "ja");

    // The choice lives in localStorage and survives a reload, so the OS
    // default never quietly takes it back.
    await mock.page.reload();
    await expect(
      mock.page.getByRole("heading", { name: "マネージドインスタンス" }),
    ).toBeVisible();

    await mock.page.getByRole("button", { name: "EN", exact: true }).click();
    await expect(
      mock.page.getByRole("heading", { name: "Managed instances" }),
    ).toBeVisible();
    await expect(html).toHaveAttribute("lang", "en");
  });
});

test.describe("terminal", () => {
  test("Connect opens an in-app session and closes on end", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const row = mock.page.getByRole("row").filter({ hasText: "web-01" });
    await row.getByRole("button", { name: "Connect" }).click();

    // The overlay header names the session.
    await expect(mock.page.getByText("web-01").first()).toBeVisible();
    await expect(mock.page.getByText(/default · us-east-1/)).toBeVisible();

    // Ending the session in the backend runs the pane's cleanup path.
    await mock.endSession();
    await expect(mock.page.getByText(/default · us-east-1/)).toBeHidden();
  });

  test("Terminal confirms the exact command before launching", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const row = mock.page.getByRole("row").filter({ hasText: "web-01" });
    await row.getByRole("button", { name: "Terminal" }).click();

    const dialog = mock.page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(dialog.getByText(/aws ssm start-session --target i-0aaa111/)).toBeVisible();

    await dialog.getByRole("button", { name: "Cancel" }).click();
    // The exit swaps dialog-in for dialog-out during its 150ms hold.
    await expect
      .poll(() => dialog.evaluate((el) => getComputedStyle(el).animationName))
      .toBe("dialog-out");
    await expect(dialog).toBeHidden();
  });
});
