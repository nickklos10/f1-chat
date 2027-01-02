const test = require("node:test");
const assert = require("node:assert/strict");
const {
  circuits,
  circuitIds,
  feedPath,
  replayURL,
  timingRoute,
} = require("../src/lib/timing/circuits");
const { gridAt } = require("../src/lib/timing/feed");
const { roadFor } = require("../src/lib/timing/road");
const { referenceLap } = require("../src/lib/timing/track");
const bios = require("../src/data/driver-bios.json");
const outlines = require("../src/lib/timing/outlines.json");

test("race links retain the known circuit and old replay, pass and live links still work", () => {
  assert.equal(timingRoute("#timing").mode, undefined);
  assert.equal(timingRoute("#timing?live").mode, "live");
  assert.equal(timingRoute("#timing?replay&pass").pass, true);
  assert.equal(timingRoute("#timing?simulation").simulation, "canada");
  assert.equal(timingRoute("#timing?replay=../private").race, "monza");
  assert.equal(timingRoute("#timing?replay=constructor").race, "monza");
  for (const id of circuitIds) {
    const route = timingRoute(replayURL(id, true));
    assert.equal(route.mode, "replay");
    assert.equal(route.race, id);
    assert.equal(route.overview, true);
    if (id !== "monza")
      assert.equal(timingRoute("#timing?simulation=" + id).simulation, id);
  }
});
for (const id of circuitIds)
  test(id + " telemetry, elevation and driver coverage", () => {
    const f = require("../public" + feedPath(id));
    assert.equal(f.key, circuits[id].key);
    assert.equal(f.end - f.start, 300000);
    assert.equal(f.title, circuits[id].title);
    assert.equal(new Date(f.start).getUTCFullYear(), circuits[id].year);
    assert.ok(outlines[id].length > 200);
    assert.ok(referenceLap(f).trace.length > 200);
    assert.ok(f.drivers.every((d) => bios[d.code]));
    for (const d of f.drivers) {
      for (const series of [
        d.cars,
        d.gaps,
        d.locations,
        d.positions,
        d.laps,
        f.control,
        f.weather,
      ]) {
        assert.ok(
          series.every(([t], i) => t <= f.end && (!i || t >= series[i - 1][0])),
        );
      }
    }
    const scene = roadFor(f);
    const t = f.start + 145000;
    const grid = gridAt(f, t);
    assert.ok(grid.filter((e) => e.car && e.point).length >= 18);
    const ant = grid.find((e) => e.d.code === "ANT");
    assert.equal(ant.d.number, 12);
    assert.ok(ant.car[1] > 0);
    const pose = scene.pose(12, t);
    assert.ok(pose.position.toArray().every(Number.isFinite));
    assert.ok(Math.abs(pose.forward.length() - 1) < 1e-5);
    assert.ok(Math.abs(pose.forward.dot(pose.right)) < 0.001);
    assert.ok(pose.position.distanceTo(scene.pose(12, t + 1000).position) > 1);
    assert.deepEqual(scene.pose(12, t), pose);
    assert.equal(scene.pose(999, t), undefined);
    assert.equal(scene.pose(12, f.end + 4000), undefined);
  });
