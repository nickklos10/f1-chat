// Refresh a completed season with Node 24+ and node --use-env-proxy.
import { writeFile } from "node:fs/promises";
import { setTimeout as wait } from "node:timers/promises";

const year = Number(process.argv[2]);
if (!Number.isInteger(year) || year < 1950) throw Error("Provide a year");
async function get(path) {
  await wait(2400);
  const url = "https://api.jolpi.ca/ergast/f1/" + year + "/" + path;
  const response = await fetch(url, {
    headers: {
      "User-Agent": "F1GPT/1.0 (https://github.com/nickklos10/f1-chat)",
    },
  });
  if (!response.ok) throw Error(url + " " + response.status);
  return (await response.json()).MRData;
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
    entry.results.push(...race.Results.map((r) => r.Driver.code));
    offset += race.Results.length;
  }
  if (offset >= +data.total) break;
  if (offset === before) throw Error("Missing results");
}
if (
  races.length !== +table.round ||
  teams.round !== table.round ||
  races.some(
    (r) =>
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
console.log(year, drivers[0], races.length);
