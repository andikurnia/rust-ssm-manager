import { Fragment } from "react";
import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

import type { MsgKey } from "./locales/en";
import { useT } from "./i18n";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

/** The loop runs a little over thirteen seconds. Reel.tsx repeats this
 *  number for durationInFrames; keep the two in step. */
const DURATION = 400;
/** The crossfade to the sign-in screen, two thirds through. */
const SWAP_AT = 226;

type Beat = {
  /** Resolved through the page's dictionary before the callout renders. */
  text: MsgKey;
  inAt: number;
  outAt: number;
  /** The region on screen, in composition percent: left, top, width, height. */
  box: [number, number, number, number];
  /** Where the copy parks beside that region, also in composition percent. */
  callout: [string, string];
  /** 1 = main window, 2 = sign-in screen; each beat lives inside its own
   *  layer so the swap fades the beat out with the screen it describes. */
  screen: 1 | 2;
};

/**
 * Six beats of product. The main window shows the readiness verdict in the
 * rail, the fleet search, and the Connect row with its Terminal hand-off;
 * the sign-in screen shows the commit that opens the in-app terminal, the
 * distro card, and the install steps that only open when something is
 * missing. Boxes reuse the feature explorer's measurements, converted into
 * composition space — the sign-in screen letterboxes differently under
 * object-fit, so its vertical coordinates shift. Timings stay uneven, and
 * exits are quicker than entrances; the last two land together because the
 * regions stack.
 */
const BEATS: Beat[] = [
  {
    text: "reel.beat1",
    inAt: 44,
    outAt: 100,
    box: [1.3, 23.1, 12.4, 6.7],
    callout: ["15%", "24%"],
    screen: 1,
  },
  {
    text: "reel.beat2",
    inAt: 108,
    outAt: 164,
    box: [26, 1.3, 48.2, 3.6],
    callout: ["26%", "6.4%"],
    screen: 1,
  },
  {
    text: "reel.beat3",
    inAt: 172,
    outAt: 232,
    box: [87.5, 12.7, 10.7, 5.8],
    callout: ["55%", "13.6%"],
    screen: 1,
  },
  {
    text: "reel.beat4",
    inAt: 272,
    outAt: 326,
    box: [31.1, 12.1, 37.8, 5.9],
    callout: ["31.3%", "21%"],
    screen: 2,
  },
  {
    text: "reel.beat5",
    inAt: 334,
    outAt: 386,
    box: [31.1, 28.8, 37.8, 12.1],
    callout: ["31.3%", "23.5%"],
    screen: 2,
  },
  {
    text: "reel.beat6",
    inAt: 334,
    outAt: 386,
    box: [31.1, 42.3, 37.8, 26.8],
    callout: ["31.3%", "70.5%"],
    screen: 2,
  },
];

/** The frame around a beat's region: an amber rectangle that traces itself
 *  on from the top-left, fills, and leaves with the copy. The SVG shares
 *  its layer with the screenshot, so the slow push-in carries both. */
function Spot({
  box,
  inAt,
  outAt,
}: {
  box: Beat["box"];
  inAt: number;
  outAt: number;
}) {
  const frame = useCurrentFrame();
  const [left, top, width, height] = box;
  const x = left * 16;
  const y = top * 9;
  const w = width * 16;
  const h = height * 9;
  const trace = (w + h) * 2;
  const draw = interpolate(frame, [inAt, inAt + 16], [0, 1], {
    ...clamp,
    easing: Easing.out(Easing.cubic),
  });
  const shown =
    interpolate(frame, [inAt, inAt + 6], [0, 1], clamp) *
    interpolate(frame, [outAt, outAt + 10], [1, 0], clamp);
  if (shown <= 0) return null;
  return (
    <svg
      viewBox="0 0 1600 900"
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        width: "100%",
        height: "100%",
        opacity: shown,
        stroke: "var(--screen-amber)",
        fill: "var(--screen-amber)",
        pointerEvents: "none",
      }}
    >
      <rect
        x={x}
        y={y}
        width={w}
        height={h}
        rx={5}
        fillOpacity={0.12 * draw}
        strokeWidth={2.5}
        strokeDasharray={trace}
        strokeDashoffset={trace * (1 - draw)}
      />
    </svg>
  );
}

