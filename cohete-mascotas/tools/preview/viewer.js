// Visor 3D de las piezas exportadas por export.luau (three.js).
import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export function render(parts, opts = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.shadowMap.enabled = true;
  document.body.appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x8fd3ff);
  scene.fog = new THREE.Fog(0x8fd3ff, 600, 1600);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x88aa66, 1.6));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(200, 400, 150);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(opts.fov || 60, window.innerWidth / window.innerHeight, 0.5, 4000);
  const geos = {
    Block: new THREE.BoxGeometry(1, 1, 1),
    Ball: new THREE.SphereGeometry(0.5, 20, 14),
    Ellipsoid: new THREE.SphereGeometry(0.5, 20, 14),
    Cylinder: new THREE.CylinderGeometry(0.5, 0.5, 1, 20).rotateZ(-Math.PI / 2),
  };
  // cuña de Roblox: perfil triangular en el plano YZ, cara vertical en +Z
  const w = new THREE.BufferGeometry();
  const v = [
    [-0.5, -0.5, -0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, 0.5],
    [0.5, -0.5, -0.5], [0.5, -0.5, 0.5], [0.5, 0.5, 0.5],
  ];
  const idx = [0, 2, 1, 3, 4, 5, 0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4, 0, 3, 5, 0, 5, 2];
  w.setAttribute("position", new THREE.Float32BufferAttribute(idx.flatMap((i) => v[i]), 3));
  w.computeVertexNormals();
  geos.Wedge = w;

  const mats = new Map();
  for (const p of parts) {
    const key = p.k.join(",") + (p.n ? "n" : "") + p.t;
    let mat = mats.get(key);
    if (!mat) {
      const color = new THREE.Color(`rgb(${p.k[0]},${p.k[1]},${p.k[2]})`);
      mat = p.n
        ? new THREE.MeshBasicMaterial({ color, transparent: p.t > 0, opacity: 1 - p.t })
        : new THREE.MeshLambertMaterial({ color, transparent: p.t > 0, opacity: 1 - p.t });
      mats.set(key, mat);
    }
    const geo = geos[p.s] || geos.Block;
    const mesh = new THREE.Mesh(geo, mat);
    const [x, y, z, r00, r01, r02, r10, r11, r12, r20, r21, r22] = p.c;
    let sx = p.z[0], sy = p.z[1], sz = p.z[2];
    if (p.s === "Ball") { const m = Math.min(sx, sy, sz); sx = sy = sz = m; }
    if (p.s === "Cylinder") { const d = Math.min(sy, sz); sy = sz = d; }
    const m4 = new THREE.Matrix4().set(r00, r01, r02, x, r10, r11, r12, y, r20, r21, r22, z, 0, 0, 0, 1);
    m4.multiply(new THREE.Matrix4().makeScale(sx, sy, sz));
    mesh.matrixAutoUpdate = false;
    mesh.matrix.copy(m4);
    scene.add(mesh);
  }
  const controls = new OrbitControls(camera, renderer.domElement);
  const views = opts.views || [];
  function setView(i) {
    const vw = views[i];
    if (!vw) return;
    camera.position.set(...vw.pos);
    controls.target.set(...vw.target);
    controls.update();
  }
  window.setView = (i) => { setView(i); renderer.render(scene, camera); };
  setView(0);
  function loop() { controls.update(); renderer.render(scene, camera); requestAnimationFrame(loop); }
  loop();
  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
  window.READY = true;
}
