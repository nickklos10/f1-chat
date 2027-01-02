// Free feeds contain snapshots and session events. Never pass them through
// the full telemetry interpolator or treat XY coordinates as a leaderboard.
export type SourceState =
  | "idle"
  | "active"
  | "limited"
  | "credentials"
  | "unavailable"
  | "stale"
  | "mismatch";
export type DriverInfo = {
  number: number;
  code?: string;
  name?: string;
  team?: string;
  color?: string;
  place?: number;
};
export type MapPoint = {
  number: number;
  x: number;
  y: number;
  status?: string;
};
export type Conditions = {
  air?: number;
  track?: number;
  wind?: number;
  rain?: boolean;
  humidity?: number;
  direction?: number;
  pressure?: number;
};
export type Bulletin = { text: string; utc?: string; lap?: number };
export type Snapshot = {
  id?: string;
  title?: string;
  kind?: string;
  status?: string;
  flag?: string;
  lap?: number;
  total?: number;
  segment?: string;
  drivers?: DriverInfo[];
  weather?: Conditions;
  weatherAt?: number;
  points?: MapPoint[];
  messages?: Bulletin[];
};
export type SessionBoard = Snapshot & {
  hooks?: SourceState;
  dash?: SourceState;
  stream?: SourceState;
  hooksAt?: number;
  dashAt?: number;
  active: boolean;
};

type Row = Record<string, any>;
const word = (v: unknown) =>
  typeof v === "string" ? v.trim().slice(0, 100) || undefined : undefined;
const num = (v: unknown) =>
  (typeof v === "number" || (typeof v === "string" && v.trim())) &&
  Number.isFinite(+v)
    ? +v
    : undefined;
const count = (v: unknown) => {
  const n = num(v);
  return Number.isInteger(n) && n >= 0 && n <= 999 ? n : undefined;
};
const entries = (v: unknown) =>
  v && typeof v === "object"
    ? Object.entries(v as Record<string, Row>)
        .slice(0, 100)
        .filter(([, item]) => item && typeof item === "object")
    : [];
function flag(value: any) {
  const v =
    value?.status ?? value?.Status ?? value?.message ?? value?.Message ?? value;
  const names: Record<string, string> = {
    "1": "Clear",
    "2": "Yellow",
    "4": "Safety car",
    "5": "Red flag",
    "6": "Virtual safety car",
    "7": "VSC ending",
    green: "Clear",
    clear: "Clear",
    yellow: "Yellow",
    sc: "Safety car",
    red: "Red flag",
    vsc: "Virtual safety car",
    vsc_ending: "VSC ending",
  };
  return Object.hasOwn(names, String(v).toLowerCase())
    ? names[String(v).toLowerCase()]
    : word(v);
}
function roster(value: any, frozen = false) {
  const rows: DriverInfo[] = [];
  for (const [key, d] of entries(value)) {
    const number = count(
      d.number ??
        d.driverNumber ??
        d.racingNumber ??
        d.RacingNumber ??
        (!Array.isArray(value) ? key : undefined),
    );
    if (!number || rows.some((row) => row.number === number)) continue;
    const color = word(
      d.TeamColour ?? d.teamColour ?? d.teamColor ?? d.color,
    )?.replace(/^#/, "");
    rows.push({
      number,
      code: word(d.tla ?? d.code ?? d.Tla)?.slice(0, 3),
      name: word(d.name ?? d.fullName),
      team: word(d.team ?? d.teamName),
      color: /^[0-9a-f]{6}$/i.test(color || "") ? "#" + color : undefined,
      place: frozen ? count(d.position ?? d.pos) : undefined,
    });
  }
  return rows.length ? rows : undefined;
}
function conditions(w: Row) {
  if (!w) return;
  const data = {
    air: num(w.airTempC ?? w.airTemp),
    track: num(w.trackTempC ?? w.trackTemp),
    humidity: num(w.humidity),
    wind: num(w.windSpeed),
    direction: num(w.windDirection),
    pressure: num(w.pressure),
    rain: typeof w.rainfall === "boolean" ? w.rainfall : undefined,
  };
  return Object.values(data).some((v) => v !== undefined) ? data : undefined;
}
function messages(raw: any) {
  const rows = raw?.Messages ?? raw?.messages ?? raw;
  if (!rows || typeof rows !== "object") return;
  const list: Bulletin[] = [];
  for (const row of Object.values(rows).slice(-40) as Row[]) {
    const text =
      typeof row === "string"
        ? row
        : (row?.Message ?? row?.message ?? row?.text);
    if (typeof text !== "string" || !text.trim()) continue;
    // Some race-control Utc values omit Z. Do not interpret those as server-local time.
    const utc = row.Utc ?? row.utc;
    const t = Date.parse(
      typeof utc === "string" &&
        /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d+)?$/.test(utc)
        ? utc + "Z"
        : (utc ?? row.timestamp),
    );
    list.push({
      text: text.slice(0, 400),
      lap: count(row.Lap ?? row.lap),
      utc: Number.isFinite(t) ? new Date(t).toISOString() : undefined,
    });
  }
  return list.length ? list : undefined;
}
export function decodeDash(body: Row): Snapshot | null {
  if (body?.live === false) return null;
  const d = body?.data;
  if (body?.live !== true || !d || typeof d !== "object")
    throw Error("Invalid F1Dash snapshot");
  const s = d.sessionInfo ?? d.session_info ?? d.session ?? {};
  const points: MapPoint[] = [];
  for (const [key, p] of entries(d.positions)) {
    const number = count(key),
      x = num(p.X ?? p.x),
      y = num(p.Y ?? p.y);
    if (number && x != null && y != null && (x !== 0 || y !== 0))
      points.push({ number, x, y, status: word(p.Status ?? p.status) });
  }
  return {
    title: word(
      s.Meeting?.Name ?? s.meeting?.name ?? s.eventName ?? s.meetingName,
    ),
    kind: word(s.Name ?? s.name ?? s.type),
    status: word(s.Status ?? s.status),
    flag: flag(d.trackStatus ?? d.track_status),
    points,
    messages: messages(
      d.messages ?? d.raceControlMessages ?? d.raceControl ?? d.race_control,
    ),
  };
}
export function decodeHooks(body: Row): Snapshot | null {
  const outer = body?.data ?? body;
  const d = outer?.context ? { ...outer, ...outer.context } : outer;
  if (d?.active === false) return null;
  if (d?.active !== true) throw Error("Invalid RaceHooks snapshot");
  const s = d.session ?? {};
  const status = word(d.sessionStatus ?? s.status ?? d.status);
  const frozen =
    d.frozenClassification ??
    d.classification?.drivers ??
    d.classification ??
    (d.frozen === true || /finished|finalised|ended/i.test(status || "")
      ? d.drivers
      : undefined);
  return {
    id: word(
      d.sessionId ??
        s.sessionId ??
        s.id ??
        (typeof s === "string" ? s : undefined),
    ),
    title: word(d.eventName ?? d.meetingName ?? s.eventName ?? s.meetingName),
    kind: word(d.sessionType ?? s.type ?? s.name),
    status,
    flag: flag(d.flag ?? d.trackStatus ?? s.flag),
    lap: count(
      d.currentLap ??
        d.lapCount?.currentLap ??
        d.lap?.current ??
        d.lap ??
        s.currentLap,
    ),
    total: count(
      d.totalLaps ?? d.lapCount?.totalLaps ?? d.lap?.total ?? s.totalLaps,
    ),
    segment: word(d.qualifyingSegment ?? d.segment),
    drivers: roster(frozen, true) ?? roster(d.drivers),
    weather: conditions(d.weather),
    messages: messages(d.raceControlMessages ?? d.messages ?? d.raceControl),
  };
}
export const channels = [
  "session.status",
  "session.track-status",
  "session.lap-count",
  "weather.data",
  "driver.list",
];
export function decodeEvent(frame: Row): Snapshot {
  const d = frame.data ?? {};
  switch (frame.feed) {
    case "session.status":
      return { status: word(d.status) };
    case "session.track-status":
      return { flag: flag(d) };
    case "session.lap-count":
      return { lap: count(d.currentLap), total: count(d.totalLaps) };
    case "weather.data":
      return { weather: conditions(d), weatherAt: Date.parse(frame.utc) };
    case "driver.list":
      return { drivers: roster(frame.drivers ?? d.drivers) };
    default:
      return {};
  }
}

