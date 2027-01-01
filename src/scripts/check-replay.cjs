// Run against the local server. Independent expectations come from the imported events.
const assert = require("node:assert/strict");
const { readFileSync } = require("node:fs");
const rows = JSON.parse(readFileSync(".racehooks/canada.json", "utf8")).sort(
  ([a], [b]) => a - b,
);
const start = rows.find(([, d]) => d.status === "started")[0];
const base = "http://127.0.0.1:" + (Number(process.env.PORT) || 3000);
async function check() {
  let answers = 0;
  const times = [
    0,
    ...rows.filter(([, d]) => d.lap > 1).map(([t]) => t - start),
    rows.at(-1)[0] - start,
    1000,
  ];
  for (const ms of times) {
    const prior = rows.filter(([t]) => t <= start + ms);
    const latest = (key) => prior.findLast(([, d]) => d[key] != null)?.[1][key];
    const lap = latest("lap") || 1,
      leader = latest("top")?.find(([, pos]) => pos === 1)?.[2],
      weather = latest("weather"),
      message = latest("messages")?.at(-1);
    const res = await fetch(base + "/api/timing?simulation=canada&ms=" + ms);
    assert.ok(res.ok, "Run replay:import and start the server first.");
    const { simulation, board } = await res.json();
    assert.equal(simulation.ms, ms);
    assert.equal(board.active, false);
    assert.equal(board.lap, lap);
    assert.equal(simulation.top[0], leader);
    assert.ok(board.points.length && board.drivers.length);
    assert.deepEqual(board.weather, weather);
    assert.equal(board.messages[0].text, message.text);
    for (const [content, expected] of [
      ["What lap is it?", "Lap " + lap + " of " + board.total],
      ["Who leads?", "P1 " + leader],
      ["Is it raining?", weather.rain ? "Rain" : "Dry"],
      ["Is the safety car out?", latest("flag")],
      [
        "Latest race control messages",
        message.text.replace(/[<>[\]()*_`~\\|!]/g, ""),
      ],
    ]) {
      const chat = await fetch(base + "/api/chat", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          simulation: { id: "canada", ms },
          messages: [{ role: "user", content }],
        }),
      });
      assert.equal(chat.headers.get("x-source"), "simulation");
      const text = await chat.text();
      assert.ok(
        text.includes("RaceHooks replay") && text.includes(expected),
        content + " at " + ms,
      );
      answers++;
    }
  }
  console.log(
    times.length +
      " snapshots including rewind, " +
      answers +
      " verified chat answers, all local.",
  );
}
check().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
