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
  MeshBasicMaterial,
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
import type { BrainLayout } from "../layout/brain-layout";
import { BRAIN_REGIONS } from "../layout/brain-regions";
import { brainOccluder, computeCortex } from "../layout/brain-shape";
import { computeDust, type GalaxyLayout } from "../layout/galaxy-layout";
import { hashString } from "../layout/random";
import type { SceneLayout } from "../layout/scene";
import type { GalaxyModel } from "../model/types";
import type { SceneMode, ViewMode } from "./chrome";
import { recency } from "./format";
import { Hud, type HudView } from "./hud";
import { CORE_COLOR, DIM_STATUSES, HALO_COLOR, armColor } from "./palette";
import {
  CORTEX_FRAGMENT,
  CORTEX_VERTEX,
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
  /** Another view was picked in the switch: build its layout and call setGalaxy, or swap the renderer. */
  onMode?(mode: ViewMode): void;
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
  private layout?: SceneLayout;
  private readonly skyMesh: Mesh;
  private now = Date.now();
  /** Node index → star index (−1 for folder nodes, which are not drawn). */
  private starOf = new Int32Array(0);
  /** Star index → node index. */
  private nodeOfStar = new Int32Array(0);
  private starGeometry?: BufferGeometry;
  private starMaterial?: ShaderMaterial;
  private dustMaterial?: ShaderMaterial;
  private hazeMaterial?: ShaderMaterial;
  private cortexMaterial?: ShaderMaterial;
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

    this.skyMesh = this.sky();
    this.scene.add(this.skyMesh);
    this.scene.add(this.galaxy);

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new Vector2(256, 256), 0.75, 0.5, 0.16);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());

    this.hud = new Hud(container, {
      onPick: (node) => this.select(node, true),
      onClear: () => this.select(-1, false),
      onMode: (mode) => this.callbacks.onMode?.(mode),
    });

    this.resizeObserver = new ResizeObserver(() => this.resize());
    this.resizeObserver.observe(container);
    this.listen();
    this.resize();
    this.raf = window.requestAnimationFrame(this.frame);
  }

  /**
   * Draws (or redraws) the vault as a galaxy or a brain, after the layout's kind. The camera is kept, so
   * live updates don't jump; switching between galaxy and brain starts from that mode's overview.
   */
  setGalaxy(model: GalaxyModel, layout: SceneLayout, options: GalaxyOptions): void {
    const firstTime = !this.model;
    const modeChanged = this.layout !== undefined && this.layout.kind !== layout.kind;
    const keepSelected = this.selected >= 0 ? this.model?.nodes[this.selected]?.id : undefined;
    this.model = model;
    this.layout = layout;
    this.now = options.now ?? Date.now();
    this.hovered = -1;
    this.selected = -1;
    this.focused = -1;

    this.clearGalaxy();
    this.applyMode(layout.kind);
    if (layout.kind === "galaxy") {
      const galaxy = layout as GalaxyLayout;
      this.buildHaze(model, galaxy);
      this.buildDust(model, galaxy);
      this.buildStars(model, layout);
      this.buildGlobe(layout);
    } else {
      this.buildCortex(layout as BrainLayout);
      this.buildStars(model, layout);
    }
    this.hud.setModel(model, options.rootTitle, hudView(layout));

    this.controls.minDistance = layout.radius * 0.04;
    this.controls.maxDistance = layout.radius * 6;
    if (firstTime || modeChanged) this.resetCamera(false);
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
      if (this.layout.kind === "brain") {
        // Come in from outside the brain, over the note's own patch of surface, never through it.
        const normals = (this.layout as BrainLayout).normals;
        const outward = new Vector3(normals[node * 3], normals[node * 3 + 1], normals[node * 3 + 2]);
        if (outward.lengthSq() === 0) outward.copy(p).setY(p.y + this.layout.radius * 0.5).normalize();
        direction.multiplyScalar(0.25).add(outward.multiplyScalar(0.75)).normalize();
      }
      const distance = this.layout.radius * (this.layout.kind === "brain" ? 1.05 : 0.6);
      this.flyTo(p.clone().add(direction.multiplyScalar(distance)), p);
    }
  }

  /** Back to the starting view: over the galaxy, or a three-quarter view of the brain. */
  resetCamera(animate = true): void {
    if (!this.layout) return;
    const r = this.layout.radius;
    const brain = this.layout.kind === "brain";
    // The brain from the right side, a little from the front and above: every lobe in sight.
    const position = brain ? new Vector3(r * 2.3, r * 0.6, r * 0.85) : new Vector3(0, r * 1.25, r * 1.85);
    const target = brain ? new Vector3(0, -r * 0.1, 0) : new Vector3(0, 0, 0);
    if (animate) this.flyTo(position, target);
    else {
      this.camera.position.copy(position);
      this.controls.target.copy(target);
      this.controls.update();
    }
  }

  dispose(): void {
    window.cancelAnimationFrame(this.raf);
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
    this.container.remove();
  }

  // ── Building the scene ────────────────────────────────────────────────────────────────────────

  private applyMode(kind: SceneMode): void {
    const brain = kind === "brain";
    this.skyMesh.visible = !brain;
    this.renderer.setClearColor(brain ? 0x000000 : 0x020208, 1);
    this.bloom.strength = brain ? 0.55 : 0.75;
    this.bloom.threshold = brain ? 0.22 : 0.16;
  }

  private buildStars(model: GalaxyModel, layout: SceneLayout): void {
    const brain = layout.kind === "brain" ? (layout as BrainLayout) : undefined;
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
    const normals = new Float32Array(count * 3);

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
      // The brain is drawn in white light; each area keeps only a hint of its color.
      if (brain) color.lerp(new Color("#ffffff"), node.isHub ? 0.75 : 0.55);
      colors.set([color.r, color.g, color.b], s * 3);
      if (brain) normals.set(brain.normals.subarray(node.index * 3, node.index * 3 + 3), s * 3);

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
      // Notes deep inside the brain (limbic system, thalamus, corpus callosum) shine through it, dimmer.
      const n3 = brain?.normals.subarray(node.index * 3, node.index * 3 + 3);
      if (brain && !isRoot && node.region !== "halo" && n3 && n3[0] === 0 && n3[1] === 0 && n3[2] === 0) dims[s] *= 0.62;
    });

    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("aColor", new BufferAttribute(colors, 3));
    geometry.setAttribute("aSize", new BufferAttribute(sizes, 1));
    geometry.setAttribute("aPhase", new BufferAttribute(phases, 1));
    geometry.setAttribute("aRecency", new BufferAttribute(recencies, 1));
    geometry.setAttribute("aState", new BufferAttribute(states, 1));
    geometry.setAttribute("aDim", new BufferAttribute(dims, 1));
    geometry.setAttribute("aNormal", new BufferAttribute(normals, 3));

    this.starMaterial = new ShaderMaterial({
      vertexShader: STAR_VERTEX,
      fragmentShader: STAR_FRAGMENT,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: this.pixelRatio },
        uScale: { value: brain ? 0.8 : 1 },
        uFocus: { value: 0 },
        uHalo: { value: brain ? 0.2 : 0.45 },
      },
      transparent: true,
      depthWrite: false,
      // In the brain every note stays visible: those behind the surface are dimmed by the shader instead.
      depthTest: !brain,
      blending: AdditiveBlending,
    });
    this.starGeometry = geometry;
    const stars = new Points(geometry, this.starMaterial);
    stars.frustumCulled = false;
    stars.renderOrder = 3;
    this.galaxy.add(stars);
  }

  /** Brain mode: the point cloud of the cortex, cerebellum and brainstem (the same for every vault). */
  private buildCortex(layout: BrainLayout): void {
    const cloud = computeCortex();
    const positions = new Float32Array(cloud.positions.length);
    for (let i = 0; i < positions.length; i++) positions[i] = cloud.positions[i] * layout.scale;
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(positions, 3));
    geometry.setAttribute("aNormal", new BufferAttribute(cloud.normals, 3));
    geometry.setAttribute("aShade", new BufferAttribute(cloud.shades, 1));
    this.cortexMaterial = new ShaderMaterial({
      vertexShader: CORTEX_VERTEX,
      fragmentShader: CORTEX_FRAGMENT,
      uniforms: {
        uPixelRatio: { value: this.pixelRatio },
        uFocus: { value: 0 },
        uColor: { value: new Color("#dfe5f0") },
        uGain: { value: 0.6 },
      },
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
    });
    const cortex = new Points(geometry, this.cortexMaterial);
    cortex.frustumCulled = false;
    cortex.renderOrder = 2;
    this.galaxy.add(cortex);

    // Depth only: hides the far side of the cortex behind the near side, like a solid object.
    const solid = brainOccluder();
    const scaled = new Float32Array(solid.positions.length);
    for (let i = 0; i < scaled.length; i++) scaled[i] = solid.positions[i] * layout.scale;
    const occluderGeometry = new BufferGeometry();
    occluderGeometry.setAttribute("position", new BufferAttribute(scaled, 3));
    occluderGeometry.setIndex(new BufferAttribute(solid.indices, 1));
    const occluder = new Mesh(occluderGeometry, new MeshBasicMaterial({ colorWrite: false, side: DoubleSide }));
    occluder.renderOrder = 1;
    occluder.frustumCulled = false;
    this.galaxy.add(occluder);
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
  private buildGlobe(layout: SceneLayout): void {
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
    this.cortexMaterial = undefined;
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
    if (this.cortexMaterial) this.cortexMaterial.uniforms.uFocus.value = focusing;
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
    const brain = this.layout?.kind === "brain";
    // In the brain, links fire red like the synapses in a scan; in the galaxy they take the area's light.
    const source = brain
      ? new Color("#ff6a3d")
      : new Color(this.model.nodes[focus].arm >= 0 ? armColor(this.model.nodes[focus].arm) : CORE_COLOR).lerp(
          new Color("#ffffff"),
          0.5,
        );
    const positions = new Float32Array(neighbors.length * 6);
    const colors = new Float32Array(neighbors.length * 6);
    neighbors.forEach((n, i) => {
      const target = this.positionOf(n);
      positions.set([origin.x, origin.y, origin.z, target.x, target.y, target.z], i * 6);
      const end = brain ? new Color("#7a1606") : new Color(armColor(this.model!.nodes[n].arm)).multiplyScalar(0.35);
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
      depthTest: !brain,
      blending: AdditiveBlending,
    });
    this.rays = new LineSegments(geometry, material);
    this.rays.renderOrder = 5;
    this.galaxy.add(this.rays);
  }

  /** Where the layout put the area's name: along its arm in the galaxy, just above its region in the brain. */
  private armLabelPosition(head: number): Vector3 {
    const arm = this.model!.nodes[head].arm;
    const p = this.layout!.armLabels;
    return new Vector3(p[arm * 3], p[arm * 3 + 1], p[arm * 3 + 2]);
  }

  /** Brain mode: the note sits on the far side of the surface from the camera. */
  private facesAway(node: number): boolean {
    if (this.layout?.kind !== "brain") return false;
    const normals = (this.layout as BrainLayout).normals;
    const p = this.positionOf(node);
    const eye = this.camera.position;
    return normals[node * 3] * (eye.x - p.x) + normals[node * 3 + 1] * (eye.y - p.y) + normals[node * 3 + 2] * (eye.z - p.z) < 0;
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
      if (event.target === this.hud.search.input) return;
      if (event.key === "/") {
        event.preventDefault();
        this.hud.search.focus();
      } else if (event.key === "Escape") {
        this.hud.search.clear();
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
    const normals = this.layout?.kind === "brain" ? (this.starGeometry.getAttribute("aNormal") as BufferAttribute).array : undefined;
    const eye = this.camera.position;
    let best = -1;
    let bestDistance = Infinity;
    for (let s = 0; s < this.nodeOfStar.length; s++) {
      const px = positions[s * 3];
      const py = positions[s * 3 + 1];
      const pz = positions[s * 3 + 2];
      this.scratch.set(px, py, pz).project(this.camera);
      if (this.scratch.z > 1) continue;
      const x = (this.scratch.x * 0.5 + 0.5) * width;
      const y = (-this.scratch.y * 0.5 + 0.5) * height;
      let d = Math.hypot(x - this.pointer.x, y - this.pointer.y);
      // In the brain, a note on the far side loses to one facing you at the same spot.
      if (normals && normals[s * 3] * (eye.x - px) + normals[s * 3 + 1] * (eye.y - py) + normals[s * 3 + 2] * (eye.z - pz) < 0) d += 8;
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
    this.raf = window.requestAnimationFrame(this.frame);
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
      const away = this.scratch.z > 1 || Math.abs(this.scratch.x) > 1.2 || Math.abs(this.scratch.y) > 1.2;
      label.el.classList.toggle("is-away", away);
      if (away) continue;
      const x = (this.scratch.x * 0.5 + 0.5) * width;
      const y = (-this.scratch.y * 0.5 + 0.5) * height;
      let opacity = 1;
      if (label.kind === "cluster") opacity = smoothstep(radius * 1.3, radius * 0.55, distance);
      else if (label.kind === "arm") opacity = 0.9;
      if (label.kind !== "root" && this.facesAway(label.node)) opacity *= 0.25;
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

/** Brain mode: each arm's region above its name, and each note's region in the tooltip. */
function hudView(layout: SceneLayout): HudView {
  if (layout.kind !== "brain") return { mode: "galaxy" };
  const brain = layout as BrainLayout;
  return {
    mode: "brain",
    armSubtitles: brain.armRegions.map((p) => BRAIN_REGIONS[p.region].name),
    regionOf: (node) => {
      const region = brain.nodeRegions[node];
      return region ? BRAIN_REGIONS[region].name : undefined;
    },
  };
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
