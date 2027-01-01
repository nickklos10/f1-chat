import { Classification } from "./classification";
import { useState } from "react";
import { ChevronDown, ArrowUpRight } from "lucide-react";
import { SeasonSelect } from "./pit-chat";
import { type Season, podiums, raceDate } from "@/lib/seasons";

type Props = {
  season: Season;
  onYear: (n: number) => void;
  ask: (q: string) => void;
  calendar: boolean;
};
const colors: Record<string, string> = {
  McLaren: "#ff8700",
  Mercedes: "#03d6be",
  Ferrari: "#ff3024",
  "Red Bull": "#4077ff",
  Williams: "#36aaff",
  Alpine: "#ff82d4",
  "Aston Martin": "#219d83",
  RB: "#7893ff",
  Audi: "#ccc",
  Sauber: "#54ef39",
  Cadillac: "#b1ac94",
};
export function Results({ season, onYear, ask, calendar }: Props) {
  const { year, races, drivers, constructors } = season;
  const [expanded, setExpanded] = useState<number[]>([]);
  const [view, setView] = useState("Drivers");
  const [pair, setPair] = useState([drivers[0], drivers[1]]);
  const [left, right] = pair;
  const driver = (code: string) => drivers.find((d) => d.code === code);
  const shared = races.filter((r) =>
    pair.every((d) => r.results.includes(d.code)),
  );
  const ahead = shared.filter(
    (r) => r.results.indexOf(left.code) < r.results.indexOf(right.code),
  ).length;
  return (
    <section className="wrap section">
      <div className="eyebrow">
        <i />
        Season archive
      </div>
      <div className="row">
        <h1>{calendar ? "Calendar" : "Standings"}</h1>
        <SeasonSelect year={year} onYear={onYear} />
      </div>
      {calendar ? (
        <div className="panel races">
          {races.map((r, i) => (
            <details
              key={r.name}
              onToggle={(event) => {
                const open = event.currentTarget.open;
                setExpanded((old) =>
                  open
                    ? [...old.filter((n) => n !== i), i]
                    : old.filter((n) => n !== i),
                );
              }}
            >
              <summary>
                <span className="round">{String(i + 1).padStart(2, "0")}</span>
                <span>
                  {r.name}
                  <small>{r.circuit}</small>
                </span>
                <time>{raceDate(r.date)}</time>
                <ChevronDown size={17} />
              </summary>
              {expanded.includes(i) && (
                <Classification
                  year={year}
                  round={i + 1}
                  drivers={drivers}
                  order={r.results}
                />
              )}
              <button
                className="action pill"
                onClick={() =>
                  ask(
                    "Who finished on the podium at the " +
                      year +
                      " " +
                      r.name +
                      "?",
                  )
                }
              >
                Ask F1GPT
                <ArrowUpRight size={16} />
              </button>
            </details>
          ))}
        </div>
      ) : (
        <>
          <div className="tabs">
            {["Drivers", "Constructors", "Head to head"].map((v) => (
              <button
                key={v}
                aria-pressed={v === view}
                onClick={() => setView(v)}
              >
                {v}
              </button>
            ))}
          </div>
          {view === "Head to head" ? (
            <>
              <div className="versus">
                {pair.map((d, i) => (
                  <div key={i} className="panel">
                    <label className="driver-select">
                      {d.name}
                      <ChevronDown size={16} />
                      <select
                        aria-label={"Driver " + (i + 1)}
                        value={d.code}
                        onChange={(e) =>
                          setPair(
                            pair.map((p, j) =>
                              j === i ? driver(e.target.value) : p,
                            ),
                          )
                        }
                      >
                        {drivers.map((p) => (
                          <option
                            key={p.code}
                            value={p.code}
                            disabled={pair[1 - i] === p}
                          >
                            {p.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <p>
                      {d.points} pts · {d.wins} wins · {podiums(season, d)}{" "}
                      podiums
                    </p>
                    <b>{i ? shared.length - ahead : ahead}</b> races ahead
                  </div>
                ))}
              </div>
              <p className="muted">
                Based on result order for all {shared.length} shared Grands
                Prix, including retirements. Sprints excluded.
              </p>
              <button
                className="action pill"
                onClick={() =>
                  ask(
                    "Compare " +
                      left.name +
                      " and " +
                      right.name +
                      " in " +
                      year,
                  )
                }
              >
                Ask about this matchup <ArrowUpRight size={17} />
              </button>
              {shared.length > 1 && (
                <div className="panel plot">
                  <h2>Race results</h2>
                  <svg
                    role="img"
                    aria-label="Driver positions by shared Grand Prix. Higher is better."
                    viewBox="0 0 860 230"
                  >
                    {[1, 5, 10, 15, 20].map((pos) => (
                      <g key={pos}>
                        <text
                          x="4"
                          y={pos * 8 + 16}
                          fontSize="11"
                          fill="currentColor"
                        >
                          P{pos}
                        </text>
                        <path
                          d={"M37 " + (pos * 8 + 12) + "h806"}
                          stroke="currentColor"
                          opacity=".14"
                        />
                      </g>
                    ))}
                    {pair.map((d, i) => {
                      const color = i ? "#5d9bff" : "#ff4840";
                      const coords = shared.map((r, j) => ({
                        x: 47 + (788 * j) / (shared.length - 1),
                        pos: r.results.indexOf(d.code) + 1,
                        r,
                      }));
                      return (
                        <g key={d.code} fill={color}>
                          <polyline
                            fill="none"
                            stroke={color}
                            strokeWidth="2.5"
                            points={coords
                              .map((c) => c.x + "," + (12 + 8 * c.pos))
                              .join(" ")}
                          />
                          {coords.map(({ x, pos, r }) => (
                            <g key={r.name}>
                              <circle cx={x} cy={12 + 8 * pos} r="4">
                                <title>
                                  {d.name} · {r.name} · P{pos}
                                </title>
                              </circle>
                              {!i && (
                                <text
                                  x={x}
                                  y="218"
                                  textAnchor="middle"
                                  fontSize="12"
                                  fill="currentColor"
                                >
                                  {"R" + (races.indexOf(r) + 1)}
                                </text>
                              )}
                            </g>
                          ))}
                        </g>
                      );
                    })}
                  </svg>
                </div>
              )}
              <div className="panel">
                <table>
                  <thead>
                    <tr>
                      <th>Grand Prix</th>
                      <th>{left.code}</th>
                      <th>{right.code}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shared.map((r) => (
                      <tr key={r.name}>
                        <td>
                          <span className="round">R{races.indexOf(r) + 1}</span>{" "}
                          {r.name.replace(" Grand Prix", "")}
                        </td>
                        {pair.map((d, i) => {
                          const pos = r.results.indexOf(d.code);
                          return (
                            <td
                              key={d.code}
                              className={
                                pos < r.results.indexOf(pair[1 - i].code)
                                  ? "winner"
                                  : ""
                              }
                            >
                              P{pos + 1}
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          ) : (
            <div className="panel">
              <table>
                <thead>
                  <tr>
                    <th>Pos</th>
                    <th>{view === "Drivers" ? "Driver" : "Team"}</th>
                    <th>Wins</th>
                    <th>Pts</th>
                  </tr>
                </thead>
                <tbody>
                  {(view === "Drivers" ? drivers : constructors).map(
                    (entry, i) => {
                      const team =
                        "team" in entry ? String(entry.team) : entry.name;
                      return (
                        <tr key={entry.name}>
                          <td>{i + 1}</td>
                          <td>
                            <div
                              className="entrant"
                              style={{
                                borderColor:
                                  colors[team.replace(" F1 Team", "")] ||
                                  "#aaa",
                              }}
                            >
                              {entry.name}
                              {view === "Drivers" && <small>{team}</small>}
                            </div>
                          </td>
                          <td>{entry.wins}</td>
                          <td>
                            <b>{entry.points}</b>
                          </td>
                        </tr>
                      );
                    },
                  )}
                </tbody>
              </table>
            </div>
          )}
        </>
      )}
      <p className="muted source">
        {races.length} rounds ·{" "}
        <a
          href={"https://api.jolpi.ca/ergast/f1/" + year + "/"}
          target="_blank"
          rel="noreferrer"
        >
          Jolpica F1 <ArrowUpRight aria-hidden size={15} />
        </a>
      </p>
    </section>
  );
}
