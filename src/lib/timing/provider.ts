import {
  type Channel,
  type Feed,
  type LiveResponse,
  type Tables,
  type RecordRow,
  mergeFeed,
  normalize,
  windowMs,
} from "./feed";

const base = "https://api.openf1.org";
const schedule: Record<Channel, number> = {
  drivers: 75000,
  position: 0,
  car_data: 0,
  location: 0,
  intervals: 0,
  laps: 11000,
  race_control: 16000,
  stints: 31000,
  weather: 56000,
};
const incremental = new Set(["position", "race_control", "weather"]);
const fast = new Set(["car_data", "location", "intervals"]);

class ProviderError extends Error {
  constructor(readonly state: LiveResponse["state"]) {
    super(state);
  }
}

// One upstream consumer per server process. No browser-selected session IDs or URLs.
export class TimingProvider {
  private token = "";
  private expiry = 0;
  private session?: RecordRow;
  private checked = 0;
  private resynced: Partial<Record<Channel, number>> = {};
  private raw: Tables = {};
  private updated: Partial<Record<Channel, number>> = {};
  private current?: LiveResponse;
  private pending?: Promise<LiveResponse>;
  private nextPoll = 0;
  private blockedUntil = 0;
  private requests: number[] = [];
  private async request(path: string, init: RequestInit) {
    if (Date.now() < this.blockedUntil) throw new ProviderError("limited");
    const response = await fetch(base + path, {
      ...init,
      cache: "no-store",
      signal: AbortSignal.timeout(10000),
    });
    if (response.status === 429) {
      this.blockedUntil =
        Date.now() +
        Math.max(30, Number(response.headers.get("Retry-After")) || 60) * 1000;
      throw new ProviderError("limited");
    }
    if ([401, 403].includes(response.status)) {
      this.expiry = 0;
      throw new ProviderError("credentials");
    }
    if (!response.ok) throw new ProviderError("unavailable");
    return response.json();
  }
  private async authorize() {
    const {
      OPENF1_USERNAME: username,
      OPENF1_PASSWORD: password,
      OPENF1_ACCESS_TOKEN,
    } = process.env;
    if (OPENF1_ACCESS_TOKEN) return OPENF1_ACCESS_TOKEN;
    if (!username || !password) throw new ProviderError("unconfigured");
    if (Date.now() >= this.expiry) {
      const result = await this.request("/token", {
        method: "POST",
        body: new URLSearchParams({ username, password }),
      });
      if (!result.access_token) throw new ProviderError("credentials");
      this.token = result.access_token;
      this.expiry =
        Date.now() +
        Math.max(0, (Number(result.expires_in) || 3600) - 90) * 1000;
    }
    return this.token;
  }
  private async load(): Promise<LiveResponse> {
    const now = Date.now();
    const token = await this.authorize();
    const get = async (path: string): Promise<RecordRow[]> => {
      // Bound even simultaneous cold starts and retries inside this process.
      this.requests = this.requests.filter((t) => t > Date.now() - 60000);
      if (this.requests.length >= 58) throw new ProviderError("limited");
      const burst = this.requests.filter((t) => t > Date.now() - 1050);
      if (burst.length >= 5) {
        await new Promise((resolve) =>
          setTimeout(resolve, 1060 - (Date.now() - burst[0])),
        );
        return get(path);
      }
      this.requests.push(Date.now());
      const rows = await this.request("/v1/" + path, {
        headers: { Authorization: "Bearer " + token },
      });
      if (!Array.isArray(rows)) throw new ProviderError("unavailable");
      return rows;
    };
    if (!this.session || now - this.checked >= 45000) {
      const [latest] = await get("sessions?session_key=latest");
      if (
        !latest ||
        !Number.isInteger(latest.session_key) ||
        !Number.isFinite(Date.parse(latest.date_end))
      )
        throw new ProviderError("unavailable");
      if (latest.session_key !== this.session?.session_key) {
        this.raw = {};
        this.resynced = {};
        this.updated = {};
        this.current = undefined;
      }
      this.session = latest;
      this.checked = now;
    }
    const s = this.session;
    if (
      s.is_cancelled ||
      Date.parse(s.date_start) > now ||
      Date.parse(s.date_end) + 300000 < now
    )
      return { state: "inactive", now };
    const due = (Object.keys(schedule) as Channel[]).filter(
      (k) => !this.updated[k] || now - this.updated[k] >= schedule[k],
    );
    const missing: string[] = [];
    const data: Tables = { ...this.raw };
    // Stagger requests to stay below OpenF1's six requests per second.
    for (let i = 0; i < due.length; i += 4) {
      const chunk = due.slice(i, i + 4);
      const settled = await Promise.allSettled(
        chunk.map(async (key) => {
          const since = Math.max(
            now - windowMs,
            (this.updated[key] || 0) - 12000,
          );
          // Sparse event channels need a pre-window value to anchor TV delay.
          // Reconcile the complete channel periodically for late corrections.
          const append =
            incremental.has(key) &&
            !!this.raw[key] &&
            now - this.resynced[key] < 120000 &&
            now - this.updated[key] < windowMs;
          const window =
            fast.has(key) || append
              ? "&date%3E=" +
                encodeURIComponent(new Date(since).toISOString().slice(0, -1))
              : "";
          const rows = await get(
            key + "?session_key=" + s.session_key + window,
          );
          if (append) {
            const older = this.raw[key].filter(
              (row) => Date.parse(row.date) < since,
            );
            data[key] = older.concat(rows);
          } else {
            data[key] = rows;
            this.resynced[key] = now;
          }
          if (!fast.has(key)) {
            this.raw[key] = data[key];
            this.updated[key] = now;
          }
        }),
      );
      for (const [j, result] of settled.entries()) {
        if (result.status === "rejected") {
          if (
            result.reason instanceof ProviderError &&
            ["credentials", "limited"].includes(result.reason.state)
          )
            throw result.reason;
          missing.push(chunk[j]);
        }
      }
    }
    const feed = mergeFeed(this.current?.feed, normalize(s, data), now);
    if (!feed.drivers.length) throw new ProviderError("unavailable");
    for (const key of ["car_data", "location", "intervals"] as const)
      if (data[key]?.length) this.updated[key] = now;
    const sample = Math.max(
      0,
      ...feed.drivers.map((d) => d.cars.at(-1)?.[0] || 0),
    );
    const active = sample > Date.now() - 22000 && sample <= Date.now() + 2000;
    return {
      state: active ? "active" : "waiting",
      now: Date.now(),
      feed,
      sample,
      missing,
    };
  }
  async read() {
    if (!this.pending && Date.now() >= this.nextPoll) {
      this.nextPoll = Date.now() + 5700;
      this.pending = this.load()
        .catch((error): LiveResponse => {
          const state =
            error instanceof ProviderError ? error.state : "unavailable";
          this.nextPoll = Math.max(
            Date.now() + (state === "unavailable" ? 12000 : 30000),
            this.blockedUntil,
          );
          this.updated = {};
          this.raw = {};
          return { state, now: Date.now() };
        })
        .then((result) => {
          if (result.state === "inactive") this.nextPoll = Date.now() + 30000;
          this.current = result;
          return result;
        })
        .finally(() => {
          this.pending = undefined;
        });
    }
    return this.pending ?? this.current;
  }
}

