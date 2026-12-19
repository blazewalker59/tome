/**
 * The 3D booster. Vanilla three.js, loaded only on the pack-opening route
 * (dynamic import from `Pack3D.tsx`), so the rest of the app never pays for
 * it. Imperative by design: React sends intents (tear target, release,
 * tilt), the scene runs its own springs at display rate.
 *
 *   pouch   two pillowed foil sheets (front art / back art) with pressed
 *           crimps and zigzag edges as real geometry, a silver inside,
 *           metal/ink material masks and an iridescent holo layer
 *   tear    the strip above a jagged seam peels toward you, following the
 *           finger through a stiff spring; foil flecks shed at the tear
 *           front; a torn white edge grows along the seam
 *   snap    strip flies off, flash, burst of flecks, a small camera kick;
 *           the pouch is pulled down off five card backs, which settle
 *           exactly where the DOM reveal stack takes over
 */

import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  AmbientLight,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NoColorSpace,
  Object3D,
  PMREMGenerator,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import {
  PACK,
  SEAM_Y,
  drawCardBack,
  drawGlow,
  drawPackArt,
  fontsReady,
} from "../art";
import type { Side } from "@/lib/packs/opening";
import type { PackLook } from "@/lib/packs/palette";
import { STACK } from "@/lib/packs/opening";

const { W, H, C } = PACK;
const HW = W / 2;
const HH = H / 2;
const NX = 120;
const TOOTH = 0.045;
const CARD_W = 1.9;
const CARD_H = (CARD_W * 88) / 63;
const FOV = 28;
const MAXP = 260;

