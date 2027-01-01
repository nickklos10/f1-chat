// node -r ts-node/register/transpile-only src/scripts/monza.cjs [optional input directory]
const { normalize } = require("../lib/timing/feed");
const fs = require("node:fs/promises");
const session = {
  session_key: 9912,
  country_name: "Italian Grand Prix",
  circuit_short_name: "Monza",
  session_name: "Race",
  date_start: "2025-09-07T13:05:35Z",
  date_end: "2025-09-07T13:10:35Z",
};
async function run() {
  const data = {};
  for (const channel of [
    "drivers",
    "position",
    "intervals",
    "laps",
    "stints",
    "weather",
    "race_control",
    "car_data",
    "location",
  ]) {
    if (process.argv[2])
      data[channel] = JSON.parse(
        await fs.readFile(process.argv[2] + "/" + channel + ".json", "utf8"),
      );
    else {
      const range = ["car_data", "location", "intervals"].includes(channel)
        ? "&date%3E=2025-09-07T13:05:00&date%3C=2025-09-07T13:10:36"
        : "";
      const response = await fetch(
        "https://api.openf1.org/v1/" + channel + "?session_key=9912" + range,
      );
      if (!response.ok) throw Error(channel + " " + response.status);
      data[channel] = await response.json();
      await new Promise((resolve) => setTimeout(resolve, 2200));
    }
    data[channel] = data[channel].filter(
      (r) => !r.date || Date.parse(r.date) <= Date.parse(session.date_end),
    );
    if (channel === "laps")
      data.laps = data.laps.filter((r) => r.lap_number <= 5);
    if (channel === "intervals")
      data.intervals = data.intervals.filter(
        (r) => r.date >= "2025-09-07T13:05:00",
      );
    if (channel === "stints")
      data.stints = data.stints.filter((r) => r.lap_start <= 5);
  }
  const feed = normalize(session, data);
  if (
    feed.drivers.length !== 20 ||
    feed.drivers.some((d) => d.cars.length < 1000 || d.locations.length < 1000)
  )
    throw Error("Incomplete extract");
  await fs.writeFile("public/monza.json", JSON.stringify(feed));
}
run();
