const test = require("node:test");
const assert = require("node:assert/strict");
const {
  blind,
  summary,
  replayPlan,
  score,
} = require("../src/scripts/replay-benchmark.cjs");
const { grade } = require("../src/scripts/review.cjs");
const { decodeDash } = require("../src/lib/timing/session");
const cases = require("../bench/replay.json");
test("replay prompt excludes future events, scoring rules and driver locations", async () => {
  const job = {
    ...cases[0],
    reference: "secret reference",
    checks: ["secret check"],
  };
  const { plan } = await replayPlan(job, {
    state: "inactive",
    now: 1000,
    simulation: {
      id: "canada",
      ms: 0,
      lastLap: 9,
      duration: 9999,
      top: ["RUS"],
    },
    board: {
      lap: 1,
      total: 68,
      weather: { rain: false },
      drivers: [],
      points: [{ number: 5, x: 9999 }],
      messages: [],
    },
  });
  assert.match(plan.system, /RUS/);
  assert.doesNotMatch(plan.system, /secret|lastLap|9999|duration/);
  assert.equal(plan.messages[0].content, job.question);
  assert.match(plan.local, /P1 RUS/);
  assert.equal(plan.timing.route, "lookup");
});
test("review validates the paired model answers and missing costs prevent comparisons", () => {
  const rows = [
    {
      case: 1,
      trial: 1,
      hybrid: { answer: "A correct result", usd: 0.01, pass: true },
      openai: { answer: "A different answer", usd: 0.2, pass: true },
      local: { answer: "An explanation" },
    },
  ];
  const { pairs, key } = blind({ rows });
  const report = { rows, reviewKey: key, runId: "test" };
  pairs[0].preference = key[pairs[0].id].hybrid;
  assert.equal(grade(report, { runId: "test", pairs }).openai.wins, 1);
  assert.equal(
    summary(rows, "hybrid").comparisons.openai.withinTenPercent,
    true,
  );
  assert.equal(summary(rows, "hybrid").comparisons.claude, null);
  assert.equal(summary(rows, "local").comparisons.openai, null);
  pairs[0].A = "edited";
  assert.throws(() => grade(report, { runId: "test", pairs }), /changed/);
});
test("all fixed cases and pass criteria compile, and a truncated match fails", () => {
  assert.equal(cases.length, 16);
  for (const job of cases) {
    const result = score(
      job,
      {
        answer: job.reference,
        finish: "length",
        input: 0,
        output: 0,
        cached: 0,
        embedding: 0,
      },
      { input: 1, output: 1, cached: 0, embedding: 0 },
    );
    assert.equal(result.pass, false);
  }
});
test("race control Utc values without timezone remain UTC on a non-UTC host", (t) => {
  const prev = process.env.TZ;
  process.env.TZ = "America/Toronto";
  t.after(() => {
    if (prev) process.env.TZ = prev;
    else delete process.env.TZ;
  });
  const read = (Utc) =>
    decodeDash({ live: true, data: { messages: [{ Message: "NOTICE", Utc }] } })
      .messages[0].utc;
  assert.equal(read("2026-05-24T20:20:41"), "2026-05-24T20:20:41.000Z");
  assert.equal(read("2026-05-24T16:20:41-04:00"), "2026-05-24T20:20:41.000Z");
});