function hash(i: number) {
  const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const easeInOut = (t: number) =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** The jagged tear line, one y per column. */
const SEAM = Array.from(
  { length: NX + 1 },
  (_, i) => SEAM_Y + (hash(i) - 0.5) * 0.028 + Math.sin(i * 0.9) * 0.007,
);
const STRIP_H = HH - SEAM_Y;

/** Height of the front sheet above the flat plane (the back mirrors it). */
function surfaceZ(x: number, y: number): number {
  const ay = Math.abs(y);
  const inner = HH - C;
  if (ay >= inner) {
    // Pressed crimp: soft ridges, four columns apart.
    return 0.008 + 0.0035 * Math.cos(((x + HW) / (W / (NX / 4))) * Math.PI * 2);
  }
  const d = inner - ay;
  const u = x / HW;
  const t = Math.pow(Math.max(0, 1 - u * u), 0.42);
  const s = smooth(0, 0.6, d);
  // Foil gathers into small puckers where it meets the crimp.
  const pucker =
    0.009 *
    Math.sin(x * 21 + (y > 0 ? 0 : 1.7)) *
    smooth(0, 0.08, d) *
    Math.exp(-d * 6) *
    t;
  return 0.007 + 0.14 * t * s + pucker;
}

function sheet(
  ny: number,
  yAt: (i: number, v: number) => number,
  face: 1 | -1,
) {
  const n = (NX + 1) * (ny + 1);
  const pos = new Float32Array(n * 3);
  const uv = new Float32Array(n * 2);
  let k = 0;
  for (let j = 0; j <= ny; j++) {
    for (let i = 0; i <= NX; i++) {
      const x = -HW + (i / NX) * W;
      const y = yAt(i, j / ny);
      pos[k * 3] = x;
      pos[k * 3 + 1] = y;
      pos[k * 3 + 2] = face * surfaceZ(x, y);
      uv[k * 2] = face === 1 ? (x + HW) / W : 1 - (x + HW) / W;
      uv[k * 2 + 1] = (y + HH) / H;
      k++;
    }
  }
  const idx: Array<number> = [];
  for (let j = 0; j < ny; j++) {
    for (let i = 0; i < NX; i++) {
      const a = j * (NX + 1) + i;
      const b = a + 1;
      const c = a + NX + 1;
      const d = c + 1;
      if (face === 1) idx.push(a, b, d, a, d, c);
      else idx.push(a, d, b, a, c, d);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const bodyY = (i: number, v: number) =>
  -HH + (i % 2 ? TOOTH : 0) + (SEAM[i]! - (-HH + (i % 2 ? TOOTH : 0))) * v;
const stripY = (i: number, v: number) =>
  SEAM[i]! + (HH - (i % 2 ? TOOTH : 0) - SEAM[i]!) * v;

/** White torn edge along the seam, ordered from one side so a draw range grows it. */
function tornEdge(face: 1 | -1, from: Side) {
  const pos = new Float32Array((NX + 1) * 2 * 3);
  for (let i = 0; i <= NX; i++) {
    const x = -HW + (i / NX) * W;
    const y = SEAM[i]!;
    const z = face * (surfaceZ(x, y) + 0.002);
    pos.set([x, y - 0.016, z, x, y + 0.004, z], i * 6);
  }
  const idx: Array<number> = [];
  for (let s = 0; s < NX; s++) {
    const i = from === "left" ? s : NX - 1 - s;
    const a = i * 2;
    if (face === 1) idx.push(a, a + 2, a + 3, a, a + 3, a + 1);
    else idx.push(a, a + 3, a + 2, a, a + 1, a + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.setDrawRange(0, 0);
  return g;
}

export interface PackHandlers {
  onContextLost: () => void;
  /** The strip has snapped off (haptics, sound, UI). */
  onSnap: () => void;
  /** The cards have settled where the DOM reveal takes over. */
  onEmerged: () => void;
}

export interface PackSceneOptions {
  /** Draw into this canvas; omit and the scene makes its own (see `canvas`). */
  canvas?: HTMLCanvasElement;
  kind: PackLook;
  title: string;
  count: number;
  handlers: PackHandlers;
}

interface PackTextures {
  front: CanvasTexture;
  frontMask: CanvasTexture;
  back: CanvasTexture;
  backMask: CanvasTexture;
  glow: CanvasTexture;
  palette: ReturnType<typeof drawPackArt>["palette"];
}

export const packKey = (kind: PackLook, title: string, count: number) =>
  `${kind}|${title}|${count}`;

type TearMode = "idle" | "follow" | "spring" | "auto" | "snapped";

export interface ScreenFrame {
  /** Seam endpoints and the top edge, in CSS px relative to the canvas. */
  left: number;
  right: number;
  top: number;
  seam: number;
}

export class PackScene {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(FOV, 1, 0.1, 60);
  private pack = new Group();
  private stripGroup = new Group();
  private stripGeos: Array<BufferGeometry> = [];
  private stripOrig: Array<Float32Array> = [];
  private stripMats: Array<MeshPhysicalMaterial | MeshStandardMaterial> = [];
  private edges: Record<Side, Array<Mesh>> = { left: [], right: [] };
  private cards: Array<Mesh> = [];
  private particles: InstancedMesh;
  private p = {
    pos: new Float32Array(MAXP * 3),
    vel: new Float32Array(MAXP * 3),
    rot: new Float32Array(MAXP * 3),
    spin: new Float32Array(MAXP * 3),
    life: new Float32Array(MAXP),
    next: 0,
  };
  private glow: Sprite;
  private flash: Sprite;
  private key: DirectionalLight;
  private disposed = false;
  private size = { w: 1, h: 1 };
  private dist = { pack: 10, card: 10 };
  private worldPerPx = 0.01;

  // Inputs
  private tiltTarget = { x: 0, y: 0 };
  private tilt = { x: 0, y: 0 };
  private tear = 0;
  private tearVel = 0;
  private tearTarget = 0;
  private finger = 0;
  private side: Side = "left";
  private mode: TearMode = "idle";
  private idleAmt = 1;
  private snapAt = -1;
  private emergedFired = false;
  private stripVel = new Vector3();
  private stripSpin = new Vector3();
  private shake = 0;
  private time = 0;
  private slowFrames = 0;
  private dpr = 1;
  /** The canvas it draws into; movable between containers (the context survives). */
  readonly canvas: HTMLCanvasElement;
  private handlers: PackHandlers;
  private frontMats: Array<MeshPhysicalMaterial> = [];
  private backMats: Array<MeshPhysicalMaterial> = [];
  private rim!: DirectionalLight;
  private texCache = new Map<string, PackTextures>();
  private makeTex!: (c: HTMLCanvasElement, srgb: boolean) => CanvasTexture;
  private current = "";
  private swapping: {
    dir: number;
    t: number;
    next: [PackLook, string, number] | null;
  } | null = null;

  private readonly onLost = (e: Event) => {
    e.preventDefault();
    this.renderer.setAnimationLoop(null);
    this.handlers.onContextLost();
  };

  static async create(opts: PackSceneOptions): Promise<PackScene> {
    await fontsReady();
    return new PackScene(opts);
  }

  private constructor(opts: PackSceneOptions) {
    const canvas = opts.canvas ?? document.createElement("canvas");
    if (!opts.canvas) {
      canvas.style.display = "block";
      canvas.style.width = "100%";
      canvas.style.height = "100%";
    }
    this.canvas = canvas;
    this.handlers = opts.handlers;
    this.renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      alpha: true,
      powerPreference: "high-performance",
    });
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.outputColorSpace = SRGBColorSpace;
    canvas.addEventListener("webglcontextlost", this.onLost);

    const pmrem = new PMREMGenerator(this.renderer);
    const room = new RoomEnvironment();
    const env = pmrem.fromScene(room, 0.035).texture;
    room.dispose?.();
    pmrem.dispose();
    this.scene.environment = env;
    this.scene.environmentIntensity = 0.7;

    const art = drawPackArt(opts.kind, opts.title, opts.count);
    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    const tex = (c: HTMLCanvasElement, srgb: boolean) => {
      const t = new CanvasTexture(c);
      t.colorSpace = srgb ? SRGBColorSpace : NoColorSpace;
      t.anisotropy = aniso;
      return t;
    };
    this.makeTex = tex;
    const holo = tex(art.holo, false);
    const foil = (map: HTMLCanvasElement, mask: HTMLCanvasElement) => {
      const m = tex(mask, false);
      return new MeshPhysicalMaterial({
        map: tex(map, true),
        roughnessMap: m,
        metalnessMap: m,
        roughness: 1,
        metalness: 1,
        iridescence: 0.9,
        iridescenceIOR: 1.5,
        iridescenceThicknessMinimum: 160,
        iridescenceThicknessMaximum: 680,
        iridescenceThicknessMap: holo,
        clearcoat: 0.35,
        clearcoatRoughness: 0.24,
      });
    };
    const frontMat = foil(art.front, art.frontMask);
    const backMat = foil(art.back, art.backMask);
    const inner = new MeshStandardMaterial({
      color: 0xd5d8e2,
      metalness: 1,
      roughness: 0.32,
      side: BackSide,
    });

    // Pouch body
    const bodyF = sheet(110, bodyY, 1);
    const bodyB = sheet(110, bodyY, -1);
    this.pack.add(new Mesh(bodyF, frontMat), new Mesh(bodyB, backMat));
    this.pack.add(new Mesh(bodyF, inner), new Mesh(bodyB, inner));

    // Tear strip (its own materials so it can fade as it flies)
    const sf = frontMat.clone();
    const sb = backMat.clone();
    this.frontMats = [frontMat, sf];
    this.backMats = [backMat, sb];
    const si = inner.clone();
    for (const m of [sf, sb, si]) m.transparent = true;
    this.stripMats = [sf, sb, si];
    const stripF = sheet(8, stripY, 1);
    const stripB = sheet(8, stripY, -1);
    this.stripGeos = [stripF, stripB];
    this.stripOrig = [stripF, stripB].map((g) =>
      (g.getAttribute("position").array as Float32Array).slice(),
    );
    this.stripGroup.add(
      new Mesh(stripF, sf),
      new Mesh(stripB, sb),
      new Mesh(stripF, si),
      new Mesh(stripB, si),
    );
    this.pack.add(this.stripGroup);

    // Torn white edge
    const paper = new MeshStandardMaterial({
      color: 0xf4f1ea,
      roughness: 0.8,
      emissive: 0x333333,
      side: DoubleSide,
    });
    for (const s of ["left", "right"] as const) {
      for (const face of [1, -1] as const) {
        const m = new Mesh(tornEdge(face, s), paper);
        this.edges[s].push(m);
        this.pack.add(m);
      }
    }

    // Card backs waiting inside the pouch
    const backTex = tex(drawCardBack(), true);
    // Unlit and untoned: pixel-identical to the DOM card back it hands off to.
    const cardMat = new MeshBasicMaterial({
      map: backTex,
      alphaTest: 0.5,
      side: DoubleSide,
      toneMapped: false,
    });
    const cardGeo = new PlaneGeometry(CARD_W, CARD_H);
    const n = Math.min(opts.count, STACK.depth + 1) || 1;
    for (let k = 0; k < n; k++) {
      const m = new Mesh(cardGeo, cardMat);
      // On the pouch's mid-plane, a hair apart: always inside the foil.
      m.position.set(0, SEAM_Y - 0.14 - CARD_H / 2, 0.003 - k * 0.0015);
      this.cards.push(m);
      this.pack.add(m);
    }

    // Glow behind, flash at the seam
    const glowTex = tex(drawGlow(art.palette.glow), true);
    this.glow = new Sprite(
      new SpriteMaterial({
        map: glowTex,
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0.75,
      }),
    );
    this.glow.scale.set(6.4, 7.6, 1);
    this.glow.position.set(0, 0, -1.2);
    this.scene.add(this.glow);
    this.flash = new Sprite(
      new SpriteMaterial({
        map: tex(drawGlow("rgba(255,255,240,1)"), true),
        blending: AdditiveBlending,
        depthWrite: false,
        transparent: true,
        opacity: 0,
      }),
    );
    this.flash.scale.set(0.1, 0.1, 1);
    this.scene.add(this.flash);

    // Foil flecks
    const pal = [
      art.palette.foil[0],
      art.palette.foil[1],
      art.palette.hi,
      "#e8ebf2",
      "#ffffff",
    ];
    this.particles = new InstancedMesh(
      new PlaneGeometry(0.05, 0.034),
      new MeshStandardMaterial({
        metalness: 1,
        roughness: 0.22,
        side: DoubleSide,
      }),
      MAXP,
    );
    const zero = new Matrix4().makeScale(0, 0, 0);
    const col = new Color();
    for (let i = 0; i < MAXP; i++) {
      this.particles.setMatrixAt(i, zero);
      this.particles.setColorAt(i, col.set(pal[i % pal.length]!));
    }
    this.particles.frustumCulled = false;
    this.scene.add(this.particles);

    // Lights
    this.key = new DirectionalLight(0xffffff, 1.7);
    this.key.position.set(2, 3, 5);
    const rim = new DirectionalLight(new Color(art.palette.foil[0]), 1.6);
    rim.position.set(-4, 1.5, -2);
    this.rim = rim;
    this.scene.add(this.key, rim, new AmbientLight(0xffffff, 0.18));
    this.scene.add(this.pack);

    // Remember this pack's textures so swiping back to it is instant.
    this.current = packKey(opts.kind, opts.title, opts.count);
    this.texCache.set(this.current, {
      front: frontMat.map as CanvasTexture,
      frontMask: frontMat.roughnessMap as CanvasTexture,
      back: backMat.map as CanvasTexture,
      backMask: backMat.roughnessMap as CanvasTexture,
      glow: glowTex,
      palette: art.palette,
    });

    this.resize(canvas.clientWidth || 360, canvas.clientHeight || 560);
    this.renderer.setAnimationLoop(this.frame);
  }

  // ── ownership and pack changes ──────────────────────────────────────

  /** Which pack is showing (kind|title|count). */
  get packKey(): string {
    return this.current;
  }

  /** Still sealed: can be handed to another page (landing ⇄ opening). */
  get reusable(): boolean {
    return !this.disposed && this.mode !== "snapped" && this.mode !== "auto";
  }

  setHandlers(h: PackHandlers) {
    this.handlers = h;
  }

  private textures(kind: PackLook, title: string, count: number): PackTextures {
    const key = packKey(kind, title, count);
    let t = this.texCache.get(key);
    if (!t) {
      const art = drawPackArt(kind, title, count);
      t = {
        front: this.makeTex(art.front, true),
        frontMask: this.makeTex(art.frontMask, false),
        back: this.makeTex(art.back, true),
        backMask: this.makeTex(art.backMask, false),
        glow: this.makeTex(drawGlow(art.palette.glow), true),
        palette: art.palette,
      };
      this.texCache.set(key, t);
    }
    return t;
  }

  /** Show another pack immediately (same pose). */
  setPack(kind: PackLook, title: string, count: number) {
    const key = packKey(kind, title, count);
    if (key === this.current) return;
    const t = this.textures(kind, title, count);
    for (const m of this.frontMats) {
      m.map = t.front;
      m.roughnessMap = m.metalnessMap = t.frontMask;
    }
    for (const m of this.backMats) {
      m.map = t.back;
      m.roughnessMap = m.metalnessMap = t.backMask;
    }
    this.glow.material.map = t.glow;
    this.rim.color.set(t.palette.foil[0]);
    const pal = [
      t.palette.foil[0],
      t.palette.foil[1],
      t.palette.hi,
      "#e8ebf2",
      "#ffffff",
    ];
    const col = new Color();
    for (let i = 0; i < MAXP; i++)
      this.particles.setColorAt(i, col.set(pal[i % pal.length]!));
    if (this.particles.instanceColor)
      this.particles.instanceColor.needsUpdate = true;
    this.current = key;
  }

  /** Carousel: slide this pack out toward `dir` (−1 left, 1 right) and the next one in. */
  swap(kind: PackLook, title: string, count: number, dir: number) {
    if (!this.reusable) return;
    // Draw the next art now, while this pack is still on screen.
    this.textures(kind, title, count);
    this.swapping = { dir, t: 0, next: [kind, title, count] };
  }

  // ── inputs ───────────────────────────────────────────────────────────

  resize(w: number, h: number) {
    if (this.disposed || w <= 0 || h <= 0) return;
    this.size = { w, h };
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    const t = Math.tan(((FOV / 2) * Math.PI) / 180);
    const needH = Math.max(H * 1.16, (W * 1.32) / this.camera.aspect);
    this.dist.pack = needH / 2 / t;
    // Match the DOM reveal card exactly (`.card-fit`: 63:88, ≤ 340px).
    const cardPx = Math.min(w, (h * 63) / 88, 340);
    this.worldPerPx = CARD_W / cardPx;
    this.dist.card = (h * this.worldPerPx) / 2 / t;
    this.camera.updateProjectionMatrix();
  }

  /** -1..1 on each axis (pointer parallax or device tilt). */
  setTilt(x: number, y: number) {
    this.tiltTarget = {
      x: Math.max(-1, Math.min(1, x)),
      y: Math.max(-1, Math.min(1, y)),
    };
  }

  /** Finger down/drag: tear toward `target`, starting from `side`. */
  follow(target: number, side: Side, finger: number) {
    if (this.mode === "snapped" || this.mode === "auto") return;
    if (this.mode !== "follow") this.setSide(side);
    this.mode = "follow";
    this.tearTarget = target;
    this.finger = finger;
  }

  /** Finger up: finish the tear or let it heal with a wobble. */
  release(commit: boolean) {
    if (this.mode === "snapped" || this.mode === "auto") return;
    if (commit) this.mode = "auto";
    else {
      this.mode = "spring";
      this.tearTarget = 0;
    }
  }

  /** The "Tear it open" button: the same tear, played for you. */
  autoTear(side: Side = "left") {
    if (this.mode === "snapped" || this.mode === "auto") return;
    if (this.tear < 0.01) this.setSide(side);
    this.mode = "auto";
  }

  /** Where the seam is on screen, for hit-testing the finger. */
  screenFrame(): ScreenFrame {
    this.pack.updateMatrixWorld();
    const p = (x: number, y: number) => {
      const v = this.pack
        .localToWorld(new Vector3(x, y, 0.01))
        .project(this.camera);
      return {
        x: (v.x * 0.5 + 0.5) * this.size.w,
        y: (-v.y * 0.5 + 0.5) * this.size.h,
      };
    };
    const l = p(-HW, SEAM_Y);
    const r = p(HW, SEAM_Y);
    const t = p(0, HH);
    return { left: l.x, right: r.x, top: t.y, seam: (l.y + r.y) / 2 };
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.renderer.setAnimationLoop(null);
    this.canvas.removeEventListener("webglcontextlost", this.onLost);
    for (const t of this.texCache.values())
      for (const x of [t.front, t.frontMask, t.back, t.backMask, t.glow])
        x.dispose();
    const seen = new Set<unknown>();
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry && !seen.has(m.geometry)) {
        seen.add(m.geometry);
        m.geometry.dispose();
      }
      const mats = m.material
        ? Array.isArray(m.material)
          ? m.material
          : [m.material]
        : [];
      for (const mat of mats) {
        if (seen.has(mat)) continue;
        seen.add(mat);
        for (const v of Object.values(mat)) {
          if (v && typeof v === "object" && "isTexture" in v && !seen.has(v)) {
            seen.add(v);
            (v as { dispose: () => void }).dispose();
          }
        }
        mat.dispose();
      }
    });
    this.scene.environment?.dispose();
    this.renderer.dispose();
  }

  // ── simulation ───────────────────────────────────────────────────────

  private setSide(side: Side) {
    this.side = side;
    for (const s of ["left", "right"] as const)
      for (const m of this.edges[s]) m.visible = s === side;
  }

  private spawn(at: Vector3, n: number, power: number) {
    const P = this.p;
    for (let k = 0; k < n; k++) {
      const i = P.next;
      P.next = (P.next + 1) % MAXP;
      const dir = this.side === "left" ? 1 : -1;
      P.pos.set(
        [
          at.x + (Math.random() - 0.5) * 0.06,
          at.y + (Math.random() - 0.5) * 0.04,
          at.z,
        ],
        i * 3,
      );
      P.vel.set(
        [
          (Math.random() - 0.5) * 1.6 * power + dir * 0.5 * power,
          (0.8 + Math.random() * 1.8) * power,
          (0.4 + Math.random() * 1.4) * power,
        ],
        i * 3,
      );
      P.rot.set(
        [Math.random() * 6, Math.random() * 6, Math.random() * 6],
        i * 3,
      );
      P.spin.set(
        [
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 18,
          (Math.random() - 0.5) * 18,
        ],
        i * 3,
      );
      P.life[i] = 0.7 + Math.random() * 0.8;
    }
  }

  private tearFront(): Vector3 {
    const xf = this.side === "left" ? this.tear : 1 - this.tear;
    const i = Math.round(clamp01(xf) * NX);
    const x = -HW + (i / NX) * W;
    return this.pack.localToWorld(
      new Vector3(x, SEAM[i]!, surfaceZ(x, SEAM[i]!) + 0.02),
    );
  }

  private deformStrip() {
    const lift0 =
      this.mode === "follow" ? clamp01((this.finger - this.tear) * 3) * 0.5 : 0;
    for (let g = 0; g < 2; g++) {
      const geo = this.stripGeos[g]!;
      const orig = this.stripOrig[g]!;
      const pos = geo.getAttribute("position") as BufferAttribute;
      const arr = pos.array as Float32Array;
      for (let k = 0; k < arr.length / 3; k++) {
        const i = k % (NX + 1);
        const x = orig[k * 3]!;
        const y = orig[k * 3 + 1]!;
        const z = orig[k * 3 + 2]!;
        const xf = this.side === "left" ? i / NX : 1 - i / NX;
        const behind = this.tear - xf;
        if (behind <= 0) {
          arr[k * 3] = x;
          arr[k * 3 + 1] = y;
          arr[k * 3 + 2] = z;
          continue;
        }
        const lift = smooth(0, 0.14, behind);
        const dy = y - SEAM[i]!;
        // The flap is pulled up and toward you with its printed face still
        // showing: a fold that eases in behind the tear front, a rise that
        // grows toward the free end, and a slight outward drift.
        const a = Math.min(
          1.05,
          lift * (0.45 + behind * 0.8 + lift0) * (1 + (0.6 * dy) / STRIP_H),
        );
        const rise = lift * behind * (0.32 + lift0 * 0.3);
        arr[k * 3] = x + (this.side === "left" ? -1 : 1) * lift * behind * 0.07;
        arr[k * 3 + 1] = SEAM[i]! + dy * Math.cos(a) + rise;
        arr[k * 3 + 2] = z + dy * Math.sin(a) + lift * behind * 0.22;
      }
      pos.needsUpdate = true;
      geo.computeVertexNormals();
    }
    const torn = Math.round(clamp01(this.tear) * NX) * 6;
    for (const m of this.edges[this.side])
      (m.geometry as BufferGeometry).setDrawRange(0, torn);
  }

  private snap() {
    this.mode = "snapped";
    this.tear = 1;
    this.deformStrip();
    this.snapAt = this.time;
    const dir = this.side === "left" ? 1 : -1;
    this.stripVel.set(dir * 2.4, 4.2, 2.2);
    this.stripSpin.set(2.5, dir * 1.2, -dir * 5);
    this.shake = 1;
    const front = this.pack.localToWorld(new Vector3(0, SEAM_Y, 0.2));
    this.flash.position.copy(front);
    this.flash.material.opacity = 1;
    for (let s = 0; s <= 8; s++) {
      const x = -HW + (s / 8) * W;
      this.spawn(this.pack.localToWorld(new Vector3(x, SEAM_Y, 0.05)), 9, 1.25);
    }
    this.handlers.onSnap();
  }

  private readonly frame = (now: number) => {
    if (this.disposed) return;
    const t = now / 1000;
    const dt = Math.min(1 / 30, this.time ? t - this.time : 1 / 60);
    this.time = t;

    // Adaptive resolution: sustained slow frames drop the DPR once.
    // Below ~24fps (not iOS Low Power Mode's steady 30) means the GPU is struggling.
    if (dt > 1 / 24) this.slowFrames++;
    else this.slowFrames = Math.max(0, this.slowFrames - 1);
    if (this.slowFrames > 45 && this.dpr > 1.25) {
      this.dpr = 1.25;
      this.renderer.setPixelRatio(this.dpr);
      this.renderer.setSize(this.size.w, this.size.h, false);
    }

    // Tilt and idle motion
    this.tilt.x += (this.tiltTarget.x - this.tilt.x) * Math.min(1, dt * 7);
    this.tilt.y += (this.tiltTarget.y - this.tilt.y) * Math.min(1, dt * 7);
    const holding =
      this.mode === "follow" || this.mode === "auto" || this.mode === "snapped";
    this.idleAmt += ((holding ? 0 : 1) - this.idleAmt) * Math.min(1, dt * 5);
    const sway = Math.sin(t * 0.55) * 0.11 * this.idleAmt;
    const nod = Math.sin(t * 0.41 + 1) * 0.045 * this.idleAmt;
    const tension =
      this.mode === "follow"
        ? (this.finger - this.tear) * (this.side === "left" ? -1 : 1)
        : 0;

    // Tear springs
    const prevTear = this.tear;
    if (this.mode === "follow") {
      const k = 900;
      this.tearVel +=
        (k * (this.tearTarget - this.tear) - 2 * Math.sqrt(k) * this.tearVel) *
        dt;
      this.tear = clamp01(this.tear + this.tearVel * dt);
    } else if (this.mode === "spring") {
      const k = 260;
      this.tearVel += (k * (0 - this.tear) - 9 * this.tearVel) * dt;
      this.tear = Math.max(0, this.tear + this.tearVel * dt);
      if (this.tear < 0.002 && Math.abs(this.tearVel) < 0.02) {
        this.tear = 0;
        this.tearVel = 0;
        this.mode = "idle";
      }
    } else if (this.mode === "auto") {
      this.tearVel = Math.max(this.tearVel, 0.6) + dt * 7;
      this.tear = Math.min(1, this.tear + this.tearVel * dt);
      if (this.tear >= 1) this.snap();
    }
    if (this.mode !== "snapped" && (this.tear > 0 || prevTear > 0)) {
      this.deformStrip();
      const delta = this.tear - prevTear;
      if (delta > 0) {
        const n = Math.min(6, Math.floor(delta * 140 + Math.random()));
        if (n > 0) this.spawn(this.tearFront(), n, 0.7);
      }
    }

    // Pack pose
    const s = this.snapAt >= 0 ? t - this.snapAt : -1;
    if (s < 0) {
      // Carousel swap: out the way you swiped, change art off-screen, in
      // from the other side.
      let swapX = 0;
      let swapRot = 0;
      const sw = this.swapping;
      if (sw) {
        sw.t += dt;
        const OUT = 0.2;
        const IN = 0.34;
        if (sw.t < OUT) {
          const e = (sw.t / OUT) ** 2;
          swapX = sw.dir * e * 3.6;
          swapRot = sw.dir * e * 0.7;
        } else {
          if (sw.next) {
            this.setPack(...sw.next);
            sw.next = null;
          }
          const e = 1 - Math.pow(1 - Math.min(1, (sw.t - OUT) / IN), 3);
          swapX = -sw.dir * (1 - e) * 3.6;
          swapRot = -sw.dir * (1 - e) * 0.7;
          if (sw.t >= OUT + IN) this.swapping = null;
        }
      }
      this.pack.rotation.set(
        nod - this.tilt.y * 0.28,
        sway + this.tilt.x * 0.42 + swapRot,
        tension * 0.12,
      );
      this.pack.position.set(
        swapX,
        Math.sin(t * 0.9) * 0.035 * this.idleAmt,
        0,
      );
      this.glow.position.x = swapX;
      this.camera.position.set(0, 0, this.dist.pack);
    } else {
      // Strip flies
      this.stripGroup.position.addScaledVector(this.stripVel, dt);
      this.stripVel.y -= 9 * dt;
      this.stripGroup.rotation.x += this.stripSpin.x * dt;
      this.stripGroup.rotation.y += this.stripSpin.y * dt;
      this.stripGroup.rotation.z += this.stripSpin.z * dt;
      const fade = 1 - clamp01((s - 0.35) / 0.5);
      for (const m of this.stripMats) m.opacity = fade;
      this.stripGroup.visible = fade > 0;

      // Pose settles, pouch is pulled down off the cards, camera dollies to card scale
      const settle = clamp01(s / 0.25);
      this.pack.rotation.x *= 1 - settle;
      this.pack.rotation.y *= 1 - settle;
      this.pack.rotation.z *= 1 - settle;
      const pull = easeInOut(clamp01((s - 0.28) / 1.0));
      this.pack.position.y =
        -pull * (H + 0.6) - Math.pow(clamp01((s - 1.1) / 0.5), 2) * 4;
      const dolly = easeInOut(clamp01((s - 0.2) / 1.1));
      this.camera.position.set(
        0,
        0,
        this.dist.pack + (this.dist.card - this.dist.pack) * dolly,
      );
      this.glow.material.opacity = 0.75 * (1 - pull);

      if (s > 0.25 && this.cards[0]!.parent === this.pack) {
        for (const c of this.cards) this.scene.attach(c);
      }
      // Each card glides to its slot in the DOM stack (top card frontmost)
      this.cards.forEach((c, k) => {
        if (c.parent === this.pack) return;
        const e = easeInOut(
          clamp01((s - 0.3 - (this.cards.length - 1 - k) * 0.04) / 1.05),
        );
        const ty = -k * STACK.stepPx * this.worldPerPx;
        const tz = -k * 0.03;
        const sc = 1 - k * STACK.scale;
        c.position.y += (ty - c.position.y) * e;
        c.position.z += (tz - c.position.z) * e;
        c.position.x *= 1 - e;
        c.rotation.set(
          c.rotation.x * (1 - e),
          c.rotation.y * (1 - e),
          c.rotation.z * (1 - e),
        );
        c.scale.setScalar(1 + (sc - 1) * e);
      });
      if (s > 1.45 && !this.emergedFired) {
        this.emergedFired = true;
        this.handlers.onEmerged();
      }
    }

    // Camera kick
    if (this.shake > 0) {
      this.shake = Math.max(0, this.shake - dt * 3.2);
      const a = this.shake * this.shake * 0.06;
      this.camera.position.x += (Math.random() - 0.5) * a;
      this.camera.position.y += (Math.random() - 0.5) * a;
    }
    this.camera.lookAt(0, 0, 0);

    // Flash
    const fm = this.flash.material;
    if (fm.opacity > 0) {
      fm.opacity = Math.max(0, fm.opacity - dt * 2.4);
      const sc = 0.4 + (1 - fm.opacity) * 5;
      this.flash.scale.set(sc * 1.6, sc, 1);
    }

    // Light follows tilt so the specular sweeps across the foil
    this.key.position.set(
      2 - this.tilt.x * 4 - sway * 8,
      3 + this.tilt.y * 3,
      5,
    );
    this.glow.position.y = this.pack.position.y;

    // Flecks
    const P = this.p;
    const m4 = new Matrix4();
    const q = new Quaternion();
    const o = new Object3D();
    let live = false;
    for (let i = 0; i < MAXP; i++) {
      if (P.life[i]! <= 0) continue;
      live = true;
      P.life[i]! -= dt;
      P.vel[i * 3 + 1]! -= 7 * dt;
      for (let a = 0; a < 3; a++) {
        P.vel[i * 3 + a]! *= 1 - dt * 0.6;
        P.pos[i * 3 + a]! += P.vel[i * 3 + a]! * dt;
        P.rot[i * 3 + a]! += P.spin[i * 3 + a]! * dt;
      }
      const sc = P.life[i]! > 0 ? Math.min(1, P.life[i]! * 3) : 0;
      o.position.set(P.pos[i * 3]!, P.pos[i * 3 + 1]!, P.pos[i * 3 + 2]!);
      o.rotation.set(P.rot[i * 3]!, P.rot[i * 3 + 1]!, P.rot[i * 3 + 2]!);
      q.setFromEuler(o.rotation);
      m4.compose(o.position, q, new Vector3(sc, sc, sc));
      this.particles.setMatrixAt(i, m4);
    }
    if (live) this.particles.instanceMatrix.needsUpdate = true;

    this.renderer.render(this.scene, this.camera);
  };
}
