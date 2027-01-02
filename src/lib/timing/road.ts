import { Vector3, CatmullRomCurve3 } from "three";
import { type Feed, type Point } from "./feed";
import { referenceLap } from "./track";
import elevations from "./elevations.json";

// OpenF1 coordinates are decimetres. A reference lap supplies a continuous
// road, with a separate height sample so the bridge at Suzuka crosses correctly.
export function roadFor(feed: Feed) {
  const { trace } = referenceLap(feed);
  const height: number[] = elevations[feed.key];
  if (!trace.length || height?.length !== trace.length)
    throw Error("No recorded track");
  const floor = Math.min(...height);
  const line = trace.map(([, x, y], i) => {
    const z =
      [-2, -1, 0, 1, 2].reduce(
        (a, j) => a + height[(i + j + height.length) % height.length],
        0,
      ) / 5;
    return new Vector3(x / 10, (z - floor) / 10, -y / 10);
  });
  const spline = new CatmullRomCurve3(line, true);
  spline.arcLengthDivisions = line.length * 6;
  const n = Math.round(spline.getLength() / 2);
  const road = spline.getSpacedPoints(n).slice(0, -1);
  const wrap = (i: number) => ((i % n) + n) % n;
  const heading = road.map((_, i) =>
    road[wrap(i + 2)]
      .clone()
      .sub(road[wrap(i - 2)])
      .normalize(),
  );
  const side = heading.map((v) => new Vector3(-v.z, 0, v.x).normalize());
  // Spatial buckets keep the cost of matching samples independent of lap length.
  const cells = new Map<string, number[]>();
  const key = (x: number, z: number) =>
    Math.floor(x / 25) + "," + Math.floor(z / 25);
  road.forEach(({ x, z }, i) => {
    for (const dx of [-25, 0, 25])
      for (const dz of [-25, 0, 25]) {
        const id = key(x + dx, z + dz);
        if (!cells.has(id)) cells.set(id, []);
        cells.get(id).push(i);
      }
  });
  type Match = [number, number, number];
  function match(points: Point[]) {
    const path: Match[] = [];
    for (const [t, a, b] of points) {
      const x = a / 10,
        z = -b / 10,
        prev = path.at(-1);
      let score = 24 ** 2,
        index = -1;
      for (const i of cells.get(key(x, z)) || []) {
        const p = road[i],
          delta = prev ? Math.abs(i - prev[1]) : 0;
        const distance = (x - p.x) ** 2 + (z - p.z) ** 2;
        const jump = Math.min(delta, n - delta);
        // Reject the other branch of a crossing when samples are contiguous.
        const penalty = prev && t - prev[0] < 600 && jump > 35 ? 250 : 0;
        if (distance + penalty < score) {
          score = distance + penalty;
          index = i;
        }
      }
      if (index < 0) continue;
      const v = new Vector3(x, road[index].y, z).sub(road[index]);
      const offset = Math.max(-5.5, Math.min(5.5, v.dot(side[index])));
      path.push([t, wrap(index + v.dot(heading[index]) / 2), offset]);
    }
    return path;
  }
  const paths = new Map(
    feed.drivers.map((d) => [d.number, match(d.locations)]),
  );
  function pose(number: number, time: number) {
    const points = paths.get(number);
    if (!points) return;
    let low = 0,
      high = points.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (points[mid][0] <= time) low = mid + 1;
      else high = mid;
    }
    const a = points[low - 1];
    if (!a || time - a[0] > 1000) return;
    const b = points[low];
    // Interpolate only the visual markers. Timing and answers still use the last received sample.
    const next = b && b[0] - a[0] < 700 ? b : a;
    const f = next === a ? 0 : (time - a[0]) / (next[0] - a[0]);
    let step = next[1] - a[1];
    if (Math.abs(step) > n / 2) step -= Math.sign(step) * n;
    if (Math.abs(step) > 40) return;
    const u = wrap(a[1] + step * f),
      i = Math.floor(u),
      j = wrap(i + 1);
    const position = road[i].clone().lerp(road[j], u - i);
    const forward = heading[i]
      .clone()
      .lerp(heading[j], u - i)
      .normalize();
    const right = side[i]
      .clone()
      .lerp(side[j], u - i)
      .normalize();
    position.addScaledVector(right, a[2] + (next[2] - a[2]) * f);
    return { position, forward, right, index: i };
  }
  return { road, side, heading, pose, wrap };
}