export function compatible(a: Snapshot, b: Snapshot) {
  const kind = (s: string) =>
    s
      .toLowerCase()
      .replace(/^r$/, "race")
      .replace(/^q$/, "qualifying")
      .replace(/^s$/, "sprint")
      .replace(/^(free )?practice /, "fp")
      .replace(/[^a-z0-9]/g, "");
  const title = (s: string) => kind(s.replace(/grand prix|\bgp\b/gi, ""));
  return !(
    (a.kind && b.kind && kind(a.kind) !== kind(b.kind)) ||
    (a.title && b.title && title(a.title) !== title(b.title))
  );
}
export function combine(h: Snapshot = {}, d: Snapshot = {}): Snapshot {
  const messages = [...(h.messages ?? []), ...(d.messages ?? [])].sort((a, b) =>
    (b.utc || "").localeCompare(a.utc || ""),
  );
  const seen = new Set<string>();
  return {
    ...h,
    title: h.title || d.title,
    kind: h.kind || d.kind,
    flag: h.flag || d.flag,
    status: h.status || d.status,
    points: d.points,
    messages: messages
      .filter((m) => {
        const key = [m.text, m.lap, m.utc].join("|");
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      })
      .slice(0, 12),
  };
}

// RaceHooks sends partial rosters and may send zero when a lap total is unchanged.
export function mergeSnapshot(previous: Snapshot, patch: Snapshot): Snapshot {
  const defined = (row: object) =>
    Object.fromEntries(Object.entries(row).filter(([, v]) => v != null));
  const result: Snapshot = { ...previous, ...defined(patch) };
  if (previous.total && !patch.total) result.total = previous.total;
  if (patch.drivers) {
    const drivers = new Map(previous.drivers?.map((d) => [d.number, d]));
    for (const d of patch.drivers)
      drivers.set(d.number, {
        number: d.number,
        ...drivers.get(d.number),
        ...defined(d),
      });
    result.drivers = [...drivers.values()];
  }
  if (patch.messages) result.messages = combine(previous, patch).messages;
  return result;
}

export function elapsed(ms: number) {
  return [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
    .map((n) => String(n).padStart(2, "0"))
    .join(":");
}
