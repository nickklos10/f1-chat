import { replays } from "./replays";
import type { Turn } from "../chat-engine";
import { at, gridAt, type LiveResponse } from "./feed";
import { elapsed, type SessionBoard } from "./session";
import { timingAnswer } from "./engineer";

const normalize = (text: string) =>
  text
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const clock = (t: number) =>
  new Date(t).toISOString().replace("T", " ").slice(0, 19) + " UTC";
const link = "[Live feed](#timing?live)";
// Provider text is data, never executable Markdown or a tool instruction.
export const plain = (text: string) =>
  text
    .replace(/[\u0000-\u001f]/g, " ")
    .replace(/[<>[\]()*_`~\\|!]/g, "")
    .slice(0, 400);

export function timingIntent(history: Turn[]) {
  const q = normalize(history.at(-1).content);
  const last = history.at(-2);
  const follow = last?.role === "assistant" && last.content.includes(link);
  if (
    /\b(19\d\d|20\d\d|replay|archive|yesterday|last race|last year|championship|standings|historical|history)\b/.test(
      q,
    )
  )
    return false;
  if (
    follow &&
    /^(?:what about |and |how about )?(?:now|again|update|refresh|weather|temperature|track|rain|flags?|lap|race control|gaps?|leader|drivers?|safety car|positions?)$/.test(
      q,
    )
  )
    return true;
  if (
    /^(?:how many )?(?:more )?(?:full )?laps (?:are )?(?:remain(?:ing)?|left|to go|completed)(?: after (?:this|the current)(?: one| lap)?)?$/.test(
      q,
    )
  )
    return true;
  if (
    /\b(?:track|asphalt)\b/.test(q) &&
    /\b(?:air|ambient)\b/.test(q) &&
    /\b(?:temperature|warmer|cooler|hotter|difference|delta|vs)\b/.test(q)
  )
    return true;
  if (
    /\b(?:deleted times?|deleted laps?|lap times? deleted)\b/.test(q) &&
    /\b(?:latest|last|recent|now|current)\b/.test(q)
  )
    return true;
  if (
    /^(?:explain|what does|how (?:does|do|can)|why|when did|what is a|whats a)\b/.test(
      q,
    ) &&
    !/(?:right now|currently|live)\b/.test(q)
  )
    return false;
  if (
    /\b(?:live|now|currently|current|at the moment|today|latest)\b/.test(q) &&
    /\b(?:lap|laps|weather|temperature|conditions|rain|raining|humidity|wind|wet|dry|flags?|track|safety car|vsc|race control|messages?|session|race|gp|timing|telemetry|positions?|leader|leads|leading|winning|gaps?|speed|drivers?|running order|p1|on track|tyres?)\b/.test(
      q,
    )
  )
    return true;
  return /^(?:what lap (?:is it|are (?:we|they) on|is the race on)|(?:show me |give me )?(?:a )?race update|whats happening on track|what did race control say|how many laps (?:are left|left|remaining|to go)|is it raining|who(?:s| is)? (?:leads|leading|in p1|winning)(?: the race)?|is (?:there a |the )?(?:safety car|vsc|red flag|yellow flag)(?: out)?|(?:what is|whats) (?:the )?(?:track temperature|weather|track status|flag status)|(?:is (?:there )?a(?:n f1)? |is the )(?:race|session) (?:on|underway|live)|race control|live update|session status)$/.test(
    q,
  );
}

export function fromFull(r: LiveResponse): SessionBoard {
  const t = r.sample,
    feed = r.feed;
  const grid = gridAt(feed, t),
    w = at(feed.weather, t);
  return {
    active: true,
    title: feed.title,
    kind: feed.type,
    lap: Math.max(...grid.map((d) => d.lap ?? 0)) || undefined,
    weather: w ? { air: w[1], track: w[2], rain: !!w[3] } : undefined,
    weatherAt: w?.[0],
    drivers: grid.map(({ d }) => ({
      name: d.name,
      number: d.number,
      code: d.code,
    })),
    messages: feed.control
      .filter(([time]) => time <= t)
      .slice(-3)
      .reverse()
      .map(([time, text, lap]) => ({
        text,
        lap,
        utc: new Date(time).toISOString(),
      })),
  };
}
export function liveAnswer(question: string, r: LiveResponse) {
  const q = normalize(question);
  const full =
    r.state === "active" && r.feed && r.sample && r.now - r.sample <= 22000;
  const b = full ? fromFull(r) : r.board;
  const source = full
    ? ["OpenF1 · " + clock(r.sample)]
    : [
        b?.hooks &&
          "RaceHooks · " +
            (b.hooks === "active" || b.hooks === "idle"
              ? clock(b.hooksAt ?? r.now)
              : b.hooks),
        b?.dash &&
          "F1Dash · " +
            (b.dash === "active" || b.dash === "idle"
              ? clock(b.dashAt ?? r.now)
              : b.dash),
      ].filter(Boolean);
  const sim = r.simulation;
  const footer = sim
    ? "\n\nRaceHooks replay" +
      (sim.id === "canada" ? "" : " + OpenF1") +
      " · " +
      replays[sim.id].country +
      " 2026 · " +
      elapsed(sim.ms)
    : "\n\n" + [...source, link].join("  \n");
  if (!b || (!b.active && !sim)) {
    const idle =
      b?.hooks === "idle" || b?.dash === "idle" || r.state === "inactive";
    return (
      (idle
        ? "**No active session reported.** The timing board will check again automatically."
        : r.state === "unconfigured" && !b
          ? "**Live timing is not configured.**"
          : "**Live timing is unavailable.** I can’t confirm conditions at the circuit.") +
      " [Watch the recorded Monza session](#timing?replay)." +
      footer
    );
  }
  const lines: string[] = [];
  const summary =
    /\b(?:summary|update|overview|briefing|live timing|session status|refresh|again|happening)\b/.test(
      q,
    ) || /^(?:and |what about |how about )?(?:now|track)$/.test(q);
  const lap = /\blaps?\b/.test(q) && !/lap times?|last lap|fastest lap/.test(q);
  const weather =
    /\b(?:weather|temperature|conditions|rain|raining|wind|humidity|wet|dry)\b/.test(
      q,
    );
  const flags = /\b(?:flag|flags|safety car|vsc|track status)\b/.test(q);
  const control = /\b(?:race control|messages?)\b/.test(q);
  const performance =
    /\b(?:leader|leads|leading|winning|p1|gaps?|positions?|running order|telemetry|speed|tyres?|lap times?|last lap|fastest lap)\b/.test(
      q,
    );
  if (lap || summary) {
    if (b.lap == null) {
      if (lap) lines.push("Lap count hasn’t been reported yet.");
    } else {
      const remaining =
        b.total >= b.lap && b.total > 0 ? b.total - b.lap : undefined;
      lines.push(
        "**Lap " +
          b.lap +
          (remaining == null ? "" : " of " + b.total) +
          "**" +
          (remaining == null
            ? ""
            : " · " + remaining + " full laps after this one"),
      );
    }
  }
  if (flags || summary) {
    if (b.flag) lines.push("Track status · **" + plain(b.flag) + "**");
    else if (flags) lines.push("No current track flag reported.");
  }
  if (weather || summary) {
    const w = b.weather;
    const values = [
      w?.rain != null ? (w.rain ? "Rain" : "Dry") : null,
      w?.track != null ? "Track " + w.track + "°C" : null,
      w?.air != null ? "Air " + w.air + "°C" : null,
      w?.humidity != null ? "Humidity " + w.humidity + "%" : null,
      w?.wind != null ? "Wind " + w.wind + " m/s" : null,
    ].filter(Boolean);
    if (values.length)
      lines.push(
        values.join(" · ") +
          (b.weatherAt && !sim ? " · " + clock(b.weatherAt) : ""),
      );
    else if (weather) lines.push("No recent weather reading is available.");
  }
  if (control || summary || (flags && !b.flag)) {
    const latest = b.messages?.slice(0, control ? 3 : 1) || [];
    for (const m of latest)
      lines.push(
        "Race control" +
          (m.utc ? " · " + m.utc.slice(11, 19) + " UTC" : "") +
          (m.lap ? " · Lap " + m.lap : "") +
          " — " +
          plain(m.text),
      );
    if (control && !latest.length)
      lines.push("No race control messages have been received.");
  }
  if (sim && (performance || summary || /top (?:3|three)/.test(q))) {
    if (
      summary ||
      /\b(?:leader|leads|leading|winning|p1|top (?:3|three)|positions?|running order)\b/.test(
        q,
      )
    ) {
      lines.push(
        sim.top[0]
          ? "Running order · " +
              sim.top.map((code, i) => "P" + (i + 1) + " " + code).join(" · ")
          : "No leader has been reported yet.",
      );
    }
    if (
      /\b(?:gaps?|telemetry|speed|tyres?|lap times?|last lap|fastest lap)\b/.test(
        q,
      )
    )
      lines.push(
        "This replay has no verified gaps, lap times, tyre data or car telemetry.",
      );
  } else if (performance) {
    if (full) {
      const grid = gridAt(r.feed, r.sample);
      lines.push(
        plain(
          timingAnswer(
            q.replace(/winning|in p1/, "leading"),
            grid,
            grid.slice(0, 2),
          ),
        ),
      );
    } else
      lines.push(
        "The free feeds don’t provide live running order, gaps or car telemetry. Car locations can’t establish who leads.",
      );
  }
  if (
    /\b(?:drivers?|who is on track|whos on track)\b/.test(q) &&
    !performance
  ) {
    const list = b.drivers?.map(
      (d) => "#" + d.number + " " + plain(d.code || d.name || ""),
    );
    lines.push(
      list?.length
        ? "Entry list · " + list.join(", ")
        : "No driver list received yet.",
    );
  }
  if (sim && !lines.length)
    lines.push(
      "Ask about the leader, lap, weather, flags, drivers or the latest race control message at this point in the replay.",
    );
  const title = [b.title, b.kind, sim ? "Replay" : b.status]
    .filter(Boolean)
    .map(plain)
    .join(" · ");
  return (
    ["**" + (title || "Session active") + "**", ...lines].join("\n\n") + footer
  );
}
