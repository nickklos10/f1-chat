const { test } = require("node:test");
const assert = require("node:assert/strict");
const { FreeProvider, consume } = require("../src/lib/timing/free-provider");
const {
  decodeDash,
  decodeHooks,
  decodeEvent,
  compatible,
} = require("../src/lib/timing/session");
const info = { Name: "Race", Meeting: { Name: "Italian Grand Prix" } };
const control = {
  Utc: "2026-09-01T14:00:00Z",
  Message: "TRACK CLEAR",
  Lap: 10,
};
const dash = {
  live: true,
  data: {
    positions: {
      4: { X: 102, Y: 200, Status: "OnTrack" },
      44: { X: null, Y: 2 },
      16: { X: 0, Y: 0 },
    },
    sessionInfo: info,
    trackStatus: { Status: "1" },
    messages: [control],
    key: "private",
  },
};
const context = {
  active: true,
  sessionId: "2026-italy_r",
  sessionType: "r",
  currentLap: 10,
  totalLaps: 53,
  flag: "yellow",
  messages: [control],
  drivers: [{ number: "4", name: "Lando Norris", position: 2, tla: "NOR" }],
};
function setup(t, serve) {
  const env = process.env;
  process.env = {
    ...env,
    RACEHOOKS_CLIENT_ID: "example",
    RACEHOOKS_CLIENT_SECRET: "private",
    F1DASH_API_KEY: "private",
    RACEHOOKS_STREAM: "off",
  };
  t.after(() => {
    process.env = env;
  });
  let now = Date.now();
  t.mock.method(Date, "now", () => now);
  const calls = [];
  t.mock.method(global, "fetch", async (url, opts) => {
    calls.push(url);
    assert.equal(opts.redirect, "error");
    if (url.endsWith("/oauth")) {
      assert.equal(JSON.parse(opts.body).client_secret, "private");
      return Response.json({ access_token: "server-only", expires_in: 43200 });
    }
    if (url.includes("f1dash.net"))
      assert.equal(opts.headers["X-API-Key"], "private");
    else assert.equal(opts.headers.Authorization, "Bearer server-only");
    return serve(url);
  });
  return {
    provider: new FreeProvider(),
    advance: (ms) => {
      now += ms;
    },
    calls,
  };
}
test("no configuration makes no requests", async (t) => {
  const { provider, calls } = setup(t);
  delete process.env.RACEHOOKS_CLIENT_ID;
  delete process.env.F1DASH_API_KEY;
  assert.equal(await provider.read(), undefined);
  assert.equal(calls.length, 0);
});
test("shared snapshots respect both hourly ceilings, deduplicate control and keep keys server-side", async (t) => {
  const { provider, advance, calls } = setup(t, (url) =>
    Response.json(url.includes("f1dash.net") ? dash : { data: context }),
  );
  const boards = await Promise.all(
    Array.from({ length: 100 }, () => provider.read()),
  );
  assert.equal(calls.length, 3);
  const board = boards[0];
  assert.equal(board.title, "Italian Grand Prix");
  assert.equal(board.flag, "Yellow");
  assert.equal(board.lap, 10);
  assert.equal(board.messages.length, 1);
  assert.equal(board.drivers[0].place, undefined);
  assert.deepEqual(board.points, [
    { number: 4, x: 102, y: 200, status: "OnTrack" },
  ]);
  assert.doesNotMatch(JSON.stringify(boards), /server-only|private/);
  for (let i = 0; i < 3599; i++) {
    advance(1000);
    await provider.read();
  }
  assert.equal(calls.filter((url) => url.includes("f1dash.net")).length, 30);
  assert.ok(calls.filter((url) => url.includes("racehooks.io")).length <= 600);
  assert.equal(calls.filter((url) => url.endsWith("/oauth")).length, 1);
});
test("a session change evicts old map and messages until the next eligible snapshot", async (t) => {
  let session = context;
  const { provider, advance } = setup(t, (url) =>
    Response.json(url.includes("f1dash.net") ? dash : session),
  );
  assert.equal((await provider.read()).points.length, 1);
  session = { active: true, sessionId: "2026-brazil_r", sessionType: "r" };
  advance(8500);
  const next = await provider.read();
  assert.equal(next.dash, "mismatch");
  assert.equal(next.points, undefined);
  assert.equal(next.messages.length, 0);
  assert.equal(compatible({ kind: "Q" }, { kind: "Race" }), false);
});
test("one source can fail or reach a limit without stopping the other", async (t) => {
  const { provider, advance, calls } = setup(t, (url) =>
    url.includes("f1dash.net")
      ? new Response(null, { status: 429, headers: { "Retry-After": "200" } })
      : Response.json(context),
  );
  const one = await provider.read();
  assert.ok(one.active);
  assert.equal(one.dash, "limited");
  advance(140000);
  assert.equal((await provider.read()).lap, 10);
  assert.equal(calls.filter((url) => url.includes("f1dash.net")).length, 1);
  advance(61000);
  await provider.read();
  assert.equal(calls.filter((url) => url.includes("f1dash.net")).length, 2);
});
test("expired data isn't kept live during backoff or auth failure", async (t) => {
  const { provider, advance } = setup(t, (url) =>
    url.includes("f1dash.net")
      ? Response.json(dash, {
          headers: { "X-RateLimit-Remaining": "0", "X-RateLimit-Reset": "300" },
        })
      : new Response("", { status: 401 }),
  );
  const one = await provider.read();
  assert.ok(one.active);
  assert.equal(one.hooks, "credentials");
  advance(155000);
  const stale = await provider.read();
  assert.equal(stale.dash, "stale");
  assert.equal(stale.active, false);
  assert.equal(stale.points, undefined);
});
test("validate inactive, malformed, flags and frozen results", () => {
  assert.equal(decodeHooks({ data: { active: false } }), null);
  assert.equal(decodeDash({ live: false }), null);
  assert.throws(() => decodeHooks({ error: "down" }));
  assert.throws(() => decodeDash({ live: true }));
  assert.equal(decodeHooks({ ...context, frozen: true }).drivers[0].place, 2);
  assert.equal(
    decodeEvent({ feed: "session.track-status", data: { status: "4" } }).flag,
    "Safety car",
  );
  assert.equal(
    decodeEvent({ feed: "session.lap-count", data: { currentLap: 0 } }).lap,
    0,
  );
  assert.equal(
    decodeEvent({ feed: "driver.list", drivers: context.drivers }).drivers[0]
      .code,
    "NOR",
  );
});
test("SSE accepts split UTF-8 events, skips invalid frames, rejects other sessions and old updates", async (t) => {
  const raw =
    'event: ping\n\nevent: weather.data\ndata: invalid\n\nevent: driver.list\r\ndata: {"name":"Sérgio"}\r\n\r\n';
  const parsed = [];
  await consume(
    new ReadableStream({
      start(c) {
        for (const n of new TextEncoder().encode(raw))
          c.enqueue(Uint8Array.of(n));
        c.close();
      },
    }),
    (e) => parsed.push(e),
  );
  assert.deepEqual(parsed, [{ feed: "driver.list", name: "Sérgio" }]);
  const { provider, calls } = setup(t, (url) => {
    if (!url.includes("/stream?")) return Response.json(context);
    const event = (id, trackTempC, time) =>
      "event: weather.data\ndata: " +
      JSON.stringify({
        sessionId: id,
        utc: new Date(time).toISOString(),
        data: { trackTempC, rainfall: false },
      }) +
      "\n\n";
    return new Response(
      event(context.sessionId, 40, Date.now()) +
        event(context.sessionId, 32, Date.now() - 1000) +
        event("other", 51, Date.now() + 1000),
      { headers: { "Content-Type": "text/event-stream" } },
    );
  });
  delete process.env.F1DASH_API_KEY;
  delete process.env.RACEHOOKS_STREAM;
  await provider.read();
  await new Promise((resolve) => setImmediate(resolve));
  const board = await provider.read();
  assert.equal(board.weather.track, 40);
  assert.equal(board.weather.rain, false);
  assert.equal(calls.filter((u) => u.includes("/stream?")).length, 1);
});
