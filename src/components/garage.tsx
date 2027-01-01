import { useEffect, useRef, useState } from "react";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { ArrowUpRight, RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { studio } from "@/lib/garage/studio";

const views = [
  ["Full car", "How does an F1 car generate downforce?"],
  ["Front wing", "How does the front wing shape airflow?"],
  ["Cockpit", "How does the halo protect drivers?"],
  ["Rear wing", "How does the rear wing work?"],
  ["Suspension", "How does F1 suspension work?"],
];
const colors = ["#e50915", "#ff7900", "#02cfac", "#2359ff", "#e2e2e2"];
export default function Garage({ ask }: { ask: (q: string) => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState(0);
  const [flow, setFlow] = useState(false);
  const [spin, setSpin] = useState(false);
  const [paint, setPaint] = useState(colors[0]);
  const [failed, setFailed] = useState(false);
  const controls = useRef<OrbitControls>(null);
  const model = useRef<ReturnType<typeof studio>>(null);
  function position(index: number) {
    const orbit = controls.current;
    if (!orbit) return;
    const { camera } = model.current;
    const zoom = Math.max(1, 1.86 / camera.aspect);
    const [x, y, z, focus] = [
      [-4.6, 2.43, 5.2, -0.2],
      [-4.08, 1.51, 2.61, -2.28],
      [-1.15, 1.82, 1.71, -0.04],
      [3.96, 1.78, 2.35, 1.98],
      [-3.84, 3.43, 5.95, -0.4],
    ][index];
    orbit.target.set(focus, index === 2 ? 0.76 : 0.43, 0);
    camera.position
      .set(x, y, z)
      .sub(orbit.target)
      .multiplyScalar(zoom)
      .add(orbit.target);
    orbit.update();
    setView(index);
  }
  useEffect(() => {
    const el = canvas.current;
    if (!el.getContext("webgl2", { antialias: true })) {
      setFailed(true);
      return;
    }
    const app = studio(el);
    model.current = app;
    const orbit = new OrbitControls(app.camera, el);
    controls.current = orbit;
    orbit.minDistance = 0.95;
    orbit.maxDistance = 24;
    orbit.maxPolarAngle = Math.PI * 0.492;
    orbit.enablePan = false;
    orbit.autoRotateSpeed = 1.2;
    app.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.7));
    let frame = 0;
    let dirty = true;
    const resize = () => {
      app.resize(el.clientWidth, el.clientHeight);
      position(0);
      dirty = true;
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(el);
    orbit.addEventListener("change", () => {
      dirty = true;
    });
    let exploded = 0,
      previous = performance.now();
    function tick(now: number) {
      const dt = Math.min(0.1, (now - previous) * 0.001);
      previous = now;
      const air = el.dataset.flow === "true";
      const target = el.dataset.view === "4" ? 1 : 0;
      orbit.autoRotate = el.dataset.spin === "true";
      orbit.update(dt);
      const chosen = el.dataset.paint;
      if (target !== exploded || chosen !== app.car.red.name) {
        exploded +=
          Math.sign(target - exploded) *
          Math.min(dt * 1.6, Math.abs(target - exploded));
        app.car.red.color.set(chosen);
        app.car.red.name = chosen;
        dirty = true;
      }
      if (dirty || air || el.dataset.lastFlow !== el.dataset.flow) {
        app.draw(exploded, air, now * 0.001);
        el.dataset.lastFlow = el.dataset.flow;
        dirty = false;
      }
      frame = requestAnimationFrame(tick);
    }
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      orbit.dispose();
      app.dispose();
    };
  }, []);
  function zoom(scale: number) {
    const orbit = controls.current;
    orbit.object.position
      .sub(orbit.target)
      .multiplyScalar(scale)
      .add(orbit.target);
    orbit.update();
  }
  return (
    <section className="wrap section">
      <div className="eyebrow">
        <i />
        Interactive model
      </div>
      <h1>
        3D Garage<span>.</span>
      </h1>
      {failed ? (
        <>
          <p>
            WebGL 2 is unavailable. Watch the rendered tour or visit{" "}
            <a href="#videos">Videos</a>.
          </p>
          <video src="/films/tour.mp4" controls playsInline />
        </>
      ) : (
        <>
          <div className="tabs">
            {views.map(([name], i) => (
              <button
                key={name}
                aria-pressed={view === i}
                onClick={() => position(i)}
              >
                {name}
              </button>
            ))}
          </div>
          <div className="stage">
            <canvas
              ref={canvas}
              aria-label="3D race car. Drag to orbit and pinch or scroll to zoom."
              data-flow={flow}
              data-spin={spin}
              data-paint={paint}
              data-view={view}
            />
            <div className="swatches">
              {colors.map((color, i) => (
                <button
                  key={color}
                  style={{ background: color }}
                  aria-label={["Red", "Orange", "Teal", "Blue", "Silver"][i]}
                  aria-pressed={color === paint}
                  onClick={() => setPaint(color)}
                />
              ))}
            </div>
            <div className="zoom">
              <button
                className="icon"
                aria-label="Zoom in"
                onClick={() => zoom(0.8)}
              >
                <ZoomIn />
              </button>
              <button
                className="icon"
                aria-label="Zoom out"
                onClick={() => zoom(1.25)}
              >
                <ZoomOut />
              </button>
              <button
                className="icon"
                aria-label="Reset camera"
                onClick={() => {
                  setSpin(false);
                  position(0);
                }}
              >
                <RotateCcw />
              </button>
            </div>
            <small>
              {flow
                ? "Illustrative airflow · No CFD simulation"
                : "Drag to rotate · Scroll or pinch to zoom"}
            </small>
          </div>
          <div className="row toggles">
            <button
              className="pill"
              aria-pressed={flow}
              onClick={() => setFlow(!flow)}
            >
              Airflow
            </button>
            <button
              className="pill"
              aria-pressed={spin}
              onClick={() => setSpin(!spin)}
            >
              Auto rotate
            </button>
            <button className="action pill" onClick={() => ask(views[view][1])}>
              {views[view][1]}
              <ArrowUpRight size={16} />
            </button>
          </div>
        </>
      )}
    </section>
  );
}
