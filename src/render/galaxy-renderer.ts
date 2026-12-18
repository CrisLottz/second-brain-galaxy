import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  DoubleSide,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  PerspectiveCamera,
  Points,
  ACESFilmicToneMapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  type Material,
  type Object3D,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { armPoint, computeDust, type GalaxyLayout } from "../layout/galaxy-layout";
import { hashString } from "../layout/random";
import type { GalaxyModel } from "../model/types";
import { recency } from "./format";
import { Hud } from "./hud";
import { CORE_COLOR, DIM_STATUSES, HALO_COLOR, armColor } from "./palette";
import {
  DUST_FRAGMENT,
  DUST_VERTEX,
  HAZE_FRAGMENT,
  HAZE_VERTEX,
  SKY_FRAGMENT,
  SKY_VERTEX,
  STAR_FRAGMENT,
  STAR_VERTEX,
} from "./shaders";

export interface GalaxyCallbacks {
  /** A star was clicked: open its note (in a new tab when `newTab`). */
  onOpen(path: string, newTab: boolean): void;
}

export interface GalaxyOptions {
  /** Shown over the core: the root note's title, or the vault's name. */
  rootTitle: string;
  /** Reference time for "edited … ago" and the pulse of recent notes. Defaults to now. */
  now?: number;
}

const FLIGHT_SECONDS = 1.2;
const IDLE_BEFORE_ROTATE_MS = 12_000;

/**
 * Draws a galaxy model with Three.js inside a container element and handles the interaction.
 * It knows nothing about Obsidian: the view hands it a model and a layout and gets clicks back,
 * which is also what lets the dev harness run it in a plain browser page.
 */
export class GalaxyRenderer {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(50, 1, 0.1, 6000);
  private readonly controls: OrbitControls;
  private readonly composer: EffectComposer;
  private readonly bloom: UnrealBloomPass;
  private readonly hud: Hud;
  private readonly galaxy = new Group();
  private readonly resizeObserver: ResizeObserver;
  private readonly started = performance.now();
  private readonly pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  private readonly cleanups: Array<() => void> = [];

  private model?: GalaxyModel;
  private layout?: GalaxyLayout;
  private now = Date.now();
  /** Node index → star index (−1 for folder nodes, which are not drawn). */
  private starOf = new Int32Array(0);
  /** Star index → node index. */
  private nodeOfStar = new Int32Array(0);
  private starGeometry?: BufferGeometry;
  private starMaterial?: ShaderMaterial;
  private dustMaterial?: ShaderMaterial;
  private hazeMaterial?: ShaderMaterial;
  private globe?: LineSegments;
  private rays?: LineSegments;

  private hovered = -1;
  private selected = -1;
  private focused = -1;
  private pointer = new Vector2(-1, -1);
  private pointerInside = false;
  private pointerDirty = false;
  private downAt?: { x: number; y: number };
  private flight?: { from: Vector3; to: Vector3; fromTarget: Vector3; toTarget: Vector3; start: number };
  private idleTimer = 0;
  private raf = 0;
  private readonly scratch = new Vector3();

