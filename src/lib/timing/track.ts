import { type Feed, type Point } from "./feed";

// Skip the standing start when possible. The first lap can begin far behind the line.
export function referenceLap(feed: Feed) {
  let trace: Point[] = [],
    best = Infinity,
    number = 0;
  for (const d of feed.drivers) {
    for (const [start, lap, seconds] of d.laps) {
      if (
        !seconds ||
        seconds < 10 ||
        start < d.locations[0]?.[0] ||
        start + seconds * 1000 > d.locations.at(-1)?.[0]
      )
        continue;
      const line = d.locations.filter(
        ([t]) => t >= start && t <= start + seconds * 1000,
      );
      if (line.length <= 100) continue;
      const distance = (p: Point, q: Point) =>
        Math.hypot(p[1] - q[1], p[2] - q[2]);
      const seam = distance(line[0], line.at(-1));
      const worst = line.reduce(
        (m, p, i) => (i ? Math.max(m, distance(p, line[i - 1])) : 0),
        0,
      );
      const score = (lap === 1 ? 500 : 0) + seam + worst;
      if (score < best) {
        trace = line;
        best = score;
        number = d.number;
      }
    }
  }
  return { trace, number };
}

// Project along the longest axis of a recorded lap, keeping the same scale on both axes.
export function trackProjection(feed: Feed) {
  const { trace } = referenceLap(feed);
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
