import { isReplayId, replays, type ReplayId } from "./replays";

export const circuits = {
  monza: {
    country: "Italy",
    title: "Italian Grand Prix",
    track: "Monza",
    year: 2025,
    key: 9912,
  },
  australia: {
    ...replays.australia,
    track: "Melbourne",
    year: 2026,
    key: 11234,
  },
  japan: { ...replays.japan, track: "Suzuka", year: 2026, key: 11253 },
  canada: { ...replays.canada, track: "Montréal", year: 2026, key: 11291 },
  monaco: { ...replays.monaco, track: "Monte Carlo", year: 2026, key: 11299 },
  "great-britain": {
    ...replays["great-britain"],
    track: "Silverstone",
    year: 2026,
    key: 11326,
  },
};
export type CircuitId = keyof typeof circuits;
export const circuitIds = Object.keys(circuits) as CircuitId[];
export function replayURL(id: CircuitId, overview = false) {
  return (
    "#timing?replay" +
    (id === "monza" ? "" : "=" + id) +
    (overview ? "&overview" : "")
  );
}
export function feedPath(id: CircuitId) {
  return id === "monza" ? "/monza.json" : "/telemetry/" + id + ".json";
}
export function timingRoute(hash: string): {
  race: CircuitId;
  simulation?: ReplayId;
  mode?: "replay" | "live";
  overview: boolean;
  pass: boolean;
} {
  const params = new URLSearchParams(hash.split("?")[1]);
  const selected = params.get("replay");
  const sim = params.get("simulation");
  const simulation =
    sim === null ? undefined : isReplayId(sim) ? sim : "canada";
  const race = simulation ?? (isReplayId(selected) ? selected : "monza");
  return {
    race,
    simulation,
    mode: params.has("live")
      ? "live"
      : selected !== null
        ? "replay"
        : undefined,
    overview: params.has("overview"),
    pass: race === "monza" && params.has("pass"),
  };
}

export function driverURL(race: CircuitId, code: string) {
  return (
    replayURL(race) + "&driver=" + encodeURIComponent(code) + "&view=chase"
  );
}