/** One line of copy beside its frame: lifts into place, lifts away, and
 *  never outstays the region it points at. */
function Callout({
  text,
  inAt,
  outAt,
  left,
  top,
}: {
  text: string;
  inAt: number;
  outAt: number;
  left: string;
  top: string;
}) {
  const frame = useCurrentFrame();
  const shown =
    interpolate(frame, [inAt, inAt + 14], [0, 1], clamp) *
    interpolate(frame, [outAt, outAt + 10], [1, 0], clamp);
  if (shown <= 0) return null;
  const lift =
    interpolate(frame, [inAt, inAt + 14], [10, 0], {
      ...clamp,
      easing: Easing.out(Easing.cubic),
    }) +
    interpolate(frame, [outAt, outAt + 10], [0, -8], {
      ...clamp,
      easing: Easing.in(Easing.cubic),
    });
  return (
    <div
      style={{
        position: "absolute",
        left,
        top,
        opacity: shown,
        transform: `translateY(${lift}px)`,
        background: "var(--screen-panel)",
        border: "1px solid var(--screen-line)",
        borderLeft: "3px solid var(--screen-amber)",
        borderRadius: 4,
        padding: "7px 12px",
        color: "var(--screen-text)",
        fontSize: 14,
        fontWeight: 550,
        letterSpacing: "-0.005em",
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </div>
  );
}

export default function Showcase() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const t = useT();

  const enter = spring({
    frame,
    fps,
    config: { damping: 200 },
    durationInFrames: 36,
  });
  const swap = spring({
    frame: frame - SWAP_AT,
    fps,
    config: { damping: 200 },
    durationInFrames: 40,
  });
  const intro = interpolate(frame, [0, 16], [0, 1], clamp);
  const outro = interpolate(frame, [DURATION - 16, DURATION], [1, 0], clamp);

  // Each screen pushes in gently for the length of its half; over the swap
  // the outgoing frame swells a touch more while the incoming one settles
  // from slightly too close. The last push starts only after the crossfade
  // lands, so nothing jumps.
  const mainScale =
    interpolate(enter, [0, 1], [0.96, 1]) *
    interpolate(frame, [0, SWAP_AT + 40], [1, 1.04], clamp) *
    interpolate(swap, [0, 1], [1, 1.02], clamp);
  const loginScale =
    interpolate(swap, [0, 1], [1.05, 1]) *
    interpolate(frame, [SWAP_AT + 40, DURATION], [1, 1.03], clamp);

  return (
    <AbsoluteFill style={{ backgroundColor: "var(--screen-bg)" }}>
      <AbsoluteFill style={{ opacity: intro * outro }}>
        <AbsoluteFill
          style={{ opacity: 1 - swap, transform: `scale(${mainScale})` }}
        >
          <Img
            src="./assets/app-main.png"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
          {BEATS.filter((beat) => beat.screen === 1).map((beat) => (
            <Fragment key={beat.text}>
              <Spot box={beat.box} inAt={beat.inAt} outAt={beat.outAt} />
              <Callout
                text={t(beat.text)}
                inAt={beat.inAt}
                outAt={beat.outAt}
                left={beat.callout[0]}
                top={beat.callout[1]}
              />
            </Fragment>
          ))}
        </AbsoluteFill>
        <AbsoluteFill
          style={{ opacity: swap, transform: `scale(${loginScale})` }}
        >
          <Img
            src="./assets/app-login.png"
            style={{
              position: "absolute",
              inset: 0,
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
          {BEATS.filter((beat) => beat.screen === 2).map((beat) => (
            <Fragment key={beat.text}>
              <Spot box={beat.box} inAt={beat.inAt} outAt={beat.outAt} />
              <Callout
                text={t(beat.text)}
                inAt={beat.inAt}
                outAt={beat.outAt}
                left={beat.callout[0]}
                top={beat.callout[1]}
              />
            </Fragment>
          ))}
        </AbsoluteFill>
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