// Include pre-window anchors for the delayed playhead, even on a cold join.
function tail<T extends [number, ...unknown[]]>(
  series: T[],
  start: number,
  anchors: number,
) {
  const first = series.findIndex((row) => row[0] >= start);
  return series.slice(
    Math.max(0, (first < 0 ? series.length : first) - anchors),
  );
}

export function delta(feed: Feed, since: number, now = feed.end): Feed {
  const cutoff = now - windowMs;
  const drivers = feed.drivers.map((d) => ({
    ...d,
    positions: tail(d.positions, cutoff, 1),
    laps: tail(d.laps, cutoff, 2),
    cars: tail(d.cars, since, 0),
    locations: tail(d.locations, since, 0),
    gaps: tail(d.gaps, since, 0),
  }));
  return {
    ...feed,
    drivers,
    control: tail(feed.control, cutoff, 5),
    weather: tail(feed.weather, cutoff, 1),
  };
}

export function forViewer(
  result: LiveResponse,
  session: number,
  since: number,
) {
  const { feed, now } = result;
  if (!feed || result.state !== "active") return { ...result, feed: undefined };
  const known = session === feed.key && since <= now && since > now - 120000;
  if (known && since === now) return null;
  return {
    ...result,
    feed: delta(feed, known ? since - 14000 : now - windowMs, now),
  };
}
