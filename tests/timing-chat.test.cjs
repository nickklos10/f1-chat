const test = require("node:test");
const assert = require("node:assert/strict");
const { routeQuestion } = require("../src/lib/chat-engine");
const { main } = require("../src/scripts/benchmark.cjs");
const { liveAnswer, timingIntent } = require("../src/lib/timing/chat");
const { POST } = require("../src/app/api/chat/route");
const { GET } = require("../src/app/api/timing/route");
const user = (content) => ({ role: "user", content });
test("the timing benchmark runs the real chat router with zero network or model spend", async (t) => {
  const fetch = t.mock.method(global, "fetch", async () => {
    throw Error("unexpected request");
  });
  const report = await main(["--cases", "bench/timing.json", "--trials", "2"]);
  for (const row of report.rows) {
    assert.equal(row.route, "timing");
    assert.equal(row.f1.pass, true, row.question);
  }
  assert.equal(report.totals.f1.usd, 0);
  assert.equal(report.totals.f1.passed, 14);
  assert.equal(fetch.mock.callCount(), 0);
});
test("chat and timing reuse a single snapshot, no model calls, no credentials or raw payload in answers", async (t) => {
  const original = process.env;
  process.env = {
    RACEHOOKS_CLIENT_ID: "user",
    RACEHOOKS_CLIENT_SECRET: "not-secret",
    RACEHOOKS_STREAM: "off",
    F1DASH_API_KEY: "not-key",
    OPENAI_API_KEY: "not-openai",
  };
  t.after(() => {
    process.env = original;
    delete global.f1Timing;
  });
  const urls = [];
  t.mock.method(global, "fetch", async (url) => {
    urls.push(url);
    if (url.endsWith("/oauth"))
      return Response.json({ access_token: "not-token" });
    if (url.includes("f1dash.net"))
      return Response.json({
        live: true,
        data: { messages: [{ Message: "PIT EXIT CLOSED", Lap: 21 }] },
      });
    if (url.includes("/live/context"))
      return Response.json({
        active: true,
        currentLap: 21,
        totalLaps: 53,
        sessionId: "test",
      });
    throw Error("unexpected");
  });
  const ask = async (question) =>
    POST(
      new Request("http://local/api/chat", {
        method: "POST",
        body: JSON.stringify({
          messages: [user(question)],
          timing: { lap: 900 },
        }),
      }),
    );
  const [lap, control, timing] = await Promise.all([
    ask("What lap is it?"),
    ask("Latest race control messages"),
    GET(new Request("http://local/api/timing")),
  ]);
  assert.equal(lap.headers.get("X-Source"), "timing");
  const answer = await lap.text();
  assert.match(answer, /Lap 21 of 53/);
  assert.doesNotMatch(answer, /not-secret|not-token|not-key|not-openai|900/);
  assert.match(await control.text(), /PIT EXIT CLOSED/);
  assert.equal((await timing.json()).board.lap, 21);
  assert.equal(urls.length, 3);
});
test("history and explanations stay on their routes, timing follow-ups refresh and older timing answers stay local", async () => {
  for (const q of [
    "Who won at Monza in 2025?",
    "Explain the safety car",
    "Who leads the championship now?",
    "What lap is it in the replay?",
    "Compare Norris and Verstappen",
  ])
    assert.equal(timingIntent([user(q)]), false, q);
  const history = [
    user("Live timing update"),
    { role: "assistant", content: "Lap 20. [Live feed](#timing?live)" },
  ];
  const next = await routeQuestion(
    [...history, user("And now?")],
    2026,
    "Quick answer",
    async () => ({
      now: 10000,
      state: "unconfigured",
      board: { active: true, hooks: "active", lap: 25 },
    }),
  );
  assert.match(next.local, /Lap 25/);
  const historical = await routeQuestion(
    [...history, user("What is porpoising?")],
    2026,
    "Quick answer",
    async () => {
      throw Error();
    },
  );
  assert.equal(historical.messages.length, 1);
  assert.doesNotMatch(JSON.stringify(historical), /Lap 20/);
});
test("a real full feed can answer who leads and a stale sample cannot", () => {
  const feed = require("../public/monza.json");
  const full = {
    feed,
    now: feed.start + 152000,
    sample: feed.start + 152000,
    state: "active",
  };
  assert.match(liveAnswer("Who leads right now?", full), /VERSTAPPEN/);
  assert.doesNotMatch(
    liveAnswer("Who leads right now?", { ...full, now: full.now + 50000 }),
    /VERSTAPPEN/,
  );
});
