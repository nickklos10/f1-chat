// Rebuild the five opening extracts from OpenF1, or from saved <session>-<channel>.json files.
// Adapted from https://openf1.org/ under CC BY-NC-SA 4.0.
const fs = require("node:fs/promises");
const { setTimeout: wait } = require("node:timers/promises");
const { circuits, circuitIds, feedPath } = require("../lib/timing/circuits");
const { normalize } = require("../lib/timing/feed");
const { trackProjection, referenceLap } = require("../lib/timing/track");

async function load(key, channel, filter = "") {
  if (process.argv[2])
    return JSON.parse(
      await fs.readFile(
        process.argv[2] + "/" + key + "-" + channel + ".json",
        "utf8",
      ),
    );
  await wait(2000);
  const res = await fetch(
    "https://api.openf1.org/v1/" + channel + "?session_key=" + key + filter,
    { signal: AbortSignal.timeout(60000) },
  );
  if (!res.ok) throw Error(channel + " HTTP " + res.status);
  return res.json();
}

async function extract(id) {
  const { key, title, track, year } = circuits[id];
  const control = await load(key, "race_control");
  const start = Date.parse(
    control.find(
      (d) => d.session_key === key && d.message === "SESSION STARTED",
    )?.date,
  );
  const end = start + 300000;
  const iso = (ms) => new Date(ms).toISOString();
  if (new Date(start).getUTCFullYear() !== year)
    throw Error("Missing race start for " + id);
  const range =
    "&date%3E=" +
    iso(start - 30000).slice(0, 19) +
    "&date%3C=" +
    iso(end + 1000).slice(0, 19);
  const data = { race_control: control };
  for (const channel of [
    "drivers",
    "position",
    "laps",
    "stints",
    "weather",
    "intervals",
    "car_data",
    "location",
  ]) {
    const filter = ["car_data", "location", "intervals"].includes(channel)
      ? range
      : channel === "laps"
        ? "&lap_number%3C=9"
        : "";
    data[channel] = await load(key, channel, filter);
  }
  for (const [channel, rows] of Object.entries(data)) {
    if (!rows.length || rows.some((r) => r.session_key !== key))
      throw Error("Wrong or empty " + channel + " for " + id);
    data[channel] = rows.filter((r) => !r.date || Date.parse(r.date) <= end);
  }
  data.laps = data.laps.filter(
    (l) => l.date_start && Date.parse(l.date_start) <= end,
  );
  const feed = normalize(
    {
      session_key: key,
      country_name: title,
      circuit_short_name: track,
      session_name: "Race",
      date_start: iso(start),
      date_end: iso(end),
    },
    data,
  );
  for (const d of feed.drivers) {
    d.tyres = d.tyres.filter(([lap]) => lap <= d.laps.at(-1)?.[1]);
    // Only a finished lap has a known duration and sectors at the end of this extract.
    for (const lap of d.laps)
      if (!lap[2] || lap[0] + lap[2] * 1000 > end) lap.fill(null, 2);
  }
  const complete = feed.drivers.filter(
    (d) => d.cars.length >= 1000 && d.locations.length >= 1000,
  );
  if (complete.length < 16 || !trackProjection(feed).trace)
    throw Error("Incomplete data for " + id);
  console.log(id, iso(start), complete.length, "full traces");
  return { feed, locations: data.location };
}

async function run() {
  await fs.mkdir("public/telemetry", { recursive: true });
  const outlines = {},
    elevations = {},
    seats = {};
  for (const id of circuitIds) {
    const path = "public" + feedPath(id);
    const { feed, locations } =
      id === "monza"
        ? {
            feed: JSON.parse(await fs.readFile(path, "utf8")),
            locations: await load(
              9912,
              "location",
              "&date%3E=2025-09-07T13:05:00&date%3C=2025-09-07T13:10:36",
            ),
          }
        : await extract(id);
    seats[id] = Object.fromEntries(
      feed.drivers.filter((d) => d.laps.length).map((d) => [d.code, d.number]),
    );
    if (id !== "monza") await fs.writeFile(path, JSON.stringify(feed));
    const ref = referenceLap(feed);
    const heights = new Map(
      locations
        .filter((row) => row.driver_number === ref.number)
        .map((row) => [Date.parse(row.date), row.z]),
    );
    elevations[feed.key] = ref.trace.map(([t]) => heights.get(t));
    if (elevations[feed.key].some((z) => !Number.isFinite(z)))
      throw Error("Missing elevation for " + id);
    // Derive small, independent previews so browsing six tracks downloads only one feed.
    const trace = trackProjection(feed).trace.split(" ");
    outlines[id] = trace
      .filter((_, i) => i % 3 === 0)
      .map((xy) => xy.split(",").map(Number).map(Math.round).join(","))
      .join(" ");
  }
  await fs.writeFile(
    "src/lib/timing/seats.json",
    JSON.stringify(seats, null, 2) + "\n",
  );
  await fs.writeFile(
    "src/lib/timing/elevations.json",
    JSON.stringify(elevations) + "\n",
  );
  await fs.writeFile(
    "src/lib/timing/outlines.json",
    JSON.stringify(outlines, null, 2) + "\n",
  );
}
run().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
