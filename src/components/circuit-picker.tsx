import { Activity, Headphones, LayoutList, Radio } from "lucide-react";
import {
  circuits,
  circuitIds,
  replayURL,
  type CircuitId,
} from "@/lib/timing/circuits";
import outlines from "@/lib/timing/outlines.json";

export function CircuitPicker({
  race,
  mode,
  active = false,
  onOverview,
}: {
  race: CircuitId;
  mode: "telemetry" | "overview" | "pit" | "live";
  active?: boolean;
  onOverview?: (show: boolean) => void;
}) {
  const pit = mode === "pit";
  const overview = mode === "overview";
  const live = mode === "live";
  const select = (id: CircuitId) =>
    pit && id !== "monza"
      ? "#timing?simulation=" + id
      : replayURL(id, overview);
  return (
    <>
      <div className="timing-bar">
        <h2>{live ? "Live timing" : "Race replays"}</h2>
        <div role="navigation" className="feed-switch" aria-label="Timing view">
          {live || pit ? (
            <a href={replayURL(race)}>
              <Activity />
              Telemetry
            </a>
          ) : (
            <button aria-pressed={!overview} onClick={() => onOverview(false)}>
              <Activity />
              Telemetry
            </button>
          )}
          {!live &&
            (pit ? (
              <a href={replayURL(race, true)}>
                <LayoutList />
                Overview
              </a>
            ) : (
              <button aria-pressed={overview} onClick={() => onOverview(true)}>
                <LayoutList />
                Overview
              </button>
            ))}
          {!live && race !== "monza" && (
            <a
              href={"#timing?simulation=" + race}
              aria-current={pit ? "page" : undefined}
              title="Replay the opening laps and ask F1GPT"
            >
              <Headphones />
              Pit wall
            </a>
          )}
          <a href="#timing?live" aria-current={live ? "page" : undefined}>
            <Radio />
            Live feed
          </a>
        </div>
      </div>
      {!active && (
        <div
          role="navigation"
          aria-label="Race replays"
          className="circuit-picker"
        >
          {circuitIds.map((id) => {
            const c = circuits[id],
              selected = !live && id === race;
            return (
              <a
                key={id}
                href={select(id)}
                aria-current={selected ? "page" : undefined}
                title={
                  c.title +
                  " " +
                  c.year +
                  (pit && id === "monza" ? " · Telemetry replay" : "")
                }
              >
                <svg viewBox="0 0 650 270" aria-hidden="true">
                  <polygon
                    points={outlines[id]}
                    fill="none"
                    stroke="currentColor"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    vectorEffect="non-scaling-stroke"
                  />
                </svg>
                <span>
                  {c.track}
                  <small>
                    {c.country} · {c.year}
                  </small>
                </span>
              </a>
            );
          })}
        </div>
      )}
    </>
  );
}
