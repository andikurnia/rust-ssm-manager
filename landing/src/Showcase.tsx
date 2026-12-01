import {
  AbsoluteFill,
  Easing,
  Img,
  interpolate,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";

const clamp = {
  extrapolateLeft: "clamp",
  extrapolateRight: "clamp",
} as const;

type Callout = {
  text: string;
  inAt: number;
  outAt: number;
  left: string;
  top: string;
};

/**
 * Eleven seconds of product: the main window settles in, two callouts point
 * at what matters, the view swaps to the login screen, two more land, then a
 * short fade so the loop restarts cleanly. Callout timings are deliberately
 * uneven; exits are quicker than entrances.
 */
const CALLOUTS: Callout[] = [
  {
    text: "profile readiness, watched in the rail",
    inAt: 44,
    outAt: 150,
    left: "2%",
    top: "34%",
  },
  {
    text: "status before you click Connect",
    inAt: 86,
    outAt: 150,
    left: "17%",
    top: "58%",
  },
  {
    text: "Ubuntu detected, the right package offered",
    inAt: 204,
    outAt: 312,
    left: "7%",
    top: "31%",
  },
  {
    text: "install steps, only when something is missing",
    inAt: 252,
    outAt: 312,
    left: "34%",
    top: "64%",
  },
];

export default function Showcase() {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const enter = spring({
    frame,
    fps,
    config: { damping: 200 },
    durationInFrames: 36,
  });
  const swap = spring({
    frame: frame - 150,
    fps,
    config: { damping: 200 },
    durationInFrames: 40,
  });
  const intro = interpolate(frame, [0, 24], [0, 1], clamp);
  const outro = interpolate(frame, [312, 330], [1, 0], clamp);

  return (
    <AbsoluteFill style={{ backgroundColor: "var(--screen-bg)" }}>
      <AbsoluteFill style={{ opacity: intro * outro }}>
        <Img
          src="./assets/app-main.png"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: 1 - swap,
            transform: `scale(${interpolate(enter, [0, 1], [0.96, 1])})`,
          }}
        />
        <Img
          src="./assets/app-login.png"
          style={{
            position: "absolute",
            inset: 0,
            width: "100%",
            height: "100%",
            objectFit: "cover",
            opacity: swap,
            transform: `scale(${interpolate(swap, [0, 1], [1.04, 1])})`,
          }}
        />

        {CALLOUTS.map((callout) => {
          const shown =
            interpolate(
              frame,
              [callout.inAt, callout.inAt + 14],
              [0, 1],
              clamp,
            ) *
            interpolate(frame, [callout.outAt, callout.outAt + 10], [1, 0], clamp);
          const lift = interpolate(
            frame,
            [callout.inAt, callout.inAt + 14],
            [-12, 0],
            { ...clamp, easing: Easing.out(Easing.cubic) },
          );
          if (shown <= 0) return null;
          return (
            <div
              key={callout.text}
              style={{
                position: "absolute",
                left: callout.left,
                top: callout.top,
                opacity: shown,
                transform: `translateX(${lift}px)`,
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
              {callout.text}
            </div>
          );
        })}
      </AbsoluteFill>
    </AbsoluteFill>
  );
}
