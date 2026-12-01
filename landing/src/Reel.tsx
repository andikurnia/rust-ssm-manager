import { useEffect, useRef, Suspense, lazy } from "react";
import { Player, type PlayerRef } from "@remotion/player";

import { useT } from "./i18n";

const Showcase = lazy(() => import("./Showcase"));

/** The proof reel: a Remotion playback of the app's own screens. Split into
 *  its own lazy section so the initial paint never waits on the player.
 *  The paused state lives in App so one toggle drives the reel and the mark. */
export default function Reel({
  paused,
  onToggle,
}: {
  paused: boolean;
  onToggle: () => void;
}) {
  const playerRef = useRef<PlayerRef>(null);
  const t = useT();
  const parked = useRef(false);

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    // A reel that starts paused sits on frame 0, which is still inside the
    // fade-in. Park the first frame on beat one instead, so a reduced-motion
    // visitor gets the poster rather than an empty screen.
    if (!parked.current) {
      parked.current = true;
      if (paused) player.seekTo(64);
    }
    if (paused) player.pause();
    else player.play();
  }, [paused]);

  return (
    <>
      <div className="showcase-frame">
        <Suspense fallback={<div className="reel-fallback">{t("reel.loading")}</div>}>
          <Player
            ref={playerRef}
            component={Showcase}
            durationInFrames={400}
            fps={30}
            compositionWidth={1600}
            compositionHeight={900}
            autoPlay={!paused}
            loop
            muted
            controls={false}
            style={{ width: "100%", aspectRatio: "16 / 9" }}
          />
        </Suspense>
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-4">
        <button
          type="button"
          className="btn btn-sm btn-outline"
          aria-pressed={paused}
          onClick={onToggle}
        >
          {paused ? t("reel.play") : t("reel.pause")}
        </button>
        <span className="text-[12.5px] text-base-content/70">
          {t("reel.sample")}
        </span>
      </div>
    </>
  );
}
