import { type Feed, type Point } from "./feed";

// Project along the longest axis of a recorded lap, keeping the same scale on both axes.
export function trackProjection(feed: Feed) {
  let trace: Point[] = [];
  for (const d of feed.drivers) {
    if (!d.locations.length) continue;
    const start = d.locations[0][0],
      end = d.locations.at(-1)[0];
    const lap = d.laps.find(
      ([t, , s]) => s > 10 && t >= start && t + s * 1000 <= end,
    );
    if (!lap) continue;
    const sample = d.locations.filter(
      ([t]) => t >= lap[0] && t <= lap[0] + lap[2] * 1000,
    );
    if (sample.length > 100) {
      trace = sample;
      break;
    }
  }
  const all = trace.length ? trace : feed.drivers.flatMap((d) => d.locations);
  const mean = (fn: (p: Point) => number) =>
    all.reduce((sum, p) => sum + fn(p), 0) / Math.max(1, all.length);
  const x = mean((p) => p[1]),
    y = mean((p) => p[2]);
  const angle =
    0.5 *
    Math.atan2(
      2 * mean((p) => (p[1] - x) * (p[2] - y)),
      mean((p) => (p[1] - x) ** 2 - (p[2] - y) ** 2),
    );
  const rotate = ([, a, b]: Point) => [
    (a - x) * Math.cos(angle) + (b - y) * Math.sin(angle),
    (a - x) * Math.sin(angle) - (b - y) * Math.cos(angle),
  ];
  const points = all.map(rotate);
  const xs = points.map((p) => p[0]),
    ys = points.map((p) => p[1]);
  const minX = Math.min(...xs),
    maxX = Math.max(...xs),
    minY = Math.min(...ys),
    maxY = Math.max(...ys);
  const scale = Math.min(
    570 / Math.max(1, maxX - minX),
    202 / Math.max(1, maxY - minY),
  );
  function project(p: Point) {
    const [a, b] = rotate(p);
    return [
      325 + (a - (maxX + minX) / 2) * scale,
      135 + (b - (maxY + minY) / 2) * scale,
    ];
  }
  const path = (samples: Point[]) =>
    samples
      .map((p) =>
        project(p)
          .map((n) => n.toFixed(1))
          .join(","),
      )
      .join(" ");
  return {
    project,
    trace: path(trace),
    partial: trace.length
      ? []
      : feed.drivers.map((d) => path(d.locations)).filter(Boolean),
  };
}
