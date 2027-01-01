const test = require("node:test");
const assert = require("node:assert/strict");
const { makeReplay } = require("../src/lib/timing/simulation");
const { routeQuestion } = require("../src/lib/chat-engine");
const { calendarAnswer, raceStatus, schedule } = require("../src/lib/calendar");
const { POST } = require("../src/app/api/chat/route");
const { GET } = require("../src/app/api/timing/route");

test("replay can rewind without future events, live reads or model calls", async () => {
  const get = makeReplay([
    [
      4000,
      {
        lap: 2,
        total: 0,
        drivers: [{ number: 1, team: "Example" }],
        messages: [{ text: "Yellow" }],
        top: [["2", 1, "BBB"]],
      },
    ],
    [
      100,
      {
        lap: 0,
        total: 60,
        drivers: [
          { number: 1, code: "AAA" },
          { number: 2, code: "BBB" },
        ],
      },
    ],
    [1000, { status: "started", flag: "Clear", top: [["1", 1, "AAA"]] }],
  ]);
  const end = get(3000),
    start = get(2999);
  assert.equal(end.board.lap, 2);
  assert.equal(end.board.total, 60);
  assert.equal(end.board.drivers.length, 2);
  assert.equal(end.board.drivers[0].code, "AAA");
  assert.equal(start.board.drivers[0].team, undefined);
  assert.equal(start.board.lap, 1);
  assert.equal(start.board.messages, undefined);
  assert.equal(get(9999).simulation.ms, 3000);
  for (const [frame, code] of [
    [end, "BBB"],
    [start, "AAA"],
  ]) {
    const plan = await routeQuestion(
      [{ role: "user", content: "Who leads?" }],
      2026,
      "",
      () => assert.fail("live read"),
      frame,
    );
    assert.equal(plan.source, "simulation");
    assert.ok(plan.local.includes("P1 " + code));
    assert.doesNotMatch(plan.local, /Live feed/);
  }
  assert.throws(() => makeReplay([]));
});
test("reject unknown replay and invalid offsets before accessing providers", async () => {
  for (const [id, ms] of [
    ["x", 0],
    ["canada", -1],
    ["canada", 0.1],
  ]) {
    assert.equal(
      (
        await GET(
          new Request(
            "http://localhost/api/timing?simulation=" + id + "&ms=" + ms,
          ),
        )
      ).status,
      400,
    );
    assert.equal(
      (
        await POST(
          new Request("http://localhost/api/chat", {
            method: "POST",
            body: JSON.stringify({
              simulation: { id, ms },
              messages: [{ role: "user", content: "Who leads?" }],
            }),
          }),
        )
      ).status,
      400,
    );
  }
});
test("calendar uses confirmed results and distinguishes future and uncertain dates", () => {
  const date = "2027-03-14T15:00:00.000Z";
  assert.equal(raceStatus({ date }, 0), "Upcoming");
  assert.equal(
    raceStatus({ date, status: "upcoming" }, Date.parse(date) + 1),
    "Unconfirmed",
  );
  assert.equal(raceStatus({ date, status: "cancelled" }, 0), "Cancelled");
  assert.equal(raceStatus({ date, status: "postponed" }, 0), "Postponed");
  assert.equal(
    raceStatus({ date, status: "started" }, Date.parse(date) + 1),
    "In progress",
  );
  assert.match(
    calendarAnswer("When was the 2026 Canadian Grand Prix?", 2024),
    /took place on 24 May 2026/,
  );
  assert.match(calendarAnswer("2026 calendar", 2025), /Completed/);
  assert.match(calendarAnswer(schedule.year + " calendar", 2026), /RaceHooks/);
  assert.equal(
    calendarAnswer("Who won the 2027 championship?", 2024),
    undefined,
  );
});
test("calendar refresh is shared, returns only race fields and ignores completed practice", async (t) => {
  const { FreeProvider } = require("../src/lib/timing/free-provider");
  const saved = process.env;
  process.env = {
    RACEHOOKS_CLIENT_ID: "test",
    RACEHOOKS_CLIENT_SECRET: "test",
  };
  t.after(() => {
    process.env = saved;
  });
  const race = schedule.races[0];
  const fetch = t.mock.method(global, "fetch", async (url) =>
    String(url).endsWith("/oauth")
      ? Response.json({ access_token: "private-token" })
      : Response.json({
          data: {
            events: [
              {
                name: race.name,
                circuitName: race.circuit,
                location: race.city,
                countryName: race.country,
                extra: "private",
                sessions: [
                  { type: "p1", status: "completed" },
                  { type: "r", startDate: race.date, status: "postponed" },
                ],
              },
            ],
          },
        }),
  );
  const client = new FreeProvider();
  const [a, b] = await Promise.all([client.calendar(), client.calendar()]);
  assert.equal(a, b);
  assert.equal(await client.calendar(), a);
  assert.equal(a.races.length, 1);
  assert.equal(raceStatus(a.races[0]), "Postponed");
  assert.doesNotMatch(JSON.stringify(a), /private/);
  assert.equal(fetch.mock.callCount(), 2);
});
