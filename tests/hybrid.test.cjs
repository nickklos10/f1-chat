const test = require("node:test");
const assert = require("node:assert/strict");
const { calculate, hybridTiming } = require("../src/lib/timing/hybrid");
const { routeQuestion } = require("../src/lib/chat-engine");
const { alignment } = require("../src/scripts/openf1-replay.cjs");
const { makeReplay } = require("../src/lib/timing/simulation");
const { POST } = require("../src/app/api/chat/route");
const { replays } = require("../src/lib/timing/replays");
const cases = require("../bench/multi-race.json");
test("multiple circuits have independently checkable, distinct prompts", () => {
  assert.equal(new Set(cases.map((j) => j.question)).size, cases.length);
  for (const id of Object.keys(replays))
    assert.ok(cases.filter((j) => j.race === id).length >= 20);
  for (const job of cases) {
    assert.ok(job.checks.length && job.ms >= 0 && job.ms < 720000);
    for (const re of job.checks) new RegExp(re, "i");
  }
});
test("integer lap math handles minute rollover, untimed notices and a rewind", () => {
  const event = (time, text) => [
    time,
    { messages: [{ text, utc: new Date(time).toISOString() }] },
  ];
  const frame = makeReplay(
    [
      [1000, { status: "started" }],
      event(1500, "CAR 1 (NOR) TIME 0:59.998 DELETED"),
      event(1600, "CAR 4 (ABC) LAP DELETED"),
      event(2000, "CAR 3 (VER) TIME 1:00.001 DELETED"),
      [3000, { lap: 2 }],
    ],
    "japan",
  );
  const q = "Compare the last two deleted times";
  assert.match(hybridTiming(q, frame(1000)).local, /NOR.*VER.*0\.003 s/);
  const early = hybridTiming(q, frame(900));
  assert.equal(early.route, "math");
  assert.match(early.local, /Only 1/);
  assert.doesNotMatch(early.system, /VER|1:00.001/);
  assert.match(early.local, /Japan 2026/);
});
test("weather and race progress distinguish completed laps and handle missing fields", () => {
  assert.match(
    calculate("track minus air", { weather: { track: 16.9, air: 12.2 } }),
    /4.7°C/,
  );
  assert.match(
    calculate("track vs air", { weather: { track: 0, air: 5 } }),
    /5°C cooler/,
  );
  assert.match(
    calculate("temperature difference between track and air", {
      weather: { track: 15 },
    }),
    /need both/,
  );
  assert.match(
    calculate("full laps remaining", { lap: 52, total: 52 }),
    /51 full laps completed.*0 full laps after/,
  );
  assert.match(
    calculate("race progress", { lap: 52, total: 52, status: "finished" }),
    /100.0%/,
  );
  assert.doesNotMatch(
    calculate("laps left", { lap: 2, total: 0 }),
    /NaN|Infinity|-/,
  );
});
test("clock alignment needs three agreeing lap transitions", () => {
  const events = [2, 3, 4].map((n) => [n * 100000 + 1000, { lap: n }]);
  const laps = [2, 3, 4].map((n) => ({
    lap_number: n,
    date_start: new Date(n * 100000).toISOString(),
  }));
  assert.equal(alignment(events, laps), 2000);
  assert.throws(() => alignment(events.slice(0, 2), laps));
  laps[0].date_start = new Date(202000).toISOString();
  assert.throws(() => alignment(events, laps));
});
test("live arithmetic uses the shared board with no model calls", async () => {
  const plan = await routeQuestion(
    [{ role: "user", content: "How much warmer is the track than the air?" }],
    2026,
    "",
    async () => ({
      now: 100,
      state: "inactive",
      board: {
        active: true,
        hooks: "active",
        weather: { track: 23, air: 20.9 },
      },
    }),
  );
  assert.equal(plan.timing.route, "math");
  assert.match(plan.local, /2.1°C/);
});
test("model answers use the current board, drop untrusted prior turns, and fall back locally on error", async (t) => {
  const saved = process.env;
  process.env = {
    OPENAI_API_KEY: "test",
    ASTRA_DB_API_ENDPOINT: "no",
    ASTRA_DB_APPLICATION_TOKEN: "no",
    ASTRA_DB_COLLECTION: "no",
  };
  const worker = global.f1Timing;
  global.f1Timing = {
    full: { read: async () => ({ state: "unconfigured", now: Date.now() }) },
    free: {
      read: async () => ({
        active: true,
        hooks: "active",
        lap: 12,
        messages: [{ text: "PIT EXIT CLOSED" }],
      }),
    },
  };
  t.after(() => {
    process.env = saved;
    global.f1Timing = worker;
  });
  let fail = false;
  const requests = [];
  t.mock.method(global, "fetch", async (url, options) => {
    requests.push([url, JSON.parse(options.body)]);
    if (fail) return new Response("unavailable", { status: 503 });
    const events = [
      {
        choices: [
          {
            index: 0,
            delta: { content: "The pit exit is closed." },
            finish_reason: null,
          },
        ],
      },
      { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
      {
        choices: [],
        usage: { prompt_tokens: 50, completion_tokens: 6, total_tokens: 56 },
      },
    ];
    return new Response(
      events.map((d) => "data: " + JSON.stringify(d) + "\n\n").join("") +
        "data: [DONE]\n\n",
      { headers: { "Content-Type": "text/event-stream" } },
    );
  });
  const ask = () =>
    POST(
      new Request("http://localhost/api/chat", {
        method: "POST",
        body: JSON.stringify({
          messages: [
            { role: "assistant", content: "Lap 999" },
            {
              role: "user",
              content: "Explain the latest race control message right now",
            },
          ],
        }),
      }),
    );
  const answer = await ask();
  assert.equal(answer.headers.get("X-Harness-Route"), "model");
  assert.match(await answer.text(), /pit exit is closed.*[\s\S]*RaceHooks/);
  assert.equal(requests.length, 1);
  assert.match(JSON.stringify(requests[0][1].messages), /PIT EXIT CLOSED/);
  assert.doesNotMatch(JSON.stringify(requests[0][1].messages), /999/);
  assert.equal(requests[0][1].model, "gpt-6-luna");
  fail = true;
  const response = await ask();
  assert.equal(response.headers.get("X-Harness-Route"), "fallback");
  assert.match(await response.text(), /PIT EXIT CLOSED/);
});
test("use timestamp order on the same lap, with repeated notices left ambiguous", () => {
  const messages = [
    { text: "OVERTAKE DISABLED", lap: 5, utc: "2026-01-01T00:00:01.100Z" },
    { text: "PIT EXIT CLOSED", lap: 5, utc: "2026-01-01T00:00:00.999Z" },
  ];
  const q = "was the pit exit closed after overtaking was disabled";
  assert.match(calculate(q, { messages }), /No.*0.101 s before/);
  assert.equal(
    calculate(q, { messages: [...messages, messages[0]] }),
    undefined,
  );
});
test("use the actual top three rather than driver list order", () => {
  const snapshot = makeReplay(
    [
      [
        1,
        {
          status: "started",
          drivers: [
            { number: 5, code: "AAA", team: "Team A" },
            { number: 9, code: "BBB", team: "Team A" },
            { number: 6, code: "CCC", team: "Team B" },
          ],
          top: [
            ["5", 1, "AAA"],
            ["6", 2, "CCC"],
            ["9", 3, "BBB"],
          ],
        },
      ],
      [200, { lap: 2 }],
    ],
    "japan",
  )(100);
  assert.match(
    hybridTiming("Is BBB ahead of CCC?", snapshot).local,
    /No.*BBB .*P3.*behind CCC .*P2/,
  );
  assert.match(
    hybridTiming("Are P1 and P2 on the same team?", snapshot).local,
    /different teams/,
  );
  assert.match(
    hybridTiming("Which team do P1 and P3 share?", snapshot).local,
    /both drive for Team A/,
  );
  assert.match(
    hybridTiming("Who splits the Team A cars?", snapshot).local,
    /CCC Team B.*AAA and BBB/,
  );
});
test("an event clock is not a lap duration and an older duration cannot substitute for it", () => {
  const frame = makeReplay(
    [
      [
        100,
        {
          status: "started",
          drivers: [{ number: 10, code: "GAS", name: "Pierre GASLY" }],
          messages: [
            {
              text: "CAR 10 (GAS) TIME 1:23.456 DELETED",
              utc: "2026-06-01T13:15:00Z",
            },
          ],
        },
      ],
      [
        500,
        {
          lap: 2,
          messages: [
            {
              text: "CAR 10 (GAS) LAP DELETED - TRACK LIMITS 13:16:02",
              utc: "2026-06-01T13:16:02Z",
            },
          ],
        },
      ],
    ],
    "canada",
  );
  const ask = "What was Gasly’s deleted lap time?";
  assert.match(hybridTiming(ask, frame(50)).local, /1:23.456/);
  const answer = hybridTiming(ask, frame(400)).local;
  assert.match(answer, /No lap duration/);
  assert.doesNotMatch(answer, /1:23.456|13:16:02/);
});
test("sector flags respect rewind and exclude notices for other sectors", () => {
  const event = (t, text) => [
    t,
    { messages: [{ text, utc: new Date(t).toISOString() }] },
  ];
  const frame = makeReplay(
    [
      [1, { status: "started", flag: "Clear" }],
      event(100, "DOUBLE YELLOW IN TRACK SECTOR 2"),
      event(200, "YELLOW IN TRACK SECTOR 12"),
      event(300, "CLEAR IN TRACK SECTOR 2"),
      [400, { lap: 2 }],
    ],
    "monaco",
  );
  const q = "Has race control cleared sector 2?";
  assert.match(hybridTiming(q, frame(310)).local, /Yes.*clear.*double yellow/i);
  assert.doesNotMatch(hybridTiming(q, frame(220)).local, /Yes|clear/i);
  assert.match(
    hybridTiming("What flag is in sector 12?", frame(310)).local,
    /sector 12.*yellow/i,
  );
  assert.match(
    hybridTiming("Is sector 1 clear?", frame(310)).local,
    /no recent flag/i,
  );
});
