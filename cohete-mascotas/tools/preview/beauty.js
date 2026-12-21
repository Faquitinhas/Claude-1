// Render "lindo" del mapa y de los modelos (three.js) para material gráfico:
// fondos de la maqueta de interfaz, miniaturas e íconos 3D.
// Bordes redondeados, materiales PBR, sombras suaves, oclusión ambiental y brillo.
//
// beauty.html?mode=scene&view=lobby       escena del mapa (ver VIEWS)
// beauty.html?mode=icon&name=pet_zorro     un modelo solo, con fondo transparente
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { GTAOPass } from "three/addons/postprocessing/GTAOPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";

// Cámaras de las escenas. "extras" agrega modelos de icons.json en el mapa.
export const VIEWS = {
  lobby: { pos: [38, 26, 120], target: [-10, 2, 40] },
  plaza: { pos: [0, 13, 194], target: [0, 5, 60], extras: [{ name: "pet_dragon", at: [-30, 142], scale: 4, rotY: -2.07 }, { name: "pet_unicornio", at: [30, 142], scale: 4.4, rotY: 2.07 }] },
  aerial: { pos: [0, 190, 310], target: [0, 0, 70], extras: [{ name: "pet_dragon", at: [-30, 142], scale: 4, rotY: -2.07 }, { name: "pet_unicornio", at: [30, 142], scale: 4.4, rotY: 2.07 }] },
  shop: { pos: [6, 11, 70], target: [-30, 12, 34] },
  launch: { pos: [0, 16, 40], target: [0, 4, -120] },
  pads: { pos: [9, 9, 26], target: [-4, 5, -40], extras: [{ name: "rocket", at: [6, 5.5], rotY: Math.PI - 0.6 }] },
  canyon: { pos: [0, 40, 40], target: [0, 0, -260] },
  plot: { pos: [-28, 18, 62], target: [-72, 2, 42] },
  egg: { pos: [4, 7.5, -218], target: [0, 3.2, -236], extras: [{ name: "egg_bosque", at: [0, -236], scale: 1.75, egg: true }] },
  reveal: { pos: [3, 6, -219], target: [0, 2.6, -236], extras: [{ name: "pet_zorro", at: [0, -236], scale: 1.6, rotY: Math.PI + 0.35 }] },
  moon: { pos: [10, 22, -520], target: [0, 6, -650] },
  // la mira de lanzamiento (Scope.luau) desde la plataforma 4: cerca y lejos
  scope_near: { pos: [-6, 14, 19.6], target: [0, 1.5, -120], fov: 48, ring: { at: [0, -120], color: "#7ee07e" } },
  scope_far: { pos: [-6, 14, 19.6], target: [0, 1.5, -600], fov: 31, ring: { at: [0, -600], color: "#c9b6ff" } },
};

const geoCache = new Map();
function blockGeo(sx, sy, sz) {
  const key = `${sx.toFixed(2)},${sy.toFixed(2)},${sz.toFixed(2)}`;
  let g = geoCache.get(key);
  if (!g) {
    const r = Math.min(Math.min(sx, sy, sz) * 0.2, 0.45);
    g = r > 0.02 ? new RoundedBoxGeometry(sx, sy, sz, 3, r) : new THREE.BoxGeometry(sx, sy, sz);
    geoCache.set(key, g);
  }
  return g;
}
const sphere = new THREE.SphereGeometry(0.5, 40, 28);
const cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 40).rotateZ(-Math.PI / 2);
const wedge = (() => {
  const g = new THREE.BufferGeometry();
  const v = [[-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5], [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5]];
  const idx = [0, 2, 1, 3, 4, 5, 0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 0, 3, 5, 0, 5, 2];
  g.setAttribute("position", new THREE.Float32BufferAttribute(idx.flatMap((i) => v[i]), 3));
  g.computeVertexNormals();
  return g;
})();

