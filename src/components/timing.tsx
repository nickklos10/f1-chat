import { useMemo, useState, useRef } from "react";
import dynamic from "next/dynamic";
import { DriverFocus } from "./driver-focus";
import type { CameraMode } from "@/lib/timing/scene";
import "./driver-focus.css";
import {
  Activity,
  ArrowUp,
  ChartNoAxesColumn,
  ChevronDown,
  CloudSun,
  FastForward,
  Flag,
  Pause,
  Play,
  Radio,
  Rewind,
  Timer,
  Wind,
} from "lucide-react";
import { useTiming } from "@/hooks/use-timing";
import {
  at,
  gridAt,
  gapText,
  lapText,
  type Entry,
  type Feed,
} from "@/lib/timing/feed";
import { trackProjection } from "@/lib/timing/track";
import { timingAnswer } from "@/lib/timing/engineer";
import "./timing.css";
import { CircuitPicker } from "./circuit-picker";
import { circuits, timingRoute, replayURL } from "@/lib/timing/circuits";
import { Simulation } from "./simulation";
import { SessionView, Sources, recordedSession } from "./session-board";

const TrackScene = dynamic(() => import("./track-scene"), {
  ssr: false,
  loading: () => (
    <div className="track-scene scene-loading">Building 3D track…</div>
  ),
});
type View = "map" | CameraMode;

