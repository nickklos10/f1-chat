import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  TubeGeometry,
  Vector3,
} from "three";

type Point = [number, number, number];
type Section = [
  x: number,
  height: number,
  halfHeight: number,
  halfWidth: number,
  offset?: number,
];
const axis = new Vector3(0, 1, 0);

function mesh(
  parent: Object3D,
  geometry: BufferGeometry,
  material: Material,
  position: Point,
) {
  const part = new Mesh(geometry, material);
  part.position.set(...position);
  parent.add(part);
  return part;
}

// Join rounded rectangular sections along the length of the chassis.
function shell(
  parent: Group,
  mat: Material,
  sections: Section[],
  side = 1,
  power = 0.65,
) {
  const points: number[] = [],
    triangles: number[] = [];
  const segments = 32;
  const curve = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), power);
  sections.forEach(([x, y, h, w, z = 0], i) => {
    for (let j = 0; j < segments; j++) {
      const t = (j * Math.PI * 2) / segments;
      points.push(
        x,
        y + h * curve(Math.cos(t)),
        z * side + w * curve(Math.sin(t)),
      );
      if (!i) continue;
      const a = (i - 1) * segments + j,
        b = (i - 1) * segments + ((j + 1) % segments);
      triangles.push(a, b, a + segments, b, b + segments, a + segments);
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(points, 3));
  const last = (sections.length - 1) * segments;
  for (let j = 1; j < segments - 1; j++)
    triangles.push(0, j + 1, j, last, last + j, last + j + 1);
  geometry.setIndex(triangles);
  geometry.computeVertexNormals();
  return mesh(parent, geometry, mat, [0, 0, 0]);
}

function label(text: string, color: string) {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 192;
  const ctx = canvas.getContext("2d")!;
  ctx.font = "italic 1000 166px Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillStyle = color;
  ctx.fillText(text, 512, 154, 1010);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = 4;
  return new MeshBasicMaterial({ map, transparent: true, depthWrite: false });
}

export function buildCar(raceNumber = "01") {
  const body = new Group();
  const paint = (color: number, metalness = 0.45, roughness = 0.32) =>
    new MeshStandardMaterial({ color, metalness, roughness });
  const red = paint(0xe50915, 0.42, 0.2),
    black = paint(0x191a21, 0.7, 0.31),
    rubber = paint(0x121217, 0.03, 0.76);
  const alloy = paint(0x7f8792, 0.89, 0.25),
    gold = paint(0xffb936, 0.65);
  const dark = paint(0x030305, 0.01, 0.92),
    stripe = paint(0xffd02f, 0.1);
  const brand = label("F1GPT", "#ffffff"),
    number = label("  " + raceNumber + "  ", "#ffffff"),
    tyre = label("SPEED", "#ffd02f");
  const box = (mat: Material, pos: Point, size: Point) =>
    mesh(body, new BoxGeometry(...size), mat, pos);
  const oval = (mat: Material, pos: Point, size: Point) => {
    const obj = mesh(body, new SphereGeometry(1, 32, 20), mat, pos);
    obj.scale.set(...size);
    return obj;
  };
  const rod = (mat: Material, a: Point, b: Point, r = 0.018) => {
    const start = new Vector3(...a),
      end = new Vector3(...b);
    const part = mesh(
      body,
      new CylinderGeometry(r, r, start.distanceTo(end), 12),
      mat,
      start.lerp(end, 0.5).toArray(),
    );
    part.quaternion.setFromUnitVectors(axis, end.sub(start).normalize());
    return part;
  };
  const tube = (mat: Material, path: Point[], r: number) => {
    const curve = new CatmullRomCurve3(path.map((p) => new Vector3(...p)));
    mesh(body, new TubeGeometry(curve, 40, r, 10), mat, [0, 0, 0]);
  };

  // Floor, diffuser, monocoque and nose
  shell(body, black, [
    [-1.53, 0.09, 0.025, 0.39],
    [-1.21, 0.09, 0.04, 0.88],
    [-0.85, 0.09, 0.04, 0.96],
    [1.42, 0.09, 0.04, 0.94],
    [1.62, 0.1, 0.04, 0.56],
    [2.24, 0.2, 0.06, 0.49],
  ]);
  shell(body, red, [
    [-2.89, 0.151, 0.025, 0.072],
    [-2.83, 0.18, 0.064, 0.102],
    [-2.52, 0.274, 0.092, 0.13],
    [-2.04, 0.392, 0.139, 0.156],
    [-1.56, 0.445, 0.185, 0.19],
    [-0.82, 0.467, 0.222, 0.325],
    [-0.32, 0.43, 0.255, 0.355],
    [0.51, 0.43, 0.27, 0.36],
    [1.32, 0.385, 0.23, 0.24],
    [2.02, 0.35, 0.15, 0.175],
  ]);
  shell(body, black, [
    [-2.77, 0.114, 0.025, 0.086],
    [-2.1, 0.244, 0.035, 0.145],
    [-1.42, 0.235, 0.055, 0.21],
    [-0.96, 0.165, 0.07, 0.32],
    [-0.6, 0.16, 0.05, 0.32],
  ]);
  // Airbox and shark fin
  shell(body, red, [
    [0.19, 0.72, 0.196, 0.256],
    [0.32, 0.77, 0.295, 0.25],
    [0.49, 0.76, 0.31, 0.239],
    [0.9, 0.676, 0.243, 0.195],
    [1.55, 0.58, 0.145, 0.129],
    [2.03, 0.48, 0.094, 0.095],
  ]);
  shell(body, red, [
    [0.42, 0.91, 0.139, 0.017],
    [0.87, 0.84, 0.154, 0.018],
    [1.85, 0.672, 0.157, 0.014],
    [1.91, 0.64, 0.13, 0.01],
  ]);
  oval(dark, [0.237, 0.964, 0], [0.05, 0.101, 0.128]);
  rod(black, [0.39, 1.031, 0], [0.39, 1.127, 0], 0.026);
  box(black, [0.39, 1.132, 0], [0.092, 0.044, 0.27]);
  oval(dark, [-0.15, 0.684, 0], [0.415, 0.064, 0.254]);
  oval(stripe, [0.006, 0.787, 0], [0.158, 0.174, 0.155]);
  oval(black, [-0.049, 0.829, 0], [0.135, 0.075, 0.16]);
  tube(
    black,
    [
      [0.24, 0.71, -0.302],
      [-0.03, 0.91, -0.285],
      [-0.45, 0.925, -0.224],
      [-0.579, 0.921, 0],
      [-0.45, 0.925, 0.224],
      [-0.03, 0.91, 0.285],
      [0.24, 0.71, 0.302],
    ],
    0.031,
  );
  rod(black, [-0.626, 0.673, 0], [-0.579, 0.921, 0], 0.031);
  const wheels: Group[] = [];
  for (const s of [-1, 1]) {
    // Undercut sidepods, cooling, mirrors
    shell(
      body,
      red,
      [
        [-0.795, 0.532, 0.059, 0.14, 0.535],
        [-0.73, 0.483, 0.15, 0.223, 0.528],
        [-0.5, 0.405, 0.24, 0.263, 0.544],
        [0.07, 0.378, 0.226, 0.31, 0.524],
        [0.6, 0.348, 0.19, 0.287, 0.505],
        [1.04, 0.313, 0.151, 0.232, 0.445],
        [1.48, 0.3, 0.122, 0.176, 0.34],
        [1.86, 0.32, 0.075, 0.09, 0.24],
      ],
      s,
      0.74,
    );
    oval(dark, [-0.765, 0.49, s * 0.547], [0.067, 0.091, 0.185]);
    mesh(body, new PlaneGeometry(0.84, 0.18), brand, [
      0.013,
      0.408,
      s * 0.847,
    ]).rotation.y = s === 1 ? 0.02 : Math.PI - 0.02;
    mesh(body, new PlaneGeometry(0.54, 0.148), number, [
      1.26,
      0.794,
      s * 0.064,
    ]).rotation.y = s === 1 ? 0 : Math.PI;
    rod(black, [-0.67, 0.61, 0.312 * s], [-0.57, 0.763, 0.563 * s], 0.014);
    oval(red, [-0.555, 0.769, 0.584 * s], [0.059, 0.05, 0.113]);
    for (let n = 0; n < 8; n++)
      box(
        black,
        [0.24 + n * 0.065, 0.592 - n * 0.012, s * 0.53],
        [0.028, 0.012, 0.185],
      ).rotation.z = -0.14;
    box(black, [0.02, 0.146, s * 0.935], [2.68, 0.066, 0.022]);
    box(red, [0.03, 0.185, s * 0.935], [2.66, 0.012, 0.024]);
    // Wing fences and rear pylons
    shell(
      body,
      red,
      [
        [-2.98, 0.098, 0.038, 0.012, 0.977],
        [-2.74, 0.159, 0.11, 0.014, 0.977],
        [-2.51, 0.193, 0.14, 0.014, 0.977],
        [-2.42, 0.187, 0.135, 0.012, 0.977],
      ],
      s,
    );
    shell(
      body,
      black,
      [
        [2.033, 0.854, 0.113, 0.014, 0.52],
        [2.117, 0.731, 0.276, 0.02, 0.52],
        [2.38, 0.73, 0.273, 0.02, 0.52],
        [2.439, 0.872, 0.128, 0.019, 0.52],
      ],
      s,
    );
    box(red, [2.266, 0.899, s * 0.543], [0.345, 0.18, 0.014]);
    rod(black, [1.922, 0.373, s * 0.092], [2.213, 0.806, s * 0.092], 0.033);
    for (const x of [-1.84, 1.7]) {
      const rear = x > 0;
      const width = rear ? 0.4 : 0.324;
      const z = (1 - width / 2) * s;
      const wheel = new Group();
      body.add(wheel);
      wheels.push(wheel);
      wheel.position.set(x, 0.36, z);
      // Suspension and brake duct
      for (const y of [0.205, 0.455]) {
        for (const d of [-1, 1])
          rod(black, [x + d * 0.413, y, 0.136 * s], [x, y, 0.763 * s], 0.021);
      }
      rod(alloy, [x + 0.25, 0.495, 0.154 * s], [x, 0.23, 0.74 * s], 0.017);
      box(black, [x, 0.33, 0.635 * s], [0.19, 0.226, 0.138]);
      const disc = (mat: Material, r: number, w: number, offset = 0) => {
        mesh(wheel, new CylinderGeometry(r, r, w, 64), mat, [
          0,
          0,
          s * offset,
        ]).rotation.x = Math.PI / 2;
      };
      const ring = (mat: Material, r: number, w: number, depth: number) => {
        mesh(wheel, new TorusGeometry(r, w, 12, 64), mat, [0, 0, s * depth]);
      };
      disc(rubber, 0.36, width - 0.076);
      for (const d of [-1, 1]) {
        ring(rubber, 0.322, 0.038, d * (width / 2 - 0.038));
        disc(rubber, 0.322, 0.018, d * (width / 2 - 0.011));
      }
      const face = width / 2;
      ring(stripe, 0.313, 0.005, face - 0.002);
      ring(stripe, 0.24, 0.003, face);
      disc(black, 0.232, 0.016, face);
      ring(alloy, 0.222, 0.006, face + 0.008);
      disc(dark, 0.14, 0.018, face + 0.004);
      for (let j = 0; j < 12; j++) {
        const a = (j * Math.PI) / 6;
        mesh(wheel, new BoxGeometry(0.019, 0.148, 0.016), black, [
          Math.sin(a) * 0.123,
          Math.cos(a) * 0.123,
          s * (face + 0.016),
        ]).rotation.z = -a;
      }
      disc(alloy, 0.072, 0.045, face);
      disc(gold, 0.046, 0.058, face);
      disc(dark, 0.029, 0.062, face);
      for (const d of [-1, 1]) {
        const text = mesh(wheel, new PlaneGeometry(0.19, 0.042), tyre, [
          0,
          0.272 * d,
          s * (face + 0.004),
        ]);
        text.rotation.y = s === 1 ? 0 : Math.PI;
        text.rotation.z = d === 1 ? 0 : Math.PI;
      }
    }
  }
  for (let i = 0; i < 4; i++) {
    box(
      black,
      [-2.891 + i * 0.13, 0.084 + i * 0.047, 0],
      [0.208, 0.021, 1.93],
    ).rotation.z = 0.214 + i * 0.05;
  }
  for (let i = -3; i <= 3; i++)
    box(black, [2, 0.128, i * 0.145], [0.56, 0.17, 0.015]).rotation.z = 0.157;
  box(black, [2.204, 0.822, 0], [0.375, 0.05, 1.051]).rotation.z = 0.253;
  box(red, [2.332, 0.953, 0], [0.211, 0.044, 1.069]).rotation.z = 0.4;
  box(black, [2.124, 0.486, 0], [0.23, 0.031, 1.041]).rotation.z = 0.29;
  box(
    new MeshBasicMaterial({ color: 0xff2015 }),
    [2.261, 0.31, 0],
    [0.04, 0.114, 0.081],
  );
  return { body, wheels, red, stripe };
}