const matCache = new Map();
function material(p, glossy) {
  const key = `${p.k.join(",")}|${p.m}|${p.t}|${glossy}`;
  let m = matCache.get(key);
  if (m) return m;
  const color = new THREE.Color(`rgb(${p.k[0]},${p.k[1]},${p.k[2]})`);
  const opts = { color, roughness: glossy ? 0.32 : 0.55, metalness: 0, transparent: p.t > 0, opacity: 1 - p.t };
  switch (p.m) {
    case "Neon": Object.assign(opts, { emissive: color, emissiveIntensity: 2.2 }); break;
    case "Metal": case "DiamondPlate": case "CorrodedMetal": Object.assign(opts, { metalness: 0.65, roughness: 0.32 }); break;
    case "Glass": Object.assign(opts, { roughness: 0.05, transparent: true, opacity: Math.min(opts.opacity, 0.45) }); break;
    // en Roblox el campo de fuerza es un brillo apenas visible, no un vidrio
    case "ForceField": Object.assign(opts, { roughness: 0.05, transparent: true, opacity: 0.05, depthWrite: false, emissive: color, emissiveIntensity: 0.2 }); break;
    case "Grass": case "Sand": case "Snow": case "Ground": case "Slate": case "Rock": case "Wood": case "WoodPlanks": case "Brick": case "Fabric":
      Object.assign(opts, { roughness: 0.85 }); break;
    case "Ice": Object.assign(opts, { roughness: 0.15, metalness: 0.05 }); break;
  }
  m = glossy ? new THREE.MeshPhysicalMaterial({ ...opts, clearcoat: p.m === "Neon" ? 0 : 0.6, clearcoatRoughness: 0.25 }) : new THREE.MeshStandardMaterial(opts);
  matCache.set(key, m);
  return m;
}

function buildParts(parts, { glossy = false, shadows = true } = {}) {
  const group = new THREE.Group();
  for (const p of parts) {
    const [x, y, z, r00, r01, r02, r10, r11, r12, r20, r21, r22] = p.c;
    let [sx, sy, sz] = p.z;
    let geo;
    const scale = new THREE.Vector3(1, 1, 1);
    if (p.s === "Block") geo = blockGeo(sx, sy, sz);
    else if (p.s === "Ball") { const d = Math.min(sx, sy, sz); geo = sphere; scale.set(d, d, d); }
    else if (p.s === "Ellipsoid") { geo = sphere; scale.set(sx, sy, sz); }
    else if (p.s === "Cylinder") { const d = Math.min(sy, sz); geo = cylinder; scale.set(sx, d, d); }
    else { geo = wedge; scale.set(sx, sy, sz); }
    const mesh = new THREE.Mesh(geo, material(p, glossy));
    const m4 = new THREE.Matrix4().set(r00, r01, r02, x, r10, r11, r12, y, r20, r21, r22, z, 0, 0, 0, 1);
    m4.multiply(new THREE.Matrix4().makeScale(scale.x, scale.y, scale.z));
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(m4);
    mesh.matrixWorldNeedsUpdate = true;
    mesh.castShadow = shadows && p.m !== "Neon" && !(p.t > 0.3);
    mesh.receiveShadow = shadows;
    group.add(mesh);
  }
  return group;
}

function skyTexture() {
  const c = document.createElement("canvas");
  c.width = 4; c.height = 512;
  const g = c.getContext("2d");
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, "#3d8fef");
  grad.addColorStop(0.55, "#8fcaff");
  grad.addColorStop(1, "#e6f5ff");
  g.fillStyle = grad; g.fillRect(0, 0, 4, 512);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function makeRenderer(w, h, alpha) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(w, h);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  if (alpha) renderer.setClearColor(0x000000, 0);
  document.body.appendChild(renderer.domElement);
  return renderer;
}

function groundY(scene, x, z, from = 200) {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, from, z), new THREE.Vector3(0, -1, 0));
  scene.updateMatrixWorld(true);
  // ignorar piezas transparentes (campos de fuerza, agua): apoyar sobre lo sólido
  const hit = ray.intersectObjects(scene.children, true).find((h) => !(h.object.material && h.object.material.transparent));
  return hit ? hit.point.y : 0;
}

