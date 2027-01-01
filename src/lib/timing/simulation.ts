import { readFileSync } from "node:fs";
import { join } from "node:path";
import type { LiveResponse } from "./feed";
import { mergeSnapshot, type Snapshot } from "./session";

type Event = [
  number,
  Omit<Snapshot, "points"> & {
    points?: [number, number, number][];
    top?: [string, number, string][];
  },
];
export function makeReplay(events: Event[]) {
  if (!Array.isArray(events) || events.length > 100000)
    throw Error("Invalid recording");
  events.sort(([a], [b]) => a - b);
  const start = events.find(([, e]) => e.status === "started")?.[0];
  const duration = events.at(-1)?.[0] - start;
  if (!Number.isFinite(duration) || duration <= 0)
    throw Error("Missing race start");
  // Keep immutable frames so different viewers can seek independently.
  let state: Snapshot = {
    title: "Canadian Grand Prix",
    kind: "2026",
    id: "2026-canada_r",
  };
  let top: string[] = [];
  const frames = events.map(([time, { points, top: positions, ...patch }]) => {
    if (positions?.length) {
      top = top.slice();
      for (const [, pos, code] of positions)
        if (pos >= 1 && pos <= 3 && /^[A-Z]{3}$/.test(code))
          top[pos - 1] = code;
    }
    state = mergeSnapshot(state, patch);
    if (points)
      state.points = points.map(([number, x, y]) => ({
        number,
        x,
        y,
        status: "Estimated",
      }));
    if (time === start && !state.lap) state.lap = 1;
    return { time, state, top };
  });
  const lastLap = state.lap;
  if (!lastLap || lastLap < 2) throw Error("Missing lap data");
  return function frame(ms: number): LiveResponse {
    const offset = Math.min(ms, duration),
      now = start + offset;
    let left = 0,
      right = frames.length;
    while (left + 1 < right) {
      const mid = Math.floor((left + right) / 2);
      if (frames[mid].time <= now) left = mid;
      else right = mid;
    }
    const frame = frames[left];
    return {
      state: "inactive",
      now,
      board: { ...frame.state, active: false },
      simulation: {
        id: "canada",
        ms: offset,
        duration,
        lastLap,
        top: frame.top,
      },
    };
  };
}

let playback: ReturnType<typeof makeReplay>;
export function readSimulation(id: unknown, ms: unknown) {
  if (
    id !== "canada" ||
    typeof ms !== "number" ||
    !Number.isSafeInteger(ms) ||
    ms < 0
  )
    return null;
  try {
    playback ??= makeReplay(
      JSON.parse(
        readFileSync(join(process.cwd(), ".racehooks", "canada.json"), "utf8"),
      ),
    );
    return playback(ms);
  } catch {
    return undefined;
  }
}
