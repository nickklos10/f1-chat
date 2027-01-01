import { useState, useRef } from "react";
import { Flag, Radio, MapPin } from "lucide-react";
import { at, gridAt, type Feed } from "@/lib/timing/feed";
import type { SessionBoard, MapPoint, SourceState } from "@/lib/timing/session";
import "./session-board.css";

const states: Record<SourceState, string> = {
  idle: "Between sessions",
  active: "Connected",
  limited: "Rate limited",
  credentials: "Check credentials",
  unavailable: "Reconnecting",
  mismatch: "Different session",
  stale: "Updates paused",
};
const utc = (t: number) => new Date(t).toISOString().slice(11, 19) + " UTC";
function age(now: number, time: number) {
  const s = Math.max(0, Math.floor((now - time) / 1000));
  return s < 60 ? s + "s ago" : Math.floor(s / 60) + "m " + (s % 60) + "s ago";
}
export function Sources({ board, now }: { board: SessionBoard; now: number }) {
  return (
    <div className="snapshot-sources">
      {board.hooks && (
        <span>
          RaceHooks · {states[board.hooks]}
          {board.hooks === "active" && board.hooksAt
            ? " · checked " + age(now, board.hooksAt)
            : ""}
        </span>
      )}
      {board.dash && (
        <span>
          F1Dash · {states[board.dash]}
          {board.dash === "active" && board.dashAt
            ? " · fetched " + age(now, board.dashAt)
            : ""}
        </span>
      )}
      {board.stream && board.stream !== "active" && (
        <span>Event stream · {states[board.stream]}</span>
      )}
    </div>
  );
}

export function recordedSession(feed: Feed, time: number): SessionBoard {
  const grid = gridAt(feed, time),
    w = at(feed.weather, time);
  return {
    active: false,
    title: feed.title,
    kind: feed.track,
    status: "Recorded",
    lap: Math.max(...grid.map((e) => e.lap || 0)) || undefined,
    drivers: grid.map(({ d }) => ({
      number: d.number,
      name: d.name,
      team: d.team,
      code: d.code,
      color: d.color,
    })),
    points: grid.flatMap(({ point, d }) =>
      point ? [{ number: d.number, x: point[1], y: point[2] }] : [],
    ),
    weather: w ? { air: w[1], track: w[2], rain: !!w[3] } : undefined,
    messages: feed.control
      .filter(([t]) => t <= time)
      .slice(-8)
      .reverse()
      .map(([t, text, lap]) => ({ utc: new Date(t).toISOString(), text, lap })),
  };
}

