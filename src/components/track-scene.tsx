import { useEffect, useRef, useState } from "react";
import type { Feed, Entry } from "@/lib/timing/feed";
import { buildScene, type CameraMode } from "@/lib/timing/scene";

export default function TrackScene({
  feed,
  trace,
  marker,
  time,
  view,
  entry,
  playing,
  speed,
  back,
}: {
  feed: Feed;
  trace: string;
  marker: number[];
  time: number;
  view: CameraMode;
  entry: Entry;
  playing: boolean;
  speed: number;
  back: () => void;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const scene = useRef<ReturnType<typeof buildScene>>(null);
  const [failed, setFailed] = useState(false);
  const driver = entry.d;
  const clock = useRef({ time, view, playing, speed, received: 0 });
  useEffect(() => {
    clock.current = { time, view, playing, speed, received: performance.now() };
  }, [time, view, playing, speed]);
  useEffect(() => {
    const el = canvas.current;
    setFailed(false);
    let frame = 0,
      visible = true;
    const observer = new IntersectionObserver(([e]) => {
      visible = e.isIntersecting;
    });
    observer.observe(el);
    const unavailable = () => {
      setFailed(true);
      cancelAnimationFrame(frame);
    };
    el.addEventListener("webglcontextlost", unavailable);
    try {
      if (!el.getContext("webgl2", { antialias: true }))
        throw Error("WebGL unavailable");
      const app = (scene.current = buildScene(el, feed, driver.number));
      function render(now: number) {
        if (visible && !document.hidden) {
          const c = clock.current;
          const dt = c.playing
            ? Math.min(100, Math.max(0, now - c.received)) * c.speed
            : 0;
          app.draw(Math.min(feed.end, c.time + dt), c.view);
        }
        frame = requestAnimationFrame(render);
      }
      frame = requestAnimationFrame(render);
    } catch {
      unavailable();
    }
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      el.removeEventListener("webglcontextlost", unavailable);
      scene.current?.dispose();
      scene.current = null;
    };
  }, [feed, driver.number]);
  return (
    <div className="track-scene">
      <canvas
        ref={canvas}
        aria-label={feed.track + " 3D replay · " + driver.name + " · " + view}
      />
      {failed ? (
        <button className="scene-error" onClick={back}>
          3D unavailable · Back to map
        </button>
      ) : (
        <>
          <div className="cam-tag">
            <b style={{ borderColor: driver.color }}>{driver.code}</b>{" "}
            {entry.pos ? "P" + entry.pos : "—"}
            <span>{driver.team}</span>
          </div>
          {view === "orbit" && (
            <button
              className="scene-reset"
              onClick={() => scene.current?.fit()}
            >
              Reset view
            </button>
          )}
          {view !== "orbit" && trace && (
            <svg className="driver-minimap" aria-hidden viewBox="0 0 650 270">
              <polygon
                points={trace}
                stroke="#101823"
                strokeWidth={27}
                fill="none"
                strokeLinejoin="round"
              />
              <polygon
                points={trace}
                stroke="white"
                strokeWidth={12}
                fill="none"
                strokeLinejoin="round"
              />
              {entry.point && (
                <circle
                  cx={marker[0]}
                  cy={marker[1]}
                  r={23}
                  stroke="white"
                  strokeWidth={7}
                  fill={driver.color}
                />
              )}
            </svg>
          )}
          <div className="cam-readout">
            <strong>{entry.car?.[1] ?? "—"}</strong> km/h{" "}
            <span>G{entry.car?.[2] ?? "—"}</span>
            {entry.car && (
              <div className="pedal-hud" aria-hidden>
                {["Throttle", "Brake"].map((p, i) => (
                  <div key={p}>
                    {p}
                    <i>
                      <b style={{ width: (entry.car[i + 4] ?? 0) + "%" }} />
                    </i>
                  </div>
                ))}
              </div>
            )}
          </div>
          <span className="scene-caption">
            {!entry.point
              ? "Waiting for position"
              : view === "orbit"
                ? "Drag to orbit · Scroll to zoom"
                : "3D reconstruction"}
          </span>
        </>
      )}
    </div>
  );
}
