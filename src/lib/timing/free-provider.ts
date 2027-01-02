import { schedule, decodeCalendar } from "./schedule";
import {
  mergeSnapshot,
  channels,
  combine,
  compatible,
  decodeDash,
  decodeEvent,
  decodeHooks,
  type Snapshot,
  type SessionBoard,
  type SourceState,
} from "./session";

const api = "https://api.racehooks.io/v1";
type Source = {
  next: number;
  at?: number;
  data?: Snapshot;
  state?: SourceState;
};
function retryTime(value: string | null) {
  if (!value) return 0;
  const n = Number(value);
  if (!Number.isFinite(n)) return Date.parse(value) || 0;
  return n > 1e12 ? n : n > 1e9 ? n * 1000 : Date.now() + n * 1000;
}
function check(r: Response, s: Source) {
  const reset = retryTime(r.headers.get("X-RateLimit-Reset"));
  if (r.headers.get("X-RateLimit-Remaining") === "0" || r.status === 429) {
    s.next = Math.max(
      s.next,
      reset + 1000,
      retryTime(r.headers.get("Retry-After")),
      Date.now() + 60000,
    );
  }
  if (!r.ok) {
    if (r.status === 401 || r.status === 403) {
      s.state = "credentials";
      s.next = Math.max(s.next, Date.now() + 300000);
    } else s.state = r.status === 429 ? "limited" : "unavailable";
    throw Error("Upstream unavailable");
  }
}
async function json(url: string, source: Source, options: RequestInit) {
  const r = await fetch(url, {
    ...options,
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
    redirect: "error",
  });
  check(r, source);
  return r.json();
}

// A streaming fetch may split UTF-8 code points and event boundaries across reads.
export async function consume(
  body: ReadableStream<Uint8Array>,
  receive: (event: Record<string, any>) => void,
) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return;
      buffer += value;
      if (buffer.length > 512000) throw Error("Frame too large");
      const frames = buffer.split(/\r?\n\r?\n/);
      buffer = frames.pop();
      for (const frame of frames) {
        const lines = frame.split(/\r?\n/);
        const event = lines
          .find((l) => l.startsWith("event:"))
          ?.slice(6)
          .trim();
        if (event === "idle") return;
        if (event === "ping") continue;
        const data = lines
          .filter((l) => l.startsWith("data:"))
          .map((l) => l.slice(5).trimStart())
          .join("\n");
        if (!data) continue;
        try {
          const row = JSON.parse(data);
          receive({ ...row, feed: row.feed ?? event });
        } catch {
          /* ignore malformed event */
        }
      }
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
}