type Clock = ReturnType<typeof useTiming>;
const notices = {
  unconfigured:
    "This server has no live credentials configured. Select a recorded race while the feed is offline.",
  credentials:
    "OpenF1 rejected the server credentials. Check the subscription or refresh the access token.",
  inactive:
    "No session is running. Live timing will connect automatically when the session starts.",
  limited:
    "The timing provider is rate limiting updates. Retrying automatically.",
  waiting: "Waiting for fresh telemetry from the circuit.",
  unavailable: "The timing provider is unreachable. Retrying automatically.",
};
function stamp(ms: number) {
  return [Math.floor(ms / 60000), Math.floor(ms / 1000) % 60]
    .map((v) => String(v).padStart(2, "0"))
    .join(":");
}
function Controls({
  clock: c,
  overview,
}: {
  clock: Clock;
  overview?: boolean;
}) {
  const weather = at(c.feed.weather, c.time);
  return (
    <div className="transport">
      {c.isLive ? (
        <>
          <span className={"signal " + (c.stale ? "lost" : "")}>
            <Radio size={16} />
            {c.stale ? "Feed stale" : c.delay ? "Delayed" : "Live feed"}
          </span>
          <span>{c.age}s behind</span>
          <label>
            TV delay{" "}
            <select
              value={c.delay}
              onChange={(e) => c.setDelay(+e.target.value)}
            >
              {[0, 5, 10, 15, 20, 30, 45, 60, 90, 120].map((d) => (
                <option value={d} key={d}>
                  +{d}s
                </option>
              ))}
            </select>
          </label>
          {c.delay > 0 && (
            <button onClick={() => c.setDelay(0)}>Catch up</button>
          )}
        </>
      ) : (
        <>
          <button
            className="play"
            aria-label={c.playing ? "Pause replay" : "Play replay"}
            onClick={c.toggle}
          >
            {c.playing ? (
              <Pause size={16} fill="currentColor" />
            ) : (
              <Play size={16} fill="currentColor" />
            )}
          </button>
          <button
            aria-label="Back 10 seconds"
            onClick={() => c.seek(c.elapsed - 10000)}
          >
            <Rewind size={16} />
          </button>
          <button
            aria-label="Forward 10 seconds"
            onClick={() => c.seek(c.elapsed + 10000)}
          >
            <FastForward size={16} />
          </button>
          <span className="elapsed">
            {stamp(c.elapsed)} <em>/ {stamp(c.duration)}</em>
          </span>
          <input
            aria-label="Replay time"
            type="range"
            min={0}
            max={c.duration}
            step={100}
            value={Math.round(c.elapsed)}
            onChange={(e) => c.seek(+e.target.value)}
          />
          <select
            aria-label="Replay speed"
            value={c.speed}
            onChange={(e) => c.setSpeed(+e.target.value)}
          >
            {[0.5, 1, 2, 4].map((n) => (
              <option key={n} value={n}>
                {n}×
              </option>
            ))}
          </select>
        </>
      )}
      {weather && !overview && (
        <span className="weather">
          <CloudSun size={17} />
          {weather[3] ? "Rain" : "Dry"}
          <em>Air</em> {weather[1]}°C <em>Track</em> {weather[2]}°C
        </span>
      )}
    </div>
  );
}
type Pick = (driver: number, slot: number) => void;
type BoardProps = { grid: Entry[]; pair: Entry[]; pick: Pick };
function Tower({ grid, pair, pick }: BoardProps) {
  const [column, setColumn] = useState("Last lap");
  const best = Math.min(...grid.map((e) => e.last?.[2] || Infinity));
  return (
    <section className="instrument tower">
      <div className="instrument-head">
        <h2>
          <ChartNoAxesColumn />
          Timing tower
        </h2>
        <select
          aria-label="Timing column"
          value={column}
          onChange={(e) => setColumn(e.target.value)}
        >
          {["Last lap", "Sector 1", "Sector 2", "Sector 3", "Speed"].map(
            (c) => (
              <option key={c}>{c}</option>
            ),
          )}
        </select>
      </div>
      <div className="tower-row labels">
        <span>Pos</span>
        <span>Driver</span>
        <span>Tyre</span>
        <span>Gap</span>
        <span>Int</span>
        <span>{column === "Speed" ? "km/h" : column}</span>
      </div>
      {grid.map((e) => {
        const driver = e.d,
          index = pair.indexOf(e);
        const value =
          column === "Speed"
            ? e.car?.[1]
            : column === "Last lap"
              ? lapText(e.last?.[2])
              : e.last?.[2 + Number(column.at(-1))]?.toFixed(3);
        return (
          <button
            key={driver.number}
            className={
              "tower-row " +
              (index === 0 ? "primary-car" : index === 1 ? "second-car" : "")
            }
            onClick={() => pick(driver.number, 0)}
            aria-pressed={index >= 0}
            aria-label={
              "View " +
              driver.name +
              " · " +
              driver.code +
              " · P" +
              (e.pos ?? "—")
            }
            title={driver.name + " · " + driver.team}
          >
            <span>{e.pos ?? "—"}</span>
            <strong style={{ borderColor: driver.color }}>{driver.code}</strong>
            <span className="tyre">
              <i data-compound={e.compound}>{e.compound?.at(0) || "–"}</i>
              {e.age ?? "–"}
            </span>
            <span>{e.pos === 1 ? "Leader" : gapText(e.gap?.[1])}</span>
            <span>{gapText(e.gap?.[2])}</span>
            <span
              className={
                best === e.last?.[2] && column === "Last lap" ? "purple" : ""
              }
            >
              {value ?? "—"}
            </span>
          </button>
        );
      })}
      <small>
        Select a driver for their profile and camera. Tyre age includes the
        current lap.
      </small>
    </section>
  );
}
function Track({
  clock,
  view,
  changeView,
  feed,
  time,
  grid,
  pair,
  pick,
}: {
  clock: Clock;
  view: View;
  changeView: (v: View) => void;
  feed: Feed;
  time: number;
} & BoardProps) {
  const { trace, project, partial } = useMemo(
    () => trackProjection(feed),
    [feed],
  );
  const marks = grid
    .filter((e) => e.point && !pair.includes(e))
    .concat([...pair].reverse().filter((e) => e.point));
  const [first, second] = pair.map((e) =>
    e.point ? project(e.point) : [-100, -100],
  );
  const overlap =
    !!second && Math.hypot(first[0] - second[0], first[1] - second[1]) < 60;
  return (
    <section className="instrument circuit">
      <div className="instrument-head">
        <h2>
          <Flag />
          {feed.track}
        </h2>
        {clock.isLive ? (
          <span className="micro">
            {trace ? "Car positions" : "Building track trace"}
          </span>
        ) : (
          <div className="race-lenses" role="group" aria-label="Track camera">
            {(
              [
                ["map", "Map"],
                ["orbit", "3D circuit"],
                ["chase", "Chase"],
                ["onboard", "Onboard"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                aria-pressed={view === id}
                onClick={() => changeView(id)}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
      {view !== "map" ? (
        <TrackScene
          entry={pair[0]}
          trace={trace}
          marker={first}
          feed={feed}
          view={view}
          time={time}
          playing={clock.playing}
          speed={clock.speed}
          back={() => changeView("map")}
        />
      ) : (
        <svg
          viewBox="0 0 650 270"
          role="img"
          aria-label="Circuit map based on recorded car locations"
        >
          {trace ? (
            <g fill="none" strokeLinejoin="round">
              <polygon points={trace} stroke="#565965" strokeWidth={15} />
              <polygon points={trace} stroke="#292c37" strokeWidth={11} />
              <polygon
                points={trace}
                stroke="#858897"
                strokeDasharray="4 7"
                strokeWidth={1}
              />
            </g>
          ) : (
            partial &&
            partial.map((p, i) => (
              <polyline
                key={i}
                fill="none"
                stroke="#6d707b"
                opacity={0.4}
                strokeWidth={4}
                points={p}
              />
            ))
          )}
          {marks.map((e) => {
            const [x, y] = project(e.point);
            const slot = pair.indexOf(e);
            const color =
              slot === 0 ? "var(--a)" : slot === 1 ? "var(--b)" : e.d.color;
            const offset = (overlap ? slot === 1 : y < 48) ? 26 : -26;
            return (
              <g
                key={e.d.number}
                transform={"translate(" + x + " " + y + ")"}
                onClick={() => pick(e.d.number, 0)}
              >
                <title>
                  {e.d.code} · {e.car?.[1] ?? "—"} km/h
                </title>
                <circle
                  r={slot < 0 ? 5 : 7}
                  fill={color}
                  stroke="#080910"
                  strokeWidth="2"
                />
                {slot >= 0 && (
                  <>
                    <line
                      y1={Math.sign(offset) * 6}
                      y2={offset}
                      stroke={color}
                      strokeWidth={1.5}
                    />
                    <rect
                      x={-21}
                      y={offset - 10}
                      width={42}
                      height={20}
                      rx={5}
                      fill={color}
                    />
                    <text
                      y={offset + 4}
                      textAnchor="middle"
                      fontSize="12"
                      fontWeight={800}
                      fill="#090a0d"
                    >
                      {e.d.code}
                    </text>
                  </>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {view === "map" && !marks.length && (
        <span className="no-locations">Waiting for location samples</span>
      )}
      <div className="race-event">
        <Radio size={16} />
        <b>Race control</b>
        <span>{at(feed.control, time)?.[1] || "No messages yet"}</span>
      </div>
    </section>
  );
}
const plots = {
  Speed: [1, 380, "km/h"],
  Throttle: [4, 100, "%"],
  Brake: [5, 100, "%"],
  RPM: [3, 16000, "rpm"],
} as const;
function Telemetry({
  pair,
  pick,
  time,
  drivers,
}: {
  pair: Entry[];
  pick: Pick;
  time: number;
  drivers: Feed["drivers"];
}) {
  const [metric, setMetric] = useState<keyof typeof plots>("Speed");
  const [channel, scale, unit] = plots[metric];
  return (
    <section className="instrument telemetry">
      <div className="instrument-head">
        <h2>
          <Activity />
          Telemetry
        </h2>
        <select
          aria-label="Chart metric"
          value={metric}
          onChange={(e) => setMetric(e.target.value as keyof typeof plots)}
        >
          {Object.keys(plots).map((m) => (
            <option key={m}>{m}</option>
          ))}
        </select>
      </div>
      <div className="car-panels">
        {pair.map(({ d, car }, i) => (
          <div key={i} className={i ? "second-car" : "primary-car"}>
            <div className="car-head">
              <label>
                {d.code} <ChevronDown size={15} />
                <select
                  aria-label={"Follow driver " + (i + 1)}
                  value={d.number}
                  onChange={(e) => pick(+e.target.value, i)}
                >
                  {drivers.map((v) => (
                    <option key={v.number} value={v.number}>
                      {v.name}
                    </option>
                  ))}
                </select>
              </label>
              <span>{d.team}</span>
              {car && [10, 12, 14].includes(car[6]) && <b>DRS</b>}
            </div>
            <div className="car-speed">
              <strong>{car?.[1] ?? "—"}</strong> km/h{" "}
              <span>
                Gear <b>{car?.[2] ?? "—"}</b>
              </span>
              <span>{car?.[3]?.toLocaleString("en-US") ?? "—"} rpm</span>
            </div>
            {(["Throttle", "Brake"] as const).map((m) => {
              const v = car?.[plots[m][0]];
              return (
                <div key={m} className="pedal">
                  {m}
                  <i>
                    <span style={{ width: (v || 0) + "%" }} />
                  </i>
                  <span>{v == null ? "—" : v + "%"}</span>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <div className="chart">
        <svg
          viewBox="0 0 600 90"
          preserveAspectRatio="none"
          role="img"
          aria-label={metric + " over the last 30 seconds"}
        >
          {[6, 45, 84].map((y) => (
            <path
              key={y}
              d={"M0 " + y + "H600"}
              stroke="currentColor"
              opacity={0.15}
              strokeDasharray="4 4"
            />
          ))}
          {pair.map(({ d }, i) => {
            let last = 0;
            const path = d.cars
              .filter(
                (r) =>
                  r[0] >= time - 30000 && r[0] <= time && r[channel] != null,
              )
              .map((r) => {
                const cmd = r[0] - last > 1200 ? "M" : "L";
                last = r[0];
                return (
                  cmd +
                  ((r[0] - time + 30000) / 50).toFixed(1) +
                  " " +
                  (84 - (78 * r[channel]) / scale).toFixed(1)
                );
              })
              .join("");
            return (
              <path
                key={d.number}
                d={path}
                fill="none"
                stroke={i ? "var(--b)" : "var(--a)"}
                strokeWidth={2}
                vectorEffect="non-scaling-stroke"
              />
            );
          })}
        </svg>
        <small>
          <span>−30s</span>
          <span>
            {metric} · 0–{scale} {unit}
          </span>
          <span>Now</span>
        </small>
      </div>
    </section>
  );
}
function Engineer({
  grid,
  pair,
  time,
  live,
}: {
  grid: Entry[];
  pair: Entry[];
  time: number;
  live: boolean;
}) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  function ask(q: string) {
    setAnswer(
      (live ? "Feed" : "Replay") +
        " · " +
        new Date(time).toISOString().slice(11, 19) +
        " UTC — " +
        timingAnswer(q, grid, pair),
    );
    setQuestion("");
  }
  return (
    <section className="instrument radio-box">
      <h2>
        <Wind />
        Ask the pit wall
      </h2>
      <div>
        {["Who leads?", "Compare speeds", "Tyre age", "Fastest last lap"].map(
          (q) => (
            <button className="pill" key={q} onClick={() => ask(q)}>
              {q}
            </button>
          ),
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (question.trim()) ask(question);
        }}
      >
        <input
          aria-label="Ask the pit wall"
          placeholder="Ask about gaps, speeds or tyres…"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          maxLength={250}
        />
        <button aria-label="Ask about timing">
          <ArrowUp size={19} />
        </button>
      </form>
      <p role="status">
        {answer ||
          "Instant answers use the displayed timing data and selected drivers. No model call."}
      </p>
    </section>
  );
}
function Board({ clock: c }: { clock: Clock }) {
  const { feed, time } = c;
  const [initial] = useState(() => {
    const params = new URLSearchParams(location.hash.split("?")[1]);
    const driver =
      !c.isLive && feed.drivers.find((d) => d.code === params.get("driver"));
    const requested = params.get("view");
    const view: View =
      !c.isLive &&
      (requested === "chase" ||
        requested === "orbit" ||
        requested === "onboard")
        ? requested
        : "map";
    return { driver, view };
  });
  const [selected, setSelected] = useState<number[]>(
    initial.driver ? [initial.driver.number] : [],
  );
  const [profile, setProfile] = useState(!!initial.driver);
  const [view, setView] = useState<View>(initial.view);
  const panel = useRef<HTMLDivElement>(null);
  function focusPanel(selector: string) {
    requestAnimationFrame(() => {
      const el = panel.current?.querySelector<HTMLElement>(selector);
      if (!el) return;
      el.focus({ preventScroll: true });
      if (window.matchMedia("(max-width:930px)").matches)
        el.closest("section")?.scrollIntoView({ block: "start" });
    });
  }
  const grid = gridAt(feed, time);
  const first = grid.find((e) => e.d.number === selected[0]) || grid[0];
  const second =
    grid.find((e) => e.d.number === selected[1] && e !== first) ||
    grid.find((e) => e !== first);
  const [defaults] = useState(() => [first?.d.number, second?.d.number]);
  const pair = (
    selected.length
      ? [first, second]
      : defaults.map(
          (n, i) => grid.find((e) => e.d.number === n) || [first, second][i],
        )
  ).filter(Boolean);
  function pick(driver: number, slot: number) {
    const numbers = pair.map((e) => e.d.number);
    if (numbers[1 - slot] === driver) numbers.reverse();
    else numbers[slot] = driver;
    setSelected(numbers);
  }
  function inspect(n: number) {
    pick(n, 0);
    setProfile(true);
    focusPanel(".driver-focus button");
  }
  if (!pair.length) return <p>Waiting for drivers…</p>;
  return (
    <>
      <div className="timing-title">
        <h1>{feed.title}</h1>
        <span>
          {c.isLive ? feed.type : feed.track} ·{" "}
          {new Date(feed.start).toLocaleDateString("en-GB", {
            timeZone: "UTC",
            day: "numeric",
            month: "short",
            year: "numeric",
          })}
        </span>
        <b>Lap {Math.max(...grid.map((e) => e.lap || 0)) || "—"}</b>
      </div>
      <div className={view !== "map" ? "track-playback" : undefined}>
        <Controls clock={c} />
      </div>
      {c.isLive && (c.stale || c.live?.missing?.length > 0) && (
        <p role="status">
          {c.stale
            ? "Updates interrupted. Showing last available samples."
            : "Missing updates for " + c.live.missing.join(", ")}
        </p>
      )}
      <div className={"timing-board" + (profile ? " focused" : "")} ref={panel}>
        {profile ? (
          <DriverFocus
            key={pair[0].d.number}
            feed={feed}
            grid={grid}
            entry={pair[0]}
            time={time}
            live={c.isLive}
            change={inspect}
            close={() => {
              setProfile(false);
              focusPanel(".tower-row.primary-car");
            }}
            follow={
              c.isLive
                ? undefined
                : () => {
                    setView("chase");
                    focusPanel(".race-lenses [aria-pressed=true]");
                  }
            }
          />
        ) : (
          <Tower grid={grid} pair={pair} pick={inspect} />
        )}
        <div className="right-stack">
          <Track
            {...{ grid, pair, time, feed, view }}
            pick={inspect}
            changeView={setView}
            clock={c}
          />
          <Telemetry {...{ pair, pick, time, drivers: feed.drivers }} />
        </div>
      </div>
      <Engineer {...{ grid, pair, time, live: c.isLive }} />
      <section className="instrument messages">
        <h2>
          <Flag />
          Race control
        </h2>
        {feed.control
          .filter((r) => r[0] <= time)
          .slice(-5)
          .reverse()
          .map(([t, message, lap], i) => (
            <div key={i}>
              <time>{new Date(t).toISOString().slice(11, 19)} UTC</time>
              <b>{lap ? "L" + lap : "—"}</b>
              {message}
            </div>
          ))}
      </section>
    </>
  );
}
export default function Timing() {
  const route = timingRoute(location.hash);
  return route.simulation ? (
    <Simulation race={route.simulation} />
  ) : (
    <RaceTiming route={route} />
  );
}
function RaceTiming({ route }: { route: ReturnType<typeof timingRoute> }) {
  const clock = useTiming(route);
  const [overview, setOverview] = useState(route.overview);
  const board = clock.live?.board;
  const summary = clock.isLive && board?.active;
  const { isLive, live, feed } = clock;
  const race = circuits[route.race];
  return (
    <div className="timing">
      <CircuitPicker
        race={route.race}
        mode={isLive ? "live" : overview ? "overview" : "telemetry"}
        active={!!(summary || (isLive && feed))}
        onOverview={setOverview}
      />
      {summary ? (
        <SessionView
          key={board.id || board.title}
          board={board}
          now={clock.liveNow}
        />
      ) : !isLive && feed && overview ? (
        <>
          <Controls clock={clock} overview />
          <SessionView
            board={recordedSession(feed, clock.time)}
            now={clock.time}
            recorded
          />
        </>
      ) : feed && (!isLive || live?.state === "active") ? (
        <Board key={feed.key + (isLive ? "live" : "replay")} clock={clock} />
      ) : (
        <div className="instrument waiting">
          <Timer size={42} />
          <h1>{isLive ? "Live timing" : race.track + " replay"}</h1>
          <p>
            {isLive && board
              ? board.hooks === "idle" || board.dash === "idle"
                ? "Between sessions. This page will update automatically."
                : "Session updates are unavailable. Retrying automatically."
              : isLive
                ? live
                  ? notices[live.state]
                  : "Checking the live feed…"
                : clock.error
                  ? "Replay failed to load. Refresh to retry."
                  : "Loading recorded telemetry…"}
          </p>
          {isLive && (
            <div>
              {board && <Sources board={board} now={clock.liveNow} />}
              <a className="pill" href={replayURL(route.race)}>
                Watch the {race.track} replay
              </a>
            </div>
          )}
        </div>
      )}
      {isLive && !feed ? (
        <p className="timing-source">
          {board
            ? "Session snapshots · Car locations refresh about every two minutes. Live running order, gaps and car telemetry are unavailable on free feeds."
            : "Recorded telemetry is available in Replay."}
        </p>
      ) : (
        <p className="timing-source">
          {isLive
            ? "Session updates poll every six seconds."
            : "Recorded five-minute extract · " +
              race.year +
              " " +
              race.title +
              "."}{" "}
          Timing, approximate locations and telemetry from{" "}
          <a href="https://openf1.org/" target="_blank" rel="noreferrer">
            OpenF1
          </a>{" "}
          ·{" "}
          <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/">
            CC BY-NC-SA 4.0
          </a>
          . Brake indicates activation, not pressure.
        </p>
      )}
    </div>
  );
}
