import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { manifoldMeshToPositions } from "./stl.js";

const COLORS = [0x0f766e, 0xb45309, 0x44403c, 0x1d4ed8, 0x9a3412];

function geomFrom(mesh) {
  const geo = new THREE.BufferGeometry();
  if (!mesh) return geo;
  geo.setAttribute("position", new THREE.BufferAttribute(manifoldMeshToPositions(mesh), 3));
  geo.computeVertexNormals();
  return geo;
}

export class LidPreview {
  constructor({ canvas }) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0xd7d2c8, 1);
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 2000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.72));
    const key = new THREE.DirectionalLight(0xffffff, 1.05);
    key.position.set(-40, -80, 120);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xfff7ed, 0.4);
    fill.position.set(70, 40, 30);
    this.scene.add(fill);
    this.grid = new THREE.GridHelper(240, 24, 0xb0a89c, 0xc9c2b6);
    this.grid.rotation.x = Math.PI / 2;
    this.grid.position.z = -0.15;
    this.scene.add(this.grid);
    this.group = new THREE.Group();
    this.scene.add(this.group);
    this.fitted = false;
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement || canvas);
    this.resize();
  }

  update(meshes) {
    for (const child of this.group.children) child.geometry?.dispose();
    this.group.clear();
    meshes.filter(Boolean).forEach((mesh, index) => {
      const material = new THREE.MeshStandardMaterial({
        color: COLORS[index % COLORS.length],
        roughness: 0.48,
        metalness: 0.04,
      });
      this.group.add(new THREE.Mesh(geomFrom(mesh), material));
    });
    this.grid.visible = !document.body.classList.contains("capture");
    if (!this.fitted) this.fit();
  }

  fit() {
    const box = new THREE.Box3().setFromObject(this.group);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const span = Math.max(size.x, size.y, size.z, 20);
    const dist = span * (document.body.classList.contains("capture") ? 0.72 : 1.35);
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(center.x + dist * 0.55, center.y - dist * 0.95, center.z + dist * 0.62);
    this.controls.target.copy(center);
    this.controls.update();
    this.fitted = true;
  }

  setNamedView(name) {
    const box = new THREE.Box3().setFromObject(this.group);
    if (box.isEmpty()) return;
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const capture = document.body.classList.contains("capture");
    const span = Math.max(size.x, size.y, size.z, 20) * (capture ? 1.18 : 1.4);
    const views = {
      iso: capture
        ? [center.x + span * 0.48, center.y - span * 0.42, center.z + span * 0.72]
        : [center.x + span * 0.55, center.y - span * 0.9, center.z + span * 0.6],
      top: [center.x, center.y, center.z + span * 1.3],
      side: [center.x + span, center.y, center.z + span * 0.15],
    };
    const pos = views[name] || views.iso;
    this.camera.up.set(0, 0, 1);
    this.camera.position.set(pos[0], pos[1], pos[2]);
    this.controls.target.copy(center);
    this.controls.update();
    this.fitted = true;
  }

  resize() {
    const parent = this.canvas.parentElement || this.canvas;
    const w = Math.max(1, parent.clientWidth);
    const h = Math.max(1, parent.clientHeight);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  _loop() {
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
    requestAnimationFrame(this._loop);
  }
}
