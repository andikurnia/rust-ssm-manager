import { test as base, expect, type Page } from "@playwright/test";

import { installTauriMock, type MockScenario } from "./mock-tauri";

export { expect } from "@playwright/test";

/** The handle the mock installs on `window`, as tests see it. */
export type SsmHandle = {
  calls: { cmd: string; args: unknown }[];
  scenario: MockScenario;
  emit: (event: string, payload: unknown) => void;
  readonly activeSession: string | null;
  finishSession: (sessionId?: string) => void;
  reportLink: (change: { state: string; detail?: string }) => void;
  setProbe: (state: string, detail?: string) => void;
  sendOutput: (sessionId: string, text: string) => void;
  hasListener: (event: string) => boolean;
};

/**
 * `test` with a Tauri IPC mock pre-installed. Call `mock.load(scenario)` before
 * `mock.goto()`; the init script runs on every navigation, so a reload keeps
 * the same scenario.
 */
export const test = base.extend<{
  mock: {
    load: (scenario: MockScenario) => void;
    goto: () => Promise<void>;
    /** Ends the session the UI is watching, once it is live. */
    endSession: () => Promise<void>;
    /** Reports the watched session's link state, once it is live. */
    reportLink: (link: { state: string; detail?: string }) => Promise<void>;
    /** Flips what `probe_aws` reports from here on. */
    setProbe: (state: string, detail?: string) => Promise<void>;
    page: Page;
  };
}>({
  mock: async ({ page }, use) => {
    let scenario: MockScenario | null = null;

    /** Resolves to the pty id once the app has subscribed to `event` and the
     *  pane has resized it — `listen()` is a promise and the id arrives
     *  asynchronously, so emitting before either would be silently lost. */
    const watchedSession = (event: string) =>
      expect
        .poll(() =>
          page.evaluate(
            (name) => {
              const ssm = (window as unknown as { __SSM__: SsmHandle }).__SSM__;
              return ssm.hasListener(name) && ssm.activeSession !== null;
            },
            event,
          ),
        )
        .toBe(true)
        .then(() =>
          page.evaluate(() => {
            const ssm = (window as unknown as { __SSM__: SsmHandle }).__SSM__;
            return ssm.activeSession;
          }),
        );

    await use({
      page,
      load(next) {
        scenario = next;
        // The init script is serialized into the page, so pass everything it
        // needs through the single argument rather than closing over state.
        void page.addInitScript(installTauriMock, next);
      },
      async goto() {
        if (!scenario) throw new Error("call mock.load(scenario) before goto()");
        await page.goto("/");
      },
      async endSession() {
        const sessionId = await watchedSession("ssm-session-ended");
        await page.evaluate((id) => {
          (window as unknown as { __SSM__: SsmHandle }).__SSM__.finishSession(
            id ?? undefined,
          );
        }, sessionId);
      },
      async reportLink(link) {
        await watchedSession("ssm-connection-status");
        await page.evaluate((change) => {
          (window as unknown as { __SSM__: SsmHandle }).__SSM__.reportLink(
            change,
          );
        }, link);
      },
      async setProbe(state, detail) {
        await page.evaluate(
          ({ next, extra }) => {
            (window as unknown as { __SSM__: SsmHandle }).__SSM__.setProbe(
              next,
              extra,
            );
          },
          { next: state, extra: detail },
        );
      },
    });
  },
});
