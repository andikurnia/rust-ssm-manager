/**
 * A browser-side stand-in for Tauri's IPC bridge.
 *
 * `installTauriMock` is injected with `page.addInitScript`, so it runs inside
 * the page before any application code and only sees what it is passed. That
 * means it must be self-contained: no imports, and everything it needs comes
 * from the `scenario` argument.
 *
 * It mirrors the parts of `@tauri-apps/api` the app actually touches — invoke,
 * callbacks/Channels, and the event plugin — so `api.ts` and `Terminal.tsx`
 * run unmodified against fixture data instead of a Rust backend.
 */

export type MockScenario = {
  env: unknown;
  profiles: unknown[];
  /** profile name -> ProfileCheck. Missing names fall back to "not ready". */
  checks: Record<string, unknown>;
  deps: unknown;
  /** The whole fleet; pagination and search are simulated here. */
  instances: unknown[];
  /** Account regions; null makes discovery fail so the bundled list stands. */
  regions?: string[] | null;
  /** When set, the instance requests refuse with this credential error —
   *  the refusal path every token request shares. */
  authError?: string;
  /** What `probe_aws` reports; defaults to "ok", so a test has to opt into
   *  an outage to see the reachability banner. */
  probeState?: "ok" | "unreachable" | "auth";
  /** Wording a non-ok probe carries. Falls back to a state-appropriate
   *  message so `isAuthError` still recognises an auth refusal. */
  probeDetail?: string;
};

export type InstalledMock = {
  calls: { cmd: string; args: any }[]; // eslint-disable-line @typescript-eslint/no-explicit-any
  scenario: MockScenario;
  /** Emits a Tauri event to whoever is listening in the page. */
  emit: (event: string, payload: unknown) => void;
  /** Ends the given session, or every open session when no id is passed. */
  finishSession: (sessionId?: string) => void;
  /** Reports the watched session's link state, as the Rust monitor does. */
  reportLink: (change: { state: string; detail?: string }) => void;
  /** Changes what `probe_aws` reports from here on. */
  setProbe: (state: string, detail?: string) => void;
  /** Text pushed to a session's output channel before it ends. */
  sendOutput: (sessionId: string, text: string) => void;
};