  constructor(
    private readonly container: HTMLElement,
    private readonly callbacks: GalaxyCallbacks,
  ) {
    container.classList.add("sbg-stage");
    container.tabIndex = 0;

    this.renderer = new WebGLRenderer({ antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(this.pixelRatio);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x020208, 1);
    container.appendChild(this.renderer.domElement);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.rotateSpeed = 0.6;
    this.controls.zoomSpeed = 0.9;
    this.controls.autoRotate = true;
    this.controls.autoRotateSpeed = 0.25;
    this.controls.zoomToCursor = true;
    this.controls.addEventListener("start", () => this.pauseRotation());

    this.scene.add(this.sky());
    this.scene.add(this.galaxy);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(256, 256), 0.75, 0.5, 0.16);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.hud = new Hud(container, {
      onPick: (node) => this.select(node, true),
      onClear: () => this.select(-1, false),
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.listen();
    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  /** Draws (or redraws) the galaxy. The camera is kept, so live updates don't jump. */
  setGalaxy(model: GalaxyModel, layout: GalaxyLayout, options: GalaxyOptions): void {
    const firstTime = !this.model;
    const keepSelected = this.selected >= 0 ? this.model?.nodes[this.selected]?.id : undefined;
    this.model = model;
    this.layout = layout;
    this.now = options.now ?? Date.now();
    this.hovered = -1;
    this.selected = -1;
    this.focused = -1;

    this.clearGalaxy();
    this.buildHaze(model, layout);
    this.buildDust(model, layout);
    this.buildStars(model, layout);
    this.buildGlobe(layout);
    this.hud.setModel(model, options.rootTitle);

    this.controls.minDistance = layout.radius * 0.04;
    this.controls.maxDistance = layout.radius * 6;
    if (firstTime) this.resetCamera(false);
    if (keepSelected) {
      const again = model.nodes.find((n) => n.id === keepSelected);
      if (again) this.select(again.index, false);
    }
  }

  /** Highlights a note and its links; with `fly`, moves the camera to it. −1 clears. */
  select(node: number, fly: boolean): void {
    this.selected = node;
    this.updateFocus();
    if (node >= 0 && fly && this.layout) {
      const p = this.positionOf(node);
      const direction = this.camera.position.clone().sub(this.controls.target).normalize();
      const distance = this.layout.radius * 0.6;
      this.flyTo(p.clone().add(direction.multiplyScalar(distance)), p);
    }
  }

  /** Back to the starting view over the whole galaxy. */
  resetCamera(animate = true): void {
    if (!this.layout) return;
    const r = this.layout.radius;
    const position = new Vector3(0, r * 1.25, r * 1.85);
    if (animate) this.flyTo(position, new Vector3(0, 0, 0));
    else {
      this.camera.position.copy(position);
      this.controls.target.set(0, 0, 0);
      this.controls.update();
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.raf);
    window.clearTimeout(this.idleTimer);
    this.resizeObserver.disconnect();
    for (const cleanup of this.cleanups) cleanup();
    this.controls.dispose();
    this.clearGalaxy();
    this.scene.traverse((object) => disposeObject(object));
    this.bloom.dispose();
    this.composer.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
    this.hud.root.remove();
  }

  // ── Building the scene ────────────────────────────────────────────────────────────────────────

  private buildStars(model: GalaxyModel, layout: GalaxyLayout): void {
    const drawn = model.nodes.filter((n) => !n.virtual);
    const count = drawn.length;
    this.starOf = new Int32Array(model.nodes.length).fill(-1);
    this.nodeOfStar = new Int32Array(count);

    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const sizes = new Float32Array(count);
    const phases = new Float32Array(count);
    const recencies = new Float32Array(count);
    const states = new Float32Array(count);
    const dims = new Float32Array(count);

    const maxBacklinks = Math.max(1, ...drawn.map((n) => n.backlinks));
    const color = new Color();
    drawn.forEach((node, s) => {
      this.starOf[node.index] = s;
      this.nodeOfStar[s] = node.index;
      positions.set(layout.positions.subarray(node.index * 3, node.index * 3 + 3), s * 3);

      const isRoot = node.index === model.root;
      const isArmHead = node.depth === 1 && node.region === "arm";
      color.set(isRoot ? CORE_COLOR : node.region === "halo" ? HALO_COLOR : armColor(node.arm));
      if (node.isHub) color.lerp(new Color("#ffffff"), 0.35);
      colors.set([color.r, color.g, color.b], s * 3);

      const importance = Math.sqrt(Math.log1p(node.backlinks) / Math.log1p(maxBacklinks));
      let size = 1.1 + 2.6 * importance;
      if (node.isHub) size = size * 1.35 + 1.2;
      if (isArmHead) size += 2.2;
      if (isRoot) size = 9;
      if (node.status === "draft") size *= 0.85;
      sizes[s] = size;

      phases[s] = (hashString(node.id) % 1000) / 1000;
      recencies[s] = recency(node.mtime, this.now);
      dims[s] = node.status && DIM_STATUSES.has(node.status) ? 0.4 : node.region === "halo" ? 0.7 : 1;
    });

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("aColor", new BufferAttribute(colors, 3));
    geometry.setAttribute("aSize", new BufferAttribute(sizes, 1));
    geometry.setAttribute("aPhase", new BufferAttribute(phases, 1));
    geometry.setAttribute("aRecency", new BufferAttribute(recencies, 1));
    geometry.setAttribute("aState", new BufferAttribute(states, 1));
    geometry.setAttribute("aDim", new BufferAttribute(dims, 1));

    this.starMaterial = new ShaderMaterial({
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.pixelRatio },
        uScale: { value: 1 },
        uFocus: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.starGeometry = geometry;
    const stars = new Points(geometry, this.starMaterial);
    stars.frustumCulled = false;
    stars.renderOrder = 3;
    this.galaxy.add(stars);
  }

  private buildDust(model: GalaxyModel, layout: GalaxyLayout): void {
    const notes = model.nodes.length;
    const count = Math.round(Math.min(Math.max(notes * 22, 12000), 40000));
    const { positions, arms } = computeDust(layout, count);
    const colors = new Float32Array(count * 3);
    const phases = new Float32Array(count);
    const color = new Color();
    const white = new Color("#fff4e0");
    for (let i = 0; i < count; i++) {
      color.set(armColor(arms[i])).lerp(white, 0.55);
      colors.set([color.r, color.g, color.b], i * 3);
      phases[i] = ((i * 2654435761) % 1000) / 1000;
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("aColor", new BufferAttribute(colors, 3));
    geometry.setAttribute("aPhase", new BufferAttribute(phases, 1));
    this.dustMaterial = new ShaderMaterial({
      vertexShader: DUST_VERTEX,
      fragmentShader: DUST_FRAGMENT,
      uniforms: { uTime: { value: 0 }, uPixelRatio: { value: this.pixelRatio }, uFocus: { value: 0 } },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const dust = new Points(geometry, this.dustMaterial);
    dust.frustumCulled = false;
    dust.renderOrder = 2;
    this.galaxy.add(dust);
  }

  private buildHaze(model: GalaxyModel, layout: GalaxyLayout): void {
    this.hazeMaterial = new ShaderMaterial({
      vertexShader: HAZE_VERTEX,
      fragmentShader: HAZE_FRAGMENT,
      uniforms: {
        uRadius: { value: layout.radius },
        uWinding: { value: layout.winding },
        uArms: { value: model.arms.length },
        uTime: { value: 0 },
        uCoreColor: { value: new Color("#ffe2b0") },
        uArmColor: { value: new Color("#7d74c9") },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      side: DoubleSide,
    });
    const haze = new Mesh(new CircleGeometry(layout.radius * 1.35, 96), this.hazeMaterial);
    haze.rotation.x = -Math.PI / 2;
    haze.renderOrder = 1;
    this.galaxy.add(haze);
  }

  /** The wireframe globe at the center, like a planet the galaxy turns around. */
  private buildGlobe(layout: GalaxyLayout): void {
    const r = layout.radius * 0.045;
    const points: number[] = [];
    const segments = 48;
    for (let lat = -60; lat <= 60; lat += 30) {
      const y = r * Math.sin((lat * Math.PI) / 180);
      const rr = r * Math.cos((lat * Math.PI) / 180);
      for (let i = 0; i < segments; i++) {
        const a0 = (i / segments) * Math.PI * 2;
        const a1 = ((i + 1) / segments) * Math.PI * 2;
        points.push(rr * Math.cos(a0), y, rr * Math.sin(a0), rr * Math.cos(a1), y, rr * Math.sin(a1));
      }
    }
    for (let lon = 0; lon < 180; lon += 30) {
      const a = (lon * Math.PI) / 180;
      for (let i = 0; i < segments; i++) {
        const b0 = (i / segments) * Math.PI * 2;
        const b1 = ((i + 1) / segments) * Math.PI * 2;
        points.push(
          r * Math.cos(b0) * Math.cos(a), r * Math.sin(b0), r * Math.cos(b0) * Math.sin(a),
          r * Math.cos(b1) * Math.cos(a), r * Math.sin(b1), r * Math.cos(b1) * Math.sin(a),
        );
      }
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
    const material = new LineBasicMaterial({
      color: new Color("#e8e4ff"),
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.globe = new LineSegments(geometry, material);
    this.globe.renderOrder = 4;
    this.galaxy.add(this.globe);
  }

  private sky(): Mesh {
    const material = new ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: BackSide,
      depthWrite: false,
    });
    const sky = new Mesh(new SphereGeometry(3000, 48, 32), material);
    sky.renderOrder = -1;
    return sky;
  }

  private clearGalaxy(): void {
    for (const child of [...this.galaxy.children]) {
      this.galaxy.remove(child);
      disposeObject(child);
    }
    this.rays = undefined;
    this.globe = undefined;
    this.starGeometry = undefined;
    this.starMaterial = undefined;
    this.dustMaterial = undefined;
    this.hazeMaterial = undefined;
  }

  // ── Focus and rays ────────────────────────────────────────────────────────────────────────────

  private updateFocus(): void {
    const focus = this.hovered >= 0 ? this.hovered : this.selected;
    if (focus === this.focused || !this.model || !this.starGeometry) return;
    this.focused = focus;

    const states = this.starGeometry.getAttribute("aState") as BufferAttribute;
    (states.array as Float32Array).fill(0);
    const neighbors = focus >= 0 ? this.model.neighbors[focus] : [];
    for (const n of neighbors) {
      const s = this.starOf[n];
      if (s >= 0) states.setX(s, 1);
    }
    if (focus >= 0 && this.starOf[focus] >= 0) states.setX(this.starOf[focus], 2);
    states.needsUpdate = true;
    const focusing = focus >= 0 ? 1 : 0;
    if (this.starMaterial) this.starMaterial.uniforms.uFocus.value = focusing;
    if (this.dustMaterial) this.dustMaterial.uniforms.uFocus.value = focusing;
    this.buildRays(focus, neighbors);
  }

  /** Lines from the focused star to every linked note: bright at the source, fading toward each target. */
  private buildRays(focus: number, neighbors: number[]): void {
    if (this.rays) {
      this.galaxy.remove(this.rays);
      disposeObject(this.rays);
      this.rays = undefined;
    }
    if (focus < 0 || !this.model || neighbors.length === 0) return;
    const origin = this.positionOf(focus);
    const source = new Color(this.model.nodes[focus].arm >= 0 ? armColor(this.model.nodes[focus].arm) : CORE_COLOR).lerp(
      new Color("#ffffff"),
      0.5,
    );
    const positions = new Float32Array(neighbors.length * 6);
    const colors = new Float32Array(neighbors.length * 6);
    neighbors.forEach((n, i) => {
      const target = this.positionOf(n);
      positions.set([origin.x, origin.y, origin.z, target.x, target.y, target.z], i * 6);
      const end = new Color(armColor(this.model!.nodes[n].arm)).multiplyScalar(0.35);
      colors.set([source.r, source.g, source.b, end.r, end.g, end.b], i * 6);
    });
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("color", new BufferAttribute(colors, 3));
    const material = new LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    this.rays = new LineSegments(geometry, material);
    this.rays.renderOrder = 5;
    this.galaxy.add(this.rays);
  }

  /** Area names sit a third of the way out along their arm, where the arm is clearly its own. */
  private armLabelPosition(head: number): Vector3 {
    const arm = this.model!.nodes[head].arm;
    const [x, z] = armPoint(this.layout!.armAngles[arm], 0.34, this.layout!.radius, this.layout!.winding);
    return new Vector3(x, this.layout!.radius * 0.02, z);
  }

  private positionOf(node: number): Vector3 {
    const p = this.layout!.positions;
    return new Vector3(p[node * 3], p[node * 3 + 1], p[node * 3 + 2]);
  }

  // ── Interaction ───────────────────────────────────────────────────────────────────────────────

  private listen(): void {
    const canvas = this.renderer.domElement;
    const on = <K extends keyof HTMLElementEventMap>(
      target: HTMLElement,
      type: K,
      handler: (event: HTMLElementEventMap[K]) => void,
    ) => {
      target.addEventListener(type, handler);
      this.cleanups.push(() => target.removeEventListener(type, handler));
    };

    on(canvas, "pointermove", (event) => {
      const rect = canvas.getBoundingClientRect();
      this.pointer.set(event.clientX - rect.left, event.clientY - rect.top);
      this.pointerInside = true;
      this.pointerDirty = true;
    });
    on(canvas, "pointerleave", () => {
      this.pointerInside = false;
      this.pointerDirty = true;
    });
    on(canvas, "pointerdown", (event) => {
      this.downAt = { x: event.clientX, y: event.clientY };
      this.container.focus({ preventScroll: true });
    });
    on(canvas, "pointerup", (event) => {
      const down = this.downAt;
      this.downAt = undefined;
      if (!down || event.button !== 0 || Math.hypot(event.clientX - down.x, event.clientY - down.y) > 5) return;
      const node = this.hovered >= 0 ? this.model?.nodes[this.hovered] : undefined;
      if (node?.path) this.callbacks.onOpen(node.path, event.ctrlKey || event.metaKey);
      else this.select(-1, false);
    });
    on(this.container, "keydown", (event) => {
      if (event.target === this.hud.search) return;
      if (event.key === "/") {
        event.preventDefault();
        this.hud.focusSearch();
      } else if (event.key === "Escape") {
        this.hud.clearSearch();
        if (this.selected >= 0) this.select(-1, false);
        else this.resetCamera(true);
      }
    });
  }

  /** The star under the pointer, if any, found in screen space so small far stars stay easy to hit. */
  private pick(): number {
    if (!this.pointerInside || !this.starGeometry || !this.model) return -1;
    const positions = (this.starGeometry.getAttribute("position") as BufferAttribute).array as Float32Array;
    const sizes = (this.starGeometry.getAttribute("aSize") as BufferAttribute).array as Float32Array;
    const width = this.renderer.domElement.clientWidth;
    const height = this.renderer.domElement.clientHeight;
    let best = -1;
    let bestDistance = Infinity;
    for (let s = 0; s < this.nodeOfStar.length; s++) {
      this.scratch.set(positions[s * 3], positions[s * 3 + 1], positions[s * 3 + 2]).project(this.camera);
      if (this.scratch.z > 1) continue;
      const x = (this.scratch.x * 0.5 + 0.5) * width;
      const y = (-this.scratch.y * 0.5 + 0.5) * height;
      const d = Math.hypot(x - this.pointer.x, y - this.pointer.y);
      const reach = Math.max(9, sizes[s] * 1.5);
      if (d < reach && d < bestDistance) {
        bestDistance = d;
        best = this.nodeOfStar[s];
      }
    }
    return best;
  }

  private flyTo(position: Vector3, target: Vector3): void {
    this.pauseRotation();
    this.flight = {
      from: this.camera.position.clone(),
      to: position,
      fromTarget: this.controls.target.clone(),
      toTarget: target,
      start: performance.now(),
    };
  }

  private pauseRotation(): void {
    this.controls.autoRotate = false;
    window.clearTimeout(this.idleTimer);
    this.idleTimer = window.setTimeout(() => {
      if (this.selected < 0) this.controls.autoRotate = true;
    }, IDLE_BEFORE_ROTATE_MS);
  }

  private resize(): void {
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloom.resolution.set(width, height);
  }

  // ── Frame loop ────────────────────────────────────────────────────────────────────────────────

  private frame = (): void => {
    this.raf = requestAnimationFrame(this.frame);
    // A hidden tab has no size: skip the work, keep the loop.
    if (!this.model || this.container.clientWidth === 0) return;

    const time = (performance.now() - this.started) / 1000;
    if (this.starMaterial) this.starMaterial.uniforms.uTime.value = time;
    if (this.dustMaterial) this.dustMaterial.uniforms.uTime.value = time;
    if (this.hazeMaterial) this.hazeMaterial.uniforms.uTime.value = time;
    if (this.globe) this.globe.rotation.y = time * 0.08;

    if (this.flight) {
      const k = Math.min(1, (performance.now() - this.flight.start) / (FLIGHT_SECONDS * 1000));
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      this.camera.position.lerpVectors(this.flight.from, this.flight.to, e);
      this.controls.target.lerpVectors(this.flight.fromTarget, this.flight.toTarget, e);
      if (k >= 1) this.flight = undefined;
    }
    this.controls.update();

    if (this.pointerDirty || this.controls.autoRotate) {
      this.pointerDirty = false;
      const hovered = this.pick();
      if (hovered !== this.hovered) {
        this.hovered = hovered;
        this.renderer.domElement.style.cursor = hovered >= 0 ? "pointer" : "";
        this.updateFocus();
      }
    }

    this.composer.render();
    this.updateLabels();
  };

  private updateLabels(): void {
    if (!this.model || !this.layout) return;
    const width = this.container.clientWidth;
    const height = this.container.clientHeight;
    const radius = this.layout.radius;
    for (const label of this.hud.labels) {
      const p = label.kind === "arm" ? this.armLabelPosition(label.node) : this.positionOf(label.node);
      const distance = this.camera.position.distanceTo(p);
      this.scratch.copy(p).project(this.camera);
      if (this.scratch.z > 1 || Math.abs(this.scratch.x) > 1.2 || Math.abs(this.scratch.y) > 1.2) {
        label.el.style.opacity = "0";
        continue;
      }
      const x = (this.scratch.x * 0.5 + 0.5) * width;
      const y = (-this.scratch.y * 0.5 + 0.5) * height;
      let opacity = 1;
      if (label.kind === "cluster") opacity = smoothstep(radius * 1.3, radius * 0.55, distance);
      else if (label.kind === "arm") opacity = 0.9;
      if (this.focused >= 0 && label.node !== this.focused && label.kind !== "root") opacity *= 0.35;
      label.el.style.opacity = opacity.toFixed(2);
      label.el.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    }

    const focus = this.hovered >= 0 ? this.hovered : this.selected;
    if (focus >= 0) {
      this.scratch.copy(this.positionOf(focus)).project(this.camera);
      const x = (this.scratch.x * 0.5 + 0.5) * width;
      const y = (-this.scratch.y * 0.5 + 0.5) * height;
      this.hud.showTooltip(this.model.nodes[focus], x, y, this.now);
    } else {
      this.hud.showTooltip(null, 0, 0, this.now);
    }
  }
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)));
  return t * t * (3 - 2 * t);
}

function disposeObject(object: Object3D): void {
  const withGeometry = object as Object3D & { geometry?: BufferGeometry; material?: Material | Material[] };
  withGeometry.geometry?.dispose();
  const material = withGeometry.material;
  if (Array.isArray(material)) material.forEach((m) => m.dispose());
  else material?.dispose();
}