export function renderScene(mapParts, icons, viewName, w, h) {
  const view = VIEWS[viewName];
  const renderer = makeRenderer(w, h, false);
  const scene = new THREE.Scene();
  scene.background = skyTexture();
  scene.fog = new THREE.Fog(0xcfe8ff, 260, 1300);
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.55;
  scene.add(new THREE.HemisphereLight(0xdff1ff, 0x6a9a4a, 0.9));
  const map = buildParts(mapParts);
  scene.add(map);

  for (const extra of view.extras || []) {
    const parts = icons[extra.name];
    if (!parts) continue;
    const g = buildParts(parts, { glossy: true });
    const [x, z] = extra.at;
    const y = groundY(map, x, z);
    g.scale.setScalar(extra.scale || 1);
    g.rotation.y = extra.rotY || 0;
    g.position.set(x, y + (extra.egg ? 1.6 * (extra.scale || 1) : 0), z);
    scene.add(g);
  }

  if (view.ring) {
    // aro de neón donde caería el cohete (como el AimRing del juego)
    const [x, z] = view.ring.at;
    const y = groundY(map, x, z, 20) + 0.25; // desde abajo de las nubes
    const neon = new THREE.MeshBasicMaterial({ color: new THREE.Color(view.ring.color).multiplyScalar(1.6) });
    const ring = new THREE.Group();
    const count = 32, radius = 22;
    for (let k = 0; k < count; k++) {
      const a = (k / count) * Math.PI * 2;
      const seg = new THREE.Mesh(new THREE.BoxGeometry(((2 * Math.PI * radius) / count) * 0.62, 0.3, 1.3), neon);
      seg.position.set(Math.sin(a) * radius, 0, Math.cos(a) * radius);
      seg.rotation.y = a;
      ring.add(seg);
    }
    for (const a of [Math.PI / 4, -Math.PI / 4]) {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(9, 0.3, 1.6), neon);
      bar.rotation.y = a;
      ring.add(bar);
    }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 60, 16), new THREE.MeshBasicMaterial({ color: neon.color, transparent: true, opacity: 0.45 }));
    beam.position.y = 30;
    ring.add(beam);
    ring.position.set(x, y, z);
    scene.add(ring);
  }

  const target = new THREE.Vector3(...view.target);
  const camera = new THREE.PerspectiveCamera(view.fov || 50, w / h, 0.3, 3000);
  camera.position.set(...view.pos);
  camera.lookAt(target);

  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  const span = Math.max(40, camera.position.distanceTo(target) * 1.3);
  sun.position.copy(target).add(new THREE.Vector3(span * 0.6, span * 1.1, span * 0.45));
  sun.target.position.copy(target);
  sun.castShadow = true;
  sun.shadow.mapSize.set(4096, 4096);
  Object.assign(sun.shadow.camera, { left: -span, right: span, top: span, bottom: -span, near: 1, far: span * 4 });
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.04;
  sun.shadow.radius = 4;
  scene.add(sun, sun.target);

  const composer = new EffectComposer(renderer);
  composer.addPass(new RenderPass(scene, camera));
  const ao = new GTAOPass(scene, camera, w, h);
  ao.updateGtaoMaterial({ radius: 2.2, distanceExponent: 1.5, thickness: 2, scale: 1.1 });
  composer.addPass(ao);
  composer.addPass(new UnrealBloomPass(new THREE.Vector2(w, h), 0.32, 0.5, 0.92));
  composer.addPass(new OutputPass());
  composer.render();
  window.READY = true;
}

export function renderIcon(icons, name, size) {
  const renderer = makeRenderer(size, size, true);
  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environmentIntensity = 0.9;
  const model = PROPS[name] ? PROPS[name]() : buildParts(icons[name] || [], { glossy: true, shadows: false });
  scene.add(model);
  const key = new THREE.DirectionalLight(0xffffff, 2.2);
  key.position.set(4, 8, 6);
  const rim = new THREE.DirectionalLight(0xcfe6ff, 1.6);
  rim.position.set(-6, 4, -6);
  scene.add(key, rim, new THREE.HemisphereLight(0xffffff, 0x8899aa, 0.8));

  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  const sphereB = box.getBoundingSphere(new THREE.Sphere());
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 1000);
  // Los modelos de Roblox miran hacia -Z: a los animales se los mira de frente.
  const dir = new THREE.Vector3(0.75, 0.42, name.startsWith("pet_") || name.startsWith("ui_") ? -1 : 1).normalize();
  if (name === "rocket") dir.set(0.6, 0.15, 1).normalize();
  if (PROPS[name]) dir.set(0.35, 0.3, 1).normalize();
  const dist = sphereB.radius / Math.sin(THREE.MathUtils.degToRad(15)) * 1.02;
  camera.position.copy(sphereB.center).addScaledVector(dir, dist);
  camera.lookAt(sphereB.center);
  renderer.render(scene, camera);
  window.READY = true;
}

