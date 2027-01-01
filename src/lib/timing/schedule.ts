import schedule from "../../data/schedule.json";
export { schedule };

// Return only the race session. A completed practice cannot confirm the GP.
export function decodeCalendar(
  events: Record<string, any>[],
  year: number,
): typeof schedule {
  if (!Array.isArray(events) || !events.length || events.length > 40)
    throw Error("Missing schedule");
  const field = (value: unknown) => {
    if (
      typeof value !== "string" ||
      !value.trim() ||
      value.length > 120 ||
      /[\[\]<>\n\r]/.test(value)
    )
      throw Error("Invalid schedule field");
    return value.trim();
  };
  const races = events
    .map((e) => {
      const race = e.sessions?.find((s: { type: string }) => s.type === "r");
      const date = new Date(race?.startDate);
      if (date.getUTCFullYear() !== year) throw Error("Invalid session date");
      return {
        name: field(e.name),
        circuit: field(e.circuitName),
        city: field(e.location),
        country: field(e.countryName),
        date: date.toISOString(),
        status: field(/cancel|postpon/i.test(e.state) ? e.state : race.status),
      };
    })
    .sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  return { year, asOf: new Date().toISOString().slice(0, 10), races };
}
