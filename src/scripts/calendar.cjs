const { decodeCalendar } = require("../lib/timing/schedule");
const { writeFileSync } = require("node:fs");
async function sync() {
  const { call } = await require("./racehooks.cjs")();
  const year = new Date().getUTCFullYear();
  const { events } = await call(
    "/events?season=" + year + "&order=asc&limit=40",
  );
  const data = decodeCalendar(events, year);
  writeFileSync("src/data/schedule.json", JSON.stringify(data, null, 2) + "\n");
  console.log("RaceHooks", year, data.races.length, "races");
}
sync().catch(() => {
  console.error(
    "Could not update the calendar. Check RaceHooks credentials and season availability.",
  );
  process.exitCode = 1;
});
