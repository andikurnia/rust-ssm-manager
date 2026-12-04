import { readyScenario, signedOutScenario } from "./support/fixtures";
import { expect, test } from "./support/test";

test.describe("login gate", () => {
  test("a profile that cannot authenticate shows the login page", async ({
    mock,
  }) => {
    mock.load(signedOutScenario());
    await mock.goto();

    await expect(mock.page.getByText("Not logged in")).toBeVisible();
    // The notes and steps ride the verdict's tooltip; hover to read them.
    await expect(
      mock.page.getByText(/aws sso login --sso-session corp/),
    ).toBeHidden();
    await mock.page.locator(".login-status").hover();
    await expect(
      mock.page.getByText(/aws sso login --sso-session corp/),
    ).toBeVisible();
    // The footer footnote splits the path into a mono span; the split marker
    // must not eat the spaces around it or the sentence glues itself into
    // one unbreakable run that overflows the line.
    await expect(
      mock.page.getByText(
        /Credentials come from your local AWS CLI caches \(\/home\/dev\/\.aws\/config\)/,
      ),
    ).toBeVisible();
    // The commit sits beside the verdict: one row, actions flush right.
    const geo = await mock.page.evaluate(() => {
      const status = document.querySelector(".login-status");
      const actions = document.querySelector(".login-actions");
      if (!status || !actions) return null;
      const s = status.getBoundingClientRect();
      const a = actions.getBoundingClientRect();
      return {
        statusMid: s.top + s.height / 2,
        actionsMid: a.top + a.height / 2,
        actionsRight: a.right,
        rowRight: actions.parentElement?.getBoundingClientRect().right ?? 0,
      };
    });
    expect(geo).not.toBeNull();
    expect(
      Math.abs((geo?.statusMid ?? 0) - (geo?.actionsMid ?? 0)),
    ).toBeLessThan(24);
    expect(
      Math.abs((geo?.actionsRight ?? 0) - (geo?.rowRight ?? 0)),
    ).toBeLessThan(2);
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

  test("switching language settles the login shell", async ({ mock }) => {
    mock.load(signedOutScenario());
    await mock.goto();

    await mock.page
      .getByRole("combobox", { name: "Language" })
      .selectOption("ja");

    await expect(mock.page.locator("html")).toHaveAttribute("lang", "ja");
    await expect(mock.page.locator(".login-brand .flip-text").first()).toBeVisible();
    await expect(mock.page.locator(".login-plane .flip-char").first()).toHaveCSS(
      "animation-name",
      "flip-in",
    );
    await expect(
      mock.page.getByRole("combobox", { name: "言語" }),
    ).toBeVisible();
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
    // The scan collapses the drawer once both tools are present, so wait for
    // the scan, then open it deliberately before reaching inside.
    await expect(mock.page.getByText("AWS CLI · v2.27.40")).toBeVisible();
    await mock.page.getByText("Install steps", { exact: true }).click();
    const download = mock.page.getByRole("button", { name: /Download .deb/ });
    await expect(download).toBeVisible();

    // Every outbound URL waits for a confirm that names it.
    await download.click();
    const dialog = mock.page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText(/session-manager-plugin\.deb/),
    ).toBeVisible();
    await dialog.getByRole("button", { name: "Cancel" }).click();
    await expect(dialog).toBeHidden();

    await download.click();
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Open browser" }).click();
    await expect(dialog).toBeHidden();
  });

  test.describe("viewport fit", () => {
    // The app's default window (tauri.conf.json): everything visible at once.
    // Reduced motion settles the entrance transforms, so the measurement
    // reads the layout rather than an animation's mid-flight offset.
    test.use({
      viewport: { width: 1040, height: 700 },
      reducedMotion: "reduce",
    });

    test("the login page fits the window without scrolling", async ({
      mock,
    }) => {
      mock.load(signedOutScenario());
      await mock.goto();
      // The entrance delays and the drawer's closing hold are transients;
      // the no-scroll requirement is about the settled page.
      await mock.page.waitForTimeout(600);

      const fit = await mock.page.evaluate(() => {
        const plane = document.querySelector(".login-plane");
        const footer = document.querySelector(".login-footer");
        if (!plane || !footer) return null;
        const box = footer.getBoundingClientRect();
        return {
          pageScrolls:
            document.documentElement.scrollHeight > window.innerHeight + 1,
          planeScrolls: plane.scrollHeight > plane.clientHeight + 1,
          footerBottom: box.bottom,
          height: window.innerHeight,
        };
      });
      expect(fit).not.toBeNull();
      expect(fit?.pageScrolls).toBe(false);
      expect(fit?.planeScrolls).toBe(false);
      expect(fit?.footerBottom).toBeLessThanOrEqual((fit?.height ?? 0) + 1);
    });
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

    // Log out deletes cached tokens: confirm first. The logout mock flips
    // the profile to not-ready; the app lands on the login gate.
    const dialog = mock.page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: "Log out" }).click();
    await expect(dialog).toBeHidden();

    await expect(
      mock.page.getByRole("heading", { name: "Managed instances" }),
    ).toBeHidden();
    await expect(mock.page.getByText("Not signed in")).toBeVisible();
  });
});
