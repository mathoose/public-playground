import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { manifoldMeshToPositions } from "./cad.js";

function geomFrom(mesh) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(manifoldMeshToPositions(mesh), 3));
  geo.computeVertexNormals();
  return geo;
}

export class TinPreview {
  constructor({ canvas }) {
    this.canvas = canvas;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setClearColor(0xd6d0c6, 1);

    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 2000);
    this.camera.up.set(0, 0, 1);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;

    this.scene.add(new THREE.AmbientLight(0xffffff, 0.66));
    const key = new THREE.DirectionalLight(0xffffff, 1.15);
    key.position.set(40, -90, 120);
    this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xfff7ed, 0.45);
    fill.position.set(-80, 40, 30);
    this.scene.add(fill);

    this.grid = new THREE.GridHelper(220, 22, 0xb0a89c, 0xc9c2b6);
    this.grid.rotation.x = Math.PI / 2;
    this.scene.add(this.grid);

    this.mat = new THREE.MeshStandardMaterial({ color: 0xf6f3ec, roughness: 0.52, metalness: 0.02 });
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.scene.add(this.mesh);

    this.fitted = false;
    this.d = null;
    this._loop = this._loop.bind(this);
    requestAnimationFrame(this._loop);
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(canvas.parentElement || canvas);
    this.resize();
  }

  update(result) {
    this.mesh.geometry.dispose();
    this.mesh.geometry = geomFrom(result.mesh);
    this.d = result.d;
    if (!this.fitted) this.setNamedView("iso");
  }

  setNamedView(name) {
    const d = this.d;
    if (!d) return;
    const midX = d.lidCx / 2;
    const target = [midX, 0, d.H * 0.42];
    const span = d.lidCx + d.Rlo;
    if (name === "top") this.look(target, [0.01, -0.01, 1], span * 1.15);
    else if (name === "side") this.look([0, 0, d.H * 0.45], [-1, -0.15, 0.12], d.Ro * 4.2);
    else if (name === "pull") this.look([0, 0, d.zPullBot + d.pullH * 0.4], [-1, -0.35, 0.05], d.Ro * 3.2);
    else this.look(target, [-0.85, -0.72, 0.55], span * 1.35);
    this.fitted = true;
  }

  look(target, dir, dist) {
    const t = new THREE.Vector3(...target);
    const v = new THREE.Vector3(...dir).normalize().multiplyScalar(dist);
    this.camera.up.set(0, 0, 1);
    this.camera.position.copy(t).add(v);
    this.controls.target.copy(t);
    this.controls.update();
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
