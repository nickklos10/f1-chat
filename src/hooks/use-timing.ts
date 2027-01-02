import { useEffect, useState } from "react";
import { type Feed, type LiveResponse, mergeFeed } from "@/lib/timing/feed";

import { circuits, feedPath, type timingRoute } from "@/lib/timing/circuits";

type Update = LiveResponse & { received: number };
export function useTiming({
  race,
  mode,
  pass,
}: ReturnType<typeof timingRoute>) {
  const [live, setLive] = useState<Update>();
  const [replay, setReplay] = useState<Feed>();
  const [error, setError] = useState(false);
  const [delay, setDelay] = useState(0);
  const [speed, setSpeed] = useState(1);
  const [playing, setPlaying] = useState(
    () => !matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [elapsed, setElapsed] = useState(() => (pass ? 136000 : 0));
  const [tick, setTick] = useState(0);
  const [connected, setConnected] = useState(false);
  const isLive = mode === "live" || (!mode && connected);
  const feed = isLive ? live?.feed : replay;
  const needReplay = !replay && !isLive && (mode === "replay" || !!live);
  useEffect(() => {
    if (!needReplay) return;
    const controller = new AbortController();
    fetch(feedPath(race), { signal: controller.signal })
      .then((r) => {
        if (!r.ok) throw Error();
        return r.json();
      })
      .then((feed: Feed) => {
        if (feed.key !== circuits[race].key) throw Error("Mismatched replay");
        if (!controller.signal.aborted) setReplay(feed);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [needReplay, race]);
  useEffect(() => {
    if (mode === "replay") {
      setConnected(false);
      setLive(undefined);
      return;
    }
    let previous: Update | undefined;
    let timer: ReturnType<typeof setTimeout>;
    const controller = new AbortController();
    async function poll() {
      if (controller.signal.aborted) return;
      if (document.hidden) {
        timer = setTimeout(poll, 3000);
        return;
      }
      const query = previous?.feed
        ? "?session=" + previous.feed.key + "&since=" + previous.now
        : "";
      let result: LiveResponse;
      try {
        const r = await fetch("/api/timing" + query, {
          cache: "no-store",
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(22000),
          ]),
        });
        if (!r.ok) throw Error();
        if (r.status === 204 && previous?.feed) {
          if (!controller.signal.aborted) timer = setTimeout(poll, 6000);
          return;
        }
        result = await r.json();
      } catch {
        result = { state: "unavailable", now: Date.now() };
      }
      if (controller.signal.aborted) return;
      if (result.feed)
        result.feed = mergeFeed(previous?.feed, result.feed, result.now);
      previous = { ...result, received: performance.now() };
      setLive(previous);
      setTick(previous.received);
      if (result.state === "active" || result.board?.active) setConnected(true);
      timer = setTimeout(
        poll,
        result.board?.active
          ? 4000
          : result.feed || result.state === "waiting"
            ? 6000
            : 30000,
      );
    }
    poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [mode]);
  const duration = replay ? replay.end - replay.start : 300000;
  useEffect(() => {
    if ((!feed && !live?.board?.active) || (!isLive && !playing)) return;
    let last = performance.now();
    const interval = setInterval(
      () => {
        const now = performance.now();
        if (isLive) setTick(now);
        else if (!document.hidden)
          setElapsed((t) => Math.min(duration, t + (now - last) * speed));
        last = now;
      },
      !feed ? 1000 : 100,
    );
    return () => clearInterval(interval);
  }, [playing, speed, duration, isLive, feed, live?.board?.active]);
  useEffect(() => {
    if (elapsed >= duration) setPlaying(false);
  }, [elapsed, duration]);
  const liveNow = live ? live.now + Math.max(0, tick - live.received) : 0;
  // Buffer one refresh interval for continuous playback between REST updates.
  const time = isLive
    ? Math.min(liveNow - 10000 - delay * 1000, live?.sample || 0)
    : (replay?.start || 0) + elapsed;
  const stale = isLive && live?.sample > 0 && liveNow - live.sample > 22000;
  return {
    feed,
    liveNow,
    live,
    isLive,
    time,
    delay,
    setDelay,
    stale,
    error,
    playing,
    speed,
    setSpeed,
    duration,
    elapsed,
    age: Math.max(0, Math.round((liveNow - time) / 1000)),
    seek: (ms: number) => setElapsed(Math.min(duration, Math.max(ms, 0))),
    toggle: () => {
      if (elapsed >= duration) setElapsed(0);
      setPlaying(!playing);
    },
  };
}