export function installTauriMock(scenario: MockScenario) {
  const internals: any = {}; // eslint-disable-line @typescript-eslint/no-explicit-any
  const callbacks = new Map<number, (data: unknown) => void>();
  let nextCallback = 1;

  const registerCallback = (callback: (data: unknown) => void) => {
    const id = nextCallback++;
    callbacks.set(id, callback);
    return id;
  };
  const unregisterCallback = (id: number) => callbacks.delete(id);
  const runCallback = (id: number, data: unknown) => callbacks.get(id)?.(data);

  // --- event plugin -------------------------------------------------------
  const listeners = new Map<string, number[]>();

  const emitEvent = (event: string, payload: unknown) => {
    const handlers = [...(listeners.get(event) ?? [])];
    for (const handler of handlers) {
      runCallback(handler, { event, id: handler, payload });
    }
  };

  // --- state --------------------------------------------------------------
  const state = {
    calls: [] as { cmd: string; args: any }[], // eslint-disable-line @typescript-eslint/no-explicit-any
    scenario,
    /** session id -> output callback id, so a test can drive it. */
    sessions: new Map<string, number>(),
    /** The session the UI is resizing — proof it received the id and is live. */
    activeSession: null as string | null,
    nextSession: 1,
  };

  const PAGE_SIZE_DEFAULT = 50;

  const matches = (instance: any, query: string): boolean => {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const parts = [
      instance.instance_id,
      instance.computer_name,
      instance.ip_address,
      instance.public_ip,
      instance.platform_name,
      instance.platform_type,
      instance.iam_role,
      ...(instance.tags ?? []).map(
        (tag: any) => `${tag.key}=${tag.value ?? ""}`, // eslint-disable-line @typescript-eslint/no-explicit-any
      ),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return terms.every((term) => parts.includes(term));
  };

  const channelIdOf = (value: unknown): number | null => {
    // In the real IPC layer a Channel is serialized to `__CHANNEL__:<id>`; the
    // mock receives the live object, whose own `toJSON` produces that string.
    const raw =
      value && typeof (value as { toJSON?: () => unknown }).toJSON === "function"
        ? (value as { toJSON: () => unknown }).toJSON()
        : value;
    if (typeof raw !== "string") return null;
    const match = /^__CHANNEL__:(\d+)$/.exec(raw);
    return match ? Number(match[1]) : null;
  };

  const notReadyCheck = (name: string) => ({
    name,
    kind: "incomplete",
    ready: false,
    headline: "No credentials configured",
    notes: [],
    sign_in_steps: [],
    launch_command: null,
    token_expires_at: null,
  });

  /** The check a profile has once its cached session is deleted — keeping the
   *  profile's real kind, so the login page shows the right wording. */
  const signedOutCheck = (name: string) => {
    const profile = (scenario.profiles as any[]).find(
      // eslint-disable-line @typescript-eslint/no-explicit-any
      (candidate) => candidate.name === name,
    );
    const kind = profile?.kind ?? "incomplete";

    if (kind === "login") {
      return {
        name,
        kind,
        ready: false,
        headline: "Not signed in",
        notes: ["No cached `aws login` session matches this profile."],
        sign_in_steps: [`Run \`aws login --profile ${name}\` to sign in.`],
        launch_command: `aws login --profile ${name}`,
        token_expires_at: null,
      };
    }

    return {
      name,
      kind,
      ready: false,
      headline: "Not logged in",
      notes: ["No cached SSO token for this start URL."],
      sign_in_steps: ["Run `aws sso login` to sign in."],
      launch_command: `aws sso login --profile ${name}`,
      token_expires_at: null,
    };
  };

  const handle = async (cmd: string, args: any): Promise<unknown> => {
    // eslint-disable-line @typescript-eslint/no-explicit-any
    const { scenario, sessions } = state;

    switch (cmd) {
      case "aws_env":
        return scenario.env;

      case "list_profiles":
        return scenario.profiles;

      case "check_profile": {
        const name = args?.name as string;
        return scenario.checks[name] ?? notReadyCheck(name);
      }

      case "system_locale":
        // English on purpose: the suite asserts English copy, and a saved
        // `ssm-lang` still wins over this the way it wins over the OS.
        return "en-US";

      case "logout_profile": {
        // Simulate the effect of deleting the cache: the profile is no longer
        // ready, which is what drives the UI back to the login page.
        const name = args?.name as string;
        scenario.checks[name] = signedOutCheck(name);
        return 1;
      }

      case "dependency_info":
        return scenario.deps;

      case "open_url":
        return null;

      case "effective_region":
        return args?.selected || "us-east-1";

      case "list_regions":
        if (scenario.regions === null) {
          throw new Error("Not permitted (AccessDenied)");
        }
        return scenario.regions ?? [];

      case "list_instances": {
        if (scenario.authError) throw new Error(scenario.authError);
        const all = scenario.instances as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
        const offset = args?.cursor ? Number(args.cursor) : 0;
        const limit = Number(args?.limit ?? PAGE_SIZE_DEFAULT);
        const slice = all.slice(offset, offset + limit);
        const end = offset + slice.length;
        return {
          items: slice,
          next_cursor: end < all.length ? String(end) : null,
        };
      }

      case "search_instances": {
        if (scenario.authError) throw new Error(scenario.authError);
        const all = scenario.instances as any[]; // eslint-disable-line @typescript-eslint/no-explicit-any
        const query = String(args?.query ?? "");
        return all.filter((instance) => matches(instance, query));
      }

      case "connect_command":
        return `aws ssm start-session --target ${args?.target} --profile ${args?.profile} --region ${args?.region}`;

      case "open_connect_terminal":
        return null;

      case "probe_aws": {
        const state = scenario.probeState ?? "ok";
        if (state === "ok") return { state };
        // The auth wording has to survive `isAuthError` on the frontend, so
        // the fallback is the sentence Rust's `explain()` would produce.
        return {
          state,
          detail:
            scenario.probeDetail ??
            (state === "auth"
              ? "Credentials for profile 'default' are not usable (ExpiredToken: The provided token has expired). Run `aws sso login --profile default` and try again."
              : "connection refused"),
        };
      }

      case "start_session":
      case "run_sign_in": {
        const id = `pty-${state.nextSession++}`;
        const channel = channelIdOf(args?.on_output);
        if (channel !== null) sessions.set(id, channel);
        return id;
      }

      case "pty_write":
      case "pty_kill":
        return null;

      case "pty_resize":
        // Terminal.tsx resizes only after it has the id back from
        // start_session, so this marks the session the UI is watching.
        state.activeSession = args?.sessionId as string;
        return null;

      default:
        throw new Error(`unexpected invoke: ${cmd}`);
    }
  };

  const invoke = async (cmd: string, args: any, _options?: unknown) => {
    // eslint-disable-line @typescript-eslint/no-explicit-any
    if (cmd === "plugin:event|listen") {
      const event = args.event as string;
      const handler = args.handler as number;
      if (!listeners.has(event)) listeners.set(event, []);
      listeners.get(event)!.push(handler);
      return handler;
    }
    if (cmd === "plugin:event|emit") {
      emitEvent(args.event as string, args.payload);
      return null;
    }
    if (cmd === "plugin:event|unlisten") {
      const handlers = listeners.get(args.event as string);
      if (handlers) {
        const index = handlers.indexOf(args.eventId as number);
        if (index !== -1) handlers.splice(index, 1);
      }
      return null;
    }

    state.calls.push({ cmd, args });
    return handle(cmd, args);
  };

  internals.invoke = invoke;
  internals.transformCallback = registerCallback;
  internals.unregisterCallback = unregisterCallback;
  internals.runCallback = runCallback;
  internals.callbacks = callbacks;
  internals.metadata = {
    currentWindow: { label: "main" },
    currentWebview: { windowLabel: "main", label: "main" },
  };

  // The app reads these through `@tauri-apps/api`; attach them to the window
  // exactly as Tauri's own IPC bootstrap does.
  const bridge = window as unknown as {
    __TAURI_INTERNALS__: unknown;
    __TAURI_EVENT_PLUGIN_INTERNALS__: unknown;
  };
  bridge.__TAURI_INTERNALS__ = internals;
  bridge.__TAURI_EVENT_PLUGIN_INTERNALS__ = {
    unregisterListener: (_event: string, id: number) => unregisterCallback(id),
  };

  const textToBytes = (text: string) =>
    new TextEncoder().encode(text).buffer as ArrayBuffer;

  const sendOutput = (sessionId: string, text: string) => {
    const channel = state.sessions.get(sessionId);
    if (channel === undefined) return;
    runCallback(channel, { index: channel, message: textToBytes(text) });
  };

  const finishSession = (sessionId: string) => {
    emitEvent("ssm-session-ended", sessionId);
  };

  // A stable handle the tests reach through `page.evaluate`.
  (window as any).__SSM__ = {
    calls: state.calls,
    scenario,
    emit: emitEvent,
    /** The session the UI has received and is watching, once it is live. */
    get activeSession() {
      return state.activeSession;
    },
    /** Ends the given session, or every open session when no id is passed. */
    finishSession: (sessionId?: string) => {
      const ids = sessionId ? [sessionId] : [...state.sessions.keys()];
      for (const id of ids) finishSession(id);
    },
    /** Reports the watched session's link state, exactly as the Rust monitor
     *  does — the pty id is the session the UI is resizing. */
    reportLink: (change: { state: string; detail?: string }) => {
      if (state.activeSession !== null) {
        emitEvent("ssm-connection-status", {
          id: state.activeSession,
          ...change,
        });
      }
    },
    /** Flips what `probe_aws` reports, so a test can end an outage before
     *  clicking Retry. */
    setProbe: (probeState: string, probeDetail?: string) => {
      scenario.probeState = probeState as MockScenario["probeState"];
      scenario.probeDetail = probeDetail;
    },
    sendOutput,
    /** Whether the app has subscribed to an event yet — `listen` is async, so
     *  tests wait on this rather than racing the emit. */
    hasListener: (event: string) => (listeners.get(event)?.length ?? 0) > 0,
  };
}
