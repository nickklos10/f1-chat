import { useRef, useState, type CSSProperties } from "react";
import {
  ArrowLeftRight,
  ArrowUpRight,
  ChevronRight,
  ChevronLeft,
} from "lucide-react";
import { podiums, type Driver, type Season } from "@/lib/seasons";
import { DriverArchive, driverRaces, seatNumber } from "./driver-archive";
import { Helmet } from "./helmet";
const colors: Record<string, string> = {
  McLaren: "#ff8a23",
  Mercedes: "#29e3ca",
  Ferrari: "#ff403b",
  "Red Bull": "#508bff",
  Williams: "#36acff",
  Alpine: "#ff9cce",
  "Aston Martin": "#31c994",
  RB: "#95a9ff",
  Audi: "#f44232",
  Sauber: "#68e834",
  Cadillac: "#bfbdad",
  Haas: "#bfc5d1",
};
export const teamColor = (team: string) =>
  colors[team.split(" / ")[0].replace(" F1 Team", "")] || "#a6acba";
export const teamStyle = (team: string) =>
  ({ "--team": teamColor(team) }) as CSSProperties;
const short = (s: string) => s.replaceAll(" F1 Team", "");
function Form({ season, driver }: { season: Season; driver: Driver }) {
  const [index, setIndex] = useState<number>();
  const races = season.races;
  const details = races.map((r) => r.results.indexOf(driver.code) + 1);
  const i = index ?? details.findLastIndex((n) => n > 0);
  return (
    <div className="season-form">
      <div>
        <h3>Race finishes</h3>
        <span aria-live="polite">
          {races[i]?.name.replace(" Grand Prix", "")}{" "}
          <strong>{details[i] ? "P" + details[i] : "—"}</strong>
        </span>
      </div>
      <div className="finish-bars" onMouseLeave={() => setIndex(undefined)}>
        {races.map((r, j) => (
          <button
            key={r.name}
            aria-label={
              r.name + " · " + (details[j] ? "P" + details[j] : "No result")
            }
            aria-pressed={i === j}
            onFocus={() => setIndex(j)}
            onMouseEnter={() => setIndex(j)}
            onClick={() => setIndex(j)}
          >
            <i
              style={{
                height:
                  (details[j] ? Math.max(5, 100 - (details[j] - 1) * 4.4) : 1) +
                  "%",
              }}
            />
          </button>
        ))}
      </div>
      <div className="axis">
        <span>R01</span>
        <span>R{races.length}</span>
      </div>
    </div>
  );
}
type Props = {
  season: Season;
  driversView: boolean;
  ask: (q: string) => void;
  compare: (d: Driver) => void;
  focusCode?: string;
};
export function Rankings({
  season,
  driversView,
  ask,
  compare,
  focusCode,
}: Props) {
  const { drivers, constructors, year } = season;
  const rows = driversView ? drivers : constructors;
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      driversView ? drivers.findIndex((d) => d.code === focusCode) : 0,
    ),
  );
  const selected = rows[index];
  const driver = driversView ? drivers[index] : undefined;
  const replay = driver && driverRaces(driver.code, year)[0];
  const team = driver?.team || selected.name;
  const members = drivers.filter((d) => d.team.includes(team));
  const number = index + 1;
  const name = selected.name.split(" ");
  const title = driver ? name.at(-1) : short(team);
  const profile = useRef<HTMLElement>(null);
  function pick(i: number) {
    setIndex((i + rows.length) % rows.length);
    if (window.matchMedia("(max-width:780px)").matches)
      profile.current?.scrollIntoView({ block: "nearest" });
  }
  return (
    <div className="championship">
      <section className="ranking-list">
        <div className="rank-row rank-heading">
          <span>Pos</span>
          <span>{driversView ? "Driver" : "Constructor"}</span>
          <span>Wins</span>
          <span>Points</span>
        </div>
        {rows.map((d, i) => {
          const squad = driversView ? drivers[i].team : d.name;
          return (
            <button
              key={d.name}
              className="rank-row"
              aria-pressed={i === index}
              onClick={() => pick(i)}
              style={teamStyle(squad)}
            >
              <span className="rank-pos">{String(i + 1).padStart(2, "0")}</span>
              <span className="competitor">
                <b>{driversView ? d.name : short(d.name)}</b>
                <small>
                  {driversView
                    ? short(squad)
                    : drivers
                        .filter((v) => v.team.includes(squad))
                        .map((v) => v.code)
                        .join(" · ")}
                </small>
              </span>
              <span>{d.wins}</span>
              <span className="rank-points">
                <i>
                  <i
                    style={{ width: (100 * d.points) / rows[0].points + "%" }}
                  />
                </i>
                <b>{d.points}</b>
              </span>
              <ChevronRight size={16} />
            </button>
          );
        })}
      </section>
      <aside ref={profile} className="spotlight" style={teamStyle(team)}>
        <div className="helmet-stage">
          <div className="poster-code" aria-hidden>
            {driver?.code || short(team).slice(0, 3).toUpperCase()}
          </div>
          <div key={selected.name} className="illustration">
            <Helmet
              rank={replay ? seatNumber(replay, driver.code) : number}
              code={driver?.code || short(team).slice(0, 3).toUpperCase()}
            />
          </div>
          <div className="rank-stamp">P{number}</div>
          <div className="focus-arrows">
            <button aria-label="Previous entry" onClick={() => pick(index - 1)}>
              <ChevronLeft size={17} />
            </button>
            <button aria-label="Next entry" onClick={() => pick(index + 1)}>
              <ChevronRight size={17} />
            </button>
          </div>
        </div>
        <div className="bio">
          <div className="bio-title" aria-live="polite">
            <div>
              <span>
                {driver ? name.slice(0, -1).join(" ") : year + " constructor"}
              </span>
              <h2>{title}</h2>
            </div>
            <span>{driver ? short(team) : ""}</span>
          </div>
          {driver && (
            <DriverArchive
              key={year + driver.code}
              driver={driver}
              year={year}
            />
          )}
          <div className="figures">
            <div>
              <b>{selected.points}</b>
              <span>Points</span>
            </div>
            <div>
              <b>{selected.wins}</b>
              <span>Wins</span>
            </div>
            <div>
              <b>{driver ? podiums(season, driver) : members.length}</b>
              <span>{driver ? "Podiums" : "Drivers"}</span>
            </div>
          </div>
          {driver ? (
            <Form key={driver.code} driver={driver} season={season} />
          ) : (
            <div className="roster">
              {members.map((d) => (
                <div key={d.code}>
                  {d.name}
                  <b>{d.code}</b>
                </div>
              ))}
            </div>
          )}
          <div className="focus-actions">
            {driver && (
              <button onClick={() => compare(driver)}>
                <ArrowLeftRight size={16} />
                Compare
              </button>
            )}
            <button
              onClick={() =>
                ask(
                  driver
                    ? "How did " + driver.name + " finish in " + year + "?"
                    : short(team) + " standings in " + year,
                )
              }
            >
              Ask F1GPT <ArrowUpRight size={16} />
            </button>
          </div>
        </div>
      </aside>
    </div>
  );
}