// One demand-driven poller and stream for all viewers in this Node process.
export class FreeProvider {
  private hooks: Source = { next: 0 };
  private dash: Source = { next: 0 };
  private stream: Source = { next: 0 };
  private pending?: Promise<void>;
  private token = "";
  private expiry = 0;
  private controller?: AbortController;
  private lease?: ReturnType<typeof setTimeout>;
  private dashConflict = false;
  private streamId?: string;
  private events = new Map<string, { time: number; value: Snapshot }>();
  private calendarSource: Source = { next: 0 };
  private calendarData = schedule;
  private calendarRequest?: Promise<typeof schedule>;
  async calendar() {
    if (this.calendarRequest) return this.calendarRequest;
    const source = this.calendarSource;
    if (
      !process.env.RACEHOOKS_CLIENT_ID ||
      !process.env.RACEHOOKS_CLIENT_SECRET ||
      Date.now() < source.next
    )
      return this.calendarData;
    this.calendarRequest = (async () => {
      source.next = Date.now() + 300000;
      try {
        const token = await this.authorize(source);
        const response = await json(
          api + "/events?season=" + schedule.year + "&order=asc&limit=40",
          source,
          { headers: { Authorization: "Bearer " + token } },
        );
        const updated = decodeCalendar(
          (response.data ?? response).events,
          schedule.year,
        );
        this.calendarData = updated;
        const raceDay = updated.races.some(
          (r) => Math.abs(Date.parse(r.date) - Date.now()) < 6 * 3600000,
        );
        if (!raceDay) source.next = Math.max(source.next, Date.now() + 3600000);
      } catch {
        if (source.state === "credentials") this.expiry = 0;
        // A failed refresh keeps the last dated schedule.
      }
      return this.calendarData;
    })().finally(() => {
      this.calendarRequest = undefined;
    });
    return this.calendarRequest;
  }
  private authorizing?: Promise<string>;
  private async authorize(source = this.hooks) {
    if (Date.now() < this.expiry) return this.token;
    return (this.authorizing ??= this.requestToken(source).finally(() => {
      this.authorizing = undefined;
    }));
  }
  private async requestToken(source: Source) {
    if (Date.now() < this.expiry) return this.token;
    const result = await json(api + "/oauth", source, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        client_id: process.env.RACEHOOKS_CLIENT_ID,
        client_secret: process.env.RACEHOOKS_CLIENT_SECRET,
        grant_type: "client_credentials",
      }),
    });
    if (!result.access_token) throw Error("Missing token");
    this.token = result.access_token;
    this.expiry =
      Date.now() +
      Math.max(1, (Number(result.expires_in) || 43200) - 120) * 1000;
    return this.token;
  }
  private async poll(
    s: Source,
    interval: number,
    load: () => Promise<Snapshot | null>,
  ) {
    if (Date.now() < s.next) return;
    s.next = Date.now() + interval;
    s.state = "unavailable";
    try {
      const data = await load();
      s.at = Date.now();
      s.data = data ?? undefined;
      s.state = data ? "active" : "idle";
      if (!data) s.next = Math.max(s.next, Date.now() + 24000);
    } catch {
      if (s === this.hooks && (s.state as SourceState) === "credentials")
        this.expiry = 0;
      s.data = undefined;
      s.next = Math.max(s.next, Date.now() + 20000);
    }
  }
  private stop() {
    clearTimeout(this.lease);
    this.controller?.abort();
    this.controller = undefined;
    this.stream = { next: 0 };
    this.streamId = undefined;
    this.events.clear();
  }
  private listen(id?: string) {
    clearTimeout(this.lease);
    this.lease = setTimeout(() => this.stop(), 35000);
    this.lease.unref?.();
    if (this.controller || Date.now() < this.stream.next) return;
    const controller = (this.controller = new AbortController());
    const stream = this.stream;
    let watchdog: ReturnType<typeof setTimeout>;
    const renew = () => {
      clearTimeout(watchdog);
      watchdog = setTimeout(() => controller.abort(), 150000);
      watchdog.unref?.();
    };
    renew();
    void fetch(api + "/stream?feeds=" + channels.join(","), {
      headers: {
        Authorization: "Bearer " + this.token,
        Accept: "text/event-stream",
      },
      cache: "no-store",
      redirect: "error",
      signal: controller.signal,
    })
      .then(async (r) => {
        check(r, stream);
        if (
          !r.body ||
          !r.headers.get("content-type")?.includes("text/event-stream")
        )
          throw Error("No stream");
        stream.state = "active";
        await consume(r.body, (frame) => {
          if (
            controller.signal.aborted ||
            typeof frame.sessionId !== "string" ||
            ((id || this.streamId) &&
              frame.sessionId !== (id || this.streamId)) ||
            !channels.includes(frame.feed)
          )
            return;
          renew();
          const time = Date.parse(frame.utc);
          if (
            !Number.isFinite(time) ||
            time > Date.now() + 30000 ||
            time < Date.now() - 300000 ||
            time <= (this.events.get(frame.feed)?.time ?? 0)
          )
            return;
          this.streamId = frame.sessionId;
          this.events.set(frame.feed, {
            time,
            value: mergeSnapshot(
              this.events.get(frame.feed)?.value ?? {},
              decodeEvent(frame),
            ),
          });
        });
      })
      .catch(() => {})
      .finally(() => {
        clearTimeout(watchdog);
        if (controller !== this.controller) return;
        this.controller = undefined;
        if (stream.state === "active" || !stream.state)
          stream.state = "unavailable";
        stream.next = Math.max(stream.next, Date.now() + 30000);
      });
  }
  private async refresh() {
    const key = process.env.F1DASH_API_KEY;
    const old = this.hooks.data?.id || this.streamId;
    const oldDash = this.dash.at;
    const jobs: Promise<void>[] = [];
    if (process.env.RACEHOOKS_CLIENT_ID && process.env.RACEHOOKS_CLIENT_SECRET)
      jobs.push(
        this.poll(this.hooks, 8000, async () => {
          const token = await this.authorize();
          return decodeHooks(
            await json(api + "/live/context", this.hooks, {
              headers: { Authorization: "Bearer " + token },
            }),
          );
        }),
      );
    if (key)
      jobs.push(
        this.poll(this.dash, 121000, async () =>
          decodeDash(
            await json("https://f1dash.net/api/free/live?type=all", this.dash, {
              headers: { "X-API-Key": key },
            }),
          ),
        ),
      );
    await Promise.all(jobs);
    const id = this.hooks.data?.id;
    if (this.dash.at !== oldDash) this.dashConflict = false;
    else if (
      this.dash.data &&
      old &&
      ((id && old !== id) || this.hooks.state === "idle")
    )
      this.dashConflict = true;
    if (!this.hooks.data || (id && old && old !== id)) this.stop();
    if (this.hooks.data && process.env.RACEHOOKS_STREAM !== "off")
      this.listen(id);
  }
  async read(): Promise<SessionBoard | undefined> {
    this.pending ??= this.refresh().finally(() => {
      this.pending = undefined;
    });
    await this.pending;
    const h = this.hooks,
      d = this.dash;
    if (!h.state && !d.state) return;
    const expiredH = h.data && Date.now() - h.at > 30000;
    const expiredD = d.data && Date.now() - d.at > 150000;
    const context =
      h.data && !expiredH
        ? { ...h.data, id: h.data.id || this.streamId }
        : undefined;
    if (context) {
      for (const [feed, { time, value }] of this.events) {
        if (feed === "weather.data" && Date.now() - time > 240000) continue;
        if (feed === "driver.list" && context.drivers?.some((row) => row.place))
          continue;
        for (const [k, v] of Object.entries(value)) {
          if (
            v == null ||
            (time < h.at &&
              context[k] != null &&
              feed !== "weather.data" &&
              feed !== "driver.list")
          )
            continue;
          context[k] =
            k === "drivers" ? mergeSnapshot(context, value).drivers : v;
        }
      }
    }
    const conflict =
      d.data &&
      (this.dashConflict || (context && !compatible(context, d.data)));
    const dash = conflict || expiredD ? undefined : d.data;
    return {
      ...combine(context, dash),
      hooks: expiredH ? "stale" : h.state,
      dash: expiredD ? "stale" : conflict ? "mismatch" : d.state,
      stream: this.stream.state,
      hooksAt: h.at,
      dashAt: d.at,
      active: !!(context || dash),
    };
  }
}
