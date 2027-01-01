// Refresh a completed season with Node 24+ and node --use-env-proxy.
import { readFile, mkdir, writeFile, rename } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const year = Number(process.argv[2]);
if (!Number.isInteger(year) || year < 1950) throw Error("Provide a year");
const cache = new URL("../../.jolpica/", import.meta.url);
const output = new URL("../../public/classifications/", import.meta.url);
await mkdir(cache, { recursive: true });
await mkdir(output, { recursive: true });
const force = process.argv.includes("--refresh");
let requests = 0,
  hits = 0;
async function get(path) {
  const file = new URL(
    year + "-" + encodeURIComponent(path).replaceAll("%", "_") + ".json",
    cache,
  );
  if (!force) {
    try {
      const saved = JSON.parse(await readFile(file, "utf8"));
      if (Date.now() - saved.time < 86400000 && saved.data) {
        hits++;
        return saved.data;
      }
    } catch (e) {
      if (e.code !== "ENOENT") throw e;
    }
  }
  const url = "https://api.jolpi.ca/ergast/f1/" + year + "/" + path;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (requests++) await wait(1200);
    const response = await fetch(url, {
      signal: AbortSignal.timeout(15000),
      headers: {
        "User-Agent": "F1GPT/1.0 (https://github.com/nickklos10/f1-chat)",
      },
    });
    if (response.ok) {
      const data = (await response.json()).MRData;
      if (!data?.RaceTable && !data?.StandingsTable)
        throw Error("Invalid response from " + url);
      const tmp = new URL(file.href + "." + process.pid + ".tmp");
      await writeFile(tmp, JSON.stringify({ time: Date.now(), data }));
      await rename(tmp, file);
      return data;
    }
    const retry = response.headers.get("Retry-After");
    const delay = retry
      ? Number.isFinite(Number(retry))
        ? Number(retry) * 1000
        : Date.parse(retry) - Date.now()
      : 5000 * 2 ** attempt;
    if (
      ![429, 502, 503, 504].includes(response.status) ||
      attempt === 2 ||
      !Number.isFinite(delay) ||
      delay > 60000
    )
      throw Error(url + " " + response.status + " retry after " + retry);
    await wait(Math.max(1000, delay));
  }
}

const standings = async (type) =>
  (await get(type + "standings/")).StandingsTable.StandingsLists[0];
const table = await standings("driver");
const teams = await standings("constructor");
const drivers = table.DriverStandings.map(
  ({ Driver, Constructors, points, wins }) => ({
    name: Driver.givenName + " " + Driver.familyName,
    code: Driver.code,
    team: Constructors.map((c) => c.name).join(" / "),
    points: +points,
    wins: +wins,
  }),
);
const constructors = teams.ConstructorStandings.map(
  ({ Constructor, points, wins }) => ({
    name: Constructor.name,
    points: +points,
    wins: +wins,
  }),
);
const races = [];
const details = [];
let offset = 0;
while (true) {
  const data = await get(
    "results/?limit=100" + (offset ? "&offset=" + offset : ""),
  );
  const before = offset;
  for (const race of data.RaceTable.Races) {
    const entry = (races[race.round - 1] ??= {
      name: race.raceName,
      date: race.date,
      circuit: race.Circuit.circuitName,
      city: race.Circuit.Location.locality,
      country: race.Circuit.Location.country,
      results: [],
    });
    const rows = (details[race.round - 1] ??= []);
    for (const r of race.Results) {
      if (+r.position !== rows.length + 1)
        throw Error("Missing classification position");
      rows.push({
        code: r.Driver.code,
        grid: +r.grid,
        laps: +r.laps,
        points: +r.points,
        status: r.Time?.time || r.status,
        fastest: r.FastestLap?.Time?.time ?? null,
      });
    }
    entry.results.push(...race.Results.map((r) => r.Driver.code));
    offset += race.Results.length;
  }
  if (offset >= +data.total) break;
  if (offset === before) throw Error("Missing results");
}
if (
  races.length !== +table.round ||
  teams.round !== table.round ||
  Array.from(races).some(
    (r) =>
      !r ||
      r.results.length < 3 ||
      r.results.some((code) => !drivers.some((d) => d.code === code)) ||
      new Set(r.results).size !== r.results.length,
  )
)
  throw Error("Inconsistent data");
await writeFile(
  new URL("../data/" + year + ".json", import.meta.url),
  JSON.stringify({ year, drivers, constructors, races }, null, 2) + "\n",
);
await writeFile(
  new URL(year + ".json", output),
  JSON.stringify(details) + "\n",
);
console.log({ year, rounds: races.length, requests, hits });
