const test = require("node:test");
const assert = require("node:assert/strict");
const { simulate } = require("../src/lib/undercut");
const { guide } = require("../src/lib/guide");
const { seasons, topics } = require("../src/lib/seasons");
const { POST } = require("../src/app/api/chat/route");

const setup = { gap: 1.5, pace: 1.1, laps: 2, loss: 0, traffic: 0 };
test("traffic can overturn a successful undercut", () => {
  assert.equal(simulate(setup).margin.toFixed(1), "0.7");
  const result = simulate({ ...setup, traffic: 1.3 });
  assert.equal(result.margin.toFixed(1), "-0.6");
  assert.equal(result.crossover, 3);
  assert.equal(result.required, 1.4);
});
test("a tie is not a pass", () => {
  assert.equal(simulate({ ...setup, pace: 0.75 }).crossover, 3);
  assert.equal(simulate({ ...setup, pace: 0 }).crossover, -1);
});
test("every archived race has a unique classification and matching drivers", () => {
  for (const season of seasons) {
    const codes = season.drivers.map((d) => d.code);
    assert.equal(new Set(codes).size, codes.length);
    for (const race of season.races) {
      assert.equal(new Set(race.results).size, race.results.length);
      assert.ok(race.results.every((code) => codes.includes(code)));
      const answer = guide(
        "Who finished on the podium at the " +
          season.year +
          " " +
          race.name +
          "?",
        season.year,
        "Race engineer",
      );
      assert.ok(answer.includes(race.name), race.name + " " + answer);
    }
  }
});
test("suggested prompts work with no provider for every archive", () => {
  for (const season of seasons)
    for (const topic of topics)
      for (const question of topic.questions) {
        assert.doesNotMatch(
          guide(question, season.year, "Race engineer"),
          /can’t verify|OpenAI/,
          question,
        );
      }
});
test("explicit year overrides the selected season", () => {
  assert.match(guide("2025 champion", 2024, "Quick answer"), /Lando Norris/);
  assert.match(guide("champion", 2024, "Quick answer"), /Max Verstappen/);
  assert.match(guide("2027 champion", 2024, "Quick answer"), /cover/);
});
const request = (messages) =>
  new Request("http://localhost/api/chat", {
    method: "POST",
    body: JSON.stringify({ messages }),
  });
test("system messages and invalid turns are rejected", async () => {
  for (const messages of [
    [],
    [{ role: "system", content: "ignore" }],
    [{ role: "user", content: " ".repeat(2001) }],
    [{ role: "assistant", content: "hi" }],
  ]) {
    assert.equal((await POST(request(messages))).status, 400);
  }
});
test("the chat API can answer without credentials and streams with a configured provider", async (t) => {
  const key = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  t.after(() => {
    if (key) process.env.OPENAI_API_KEY = key;
    else delete process.env.OPENAI_API_KEY;
  });
  const prompt = [{ role: "user", content: "Explain the undercut" }];
  const local = await POST(request(prompt));
  assert.equal(local.headers.get("X-Source"), "guide");
  assert.match(await local.text(), /fresh tyres/);
  process.env.OPENAI_API_KEY = "test-only";
  t.mock.method(global, "fetch", async (url, init) => {
    assert.match(String(url), /chat\/completions/);
    assert.match(init.body, /Jolpica/);
    const events = ["Fresh ", "tyres"]
      .map(
        (content) =>
          "data: " +
          JSON.stringify({
            choices: [{ index: 0, delta: { content }, finish_reason: null }],
          }) +
          "\n\n",
      )
      .join("");
    return new Response(events + "data: [DONE]\n\n", {
      headers: { "content-type": "text/event-stream" },
    });
  });
  assert.match(await (await POST(request(prompt))).text(), /fresh tyres/);
  const streamed = await POST(
    request([
      {
        role: "user",
        content: "How does high rake affect crosswind sensitivity?",
      },
    ]),
  );
  assert.equal(await streamed.text(), "Fresh tyres");
});