const glossy = (color, extra = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.3, clearcoat: 0.7, clearcoatRoughness: 0.2, ...extra });
const rounded = (w, h, d, r) => new RoundedBoxGeometry(w, h, d, 4, r);

// Íconos que no son modelos del juego: botones del costado y filas de mejoras.
const PROPS = {
  coin: coinModel,
  arrow() {
    const s = new THREE.Shape();
    [[0, 1], [0.9, 0.05], [0.38, 0.05], [0.38, -0.95], [-0.38, -0.95], [-0.38, 0.05], [-0.9, 0.05]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    const geo = new THREE.ExtrudeGeometry(s, { depth: 0.38, bevelEnabled: true, bevelSize: 0.09, bevelThickness: 0.09, bevelSegments: 5 });
    geo.center();
    const m = new THREE.Mesh(geo, glossy(0x52d84e));
    m.rotation.z = -0.12;
    return new THREE.Group().add(m);
  },
  book() {
    const g = new THREE.Group();
    const cover = glossy(0x8c5cff);
    const pages = new THREE.MeshStandardMaterial({ color: 0xfff6e0, roughness: 0.7 });
    const back = new THREE.Mesh(rounded(1.5, 1.9, 0.12, 0.05), cover); back.position.z = -0.25;
    const front = new THREE.Mesh(rounded(1.5, 1.9, 0.12, 0.05), cover); front.position.z = 0.25;
    const spine = new THREE.Mesh(rounded(0.16, 1.9, 0.62, 0.06), cover); spine.position.x = -0.72;
    const paper = new THREE.Mesh(rounded(1.38, 1.78, 0.4, 0.04), pages); paper.position.x = 0.04;
    const star = new THREE.Mesh(starGeo(0.42, 0.18, 0.08), glossy(0xffd23d, { metalness: 0.6 }));
    star.position.set(0.05, 0.1, 0.33);
    const band = new THREE.Mesh(rounded(0.2, 1.92, 0.66, 0.04), glossy(0xffd23d, { metalness: 0.6 })); band.position.x = -0.45;
    g.add(back, front, spine, paper, star, band);
    g.rotation.set(0.1, -0.45, 0.08);
    return g;
  },
  house() {
    const g = new THREE.Group();
    const walls = new THREE.Mesh(rounded(1.6, 1.15, 1.3, 0.08), glossy(0xfff1d8));
    walls.position.y = -0.35;
    const roofShape = new THREE.Shape();
    [[-1.08, 0], [0, 0.95], [1.08, 0]].forEach(([x, y], i) => (i ? roofShape.lineTo(x, y) : roofShape.moveTo(x, y)));
    const roofGeo = new THREE.ExtrudeGeometry(roofShape, { depth: 1.5, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 4 });
    roofGeo.translate(0, 0, -0.75);
    const roof = new THREE.Mesh(roofGeo, glossy(0xff5a5a)); roof.position.y = 0.2;
    const door = new THREE.Mesh(rounded(0.42, 0.68, 0.1, 0.06), glossy(0x9a5a2c)); door.position.set(0, -0.58, 0.66);
    const win = new THREE.Mesh(rounded(0.34, 0.34, 0.1, 0.05), glossy(0x6fd0ff)); win.position.set(0.5, -0.25, 0.66);
    const chim = new THREE.Mesh(rounded(0.24, 0.5, 0.24, 0.05), glossy(0xd94848)); chim.position.set(0.5, 0.85, -0.2);
    g.add(walls, roof, door, win, chim);
    g.rotation.y = -0.35;
    return g;
  },
  rope() {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0xd9a35a, roughness: 0.75 });
    for (let i = 0; i < 4; i++) {
      const t = new THREE.Mesh(new THREE.TorusGeometry(0.62 - i * 0.02, 0.13, 20, 64), mat);
      t.rotation.x = Math.PI / 2;
      t.position.y = -0.3 + i * 0.22;
      g.add(t);
    }
    const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.7, 24), glossy(0xff5a5a));
    handle.rotation.z = Math.PI / 2;
    handle.position.set(0.95, 0.55, 0.3);
    const tail = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.5, 0.36, 0.3), new THREE.Vector3(0.75, 0.6, 0.35), new THREE.Vector3(0.62, 0.55, 0.3)]), 20, 0.11, 12), mat);
    g.add(handle, tail);
    g.rotation.x = 0.45;
    return g;
  },
  clover() {
    const g = new THREE.Group();
    const leaf = glossy(0x3fcf5a);
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2 + Math.PI / 4;
      const h = new THREE.Shape();
      h.moveTo(0, 0);
      h.bezierCurveTo(-0.55, 0.35, -0.45, 0.95, 0, 0.72);
      h.bezierCurveTo(0.45, 0.95, 0.55, 0.35, 0, 0);
      const geo = new THREE.ExtrudeGeometry(h, { depth: 0.12, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.06, bevelSegments: 4 });
      const m = new THREE.Mesh(geo, leaf);
      m.rotation.z = a - Math.PI / 2;
      g.add(m);
    }
    const stem = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0, 0.05), new THREE.Vector3(0.1, -0.5, 0.05), new THREE.Vector3(0.35, -0.95, 0.05)), 16, 0.07, 10), glossy(0x2a9a3e));
    g.add(stem);
    g.rotation.set(-0.15, 0.25, 0);
    return g;
  },
  lock() {
    const g = new THREE.Group();
    const body = new THREE.Mesh(rounded(1.3, 1.05, 0.55, 0.16), glossy(0xffc83a, { metalness: 0.7 }));
    body.position.y = -0.35;
    const shackle = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.12, 20, 48, Math.PI), glossy(0xc7ced8, { metalness: 0.9, roughness: 0.25 }));
    shackle.position.y = 0.18;
    const legL = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.3, 20), shackle.material); legL.position.set(-0.42, 0.05, 0);
    const legR = legL.clone(); legR.position.x = 0.42;
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 24), new THREE.MeshStandardMaterial({ color: 0x5a3a10 }));
    hole.rotation.x = Math.PI / 2; hole.position.set(0, -0.3, 0.29);
    g.add(body, shackle, legL, legR, hole);
    g.rotation.y = -0.3;
    return g;
  },
};

