import { gapText, lapText, type Entry } from "./feed";

export function timingAnswer(question: string, grid: Entry[], pair: Entry[]) {
  const q = question.toLowerCase();
  const tokens = q.split(/[^\p{L}\d]+/u);
  const named = grid.filter(
    ({ d }) =>
      tokens.includes(d.code.toLowerCase()) ||
      tokens.includes(d.name.toLowerCase().split(" ").at(-1)) ||
      q.includes("#" + d.number + " ") ||
      q.endsWith("#" + d.number),
  );
  const chosen = named.length ? named : pair;
  if (/fastest.*lap|best.*lap/.test(q)) {
    const best = grid
      .filter((e) => e.last?.[2])
      .sort((a, b) => a.last[2] - b.last[2])[0];
    return best
      ? best.d.code +
          " has the quickest most recent completed lap at " +
          lapText(best.last[2]) +
          "."
      : "No lap times yet.";
  }
  if (/who.*(lead|first|p1)|leader\??$/.test(q) && !named.length) {
    const p1 = grid.find((e) => e.pos === 1),
      p2 = grid.find((e) => e.pos === 2);
    if (!p1) return "No leader has been reported yet.";
    return (
      p1.d.name +
      " leads" +
      (p1.lap ? " on lap " + p1.lap : "") +
      "." +
      (p2?.gap?.[1] != null
        ? " " + p2.d.code + " is second (" + gapText(p2.gap[1]) + ")."
        : "")
    );
  }
  if (/gap|behind|interval|ahead|position/.test(q)) {
    const [a, b] = chosen;
    const delta =
      chosen.length === 2 &&
      a.pos &&
      b.pos &&
      typeof (a.pos === 1 ? 0 : a.gap?.[1]) === "number" &&
      typeof (b.pos === 1 ? 0 : b.gap?.[1]) === "number"
        ? Math.abs(Number(a.gap?.[1] ?? 0) - Number(b.gap?.[1] ?? 0))
        : null;
    return (
      chosen
        .map(
          (e) =>
            e.d.code +
            " · P" +
            (e.pos ?? "—") +
            " · " +
            (e.pos === 1
              ? "leader"
              : gapText(e.gap?.[1]) +
                " to leader, " +
                gapText(e.gap?.[2]) +
                " to car ahead"),
        )
        .join(". ") +
      "." +
      (delta == null
        ? ""
        : " Approximate separation " + delta.toFixed(3) + "s.")
    );
  }
  if (/tyre|tire|compound/.test(q))
    return (
      chosen
        .map(
          (e) =>
            e.d.code +
            " · " +
            (e.compound || "unknown") +
            " · " +
            (e.age ?? "unknown") +
            " laps including this one",
        )
        .join(". ") + "."
    );
  if (/lap|sector/.test(q))
    return (
      chosen
        .map(
          (e) =>
            e.d.code +
            " · last lap " +
            lapText(e.last?.[2]) +
            " · sectors " +
            [3, 4, 5].map((i) => e.last?.[i]?.toFixed(3) ?? "—").join(" / "),
        )
        .join(". ") + "."
    );
  if (/speed|fast|gear|rpm|throttle|brak|telemetry|compare/.test(q)) {
    const speeds = chosen.map(
      ({ d, car }) =>
        d.code +
        " · " +
        (!car
          ? "no current sample"
          : car[1] +
            " km/h · gear " +
            car[2] +
            " · " +
            car[3] +
            " rpm · throttle " +
            (car[4] == null ? "—" : car[4] + "%") +
            " · brake " +
            (car[5] == null ? "—" : car[5] ? "on" : "off")),
    );
    return speeds.join(". ") + ".";
  }
  return "Ask about the leader, a gap, speed, gear, throttle, tyres or last lap. Name drivers by surname or three-letter code.";
}
