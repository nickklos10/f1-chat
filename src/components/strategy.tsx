import { toast } from "sonner";
import { useState } from "react";
import { RotateCcw, Link2 } from "lucide-react";
import { simulate, type Scenario } from "@/lib/undercut";

const scenarios: Record<string, Scenario> = {
  "Clean air": { gap: 1.5, pace: 1.1, laps: 2, loss: 0, traffic: 0 },
  "Stuck in traffic": { gap: 1.5, pace: 1.1, laps: 2, loss: 0, traffic: 1.3 },
  "Slow stop": { gap: 2, pace: 0.9, laps: 3, loss: 1.6, traffic: 0 },
};
const fields: [keyof Scenario, string, number, number][] = [
  ["gap", "Gap to car ahead", 0, 10],
  ["pace", "Fresh tyre advantage per lap", 0, 4],
  ["laps", "Laps before rival pits", 1, 10],
  ["loss", "Extra pit loss vs rival", -3, 5],
  ["traffic", "Time lost in traffic", 0, 10],
];
export function Strategy() {
  const [setup, set] = useState(() => {
    const params = new URLSearchParams(window.location.hash.split("?")[1]);
    const initial = { ...scenarios["Clean air"] };
    for (const [id, , min, max] of fields) {
      const value = Number(params.get(id));
      if (
        !params.has(id) ||
        value < min ||
        value > max ||
        !Number.isFinite(value)
      )
        return scenarios["Clean air"];
      initial[id] =
        id === "laps" ? Math.round(value) : Math.round(value * 10) / 10;
    }
    return initial;
  });
  async function copy() {
    const url = new URL(window.location.href);
    url.hash =
      "strategy?" +
      new URLSearchParams(
        Object.entries(setup).map(([k, v]) => [k, String(v)]),
      ).toString();
    try {
      await navigator.clipboard.writeText(url.href);
      toast.success("Copied scenario link");
    } catch {
      window.prompt("Copy this scenario link", url.href);
    }
  }
  const { margins, margin, required, crossover } = simulate(setup);
  const min = Math.min(-1, ...margins),
    max = Math.max(1, ...margins);
  const y = (n: number) => 32 + (160 * (max - n)) / (max - min);
  const x = (i: number) => 26 + i * 48;
  const status =
    Math.abs(margin) < 1e-8 ? "Level" : margin > 0 ? "Ahead" : "Behind";
  return (
    <section className="wrap section">
      <div className="eyebrow">
        <i />
        Strategy simulator
      </div>
      <h1>
        Can you undercut<span>?</span>
      </h1>
      <p className="muted">
        Pit first and chase the car ahead. Adjust the numbers to see who leads
        after both stops.
      </p>
      <div className="tabs">
        {Object.entries(scenarios).map(([key, v]) => (
          <button key={key} aria-pressed={setup === v} onClick={() => set(v)}>
            {key}
          </button>
        ))}
        <button className="action sim-copy" onClick={copy}>
          <Link2 size={16} />
          Copy scenario link
        </button>
      </div>
      <div className="row sim-mobile" aria-hidden="true">
        <span>Rejoin margin</span>
        <b className={margin > 0 ? "positive" : "red"}>
          {margin > 0 ? "+" : ""}
          {margin.toFixed(1)} s
        </b>
      </div>
      <div className="sim">
        <div className="panel sliders">
          <div className="row">
            <h2>Race conditions</h2>
            <button
              className="icon"
              aria-label="Reset"
              onClick={() => set(scenarios["Clean air"])}
            >
              <RotateCcw size={17} />
            </button>
          </div>
          {fields.map(([id, label, min, max]) => (
            <label key={id}>
              <span>
                {label}
                <b>{id === "laps" ? setup[id] : setup[id].toFixed(1) + " s"}</b>
              </span>
              <input
                type="range"
                aria-label={label}
                min={min}
                max={max}
                step={id === "laps" ? 1 : 0.1}
                value={setup[id]}
                onChange={(e) => set({ ...setup, [id]: +e.target.value })}
              />
            </label>
          ))}
        </div>
        <div className="panel projection">
          <div className="tag">Projected rejoin</div>
          <h2
            aria-live="polite"
            className={status === "Ahead" ? "positive" : "red"}
          >
            {status}{" "}
            {status !== "Level" && "by " + Math.abs(margin).toFixed(1) + "s"}
          </h2>
          <svg
            viewBox="0 0 532 237"
            role="img"
            aria-label="Projected gain by number of laps before the rival pits"
          >
            {margins.map((m, i) => (
              <g key={i}>
                <line
                  x1={x(i)}
                  x2={x(i)}
                  y1="20"
                  y2="201"
                  stroke="currentColor"
                  opacity=".1"
                />
                <text
                  x={x(i)}
                  y="226"
                  textAnchor="middle"
                  fill="currentColor"
                  fontSize="14"
                >
                  {i}
                </text>
              </g>
            ))}
            <path
              d={"M26 " + y(0) + "H506"}
              stroke="currentColor"
              opacity=".6"
              strokeDasharray="6 5"
            />
            <polyline
              fill="none"
              stroke="#ff362d"
              strokeWidth="3"
              points={margins.map((m, i) => x(i) + "," + y(m)).join(" ")}
            />
            {margins.map((m, i) => (
              <circle
                key={i}
                cx={x(i)}
                cy={y(m)}
                r={i === setup.laps ? 8 : 3}
                stroke="currentColor"
                fill="#ff362d"
              >
                <title>{m.toFixed(1)}s</title>
              </circle>
            ))}
          </svg>
          <small>
            Laps before rival pits · Dashed line marks an even rejoin
          </small>
          <p>
            Break-even pace <b>{required.toFixed(2)} s/lap</b>
          </p>
          <p>
            {crossover > 0
              ? "First lap ahead at this pace · " + crossover
              : "No lead within 10 laps at this pace."}
          </p>
        </div>
      </div>
      <p className="muted source">
        Illustrative model with constant pace. Margin = tyre advantage × laps −
        starting gap − extra pit loss − traffic. Negative pit loss means a
        faster stop. No safety cars or tyre degradation.
      </p>
    </section>
  );
}
