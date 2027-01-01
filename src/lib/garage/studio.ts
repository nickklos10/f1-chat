import * as THREE from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { buildCar } from "./car";

export function studio(canvas: HTMLCanvasElement) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
  });
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 1, 0.05, 90);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const environment = pmrem.fromScene(room, 0.04);
  scene.environment = environment.texture;
  scene.environmentIntensity = 0.74;
  pmrem.dispose();
  room.dispose();
  scene.background = new THREE.Color(0x10121a);
  scene.fog = new THREE.FogExp2(0x10121a, 0.036);
  const key = new THREE.DirectionalLight(0xffffff, 2.1);
  key.position.set(-3, 6, 3);
  const rim = new THREE.DirectionalLight(0xb2ccff, 3);
  rim.position.set(4, 2, -3);
  const grid = new THREE.GridHelper(60, 80, 0x555969, 0x323541);
  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(100, 100),
    new THREE.MeshBasicMaterial({ color: 0x191b22 }),
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.y = -0.005;
  scene.add(key, rim, grid, floor);
  function shadow(x: number, z: number, w: number, h: number) {
    const material = new THREE.ShaderMaterial({
      vertexShader:
        "varying vec2 vUv; void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader:
        "varying vec2 vUv;void main(){gl_FragColor=vec4(0.,0.,0.,1.-smoothstep(.15,.5,length(vUv-.5)));}",
      transparent: true,
      depthWrite: false,
    });
    const spot = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    spot.rotation.x = -Math.PI / 2;
    spot.position.set(x, 0.002, z);
    scene.add(spot);
    return spot;
  }
  const car = buildCar();
  scene.add(car.body);
  shadow(-0.18, 0, 8, 3.6);
  const wheels = car.wheels.map((w) => ({
    origin: w.position.clone(),
    part: w,
    contact: shadow(w.position.x, w.position.z, 1.4, 0.94),
  }));

  // Illustrative path lines, not a CFD calculation.
  const air = new THREE.Group();
  const lines = new THREE.LineDashedMaterial({
    color: 0x76ebff,
    transparent: true,
    opacity: 0.84,
    dashSize: 0.63,
    gapSize: 0.28,
  });
  for (let lane = -7; lane <= 7; lane++) {
    for (let layer = 0; layer < 3; layer++) {
      const path = [];
      const z = lane * 0.18;
      const y = 0.075 + layer * 0.294;
      const sign = Math.sign(z);
      for (let j = 0; j <= 100; j++) {
        const x = j * 0.14 - 7;
        const hump = (at: number, width: number) =>
          Math.exp(-(((x - at) / width) ** 2));
        const lift = hump(0, 2.4) * (1 - Math.abs(z) * 0.51);
        const wing = hump(2.4, 1.05) * 0.67;
        const under = layer === 0 && Math.abs(lane) < 4;
        path.push(
          new THREE.Vector3(
            x,
            under
              ? 0.035 + 0.29 / (1 + Math.exp((2 - x) * 3))
              : y + lift * 0.93 + wing + 0.24 * hump(-2, 1),
            z +
              sign *
                (under ? 0 : 0.58 * hump(-1.35, 2.1) + 0.31 * hump(1.7, 1.3)),
          ),
        );
      }
      const line = new THREE.Line(
        new THREE.BufferGeometry().setFromPoints(path),
        lines,
      );
      line.computeLineDistances();
      const distances = line.geometry.getAttribute("lineDistance");
      for (let i = 0; i < distances.count; i++)
        distances.setX(i, distances.getX(i) + lane * 0.16 + layer * 0.17);
      air.add(line);
    }
  }
  scene.add(air);
  const phase = { value: 0 };
  lines.onBeforeCompile = (shader) => {
    shader.uniforms.phase = phase;
    shader.vertexShader =
      "uniform float phase;\n" +
      shader.vertexShader.replace(
        "scale * lineDistance",
        "scale * lineDistance - phase",
      );
  };
  return {
    camera,
    renderer,
    car,
    resize(width: number, height: number) {
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    },
    draw(explode: number, flow: boolean, time: number) {
      air.visible = flow;
      phase.value = time * 2.73;
      for (const { origin, part, contact } of wheels) {
        part.position.z = origin.z * (1 + explode);
        contact.position.z = part.position.z;
        part.rotation.z = flow ? time * 3 : 0;
      }
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse((part) => {
        if (part instanceof THREE.Mesh || part instanceof THREE.Line) {
          part.geometry.dispose();
          part.material.map?.dispose();
          part.material.dispose();
        }
      });
      environment.dispose();
      renderer.dispose();
    },
  };
}
