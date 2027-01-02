const { setTimeout: wait } = require("node:timers/promises");
const sessions = {
  australia: 11234,
  japan: 11253,
  monaco: 11299,
  "great-britain": 11326,
};
async function get(key, channel, query = "") {
  for (let attempt = 0; attempt < 3; attempt++) {
    await wait(600);
    const response = await fetch(
      "https://api.openf1.org/v1/" + channel + "?session_key=" + key + query,
      { redirect: "error", signal: AbortSignal.timeout(18000) },
    );
    if (response.ok) {
      const data = await response.json();
      if (
        !Array.isArray(data) ||
        !data.length ||
        data.some((d) => d.session_key !== key)
      )
        throw Error("Session mismatch");
      return data;
    }
    if (response.status !== 429 && response.status < 500) break;
    const delay =
      Number(response.headers.get("retry-after")) || 2 ** (attempt + 1);
    if (delay > 20) break;
    await wait(delay * 1000);
  }
  throw Error("OpenF1 unavailable");
}
// RaceHooks simulation clocks have arbitrary epochs. Confirm the offset independently
// across several leader lap boundaries before accepting a historical session.
function alignment(rows, laps) {
  const delta = [];
  for (const [time, patch] of rows) {
    if (!(patch.lap >= 2 && patch.lap <= 10)) continue;
    const dates = laps
      .filter((l) => l.lap_number === patch.lap && l.date_start)
      .map((l) => Date.parse(l.date_start));
    if (dates.length) delta.push(time - Math.min(...dates));
  }
  const drift = Math.max(...delta) - Math.min(...delta);
  if (delta.length < 3 || !(drift < 1000)) throw Error("Clocks do not match");
  return Math.max(...delta) + 1000;
}
async function enrich(rows, id) {
  const key = sessions[id];
  if (!key || rows.some(([, d]) => d.top?.length)) return;
  const offset = alignment(rows, await get(key, "laps", "&lap_number<=12"));
  const start = rows.find(([, d]) => d.status === "started")[0],
    end = Math.max(...rows.map(([t]) => t));
  const toTime = (d) => Date.parse(d.date) + offset;
  const drivers = new Map(
    rows
      .filter(([t]) => t <= start)
      .flatMap(([, d]) =>
        (d.drivers || []).filter((p) => p.code).map((p) => [p.number, p.code]),
      ),
  );
  const order = new Map();
  const positions = await get(key, "position");
  const additions = [];
  for (const p of positions.sort((a, b) => toTime(a) - toTime(b))) {
    const t = toTime(p);
    if (
      !Number.isFinite(t) ||
      t > end ||
      p.position < 1 ||
      p.position > 3 ||
      !drivers.has(p.driver_number)
    )
      continue;
    order.set(p.position, p.driver_number);
    if (order.size === 3 && new Set(order.values()).size === 3)
      additions.push([
        t,
        {
          top: [1, 2, 3].map((pos) => [
            String(order.get(pos)),
            pos,
            drivers.get(order.get(pos)),
          ]),
        },
      ]);
  }
  if (!additions.length) throw Error("Missing positions");
  if (!rows.some(([, d]) => d.messages?.length)) {
    for (const m of await get(key, "race_control")) {
      const t = toTime(m);
      if (t >= start - 60000 && t <= end && typeof m.message === "string")
        additions.push([
          t,
          {
            messages: [
              {
                text: m.message.slice(0, 400),
                lap: m.lap_number,
                utc: new Date(m.date).toISOString(),
              },
            ],
          },
        ]);
    }
  }
  rows.push(...additions);
}
module.exports = { alignment, enrich };
