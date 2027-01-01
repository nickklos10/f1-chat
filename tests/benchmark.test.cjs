const test = require("node:test");
const assert = require("node:assert/strict");
const { main, summarize, cost } = require("../src/scripts/benchmark.cjs");
const { prepare } = require("../src/lib/chat-engine");
const plan = (q) =>
  prepare([{ role: "user", content: q }], 2025, "Race engineer");
test("guide routing is conservative for compound and out-of-range questions", () => {
  assert.match(plan("Compare Norris and Verstappen").local, /423/);
  for (const q of [
    "Compare Norris and Verstappen in the wet",
    "Who won the 2027 championship?",
    "Compare Norris and Senna",
    "Explain the undercut when my tyres are overheating",
  ]) {
    assert.equal(plan(q).local, undefined);
  }
  assert.doesNotMatch(plan("Why does porpoising occur?").system, /Verstappen/);
  assert.match(
    plan("How did Norris do at Monza?").system,
    /Italian Grand Prix/,
  );
});
test("cached tokens, output and embeddings are billed separately, incomplete comparisons suppressed", () => {
  assert.equal(
    cost(
      { input: 100, output: 10, cached: 80, embedding: 20 },
      { input: 2, cached: 0.5, output: 8, embedding: 0.02 },
    ),
    160.4 / 1e6,
  );
  assert.throws(() => cost({ input: 2 }, {}));
  const { comparisons } = summarize([
    {
      question: "q",
      f1: { usd: 1, pass: false },
      openai: { usd: 10, pass: true },
    },
  ]);
  assert.equal(comparisons.openai.withinTenPercent, true);
  assert.deepEqual(comparisons.openai.passesLost, ["q"]);
  assert.equal(comparisons.claude, null);
});
test("offline execution spends nothing and handles a missing key", async (t) => {
  const saved = process.env;
  process.env = {};
  t.after(() => {
    process.env = saved;
  });
  const mock = t.mock.method(global, "fetch", async () => {
    throw Error("unexpected request");
  });
  const report = await main([]);
  assert.equal(report.totals.f1.passed, 6);
  assert.equal(report.comparisons.openai, null);
  await assert.rejects(main(["--paid"]), /requires/);
  assert.equal(mock.mock.callCount(), 0);
});
test("paid mode uses the streaming production path and identical questions for both baselines", async (t) => {
  const saved = process.env;
  process.env = { OPENAI_API_KEY: "test", ANTHROPIC_API_KEY: "test" };
  t.after(() => {
    process.env = saved;
  });
  const prompts = { openai: [], claude: [], f1: [] };
  const usage = {
    prompt_tokens: 100,
    completion_tokens: 10,
    total_tokens: 110,
    prompt_tokens_details: { cached_tokens: 50 },
  };
  t.mock.method(global, "fetch", async (url, init) => {
    const body = JSON.parse(init.body),
      q = body.messages.at(-1).content;
    if (String(url).includes("anthropic.com")) {
      prompts.claude.push(q);
      assert.equal(body.system[0].cache_control.type, "ephemeral");
      return Response.json({
        content: [{ type: "text", text: "answer" }],
        usage: {
          input_tokens: 100,
          output_tokens: 10,
          cache_read_input_tokens: 200,
          cache_creation_input_tokens: 50,
        },
        stop_reason: "end_turn",
      });
    }
    if (!body.stream) {
      prompts.openai.push(q);
      return Response.json({
        choices: [{ message: { content: "answer" }, finish_reason: "stop" }],
        usage,
      });
    }
    prompts.f1.push(q);
    assert.equal(body.model, "gpt-6-luna");
    assert.equal(body.reasoning_effort, "none");
    assert.equal(body.store, false);
    assert.ok(body.max_completion_tokens > 0);
    assert.equal(body.max_tokens, undefined);
    assert.equal(body.temperature, undefined);
    const events = [
      {
        choices: [
          { index: 0, delta: { content: "answer" }, finish_reason: null },
        ],
      },
      { choices: [{ index: 0, delta: {}, finish_reason: "stop" }] },
      { choices: [], usage },
    ];
    return new Response(
      events.map((e) => "data: " + JSON.stringify(e) + "\n\n").join("") +
        "data: [DONE]\n\n",
      { headers: { "content-type": "text/event-stream" } },
    );
  });
  const r = await main(["--paid", "--claude-cache"]);
  assert.equal(r.rows[0].claude.input, 350);
  assert.equal(r.rows[0].claude.usd, (300 + 60 + 187.5 + 150) / 1e6);
  assert.equal(r.totals.claude.cacheReadFraction, 200 / 350);
  assert.ok(r.totals.claude.netCacheSavingsUsd > 0);
  assert.deepEqual(prompts.openai, prompts.claude);
  assert.equal(prompts.openai.length, 10);
  assert.deepEqual(prompts.f1, prompts.openai.slice(6));
  assert.equal(r.rows[6].f1.cached, 50);
  assert.equal(r.totals.f1.completed, 10);
  assert.equal(r.comparisons.claude.passedEveryCheck, false);
});
test("pair review randomizes model labels and keeps missing grades visible", () => {
  const { reviewPairs } = require("../src/scripts/benchmark.cjs");
  const { grade } = require("../src/scripts/review.cjs");
  const rows = [
    {
      case: 1,
      trial: 1,
      question: "test",
      f1: { answer: "candidate" },
      openai: { answer: "baseline" },
      claude: { answer: "second baseline" },
    },
  ];
  const { review, key } = reviewPairs(rows, "example");
  const report = { runId: "example", rows, reviewKey: key };
  assert.equal(review.pairs.length, 2);
  for (const pair of review.pairs) {
    assert.equal(pair.provider, undefined);
    assert.equal(pair.usd, undefined);
    if (key[pair.id].provider === "openai")
      pair.preference = key[pair.id].candidate;
  }
  const scores = grade(report, review);
  assert.equal(scores.openai.wins, 1);
  assert.equal(scores.claude.pending, 1);
  review.pairs[0].A = "changed";
  assert.throws(() => grade(report, review), /changed/);
});
test("repeat mode records trial IDs and excludes skipped tasks from consistency", async () => {
  const r = await main(["--trials", "2"]);
  assert.equal(r.rows.length, 20);
  assert.equal(r.rows[10].trial, 2);
  assert.equal(r.consistency[0].f1, true);
  assert.equal(r.consistency[6].f1, null);
  await assert.rejects(main(["--trials", "0"]), /trials/);
});
test("stable archive prefix survives a change of response style", () => {
  const history = [
    { role: "user", content: "Why did Norris beat Verstappen in 2025?" },
  ];
  const a = prepare(history, 2025, "Beginner").system,
    b = prepare(history, 2025, "Quick answer").system;
  assert.notEqual(a, b);
  assert.equal(a.split("Selected season")[0], b.split("Selected season")[0]);
});
test("Jolpica enriched results match all archived classifications and answer race facts", async () => {
  const { seasons } = require("../src/lib/seasons");
  for (const season of seasons) {
    const rows = require("../public/classifications/" + season.year + ".json");
    assert.deepEqual(
      rows.map((group) => group.map((d) => d.code)),
      season.races.map((r) => r.results),
    );
  }
  const report = await main(["--cases", "bench/challenge.json"]);
  assert.equal(report.totals.f1.passed, 2);
  assert.equal(report.totals.f1.local, 2);
  assert.match(
    plan("Who set the fastest lap at Monza in 2025?").system,
    /1:20.901/,
  );
});
