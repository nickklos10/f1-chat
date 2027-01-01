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
      return Response.json({
        content: [{ type: "text", text: "answer" }],
        usage: { input_tokens: 100, output_tokens: 10 },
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
  const r = await main(["--paid"]);
  assert.deepEqual(prompts.openai, prompts.claude);
  assert.equal(prompts.openai.length, 10);
  assert.deepEqual(prompts.f1, prompts.openai.slice(6));
  assert.equal(r.rows[6].f1.cached, 50);
  assert.equal(r.totals.f1.completed, 10);
  assert.equal(r.comparisons.claude.passedEveryCheck, false);
});
