import { ArrowLeft, ChevronLeft, ChevronRight, Video } from "lucide-react";
import { useState, type CSSProperties } from "react";
import { Helmet } from "./helmet";
import { podiums, raceDate, seasons } from "@/lib/seasons";
import bios from "@/data/driver-bios.json";
import { gapText, lapText, type Feed, type Entry } from "@/lib/timing/feed";

export function DriverFocus({
  feed,
  grid,
  entry,
  live,
  time,
  close,
  change,
  follow,
}: {
  feed: Feed;
  grid: Entry[];
  entry: Entry;
  live: boolean;
  time: number;
  close: () => void;
  change: (n: number) => void;
  follow?: () => void;
}) {
  const { d, car, last } = entry;
  const year = new Date(feed.start).getUTCFullYear();
  const season = seasons.find((s) => s.year === year);
  const profile = bios[d.code as keyof typeof bios];
  const archive = season?.drivers.find((driver) => driver.code === d.code);
  const teammate = grid.find(
    (e) => e.d.team === d.team && e.d.number !== d.number,
  );
  const [showResults, setShowResults] = useState(false);
  const index = grid.indexOf(entry);
  const laps = d.laps.filter((l) => l[2] && l[0] + l[2] * 1000 <= time);
  const best = Math.min(...laps.map((l) => l[2]));
  const notices = feed.control
    .filter(
      ([at, text]) =>
        at <= time &&
        text
          .toUpperCase()
          .split(/[^A-Z0-9]+/)
          .includes(d.code),
    )
    .slice(-3)
    .reverse();
  const speed = d.cars.reduce(
    (peak, [t, s]) => (t <= time && t >= feed.start ? Math.max(peak, s) : peak),
    -1,
  );
  const age =
    profile &&
    year -
      Number(profile.born.slice(0, 4)) -
      Number(
        new Date(feed.start).toISOString().slice(5, 10) < profile.born.slice(5),
      );
  const facts = [
    ["Position", entry.pos ? "P" + entry.pos : "—"],
    ["To leader", entry.pos === 1 ? "Leader" : gapText(entry.gap?.[1])],
    ["Interval", gapText(entry.gap?.[2])],
    ["Speed", car ? car[1] + " km/h" : "—"],
    [
      !live ? "Peak in replay" : "Recent peak",
      speed < 0 ? "—" : speed + " km/h",
    ],
    ["Gear", car?.[2] ?? "—"],
    ["Last lap", lapText(last?.[2])],
    [
      !live ? "Best in replay" : "Recent best",
      Number.isFinite(best) ? lapText(best) : "—",
    ],
    [
      "Tyre",
      entry.compound
        ? entry.compound.charAt(0) +
          entry.compound.slice(1).toLowerCase() +
          (entry.age != null ? " · " + entry.age : "")
        : "—",
    ],
  ];
  const name = archive?.name || profile?.name || d.name;
  const cycle = (step: number) =>
    change(grid[(index + step + grid.length) % grid.length].d.number);
  return (
    <section
      className="instrument driver-focus"
      aria-label={name + " profile"}
      style={{ "--team": d.color } as CSSProperties}
    >
      <div className="instrument-head">
        <button onClick={close}>
          <ArrowLeft size={16} />
          Timing tower
        </button>
        <div>
          <button aria-label="Previous driver" onClick={() => cycle(-1)}>
            <ChevronLeft />
          </button>
          <button aria-label="Next driver" onClick={() => cycle(1)}>
            <ChevronRight />
          </button>
        </div>
      </div>
      <div className="driver-hero">
        <div>
          <b>
            #{d.number} · {d.team}
          </b>
          <h2>{name}</h2>
          {profile && (
            <span>
              {profile.nationality} · Age {age} at this race
            </span>
          )}
          {follow && (
            <button onClick={follow}>
              <Video size={15} />
              Follow in 3D
            </button>
          )}
        </div>
        <Helmet rank={d.number} code={d.code} />
      </div>
      <dl className="driver-metrics">
        {facts.map(([key, value]) => (
          <div key={key}>
            <dt>{key}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      {teammate && (
        <button
          className="driver-mate"
          onClick={() => change(teammate.d.number)}
        >
          <span>Teammate</span>
          <b>{teammate.d.name}</b>
          {teammate.pos ? "P" + teammate.pos : "—"}
          <ChevronRight size={15} />
        </button>
      )}
      {laps.length > 0 && (
        <div className="focus-block">
          <h3>Completed laps</h3>
          <div className="split-line">
            <span>Lap</span>
            <span>S1</span>
            <span>S2</span>
            <span>S3</span>
            <span>Time</span>
          </div>
          {laps
            .slice(-4)
            .reverse()
            .map((l) => (
              <div key={l[0]} className="split-line">
                <b>{l[1]}</b>
                {l.slice(3).map((s, i) => (
                  <span key={i}>{s?.toFixed(3) ?? "—"}</span>
                ))}
                <b className={l[2] === best ? "purple" : ""}>{lapText(l[2])}</b>
              </div>
            ))}
        </div>
      )}
      {notices.length > 0 && (
        <div className="focus-block">
          <h3>Race control · {d.code}</h3>
          {notices.map(([at, msg]) => (
            <p key={at + msg}>{msg}</p>
          ))}
        </div>
      )}
      {archive && (
        <div className="focus-block">
          <button
            aria-expanded={showResults}
            onClick={() => setShowResults(!showResults)}
          >
            {year} season results{" "}
            <span>{showResults ? "Hide" : "Show spoilers"}</span>
          </button>
          {showResults && (
            <>
              <p>
                Championship P{season.drivers.indexOf(archive) + 1} ·{" "}
                {archive.points} pts · {archive.wins} wins ·{" "}
                {podiums(season, archive)} podiums
              </p>
              <ol>
                {season.races.map((r) => {
                  const place = r.results.indexOf(d.code) + 1;
                  return (
                    <li key={r.date}>
                      <span>{r.name.replace(" Grand Prix", "")}</span>
                      <b>{place ? "P" + place : "—"}</b>
                    </li>
                  );
                })}
              </ol>
            </>
          )}
        </div>
      )}
      {profile && (
        <p className="driver-credit">
          Born {raceDate(profile.born)} · Driver data from Jolpica and OpenF1
        </p>
      )}
    </section>
  );
}
