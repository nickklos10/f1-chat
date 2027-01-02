const { consume } = require("../lib/timing/free-provider");
const { decodeEvent, channels, decodeDash } = require("../lib/timing/session");
const { makeReplay } = require("../lib/timing/simulation");
const fs = require("node:fs");
const { setTimeout: wait } = require("node:timers/promises");
const { replays, isReplayId } = require("../lib/timing/replays");
async function capture(id, { token, call }) {
  const sessionId = "2026-" + id + "_r";
  const file = ".racehooks/" + id + ".json";
  console.log("Importing", sessionId);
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
  const limit = new AbortController();
  let start;
  const r = await fetch(url, {
    redirect: "error",
    signal: AbortSignal.any([limit.signal, AbortSignal.timeout(145000)]),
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
    if (patch?.status === "started" && !start) start = t;
    // Bound build time, server memory and stored fields to the opening 12 minutes.
    if (start && t > start + 720000) {
      limit.abort();
      return;
    }
    if (patch) rows.push([t, patch]);
  }).catch((error) => {
    if (!limit.signal.aborted) throw error;
  });
  await require("./openf1-replay.cjs").enrich(rows, id);
  const { duration, lastLap } = makeReplay(rows, id)(0).simulation;
  if (
    fs.existsSync(file) &&
    makeReplay(JSON.parse(fs.readFileSync(file, "utf8")), id)(0).simulation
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
async function run() {
  const requested = process.argv.slice(2);
  const ids = requested.length ? requested : Object.keys(replays);
  if (!ids.every(isReplayId)) throw Error("Unknown race");
  const client = await require("./racehooks.cjs")();
  for (const id of new Set(ids)) await capture(id, client);
}
run().catch(() => {
  console.error(
    "Replay import failed. Check RaceHooks credentials, demo availability and network access.",
  );
  process.exitCode = 1;
});
