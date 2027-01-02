import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { buildCar } from "../garage/car";
import { roadFor } from "./road";
import { at, type Feed } from "./feed";

export type CameraMode = "orbit" | "chase" | "onboard";
// Integrate speed once. A seek and a continuous run give identical wheel angles.
function wheelRotation(driver: Feed["drivers"][number]) {
  let distance = 0;
  const samples = driver.cars.map(([t, speed], i): [number, number, number] => {
    const prev = driver.cars[i - 1];
    if (prev) distance += ((prev[1] + speed) * (t - prev[0])) / 7200;
    return [t, distance, speed];
  });
  return (time: number) => {
    const sample = at(samples, time);
    return sample
      ? (sample[1] + (sample[2] * Math.min(500, time - sample[0])) / 3600) /
          0.36
      : 0;
  };
}

export function buildScene(
  canvas: HTMLCanvasElement,
  feed: Feed,
  number: number,
) {
  const { road, side, heading, pose, wrap } = roadFor(feed);
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: "high-performance",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.6));
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(52, 1, 0.12, 11000);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enablePan = false;
  orbit.minPolarAngle = 0.12;
  orbit.maxPolarAngle = 1.46;
  const bounds = new T.Box3().setFromPoints(road);
  const center = bounds.getCenter(new T.Vector3());
  const length = bounds.getSize(new T.Vector3()).length();
  const sky = new T.Color(0x070f1f);
  scene.background = sky;
  const fog = new T.FogExp2(0x213855, 0.0036);
  const light = new T.DirectionalLight(0xf4fdff, 3.2);
  light.position.set(-4, 9, 3);
  const rim = new T.DirectionalLight(0x6bcdff, 3);
  rim.position.set(3, 2, -5);
  const grid = new T.GridHelper(7000, 280, 0x375971, 0x18374d);
  grid.position.copy(center);
  grid.position.y = -9;
  scene.add(light, rim, grid, new T.HemisphereLight(0xd8efff, 0x586486, 1.9));
  const overview = new T.Group(),
    detail = new T.Group();
  scene.add(overview, detail);
  const horizon = new T.Mesh(
    new T.SphereGeometry(720, 32, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      vertexShader:
        "varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec3 dir;
     void main(){
       vec3 v=normalize(dir);
       float sky=exp(-max(v.y,0.)*6.);
       vec3 light=mix(vec3(.004,.007,.026),vec3(.13,.26,.42),sky);
       light+=vec3(.27,.055,.05)*pow(sky,5.)*(.5+.5*sin(3.*v.x+v.z));
       gl_FragColor=vec4(light,1.);
       #include <colorspace_fragment>
     }`,
    }),
  );
  detail.add(horizon);
  // Each strip follows the surveyed height profile. Batch the repeating paint,
  // guard rails and lighting into fixed geometry rather than a draw per segment.
  function strip(
    parent: T.Group,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    tone: (i: number) => number,
  ) {
    const uv: number[] = [];
    const coords: number[] = [],
      colors: number[] = [],
      color = new T.Color();
    for (let i = 0; i < road.length; i++) {
      color.setHex(tone(i));
      for (const [j, x, y] of [
        [i, x1, y1],
        [i, x2, y2],
        [wrap(i + 1), x2, y2],
        [i, x1, y1],
        [wrap(i + 1), x2, y2],
        [wrap(i + 1), x1, y1],
      ]) {
        coords.push(
          road[j].x + x * side[j].x,
          road[j].y + y,
          road[j].z + x * side[j].z,
        );
        colors.push(color.r, color.g, color.b);
        uv.push(x, 2 * (j === 0 && i > 0 ? road.length : j));
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(coords, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    geo.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
    const material = new T.MeshBasicMaterial({
      vertexColors: true,
      side: T.DoubleSide,
    });
    parent.add(new T.Mesh(geo, material));
    return material;
  }
  strip(
    overview,
    -13,
    0,
    13,
    0,
    (i) => [0x66e9ff, 0x8494ff, 0xff6952][Math.floor((3 * i) / road.length)],
  );
  const asphalt = strip(detail, -9, 0, 9, 0, () => 0x283345);
  // Soft pools from the floodlights, tyre marks and reflecting edge lights.
  asphalt.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "varying vec2 roadUv;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nroadUv=uv;",
      );
    shader.fragmentShader =
      "varying vec2 roadUv;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
     float x=abs(roadUv.x), y=roadUv.y;
     float grain=fract(sin(dot(floor(roadUv*18.),vec2(12.9898,78.233)))*43758.54);
     float lights=pow(.5+.5*cos(y*.2244),2.);
     float rubber=exp(-pow(abs(x-1.)*2.,2.));
     diffuseColor.rgb *= .68+.25*grain+.45*lights-.22*rubber;
     diffuseColor.rgb += vec3(.04,.13,.19)*pow(x/9.,6.)*(.35+lights);
     diffuseColor.rgb += vec3(.025,.041,.05)*smoothstep(5.95,6.,x)*(1.-smoothstep(6.12,6.17,x))*step(.55,fract(y/12.));`,
      );
  };
  for (const sign of [-1, 1]) {
    strip(overview, sign * 13, -0.2, sign * 13, -27, () => 0x224056);
    strip(overview, sign * 15, -28, sign * 13, -28, () => 0x42708f);
    strip(detail, sign * 7.35, 0.012, sign * 7.55, 0.012, () => 0xe4ebf5);
    strip(detail, sign * 7.6, 0.02, sign * 8.95, 0.02, (i) =>
      i % 4 < 2 ? 0xe84b3c : 0xd8dfee,
    );
    strip(detail, sign * 9, 0, sign * 9, 1.25, (i) =>
      i % 14 < 7 ? 0x101c32 : 0x18293d,
    );
    strip(detail, sign * 9, 1.25, sign * 9, 1.37, (i) =>
      i % 20 < 18 ? 0x68e8ff : 0x193046,
    );
    strip(detail, sign * 8.99, 0.25, sign * 8.99, 0.35, (i) =>
      i % 10 < 8 ? 0x477195 : 0xe5ebff,
    );
  }
  const box = new T.BoxGeometry();
  const repeat = (
    interval: number,
    tone: number,
    sizes: number[],
    height: number,
    offset: number,
  ) => {
    const inst = new T.InstancedMesh(
      box,
      new T.MeshBasicMaterial({ color: tone }),
      Math.ceil(road.length / interval) * 2,
    );
    const obj = new T.Object3D();
    let j = 0;
    for (let i = 0; i < road.length; i += interval) {
      for (const sign of [-1, 1]) {
        obj.position.copy(road[i]).addScaledVector(side[i], sign * offset);
        obj.position.y += height;
        obj.rotation.y = Math.atan2(heading[i].x, heading[i].z);
        obj.scale.fromArray(sizes);
        obj.updateMatrix();
        inst.setMatrixAt(j++, obj.matrix);
      }
    }
    detail.add(inst);
  };
  repeat(14, 0x456280, [0.13, 7, 0.13], 3.5, 9.25);
  repeat(14, 0xcefbff, [2.7, 0.13, 0.38], 7, 8.02);
  repeat(14, 0x57cae8, [0.09, 2.7, 0.15], 5.6, 9.14);
  repeat(80, 0x243d59, [10, 0.34, 1.4], 7.6, 5);
  repeat(80, 0x67e6ff, [10, 0.09, 1.42], 7.39, 5);
  // A schematic skyline and luminous gantries, not a reconstruction of the venue.
  const towers = new T.InstancedMesh(
    box,
    new T.MeshBasicMaterial({ color: 0xffffff }),
    road.length,
  );
  const obj = new T.Object3D();
  let count = 0;
  for (let i = 0; i < road.length; i += 10) {
    const v = road[i]
      .clone()
      .addScaledVector(
        side[i],
        (i % 20 ? 1 : -1) * (65 + 45 * Math.sin(i * 0.15)),
      );
    if (road.some((p) => Math.hypot(p.x - v.x, p.z - v.z) < 24)) continue;
    const h = v.y + 42 + Math.sin(i * 2) * 21 + Math.cos(i) * 15;
    obj.position.set(v.x, h / 2 - 8, v.z);
    obj.scale.set(17, h + 14, 17);
    obj.updateMatrix();
    towers.setMatrixAt(count, obj.matrix);
    towers.setColorAt(count++, new T.Color(i % 30 ? 0x142238 : 0x1a3249));
    obj.scale.set(0.46, h, 0.46);
    obj.position.x += 8.5;
    obj.position.z += 8.5;
    obj.updateMatrix();
    towers.setMatrixAt(count, obj.matrix);
    towers.setColorAt(count++, new T.Color(i % 30 ? 0x346880 : 0xc24a3c));
    obj.position.x -= 8.5;
    obj.position.z -= 8.5;
    obj.scale.set(17, 0.55, 17);
    obj.position.y = h - 1;
    obj.scale.y = 0.45;
    obj.updateMatrix();
    towers.setMatrixAt(count, obj.matrix);
    towers.setColorAt(count++, new T.Color(i % 30 ? 0x32718a : 0xb54c52));
  }
  towers.count = count;
  detail.add(towers);
  const hero = buildCar(String(number));
  const driver = feed.drivers.find((d) => d.number === number);
  const rotation = wheelRotation(driver);
  hero.red.color.set(driver.color);
  hero.stripe.color.set(0xf5ec5c);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(7.2, 3.1),
    new T.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      vertexShader:
        "varying vec2 v;void main(){v=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec2 v;void main(){gl_FragColor=vec4(.004,.01,.02,.84*(1.-smoothstep(.22,.5,length(v-.5))));}",
    }),
  );
  shadow.rotation.x = -Math.PI / 2;

  shadow.position.y = 0.018;
  hero.body.add(shadow);
  detail.add(hero.body);
  const sphere = new T.SphereGeometry(1, 16, 12);
  const rivals = feed.drivers.map((d) => {
    const dot = new T.Mesh(
      sphere,
      new T.MeshBasicMaterial({
        color: d.number === number ? 0xffffff : d.color,
      }),
    );
    dot.scale.setScalar(d.number === number ? 27 : 13);
    overview.add(dot);
    if (d.number === number) return { d, dot, car: null };
    const car = new T.Group();
    const paint = new T.MeshStandardMaterial({ color: d.color }),
      black = new T.MeshStandardMaterial({ color: 0x080910 });
    function part(
      mat: T.Material,
      x: number,
      y: number,
      z: number,
      l: number,
      h: number,
      w: number,
    ) {
      const m = new T.Mesh(box, mat);
      m.position.set(x, y, z);
      m.scale.set(l, h, w);
      car.add(m);
    }
    part(black, 0, 0.12, 0, 4.2, 0.1, 1.65);
    part(paint, 0, 0.4, 0, 3.2, 0.43, 1.37);
    part(paint, -1.9, 0.32, 0, 1.95, 0.32, 0.28);
    part(paint, 0.52, 0.72, 0, 1.3, 0.63, 0.33);
    part(black, 2, 0.63, 0, 0.15, 0.64, 0.16);
    part(paint, 2, 0.94, 0, 0.36, 0.17, 1.2);
    part(black, -2.6, 0.12, 0, 0.52, 0.12, 1.94);
    part(
      new T.MeshBasicMaterial({ color: 0xff380c }),
      2.15,
      0.32,
      0,
      0.2,
      0.15,
      0.18,
    );
    for (const x of [-1.77, 1.7])
      for (const z of [-0.86, 0.86]) {
        const wheel = new T.Mesh(
          new T.CylinderGeometry(0.36, 0.36, 0.36, 12),
          black,
        );
        wheel.rotation.x = Math.PI / 2;
        wheel.position.set(x, 0.36, z);
        car.add(wheel);
      }
    detail.add(car);
    return { d, dot, car };
  });
  const pointer = new T.Mesh(
    new T.ConeGeometry(29, 68, 4),
    new T.MeshBasicMaterial({ color: 0xff563e }),
  );
  pointer.rotation.z = Math.PI;
  overview.add(pointer);
  let mode: CameraMode,
    dirty = true;
  const changed = () => {
    dirty = true;
  };
  orbit.addEventListener("change", changed);
  function fit() {
    const size = bounds.getSize(new T.Vector3());
    const angle = size.z > size.x ? Math.PI / 2 : 0;
    const distance =
      Math.max(
        Math.max(size.x, size.z) / camera.aspect,
        Math.min(size.x, size.z) * 0.91,
      ) * 1.46;
    camera.position
      .copy(center)
      .add(
        new T.Vector3(
          Math.sin(angle) * 0.52,
          0.85,
          Math.cos(angle) * 0.52,
        ).multiplyScalar(distance),
      );
    orbit.target.copy(center);
    orbit.maxDistance = length * 2.6;
    orbit.minDistance = 90;
    orbit.update();
  }
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (mode === "orbit") fit();
    dirty = true;
  }
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  const basis = new T.Matrix4();
  let last = -1;
  function draw(time: number, view: CameraMode) {
    if (view === mode && time === last && !dirty) return;
    const focus = pose(number, time);
    const current = focus ? view : "orbit";
    if (current !== mode) {
      mode = current;
      overview.visible = orbit.enabled = mode === "orbit";
      detail.visible = !overview.visible;
      scene.fog = overview.visible ? null : fog;
      grid.visible = overview.visible;
      camera.fov = overview.visible ? 52 : mode === "chase" ? 60 : 80;
      camera.near = overview.visible ? 2 : 0.06;
      camera.far = overview.visible ? 12000 : 850;
      camera.updateProjectionMatrix();
      if (overview.visible) fit();
    }
    for (const { d, dot, car } of rivals) {
      const p = d.number === number ? focus : pose(d.number, time);
      dot.visible = !!p;
      if (car) car.visible = !!p;
      if (!p) continue;
      dot.position.copy(p.position);
      dot.position.y += 17;
      if (!detail.visible) continue;
      const model = car || hero.body;
      model.position.copy(p.position);
      const normal = new T.Vector3()
        .crossVectors(p.right, p.forward)
        .normalize();
      model.quaternion.setFromRotationMatrix(
        basis.makeBasis(
          p.forward.clone().negate(),
          normal,
          p.right.clone().negate(),
        ),
      );
    }
    pointer.visible = !!focus;
    if (focus) {
      const { position, forward } = focus;
      pointer.position.copy(position);
      pointer.position.y += 95;
      if (mode !== "orbit") {
        const chase = mode === "chase";
        const angle = rotation(time);
        for (const wheel of hero.wheels) wheel.rotation.z = angle;
        camera.position
          .copy(position)
          .addScaledVector(forward, chase ? -6.1 : 0.08);
        camera.position.y += chase ? 2.3 : 1.19;
        const aim = position.clone().addScaledVector(forward, chase ? 4 : 9);
        aim.y += chase ? 0.15 : -0.85;
        camera.lookAt(aim);
        horizon.position.copy(camera.position);
      }
    }
    renderer.render(scene, camera);
    dirty = false;
    last = time;
  }
  function dispose() {
    orbit.dispose();
    observer.disconnect();
    const geometries = new Set<T.BufferGeometry>(),
      materials = new Set<T.Material>();
    scene.traverse((o) => {
      if (o instanceof T.Mesh || o instanceof T.LineSegments) {
        geometries.add(o.geometry);
        for (const m of [o.material].flat()) materials.add(m);
        if (o instanceof T.InstancedMesh) o.dispose();
      }
    });
    geometries.forEach((g) => g.dispose());
    materials.forEach((m) => {
      if ("map" in m && m.map instanceof T.Texture) m.map.dispose();
      m.dispose();
    });
    renderer.dispose();
  }
  return { draw, dispose, fit };
}