// Plot each observed coordinate in the same frame and preserve aspect ratio.
// A sparse sample cannot reconstruct the circuit or trajectories.
function project(points: MapPoint[]) {
  const x = points.map((p) => p.x),
    y = points.map((p) => p.y);
  const mid = (a: number[]) => (Math.min(...a) + Math.max(...a)) / 2;
  const span = (a: number[]) => Math.max(1, Math.max(...a) - Math.min(...a));
  const scale = Math.min(380 / span(x), 250 / span(y));
  const projected = points
    .map((p) => ({
      ...p,
      x: 320 + (p.x - mid(x)) * scale,
      y: 168 - (p.y - mid(y)) * scale,
    }))
    .sort((a, b) => a.x - b.x);
  // Keep both banks legible when the field is bunched together.
  const half = Math.ceil(points.length / 2);
  return [projected.slice(0, half), projected.slice(half)].flatMap((side, i) =>
    side
      .sort((a, b) => a.y - b.y)
      .map((p, j) => ({
        ...p,
        left: i === 0,
        labelY:
          168 + (j - (side.length - 1) / 2) * Math.min(31, 305 / side.length),
      })),
  );
}
export function SessionView({
  board: b,
  now,
  recorded = false,
  replay,
}: {
  board: SessionBoard;
  now: number;
  recorded?: boolean;
  replay?: React.ReactNode;
}) {
  const [picked, setPicked] = useState<number>();
  const map = useRef<HTMLElement>(null);
  const points = b.points || [];
  const drivers = [...(b.drivers || [])];
  for (const p of points)
    if (!drivers.some((d) => d.number === p.number))
      drivers.push({ number: p.number });
  const classified = drivers.some((d) => d.place);
  drivers.sort((l, r) =>
    classified ? (l.place || 999) - (r.place || 999) : l.number - r.number,
  );
  const focus =
    drivers.find((d) => d.number === picked) ??
    drivers.find((d) => points.some((p) => p.number === d.number)) ??
    drivers[0];
  const point = points.find((p) => p.number === focus?.number);
  const w = b.weather;
  const metrics = [
    ["Air", w?.air, "°C"],
    ["Track", w?.track, "°C"],
    ["Humidity", w?.humidity, "%"],
    ["Wind", w?.wind, " m/s"],
    ["Direction", w?.direction, "°"],
    ["Pressure", w?.pressure, " hPa"],
  ].filter(([, v]) => v != null);
  const flag = b.flag || b.status;
  const color = /red|abort/i.test(flag || "")
    ? "#ff635a"
    : /yellow|safety|vsc/i.test(flag || "")
      ? "#ffcc56"
      : /clear|green/i.test(flag || "")
        ? "#48e4ad"
        : "#ebeef4";
  const paused =
    !recorded &&
    ((b.hooks === "active" && now - b.hooksAt > 30000) ||
      (b.dash === "active" && now - b.dashAt > 150000));
  return (
    <div className="session-view">
      <div className="timing-title">
        <h1>
          {b.title ||
            b.id
              ?.split("_")[0]
              .replace(/^\d{4}-/, "")
              .replaceAll("-", " ") ||
            "Session overview"}
        </h1>
        <span>
          {[
            b.kind,
            b.segment,
            replay ? "Recorded" : recorded ? utc(now) : b.status,
          ]
            .filter(Boolean)
            .join(" · ")}
        </span>
        {b.lap != null && (
          <b>
            Lap {b.lap}
            {b.total ? " / " + b.total : ""}
          </b>
        )}
      </div>
      {replay}
      <div className="session-banner" role="status">
        <strong style={{ color }}>
          <Flag size={17} />
          {paused ? "Updates paused" : flag || "Session in progress"}
        </strong>
        {w?.rain != null && <span>{w.rain ? "Rain" : "Dry"}</span>}
        {metrics.map(([label, value, unit]) => (
          <span key={label}>
            {label}{" "}
            <b>
              {value}
              {unit}
            </b>
          </span>
        ))}
        {!recorded && w && b.weatherAt && (
          <small>Weather · {age(now, b.weatherAt)}</small>
        )}
      </div>
      {!recorded && <Sources board={b} now={now} />}
      <div className="snapshot-grid">
        <div>
          {points.length > 0 && (
            <section ref={map} className="instrument position-map">
              <div className="instrument-head">
                <h2>Car locations</h2>
                <small>
                  {replay
                    ? "Estimated"
                    : recorded
                      ? "Recorded"
                      : "Fetched " + utc(b.dashAt)}
                </small>
              </div>
              <svg
                viewBox="0 0 640 336"
                role="img"
                aria-label="Relative car locations. Select a driver below to highlight their marker."
              >
                {project(points)
                  .sort(
                    (a, b) =>
                      Number(a.number === focus?.number) -
                      Number(b.number === focus?.number),
                  )
                  .map((p) => {
                    const d = drivers.find((row) => row.number === p.number),
                      selected = focus?.number === p.number;
                    return (
                      <g
                        key={p.number}

                        onClick={() => setPicked(p.number)}
                      >
                        <title>
                          #{p.number} {d.code} {p.status}
                        </title>
                        <path
                          d={`M${p.left ? 80 : 560} ${p.labelY}h${p.left ? 24 : -24} L${p.x} ${p.y}`}
                          fill="none"
                          stroke={selected ? "#fff" : d.color || "#63d4fa"}
                          strokeOpacity={selected ? 1 : 0.4}
                          strokeWidth={selected ? 2 : 1}
                          pointerEvents="none"
                        />
                        <g
                          transform={`translate(${p.left ? 46 : 594} ${p.labelY})`}
                        >
                          <rect
                            x="-31"
                            y="-12"
                            width="62"
                            height="24"
                            fill={selected ? "white" : "#202531"}
                            rx="4"
                          />
                          <rect
                            x="-31"
                            y="-11"
                            width="4"
                            height="22"
                            rx="1"
                            fill={d.color || "#63d4fa"}
                          />
                          <text
                            textAnchor="middle"
                            x="2"
                            y="6"
                            fontSize="17"
                            fontWeight="bold"
                            fill={selected ? "black" : "white"}
                          >
                            {d.code || "#" + p.number}
                          </text>
                        </g>
                        <circle cx={p.x} cy={p.y} r="11" fill="transparent" />
                        {selected && (
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r="12"
                            stroke="white"
                            fill="none"
                          />
                        )}
                        <circle
                          cx={p.x}
                          cy={p.y}
                          r={selected ? 8 : 6}
                          fill={d.color || "#63d4fa"}
                          stroke="#090b12"
                          strokeWidth="2"
                        />
                      </g>
                    );
                  })}
              </svg>
              <div className="spot-car">
                <MapPin size={16} />#{focus?.number}{" "}
                {focus?.name || focus?.code}{" "}
                <small>
                  {point ? point.status || "Located" : "No location"}
                </small>
              </div>
            </section>
          )}
          <section className="instrument messages">
            <h2>
              <Radio />
              Race control
            </h2>
            {!b.messages?.length && <p>Waiting for race control messages.</p>}
            {b.messages?.map((m, i) => (
              <div key={i}>
                {m.utc && <time>{m.utc.slice(11, 19)} UTC</time>}
                {m.lap != null && <b>L{m.lap}</b>}
                <span>{m.text}</span>
              </div>
            ))}
          </section>
        </div>
        <section className="instrument snapshot-entries">
          <div className="instrument-head">
            <h2>{classified ? "Classification" : "Drivers"}</h2>
            <small>{classified ? "End of segment" : "By car number"}</small>
          </div>
          {!drivers.length && (
            <p>Waiting for the entry list or a car location update.</p>
          )}
          {drivers.map((d) => (
            <button
              key={d.number}
              aria-pressed={focus?.number === d.number}
              onClick={() => {
                setPicked(d.number);
                if (matchMedia("(max-width:740px)").matches)
                  map.current?.scrollIntoView({ block: "nearest" });
              }}
            >
              {classified && <strong>{d.place ? "P" + d.place : "—"}</strong>}
              <b style={{ borderColor: d.color || "#63d4fa" }}>#{d.number}</b>
              <span>
                {d.name || d.code || "Car " + d.number}
                <small>{d.team}</small>
              </span>
              {points.some((p) => p.number === d.number) && (
                <MapPin aria-label="Location available" size={14} />
              )}
            </button>
          ))}
        </section>
      </div>
    </div>
  );
}
