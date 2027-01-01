import { useEffect, useRef, useState } from "react";
import { ArrowUp, Pause, Play, RotateCcw } from "lucide-react";
import type { LiveResponse } from "@/lib/timing/feed";
import { elapsed } from "@/lib/timing/session";
import { SessionView } from "./session-board";

function Radio({ frame }: { frame: LiveResponse }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const request = useRef<AbortController>(null);
  useEffect(() => () => request.current?.abort(), []);
  async function ask(q: string) {
    if (!q.trim()) return;
    request.current?.abort();
    const controller = (request.current = new AbortController());
    setAnswer("Checking timing…");
    const { id, ms } = frame.simulation;
    try {
      const r = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          messages: [{ role: "user", content: q.trim() }],
          simulation: { id, ms },
        }),
        signal: controller.signal,
      });
      if (!r.ok || r.headers.get("X-Source") !== "simulation") throw Error();
      const text = await r.text();
      if (!controller.signal.aborted) setAnswer(text.replaceAll("**", ""));
    } catch {
      if (!controller.signal.aborted)
        setAnswer("Couldn’t read that moment. Try again.");
    }
  }
  return (
    <section className="instrument radio-box simulation-radio">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          ask(question);
          setQuestion("");
        }}
      >
        <input
          aria-label="Ask about the replay"
          maxLength={2000}
          value={question}
          placeholder="Ask about this moment in the race…"
          onChange={(e) => setQuestion(e.target.value)}
        />
        <button aria-label="Ask the pit wall">
          <ArrowUp size={18} />
        </button>
      </form>
      <div>
        {["Who leads?", "Race update", "Race control", "Is it raining?"].map(
          (q) => (
            <button className="pill" onClick={() => ask(q)} key={q}>
              {q}
            </button>
          ),
        )}
      </div>
      {answer && <p aria-live="polite">{answer}</p>}
    </section>
  );
}

export function Simulation() {
  const [frame, setFrame] = useState<LiveResponse>();
  const [seek, setSeek] = useState(0);
  const [speed, setSpeed] = useState(10);
  const [playing, setPlaying] = useState(false);
  const [error, setError] = useState(false);
  const sim = frame?.simulation;
  const ended = sim && sim.ms >= sim.duration;
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const start = performance.now();
    async function update() {
      const ms =
        seek + (playing ? Math.floor((performance.now() - start) * speed) : 0);
      try {
        const res = await fetch("/api/timing?simulation=canada&ms=" + ms, {
          signal: controller.signal,
        });
        if (!res.ok) throw Error();
        const data: LiveResponse = await res.json();
        if (!data.simulation || !data.board) throw Error();
        if (controller.signal.aborted) return;
        setFrame(data);
        if (playing && data.simulation.ms < data.simulation.duration)
          timer = setTimeout(update, 450);
        else if (playing) {
          setSeek(data.simulation.duration);
          setPlaying(false);
        }
      } catch {
        if (!controller.signal.aborted) setError(true);
      }
    }
    timer = setTimeout(update, playing ? 0 : 60);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [seek, playing, speed]);
  return (
    <div className="timing simulation">
      <div className="timing-bar">
        <h2>RaceHooks replay</h2>
        <div className="sim-links">
          <a href="#timing?replay">Monza</a>
          <a href="#timing?live">Live feed →</a>
        </div>
      </div>
      {error ? (
        <div className="waiting">
          <h1>Canada replay unavailable</h1>
          <p>
            The server needs a local RaceHooks recording. You can still explore
            the <a href="#timing?replay">Monza replay</a>.
          </p>
        </div>
      ) : !sim ? (
        <p>Loading the opening laps…</p>
      ) : (
        <>
          <SessionView
            recorded
            board={frame.board}
            now={frame.now}
            replay={
              <>
                <div className="replay-order">
                  <span>Opening laps 1–{sim.lastLap}</span>
                  {sim.top.map((code, i) => (
                    <b key={i}>
                      <small>P{i + 1}</small> {code}
                    </b>
                  ))}
                </div>
                <div className="transport">
                  <button
                    className="play"
                    aria-label={
                      ended
                        ? "Restart replay"
                        : playing
                          ? "Pause replay"
                          : "Play replay"
                    }
                    onClick={() => {
                      setSeek(ended ? 0 : sim.ms);
                      setPlaying(ended || !playing);
                    }}
                  >
                    {ended ? (
                      <RotateCcw size={17} />
                    ) : playing ? (
                      <Pause size={17} />
                    ) : (
                      <Play size={17} />
                    )}
                  </button>
                  <span>
                    {elapsed(sim.ms)} / {elapsed(sim.duration)}
                  </span>
                  <input
                    aria-label="Replay time"
                    type="range"
                    min={0}
                    max={sim.duration}
                    step={1}
                    value={playing ? sim.ms : seek}
                    onChange={(e) => {
                      setPlaying(false);
                      setSeek(Number(e.target.value));
                    }}
                  />
                  <select
                    aria-label="Playback speed"
                    value={speed}
                    onChange={(e) => {
                      setSeek(sim.ms);
                      setSpeed(Number(e.target.value));
                    }}
                  >
                    {[1, 5, 10, 30, 120].map((n) => (
                      <option value={n} key={n}>
                        {n}×
                      </option>
                    ))}
                  </select>
                </div>
                <Radio frame={frame} />
              </>
            }
          />
          <p className="timing-source">
            RaceHooks · 2026 Canadian Grand Prix · Recorded through lap{" "}
            {sim.lastLap}. Track positions are estimates. The running order
            comes from the top-three feed.
          </p>
        </>
      )}
    </div>
  );
}
