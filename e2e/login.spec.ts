import { readyScenario, signedOutScenario } from "./support/fixtures";
import { expect, test } from "./support/test";

test.describe("login gate", () => {
  test("a profile that cannot authenticate shows the login page", async ({
    mock,
  }) => {
    mock.load(signedOutScenario());
    await mock.goto();

    await expect(mock.page.getByText("Not logged in")).toBeVisible();
    await expect(
      mock.page.getByText(/aws sso login --sso-session corp/),
    ).toBeVisible();
    // The rail footnote splits the path into a mono span; the split marker
    // must not eat the spaces around it or the sentence glues itself into
    // one unbreakable run that overflows the rail.
    await expect(
      mock.page.getByText(
        /Credentials come from your local AWS CLI caches \(\/home\/dev\/\.aws\/config\)/,
      ),
    ).toBeVisible();
    // The workspace is not reachable without a session.
    await expect(
      mock.page.getByRole("heading", { name: "Managed instances" }),
    ).toBeHidden();
  });

  test("the theme switch works before the first session and persists", async ({
    mock,
  }) => {
    mock.load(signedOutScenario());
    await mock.goto();

    const html = mock.page.locator("html");
    const theme = mock.page.getByRole("switch", { name: "Display" });
    await expect(theme).not.toBeChecked();

    await theme.click();
    await expect(html).toHaveAttribute("data-theme", "console-light");
    await expect(theme).toBeChecked();

    // A stored preference, not a page-local flag: the login page relaunches
    // in the chosen skin.
    await mock.page.reload();
    await expect(html).toHaveAttribute("data-theme", "console-light");
    await expect(
      mock.page.getByRole("switch", { name: "Display" }),
    ).toBeChecked();
  });

  test("the dependency card reports installed tools", async ({ mock }) => {
    mock.load(signedOutScenario());
    await mock.goto();

    await expect(mock.page.getByText("AWS CLI · v2.27.40")).toBeVisible();
    await expect(mock.page.getByText("SSM plugin · installed")).toBeVisible();
    await expect(mock.page.getByText(/Ubuntu 24.* x86_64/)).toBeVisible();
  });

  test("selects the deb installer for a Debian family distro", async ({
    mock,
  }) => {
    mock.load(signedOutScenario());
    await mock.goto();

    // Ubuntu reports ID_LIKE=debian, so the plugin row offers the .deb build.
    await expect(
      mock.page.getByRole("button", { name: /Download .deb/ }),
    ).toBeVisible();
  });

  test("signing in opens the in-app terminal and returns when ready", async ({
    mock,
  }) => {
    mock.load(signedOutScenario());
    await mock.goto();

    await mock.page.getByRole("button", { name: "Sign in" }).click();
    await expect(mock.page.getByText("Sign in to prod-sso")).toBeVisible();

    // Simulate the CLI succeeding: mark the profile ready, then let the
    // process exit. The UI re-checks on exit and drops back to the workspace.
    await mock.page.evaluate(() => {
      const handle = (window as unknown as {
        __SSM__: { scenario: { checks: Record<string, unknown> } };
      }).__SSM__;
      handle.scenario.checks["prod-sso"] = {
        name: "prod-sso",
        kind: "sso-session",
        ready: true,
        headline: "SSO token cached",
        notes: ["Session valid until 2100-01-01T00:00:00Z."],
        sign_in_steps: [],
        launch_command: "aws sso login --sso-session corp",
        token_expires_at: "2100-01-01T00:00:00Z",
      };
    });
    await mock.endSession();

    await expect(
      mock.page.getByRole("heading", { name: "Managed instances" }),
    ).toBeVisible();
  });
});

test.describe("profile switching", () => {
  test("switching profiles re-checks readiness", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    // Start on the ready `default` profile.
    await expect(
      mock.page.getByRole("heading", { name: "Managed instances" }),
    ).toBeVisible();

    // Switch to the signed-out SSO profile via the dropdown.
    await mock.page.getByRole("button", { name: /default/ }).first().click();
    await mock.page.getByRole("button", { name: /prod-sso/ }).click();

    await expect(mock.page.getByText("Not logged in")).toBeVisible();
  });
});

test.describe("log out", () => {
  test("logging out returns to the login page", async ({ mock }) => {
    mock.load(readyScenario());
    await mock.goto();

    await mock.page.getByRole("button", { name: "Log out" }).click();

    // The logout mock flips the profile to not-ready; the app lands on the
    // login gate.
    await expect(
      mock.page.getByRole("heading", { name: "Managed instances" }),
    ).toBeHidden();
    await expect(mock.page.getByText("Not signed in")).toBeVisible();
  });
});
