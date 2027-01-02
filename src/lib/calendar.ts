import { schedule } from "./timing/schedule";
import { seasons, raceDate } from "./seasons";
export { schedule };
type Race = {
  date: string;
  name: string;
  city: string;
  country: string;
  circuit: string;
  status?: string;
  results?: string[];
};

export function raceStatus(r: Race, now = Date.now()) {
  const state = r.status?.toLowerCase();
  if (state === "cancelled" || state === "canceled") return "Cancelled";
  if (state === "postponed") return "Postponed";
  if (
    r.results?.length ||
    ["complete", "completed", "finished", "finalised", "ended"].includes(state)
  )
    return "Completed";
  if (Date.parse(r.date) > now) return "Upcoming";
  if (
    ["active", "live", "started", "in_progress"].includes(state) &&
    now - Date.parse(r.date) < 4 * 3600000
  )
    return "In progress";
  return "Unconfirmed";
}
export function raceSentence(r: Race) {
  const date = raceDate(r.date);
  switch (raceStatus(r)) {
    case "Completed":
      return "The " + r.name + " took place on " + date + ".";
    case "Upcoming":
      return (
        "The " +
        r.name +
        " is scheduled to take place on " +
        date +
        " at " +
        r.date.slice(11, 16) +
        " UTC."
      );
    case "Cancelled":
      return "The " + r.name + " was cancelled.";
    case "Postponed":
      return "The " + r.name + " was postponed.";
    case "In progress":
      return "The " + r.name + " is in progress.";
    default:
      return (
        "The " +
        r.name +
        " was scheduled for " +
        date +
        ". Its result is unconfirmed."
      );
  }
}
const clean = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export function calendarAnswer(
  question: string,
  selected: number,
  current = schedule,
) {
  return calendarPlan(question, selected, current)?.text;
}
export function calendarPlan(
  question: string,
  selected: number,
  current = schedule,
) {
  const q = clean(question);
  const years = q.match(/\b(?:19|20)\d\d\b/g) ?? [];
  if (years.length > 1) return;
  const next =
    /^(?:(?:what|when|where)(?: s| is| will)? )?(?:the )?next (?:f1 )?(?:race|grand prix|gp)(?: take place)?$/.test(
      q,
    );
  const year =
    Number(years[0]) ||
    (next ||
    /\b(upcoming|will|scheduled|this year|when is|yet|what time|what date|has the)\b/.test(
      q,
    )
      ? current.year
      : selected);
  const rows: Race[] =
    year === current.year
      ? current.races
      : seasons.find((s) => s.year === year)?.races;
  if (!rows) return;
  const source =
    year === current.year
      ? "RaceHooks · schedule as of " + raceDate(current.asOf)
      : "Jolpica F1";
  const footer = "\n\n" + source + " · [Calendar](#calendar)";
  const answer = (text: string) => ({
    text: text + footer,
    scheduled: year === current.year,
  });
  if (next) {
    const upcoming = rows.find((r) => raceStatus(r) === "Upcoming");
    return answer(
      upcoming
        ? raceSentence(upcoming) + " " + upcoming.circuit + "."
        : "There’s no upcoming race in the published schedule.",
    );
  }
  if (
    /^(?:(?:show|list|give)(?: me)? )?(?:the )?(?:(?:\d{4}|f1|race|season) )*(?:calendar|schedule|upcoming races)(?: (?:for )?\d{4})?$/.test(
      q,
    )
  ) {
    return answer(
      "**" +
        year +
        " season**\n\n" +
        rows
          .filter(
            (r) => !q.includes("upcoming") || raceStatus(r) === "Upcoming",
          )
          .map((r) => raceDate(r.date) + " · " + r.name + " · " + raceStatus(r))
          .join("  \n"),
    );
  }
  if (
    !/^(when (?:is|was|will|did|does)|has |did |will |is |what date |what time )/.test(
      q,
    ) ||
    !/\b(race|grand prix|gp|take place|happen|held)\b/.test(q) ||
    /\b(win|won|finish|qualify|pole|fastest|points|lead|safety|tyres|lap|laps|start from)\b/.test(
      q,
    )
  )
    return;
  const named = rows.filter((r) =>
    [r.name.replace(" Grand Prix", ""), r.country, r.city, r.circuit].some(
      (n) => n && (" " + q + " ").includes(" " + clean(n) + " "),
    ),
  );
  if (named.length === 1)
    return answer(raceSentence(named[0]) + " " + named[0].circuit + ".");
}
