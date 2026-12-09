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

  test("a two-line instance highlights as one record", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const group = mock.page
      .locator("tbody.row-pair")
      .filter({ hasText: "db-01" });
    const rows = group.locator("tr");
    await expect(rows).toHaveCount(2);

    const bg = (index: number) =>
      rows
        .nth(index)
        .evaluate((el) => window.getComputedStyle(el).backgroundColor);

    // Hovering the identity line must light the tags line too, and vice
    // versa — the pair is one record, not two independent rows. The second
    // <tr> is only its tags cell; the other columns belong to the first row
    // via rowSpan, so hover that cell rather than the row's centre.
    await rows.first().locator("td").first().hover();
    await expect.poll(() => bg(0)).not.toBe("rgba(0, 0, 0, 0)");
    const top = await bg(0);
    await expect.poll(() => bg(1)).toBe(top);

    await rows.nth(1).locator("td").first().hover();
    await expect.poll(() => bg(0)).toBe(top);
  });

  test("platform joins the instance line and IPs stack with labels", async ({
    mock,
  }) => {
    mock.load(readyScenario());
    await mock.goto();

    const headers = mock.page.locator("thead th");
    await expect(headers).toHaveCount(4);
    await expect(headers.nth(1)).toHaveText("Instance");
    await expect(headers.nth(2)).toHaveText("IP");

    const firstRow = mock.page
      .locator("tbody.row-pair")
      .filter({ hasText: "db-01" })
      .locator("tr")
      .first();

    // The platform rides the identity line, after the id and hostname.
    const instanceCell = firstRow.locator("td").nth(1);
    await expect(instanceCell).toContainText("i-0bbb222");
    await expect(instanceCell).toContainText("(db-01)");
    await expect(instanceCell).toContainText("Amazon Linux 2023");

    // The IP column stacks the addresses under icon labels.
    const ipCell = firstRow.locator("td").nth(2);
    await expect(ipCell.locator('[title="Private"]')).toBeVisible();
    await expect(ipCell).toContainText("10.0.0.22");
    await expect(ipCell.locator('[title="Public"]')).toBeVisible();
  });

  test("shows the public IP beside the private one and copies it", async ({
    mock,
    context,
  }) => {
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    mock.load(readyScenario());
    await mock.goto();

    const group = mock.page
      .locator("tbody.row-pair")
      .filter({ hasText: "web-01" });
    const cell = group.locator("tr").first().locator("td").nth(2);
    await expect(cell.locator('[title="Private"]')).toBeVisible();
    await expect(cell).toContainText("10.0.0.11");
    await expect(cell.locator('[title="Public"]')).toBeVisible();
    await expect(cell).toContainText("54.10.0.11");

    // Private-only instances show an em dash under the Public icon and no
    // button for it.
    const privateOnly = mock.page
      .locator("tbody.row-pair")
      .filter({ hasText: "db-01" })
      .locator("tr")
      .first()
      .locator("td")
      .nth(2);
    await expect(privateOnly.locator('[title="Public"]')).toBeVisible();
    await expect(privateOnly).toContainText("—");
    await expect(
      privateOnly.getByRole("button", { name: "Copy private IP" }),
    ).toBeVisible();
    await expect(
      privateOnly.getByRole("button", { name: "Copy public IP" }),
    ).toHaveCount(0);

    await cell.getByRole("button", { name: "Copy public IP" }).click();
    await expect(cell.getByRole("button", { name: "Copied" })).toBeVisible();
    const copied = await mock.page.evaluate(() =>
      navigator.clipboard.readText(),
    );
    expect(copied).toBe("54.10.0.11");
  });

  test("row actions stay inside a narrow window", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.page.setViewportSize({ width: 360, height: 800 });
    await mock.goto();

    const group = mock.page
      .locator("tbody.row-pair")
      .filter({ hasText: "web-01" });
    const widths: number[] = [];
    for (const name of ["Connect", "Terminal"]) {
      const button = group.getByRole("button", { name });
      await expect(button).toBeVisible();
      const box = await button.boundingBox();
      expect(box).not.toBeNull();
      expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(360);
      expect(box?.x ?? -1).toBeGreaterThanOrEqual(0);
      widths.push(box?.width ?? 0);
    }
    // Both actions share one width, so the pair never reads ragged.
    expect(Math.abs(widths[0] - widths[1])).toBeLessThan(1);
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

  test("a credential refusal asks before returning to the login page", async ({
    mock,
  }) => {
    mock.load(readyScenario());
    await mock.goto();
    await expect(
      mock.page.getByRole("heading", { name: "Managed instances" }),
    ).toBeVisible();

    // The next token request comes back refused.
    await mock.page.evaluate(() => {
      const handle = window as unknown as {
        __SSM__: { scenario: { authError?: string } };
      };
      handle.__SSM__.scenario.authError =
        "ExpiredToken: The security token included in the request is expired";
    });
    await mock.page
      .getByRole("searchbox", { name: "Search instances" })
      .fill("web");
    await mock.page.getByRole("button", { name: "Search", exact: true }).click();

    // The workspace stays up behind the instruction: no silent redirect.
    const dialog = mock.page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      mock.page.getByRole("heading", { name: "Managed instances" }),
    ).toBeVisible();
    await expect(dialog.getByText(/AWS refused this profile/)).toBeVisible();

    await dialog.getByRole("button", { name: "Go to login" }).click();
    await expect(dialog).toBeHidden();
    await expect(
      mock.page.getByRole("heading", { name: "Managed instances" }),
    ).toBeHidden();
    // The refusal itself lands as the login page's alert.
    await expect(mock.page.getByText(/ExpiredToken/)).toBeVisible();
  });

  test("region picker lists the account's regions with their names", async ({
    mock,
  }) => {
    const scenario = readyScenario();
    scenario.regions = ["eu-north-1", "us-east-2"];
    mock.load(scenario);
    await mock.goto();

    const picker = mock.page.getByRole("combobox", { name: "Region" });
    // The label carries both halves: the code the API takes and the name it
    // means. eu-north-1 is absent from the bundled list, so this option can
    // only come from list_regions.
    await expect(picker.locator('option[value="eu-north-1"]')).toHaveText(
      "eu-north-1 · Europe (Stockholm)",
    );
  });

  test("region picker keeps the bundled list when discovery is refused", async ({
    mock,
  }) => {
    const scenario = readyScenario();
    scenario.regions = null;
    mock.load(scenario);
    await mock.goto();

    const picker = mock.page.getByRole("combobox", { name: "Region" });
    await expect(picker.locator('option[value="us-west-2"]')).toHaveText(
      "us-west-2 · US West (Oregon)",
    );
    await expect(picker.locator('option[value="eu-north-1"]')).toHaveCount(0);
  });

  test("theme switch persists to the document", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const html = mock.page.locator("html");
    const theme = mock.page.getByRole("switch", { name: "Display" });
    await theme.click();
    await expect(html).toHaveAttribute("data-theme", "console-light");

    await theme.click();
    await expect(html).toHaveAttribute("data-theme", "console");
  });

  test("language switch translates the UI and persists", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const html = mock.page.locator("html");
    const language = mock.page.getByRole("combobox", { name: "Language" });
    await language.selectOption("ja");
    // The rail leads and the content follows, so the swap reads as one
    // cascade rather than the whole shell blinking.
    await expect(mock.page.locator(".app-rail .flip-text").first()).toBeVisible();
    await expect(mock.page.locator(".flip-char").first()).toHaveCSS(
      "animation-name",
      "flip-in",
    );
    // The wave is staggered: each character waits one step longer than the
    // one before it, and each block starts from its own lane — texts join
    // the sweep in document order, so the rail leads and the bar follows.
    const wave = await mock.page.evaluate(() => {
      const chars = Array.from(
        document.querySelectorAll(".command-bar .flip-char"),
      )
        .slice(0, 3)
        .map((el) => parseFloat(getComputedStyle(el).animationDelay));
      const lane = (selector: string) => {
        const el = document.querySelector(selector);
        return el
          ? Number(getComputedStyle(el).getPropertyValue("--flip-lane"))
          : Number.NaN;
      };
      return {
        chars,
        railLane: lane(".app-rail .flip-text"),
        barLane: lane(".command-bar .flip-text"),
      };
    });
    expect(wave.chars[1] - wave.chars[0]).toBeCloseTo(0.012, 6);
    expect(wave.chars[2] - wave.chars[1]).toBeCloseTo(0.012, 6);
    expect(wave.chars[0]).toBeGreaterThan(0);
    expect(wave.railLane).toBeLessThan(wave.barLane);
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

    await mock.page.getByRole("combobox", { name: "言語" }).selectOption("zh");
    await expect(
      mock.page.getByRole("heading", { name: "托管实例" }),
    ).toBeVisible();
    await expect(html).toHaveAttribute("lang", "zh");

    await mock.page.getByRole("combobox", { name: "语言" }).selectOption("en");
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

test.describe("session link monitor", () => {
  test("a session AWS no longer lists offers to close it", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const row = mock.page.getByRole("row").filter({ hasText: "web-01" });
    await row.getByRole("button", { name: "Connect" }).click();
    await expect(mock.page.getByText(/default · us-east-1/)).toBeVisible();

    await mock.reportLink({ state: "dead" });
    await expect(mock.page.getByText("This session has ended")).toBeVisible();

    // The shell still looks alive, so the pane stays up until the user
    // acts on the banner rather than closing itself behind their typing.
    await mock.page.getByRole("button", { name: "Close session" }).click();
    await expect(mock.page.getByText(/default · us-east-1/)).toBeHidden();
  });

  test("an unreachable link explains itself and retries", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const row = mock.page.getByRole("row").filter({ hasText: "web-01" });
    await row.getByRole("button", { name: "Connect" }).click();
    await expect(mock.page.getByText(/default · us-east-1/)).toBeVisible();

    await mock.reportLink({
      state: "unreachable",
      detail: "connection refused",
    });
    await expect(mock.page.getByText("AWS cannot be reached")).toBeVisible();
    await expect(mock.page.getByText("connection refused")).toBeVisible();

    // The default probe answers "ok", so Retry proves the button actually
    // re-probes instead of just dismissing the banner.
    await mock.page.getByRole("button", { name: "Retry" }).click();
    await expect(mock.page.getByText("AWS cannot be reached")).toBeHidden();
    await expect(mock.page.getByText(/default · us-east-1/)).toBeVisible();
  });

  test("a refused credential reaches the sign-in notice", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    const row = mock.page.getByRole("row").filter({ hasText: "web-01" });
    await row.getByRole("button", { name: "Connect" }).click();
    await expect(mock.page.getByText(/default · us-east-1/)).toBeVisible();

    await mock.reportLink({
      state: "auth",
      detail:
        "Credentials for profile 'default' are not usable (ExpiredToken: token expired).",
    });
    await expect(
      mock.page.getByText("AWS refused this profile's credentials", {
        exact: true,
      }),
    ).toBeVisible();

    // The notice sits behind this pane, so closing it is what reveals the
    // instruction the refusal routed to.
    await mock.page.getByRole("button", { name: "Close session" }).click();
    await expect(
      mock.page.getByRole("dialog", { name: "Sign in again" }),
    ).toBeVisible();
  });
});

test.describe("profile reachability", () => {
  test("a profile that cannot reach AWS shows the workspace banner", async ({
    mock,
  }) => {
    const scenario = readyScenario();
    scenario.probeState = "unreachable";
    scenario.probeDetail = "network is unreachable";
    mock.load(scenario);
    await mock.goto();

    await expect(mock.page.getByText("AWS cannot be reached")).toBeVisible();
    await expect(mock.page.getByText("network is unreachable")).toBeVisible();

    // Ending the outage before clicking Retry proves the button re-probes
    // rather than only hiding the banner.
    await mock.setProbe("ok");
    await mock.page.getByRole("button", { name: "Retry" }).click();
    await expect(mock.page.getByText("AWS cannot be reached")).toBeHidden();
  });

  test("a healthy profile shows no banner at all", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    await expect(mock.page.getByText("web-01").first()).toBeVisible();
    await expect(mock.page.getByText("AWS cannot be reached")).toHaveCount(0);
  });
});
