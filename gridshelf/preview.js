import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { P, isBaseType, printedLen } from "./geometry.js";

function geomOf(me) {
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(me.pos, 3));
  g.setIndex(new THREE.BufferAttribute(me.idx, 1));
  g.computeVertexNormals();
  g.computeBoundingBox();
  return g;
}

export class GridShelfPreview {
  constructor({ canvas, host }) {
    this.canvas = canvas;
    this.host = host || canvas.parentElement;
    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    } catch (err) {
      throw new Error(`WebGL unavailable: ${err.message || err}`);
    }
    if (!renderer.getContext()) throw new Error("WebGL context was not created");
    this.renderer = renderer;
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(40, 1, 1, 5000);
    this.camera.up.set(0, 0, 1);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;

    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8890a0, 1.0));
    const dl = new THREE.DirectionalLight(0xffffff, 1.6);
    dl.position.set(-200, -300, 400);
    this.scene.add(dl);
    const dl2 = new THREE.DirectionalLight(0xffffff, 0.6);
    dl2.position.set(300, 200, 150);
    this.scene.add(dl2);

    this.mat = (c, o = {}) =>
      new THREE.MeshStandardMaterial({ color: c, flatShading: true, roughness: 0.6, metalness: 0.05, ...o });
    this.M_SHELF = this.mat(0x4682b4);
    this.M_LEG = this.mat(0xe8851d);
    this.M_GHOST = this.mat(0x5aa56f, { transparent: true, opacity: 0.35, depthWrite: false });
    this.M_BED = new THREE.MeshBasicMaterial({ color: 0xdfe3ea });

    this.world = new THREE.Group();
    this.scene.add(this.world);
    this.geoCache = new WeakMap();
    this.lastKey = "";

    this._resize = () => this.resize();
    this.ro = new ResizeObserver(this._resize);
    this.ro.observe(this.host);
    this.resize();
    this.loop();
  }

  loop() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(() => this.loop());
  }

  resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  geo(me) {
    if (!this.geoCache.has(me)) this.geoCache.set(me, geomOf(me));
    return this.geoCache.get(me);
  }

  clearWorld() {
    while (this.world.children.length) this.world.remove(this.world.children[0]);
  }

  addMesh(me, material, x = 0, y = 0, z = 0, rz = 0) {
    const m = new THREE.Mesh(this.geo(me), material);
    m.position.set(x, y, z);
    m.rotation.z = THREE.MathUtils.degToRad(rz);
    this.world.add(m);
    return m;
  }

  frame(box, keepDir = true) {
    const c = box.getCenter(new THREE.Vector3());
    const r = box.getSize(new THREE.Vector3()).length() / 2;
    const dir =
      keepDir && this.camera.position.distanceTo(this.controls.target) > 1
        ? this.camera.position.clone().sub(this.controls.target).normalize()
        : new THREE.Vector3(-0.55, -0.8, 0.55).normalize();
    this.controls.target.copy(c);
    this.camera.position.copy(c).addScaledVector(dir, (r / Math.sin(THREE.MathUtils.degToRad(this.camera.fov / 2))) * 0.95);
    this.camera.near = r / 50;
    this.camera.far = r * 40;
    this.camera.updateProjectionMatrix();
  }

  resetView() {
    this.lastKey = "";
  }

  update({ params, shelfMesh, legUpright, legLying, legPositions }) {
    this.clearWorld();
    const W = params.nx * P.PITCH;
    const D = params.ny * P.PITCH;
    const base = isBaseType(params.type);
    const legLen = printedLen(params.h, params.type);
    const box = new THREE.Box3();
    const BED = P.BED;
    const PLATE_N = Math.floor((BED - 19) / P.LEG_PLATE_PITCH) + 1;

    if (params.view === "asm") {
      const zShelf = base ? params.h : 0;
      this.addMesh(shelfMesh, this.M_SHELF, 0, 0, zShelf);
      const zLeg = base ? 0 : P.T - P.PEG_LEN;
      for (const p of legPositions) this.addMesh(legUpright, this.M_LEG, p.x, p.y, zLeg, p.ang);
      if (!base) {
        this.addMesh(shelfMesh, this.M_GHOST, 0, 0, P.T + params.h);
        box.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(W, D, 2 * P.T + params.h));
      } else {
        box.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(W, D, params.h + P.T));
      }
    } else {
      const bed = new THREE.Mesh(new THREE.BoxGeometry(BED, BED, 1), this.M_BED);
      bed.position.set(BED / 2, BED / 2, -0.5);
      this.world.add(bed);
      const grid = new THREE.GridHelper(BED, BED / 32, 0x9aa3b5, 0xc3c9d6);
      grid.rotation.x = Math.PI / 2;
      grid.position.set(BED / 2, BED / 2, 0.05);
      this.world.add(grid);
      box.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(BED, BED, 30));
      if (params.view === "shelf") {
        this.addMesh(shelfMesh, this.M_SHELF, (BED - W) / 2, (BED - D) / 2, 0);
      } else {
        const n = Math.min(params.qty, PLATE_N);
        const wy = (n - 1) * P.LEG_PLATE_PITCH + 19;
        for (let j = 0; j < n; j++) {
          this.addMesh(legLying, this.M_LEG, (BED - legLen) / 2, (BED - wy) / 2 + j * P.LEG_PLATE_PITCH, 0);
        }
      }
    }
    this.frame(box, this.lastKey !== "");
    this.lastKey = "x";
  }
}
