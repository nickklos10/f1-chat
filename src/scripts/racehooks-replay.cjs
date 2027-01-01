const { consume } = require("../lib/timing/free-provider");
const { decodeEvent, channels, decodeDash } = require("../lib/timing/session");
const { makeReplay } = require("../lib/timing/simulation");
const fs = require("node:fs");
const { setTimeout: wait } = require("node:timers/promises");
const sessionId = "2026-canada_r";
const file = ".racehooks/canada.json";
async function run() {
  const { token, call } = await require("./racehooks.cjs")();
  const status = () => call("/simulate/status?session=" + sessionId);
  let check = await status();
  if (check.status !== "ready") {
    await call("/simulate/prepare", { sessionId });
    for (let i = 0; i < 30 && check.status !== "ready"; i++) {
      await wait(2000);
      check = await status();
    }
    if (check.status !== "ready") throw Error("Unavailable recording");
  }
  const url = new URL("https://simulate.racehooks.io/v1/simulate/stream");
  url.search = new URLSearchParams({
    session: sessionId,
    speed: "30",
    sinks: "visual",
    token,
  });
  const r = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.timeout(520000),
  });
  if (!r.ok || !r.headers.get("content-type")?.includes("text/event-stream"))
    throw Error("Stream unavailable");
  const rows = [];
  await consume(r.body, (f) => {
    if (f.sessionId !== sessionId || f.type) return;
    const t = Date.parse(f.utc);
    if (!Number.isFinite(t)) return;
    let patch;
    if (channels.includes(f.feed)) patch = decodeEvent(f);
    if (f.feed === "race-control.messages")
      patch = {
        messages: decodeDash({
          live: true,
          data: { messages: f.data?.messages },
        }).messages,
      };
    if (f.feed === "timing.top-three")
      patch = {
        top: f.drivers
          ?.filter((d) => d.position >= 1 && d.position <= 3)
          .map((d) => [String(d.number), d.position, d.tla]),
      };
    if (f.feed === "telemetry.track-position")
      patch = {
        points: f.estimates
          .map((d) => [Number(d.driver), Math.round(d.x), Math.round(d.y)])
          .filter((row) => row.every(Number.isFinite)),
      };
    if (patch) rows.push([t, patch]);
  });
  const { duration, lastLap } = makeReplay(rows)(0).simulation;
  if (
    fs.existsSync(file) &&
    makeReplay(JSON.parse(fs.readFileSync(file, "utf8")))(0).simulation
      .duration > duration
  ) {
    console.log("Keeping the longer local recording.");
    return;
  }
  fs.mkdirSync(".racehooks", { recursive: true, mode: 0o700 });
  const temp = file + "." + process.pid + ".tmp";
  fs.writeFileSync(temp, JSON.stringify(rows), { mode: 0o600, flag: "wx" });
  fs.renameSync(temp, file);
  console.log(
    "Captured",
    rows.length,
    "updates through lap",
    lastLap,
    "(" +
      Math.floor(duration / 1000) +
      " seconds). Restart the app to load the recording.",
  );
}
run().catch(() => {
  console.error(
    "Replay import failed. Check RaceHooks credentials, demo availability and network access.",
  );
  process.exitCode = 1;
});