function starGeo(outer, inner, depth) {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    i ? s.lineTo(Math.cos(a) * r, Math.sin(a) * r) : s.moveTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 });
  g.translate(0, 0, -depth / 2);
  return g;
}

// Moneda dorada con canto y relieve (no existe como modelo en el juego).
function coinModel() {
  const g = new THREE.Group();
  const gold = new THREE.MeshPhysicalMaterial({ color: 0xffc83a, metalness: 0.85, roughness: 0.28, clearcoat: 0.5 });
  const dark = new THREE.MeshPhysicalMaterial({ color: 0xe09a12, metalness: 0.85, roughness: 0.35 });
  const prof = [[0, -0.18], [0.92, -0.18], [1, -0.1], [1, 0.1], [0.92, 0.18], [0, 0.18]].map(([x, y]) => new THREE.Vector2(x, y));
  const body = new THREE.Mesh(new THREE.LatheGeometry(prof, 64), gold);
  const inner = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.72, 0.38, 64), dark);
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? 0.22 : 0.5;
    const a = Math.PI / 2 + (i * Math.PI) / 5;
    const px = Math.cos(a) * r, py = Math.sin(a) * r;
    i ? star.lineTo(px, py) : star.moveTo(px, py);
  }
  const starMesh = new THREE.Mesh(new THREE.ExtrudeGeometry(star, { depth: 0.08, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 3 }), gold);
  starMesh.rotation.x = -Math.PI / 2;
  starMesh.position.y = 0.2;
  starMesh.rotation.z = 0;
  const holder = new THREE.Group();
  holder.add(body, inner, starMesh);
  holder.rotation.x = Math.PI / 2 - 0.35;
  holder.rotation.z = -0.4;
  g.add(holder);
  return g;
}
