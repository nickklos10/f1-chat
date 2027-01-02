export type Car = [
  time: number,
  speed: number,
  gear: number,
  rpm: number,
  throttle: number | null,
  brake: number | null,
  drs: number | null,
];
export type Point = [time: number, x: number, y: number];
type Gap = [
  time: number,
  gap: string | number | null,
  interval: string | number | null,
];
type Lap = [
  start: number,
  number: number,
  time: number | null,
  s1: number | null,
  s2: number | null,
  s3: number | null,
];
type Driver = {
  number: number;
  code: string;
  name: string;
  team: string;
  color: string;
  cars: Car[];
  locations: Point[];
  positions: [number, number][];
  gaps: Gap[];
  laps: Lap[];
  tyres: [number, string, number | null][];
};
export type Feed = {
  key: number;
  title: string;
  track: string;
  type: string;
  start: number;
  end: number;
  drivers: Driver[];
  control: [number, string, number | null][];
  weather: [number, number, number, number][];
};
export type Channel =
  | "drivers"
  | "position"
  | "intervals"
  | "laps"
  | "stints"
  | "car_data"
  | "location"
  | "weather"
  | "race_control";
export type RecordRow = Record<string, any>;
export type Tables = Partial<Record<Channel, RecordRow[]>>;
export type LiveResponse = {
  simulation?: {
    id: import("./replays").ReplayId;
    ms: number;
    duration: number;
    lastLap: number;
    top: string[];
  };
  board?: import("./session").SessionBoard;
  state:
    | "unconfigured"
    | "inactive"
    | "credentials"
    | "limited"
    | "unavailable"
    | "waiting"
    | "active";
  now: number;
  feed?: Feed;
  missing?: string[];
  sample?: number;
};
function pedal(n: number) {
  return n >= 0 && n <= 100 && n != null ? n : null;
}
export function normalize(session: RecordRow, data: Tables): Feed {
  const byNumber = new Map<number, Driver>();
  for (const d of data.drivers || []) {
    if (
      d.session_key !== session.session_key ||
      !Number.isInteger(d.driver_number)
    )
      continue;
    byNumber.set(d.driver_number, {
      number: d.driver_number,
      code: d.name_acronym || String(d.driver_number),
      name: d.full_name || d.name_acronym || String(d.driver_number),
      team: d.team_name,
      color: /^[\da-f]{6}$/i.test(d.team_colour) ? "#" + d.team_colour : "#aaa",
      cars: [],
      locations: [],
      positions: [],
      gaps: [],
      laps: [],
      tyres: [],
    });
  }
  const feed: Feed = {
    key: session.session_key,
    title: session.country_name,
    track: session.circuit_short_name,
    type: session.session_name,
    start: Date.parse(session.date_start),
    end: Date.parse(session.date_end),
    drivers: [...byNumber.values()],
    control: [],
    weather: [],
  };
  for (const [key, records] of Object.entries(data)) {
    for (const r of records) {
      if (r.session_key !== feed.key) continue;
      const d = byNumber.get(r.driver_number);
      const t = Date.parse(r.date ?? r.date_start);
      if (key === "stints" && d && r.lap_start > 0)
        d.tyres.push([r.lap_start, r.compound, r.tyre_age_at_start]);
      if (!Number.isFinite(t)) continue;
      if (key === "race_control" && r.message)
        feed.control.push([t, r.message, r.lap_number]);
      if (key === "weather")
        feed.weather.push([
          t,
          r.air_temperature,
          r.track_temperature,
          r.rainfall,
        ]);
      if (!d) continue;
      switch (key) {
        case "position":
          if (r.position > 0) d.positions.push([t, r.position]);
          break;
        case "intervals":
          d.gaps.push([t, r.gap_to_leader, r.interval]);
          break;
        case "laps":
          d.laps.push([
            t,
            r.lap_number,
            r.lap_duration,
            r.duration_sector_1,
            r.duration_sector_2,
            r.duration_sector_3,
          ]);
          break;
        case "car_data":
          if ([r.speed, r.n_gear, r.rpm].every(Number.isFinite))
            d.cars.push([
              t,
              r.speed,
              r.n_gear,
              r.rpm,
              pedal(r.throttle),
              pedal(r.brake),
              r.drs,
            ]);
          break;
        case "location":
          if (Number.isFinite(r.x) && Number.isFinite(r.y) && (r.x || r.y))
            d.locations.push([t, r.x, r.y]);
          break;
      }
    }
  }
  for (const series of [
    feed.control,
    feed.weather,
    ...feed.drivers.flatMap((d) => [
      d.cars,
      d.positions,
      d.laps,
      d.locations,
      d.gaps,
      d.tyres,
    ]),
  ])
    series.sort((a, b) => a[0] - b[0]);
  return feed;
}

// Find the latest sample at/before the display clock. Never read ahead of TV delay.
export function at<T extends [number, ...unknown[]]>(
  series: T[],
  clock: number,
): T | undefined {
  let a = 0,
    b = series.length;
  while (a < b) {
    const mid = (a + b) >>> 1;
    if (series[mid][0] <= clock) a = mid + 1;
    else b = mid;
  }
  return series[a - 1];
}
export function gridAt(feed: Feed, time: number) {
  return feed.drivers
    .map((d) => {
      const pos = at(d.positions, time)?.[1];
      const laps = d.laps;
      const lap = at(laps, time);
      const previous = lap && at(laps, lap[0] - 1);
      const last = lap?.[2] && lap[0] + 1000 * lap[2] <= time ? lap : previous;
      const tyre = lap && at(d.tyres, lap[1]);
      const sample = at(d.cars, time),
        xy = at(d.locations, time),
        gaps = at(d.gaps, time);
      const car = sample && time - sample[0] < 3500 ? sample : undefined;
      const point = xy && time - xy[0] < 3500 ? xy : undefined;
      const gap =
        gaps && time - gaps[0] < 18000 && pos !== 1 ? gaps : undefined;
      return {
        d,
        pos,
        lap: lap?.[1],
        last,
        compound: tyre?.[1],
        age: tyre?.[2] != null ? lap[1] - tyre[0] + tyre[2] + 1 : null,
        car,
        point,
        gap,
      };
    })
    .sort((a, b) => (a.pos ?? 100) - (b.pos ?? 100));
}
export type Entry = ReturnType<typeof gridAt>[number];
export function gapText(n: string | number | null | undefined) {
  if (n == null) return "—";
  return typeof n === "number" ? (n >= 0 ? "+" : "") + n.toFixed(3) : n;
}
export function lapText(s: number | undefined | null) {
  if (!s) return "—";
  const ms = Math.round(s * 1000);
  return (
    Math.floor(ms / 60000) +
    ":" +
    ((ms % 60000) / 1000).toFixed(3).padStart(6, "0")
  );
}

export const windowMs = 175000;
export function mergeFast<T extends [number, ...unknown[]]>(
  old: T[],
  next: T[],
  cutoff: number,
): T[] {
  const start = next[0]?.[0] ?? Infinity;
  return old.filter((r) => r[0] >= cutoff && r[0] < start).concat(next);
}
export function mergeFeed(previous: Feed | undefined, next: Feed, now: number) {
  if (previous?.key !== next.key) return next;
  const drivers = next.drivers.map((d) => {
    const old = previous.drivers.find((p) => p.number === d.number);
    if (!old) return d;
    return {
      ...d,
      cars: mergeFast(old.cars, d.cars, now - windowMs),
      locations: mergeFast(old.locations, d.locations, now - windowMs),
      gaps: mergeFast(old.gaps, d.gaps, now - windowMs),
    };
  });
  return { ...next, drivers };
}
