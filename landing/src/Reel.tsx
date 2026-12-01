import { useEffect, useRef, Suspense, lazy } from "react";
import { Player, type PlayerRef } from "@remotion/player";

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

  useEffect(() => {
    const player = playerRef.current;
    if (!player) return;
    if (paused) player.pause();
    else player.play();
  }, [paused]);

  return (
    <>
      <div className="showcase-frame">
        <Suspense fallback={<div className="reel-fallback">Loading the demo…</div>}>
          <Player
            ref={playerRef}
            component={Showcase}
            durationInFrames={330}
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
      <div className="reel-controls">
        <button
          type="button"
          className="btn small"
          aria-pressed={paused}
          onClick={onToggle}
        >
          {paused ? "Play animation" : "Pause animation"}
        </button>
        <span className="muted note">
          Sample data: documentation addresses and placeholder accounts.
        </span>
      </div>
    </>
  );
}
