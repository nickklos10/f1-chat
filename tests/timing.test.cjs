const test = require("node:test");
const assert = require("node:assert/strict");
const { gridAt, mergeFeed, at, normalize } = require("../src/lib/timing/feed");
const { timingAnswer } = require("../src/lib/timing/engineer");
const { trackProjection } = require("../src/lib/timing/track");
const { TimingProvider, delta } = require("../src/lib/timing/provider");
const replay = require("../public/monza.json");
test("Monza feed supports backward seek with no future telemetry or lap results", () => {
  assert.equal(replay.drivers.length, 20);
  assert.equal(replay.end - replay.start, 300000);
  assert.ok(trackProjection(replay).trace.length > 1000);
  for (const [offset, leader] of [
    [152000, "VER"],
    [0, "NOR"],
  ]) {
    const clock = replay.start + offset;
    const grid = gridAt(replay, clock);
    assert.equal(grid[0].d.code, leader);
    assert.match(
      timingAnswer("Who leads?", grid, grid.slice(0, 2)),
      new RegExp(leader),
    );
    for (const entry of grid) {
      assert.ok(entry.car[0] <= clock);
      if (entry.last?.[2])
        assert.ok(entry.last[0] + entry.last[2] * 1000 <= clock + 100);
    }
  }
  assert.equal(at(replay.drivers[0].cars, 0), undefined);
});
test("overlap between live snapshots deduplicates, preserving TV delay and expiring old data", () => {
  const now = replay.end;
  const merged = mergeFeed(replay, delta(replay, now - 20000), now);
  for (const d of merged.drivers) {
    assert.ok(d.cars[0][0] >= now - 175000);
    assert.ok(d.cars.every(([t], i) => !i || t > d.cars[i - 1][0]));
    assert.ok(at(d.cars, now - 130000));
  }
  assert.ok(gridAt(merged, now + 5000).every((d) => !d.car && !d.point));
});
function credentials(t) {
  const saved = process.env;
  process.env = {
    ...saved,
    OPENF1_USERNAME: "demo",
    OPENF1_PASSWORD: "private",
  };
  delete process.env.OPENF1_ACCESS_TOKEN;
  t.after(() => {
    process.env = saved;
  });
}
test("no credentials, rejected credentials and rate limits never become a live feed", async (t) => {
  credentials(t);
  delete process.env.OPENF1_USERNAME;
  let status = 401;
  const mock = t.mock.method(
    global,
    "fetch",
    async () => new Response("", { status }),
  );
  assert.equal((await new TimingProvider().read()).state, "unconfigured");
  assert.equal(mock.mock.callCount(), 0);
  process.env.OPENF1_ACCESS_TOKEN = "private";
  assert.equal((await new TimingProvider().read()).state, "credentials");
  status = 429;
  const provider = new TimingProvider();
  for (let i = 0; i < 2; i++)
    assert.equal((await provider.read()).state, "limited");
  assert.equal(mock.mock.callCount(), 2);
});
test("live requests share OAuth and channels, discard foreign sessions and expose no secrets", async (t) => {
  credentials(t);
  const now = Date.now(),
    iso = (offset) => new Date(now + offset).toISOString();
  const record = { session_key: 123, date: iso(-1000), driver_number: 16 };
  const session = {
    session_key: 123,
    date_start: iso(-60000),
    date_end: iso(600000),
  };
  const data = {
    sessions: [session],
    drivers: [{ ...record, name_acronym: "LEC" }],
    car_data: [
      { ...record, speed: 210, n_gear: 6, rpm: 11000, brake: 0, throttle: 104 },
      { ...record, session_key: 124, speed: 999, n_gear: 1, rpm: 1 },
    ],
  };
  const calls = [];
  t.mock.method(global, "fetch", async (url, init) => {
    const channel = new URL(url).pathname.split("/").at(-1);
    calls.push(channel);
    if (channel === "token") {
      assert.equal(init.body.get("password"), "private");
      return Response.json({ access_token: "secret", expires_in: 3600 });
    }
    assert.equal(init.headers.Authorization, "Bearer secret");
    if (channel === "weather") return new Response("", { status: 500 });
    return Response.json(data[channel] || []);
  });
  const provider = new TimingProvider();
  const results = await Promise.all(
    Array.from({ length: 10 }, () => provider.read()),
  );
  assert.equal(calls.length, 11);
  const snapshot = results[0];
  assert.equal(snapshot.state, "active");
  assert.deepEqual(snapshot.missing, ["weather"]);
  assert.doesNotMatch(JSON.stringify(snapshot), /secret|private/);
  const cars = snapshot.feed.drivers[0].cars;
  assert.equal(cars.length, 1);
  assert.equal(cars[0][1], 210);
  assert.equal(cars[0][4], null);
  assert.equal(await provider.read(), snapshot);
  session.date_end = iso(-600000);
  assert.equal((await new TimingProvider().read()).state, "inactive");
});
test("incremental telemetry preserves TV-delay playback, stale cursors get a fresh window", () => {
  const { forViewer } = require("../src/lib/timing/provider");
  const now = replay.end,
    result = { feed: replay, now, state: "active", sample: now };
  const first = forViewer(result, 0, 0);
  const update = forViewer(result, replay.key, now - 6000);
  assert.ok(JSON.stringify(update).length < JSON.stringify(first).length / 5);
  assert.equal(forViewer(result, replay.key, now), null);
  assert.deepEqual(forViewer(result, replay.key, now - 130000), first);
  assert.deepEqual(forViewer(result, 42, now - 6000), first);
  const upTo = (series) => series.filter((r) => r[0] <= now - 6000);
  const old = {
    ...first.feed,
    drivers: first.feed.drivers.map((d) => ({
      ...d,
      cars: upTo(d.cars),
      gaps: upTo(d.gaps),
      locations: upTo(d.locations),
    })),
  };
  const restored = mergeFeed(old, update.feed, now);
  for (const delay of [0, 10, 60, 130]) {
    const view = (f) =>
      gridAt(f, now - delay * 1000).map(({ d, ...entry }) => ({
        code: d.code,
        ...entry,
      }));
    assert.deepEqual(view(restored), view(replay));
  }
});
