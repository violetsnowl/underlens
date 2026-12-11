/**
 * 点阵图引擎：在圆里随机密排圆点，遇到字形边界就收小，让字的边缘自然清晰。
 * 坐标系以圆心为原点、圆半径为 1；绘制时再乘画布半径。
 */

/** 圆点让出的位置，用来嵌入一颗真正的按钮 */
export interface PlateHole {
  x: number;
  y: number;
  r: number;
}

export interface PlateScene {
  /** 藏在图里的字；null 表示没有字 */
  glyph: string | null;
  field: string[];
  figure: string[];
  /** 尚未上色的点用的颜色 */
  blank: string[];
  /** 从圆心向外已上色的面积比例，1 为全部上色 */
  reveal: number;
  hole: PlateHole | null;
  /** 圆点粗细的倍数，图越小颗粒应越粗 */
  grain: number;
}

interface PackedDot {
  x: number;
  y: number;
  r: number;
  inside: boolean;
  u: number;
  w: number;
}

type Rgb = readonly [number, number, number];

interface Particle {
  x: number;
  y: number;
  r: number;
  c: Rgb;
  fromX: number;
  fromY: number;
  fromR: number;
  fromC: Rgb;
  toX: number;
  toY: number;
  toR: number;
  toC: Rgb;
  delay: number;
}

const GLYPH_FONT = '"UnderLens Sans", "Noto Sans SC", "Microsoft YaHei UI", sans-serif';
const GLYPH_WEIGHT = 800;
const GLYPH_SIZE = 1.34;
const FIELD_RES = 320;
const R_MIN = 0.0062;
const R_MAX = 0.0215;
const GAP = 0.003;
const TRIES = 90000;
const MOVE_MS = 780;
const SPREAD_MS = 520;
const LENS_RADIUS = 0.26;
const LENS_POWER = 0.62;
const FAR = 1e20;

function createRandom(seed: number): () => number {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 一维平方距离变换（Felzenszwalb & Huttenlocher） */
function distance1d(f: Float64Array, d: Float64Array, v: Int32Array, z: Float64Array, n: number) {
  v[0] = 0;
  z[0] = -FAR;
  z[1] = FAR;
  for (let q = 1, k = 0; q < n; q++) {
    let s: number;
    do {
      const r = v[k];
      s = (f[q] - f[r] + q * q - r * r) / (q - r) / 2;
    } while (s <= z[k] && --k > -1);
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = FAR;
  }
  for (let q = 0, k = 0; q < n; q++) {
    while (z[k + 1] < q) k++;
    const r = v[k];
    d[q] = f[r] + (q - r) * (q - r);
  }
}

function distance2d(grid: Float64Array, n: number) {
  const f = new Float64Array(n);
  const d = new Float64Array(n);
  const v = new Int32Array(n);
  const z = new Float64Array(n + 1);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) f[y] = grid[y * n + x];
    distance1d(f, d, v, z, n);
    for (let y = 0; y < n; y++) grid[y * n + x] = d[y];
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) f[x] = grid[y * n + x];
    distance1d(f, d, v, z, n);
    for (let x = 0; x < n; x++) grid[y * n + x] = Math.sqrt(d[x]);
  }
}

/** 字形的有符号距离：正值在笔画内，负值在笔画外 */
function buildGlyphField(glyph: string): (x: number, y: number) => number {
  const n = FIELD_RES;
  const canvas = document.createElement('canvas');
  canvas.width = n;
  canvas.height = n;
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.font = `${GLYPH_WEIGHT} ${Math.round((GLYPH_SIZE * n) / 2)}px ${GLYPH_FONT}`;
  const m = ctx.measureText(glyph);
  ctx.fillText(
    glyph,
    n / 2 + (m.actualBoundingBoxLeft - m.actualBoundingBoxRight) / 2,
    n / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2
  );
  const pixels = ctx.getImageData(0, 0, n, n).data;
  const toInk = new Float64Array(n * n);
  const toBlank = new Float64Array(n * n);
  for (let i = 0; i < n * n; i++) {
    const ink = pixels[i * 4 + 3] > 127;
    toInk[i] = ink ? 0 : FAR;
    toBlank[i] = ink ? FAR : 0;
  }
  distance2d(toInk, n);
  distance2d(toBlank, n);
  const signed = new Float32Array(n * n);
  for (let i = 0; i < signed.length; i++) signed[i] = (toBlank[i] - toInk[i]) * (2 / n);
  const clamp = (v: number) => Math.min(n - 1, Math.max(0, v | 0));
  return (x, y) => signed[clamp(((y + 1) / 2) * n) * n + clamp(((x + 1) / 2) * n)];
}

/** 先撒大点，再逐轮用小点填缝 */
const PASSES = [
  { scale: 1, share: 0.16 },
  { scale: 0.78, share: 0.2 },
  { scale: 0.58, share: 0.26 },
  { scale: 0.42, share: 0.38 },
];

function packDots(glyph: string | null, hole: PlateHole | null, grain: number): PackedDot[] {
  const random = createRandom(glyph ? 11 : 3);
  const signedDistance = glyph ? buildGlyphField(glyph) : null;
  const rMin = R_MIN * grain;
  const rMax = R_MAX * grain;
  const gap = GAP * grain;
  const cell = rMax * 2 + gap;
  const cols = Math.ceil(2 / cell) + 3;
  const head = new Int32Array(cols * cols).fill(-1);
  const next: number[] = [];
  const dots: PackedDot[] = [];

  for (const pass of PASSES) {
    const top = Math.max(rMin, rMax * pass.scale);
    const floor = Math.max(rMin, top * 0.62);
    const tries = Math.round((TRIES * pass.share) / grain);
    for (let t = 0; t < tries; t++) {
      const angle = random() * Math.PI * 2;
      const dist = Math.sqrt(random());
      const x = Math.cos(angle) * dist;
      const y = Math.sin(angle) * dist;
      let r = Math.min(top, 1 - dist);
      if (r < floor) continue;
      let inside = false;
      if (signedDistance) {
        const s = signedDistance(x, y);
        inside = s > 0;
        r = Math.min(r, Math.abs(s) / 0.75);
      }
      if (hole) r = Math.min(r, Math.hypot(x - hole.x, y - hole.y) - hole.r - gap * 2.5);
      if (r < floor) continue;

      const cx = (((x + 1) / cell) | 0) + 1;
      const cy = (((y + 1) / cell) | 0) + 1;
      for (let gy = cy - 1; gy <= cy + 1 && r >= floor; gy++) {
        for (let gx = cx - 1; gx <= cx + 1 && r >= floor; gx++) {
          for (let i = head[gy * cols + gx]; i >= 0; i = next[i]) {
            const o = dots[i];
            const room = Math.hypot(o.x - x, o.y - y) - o.r - gap;
            if (room < r) r = room;
          }
        }
      }
      if (r < floor) continue;

      next.push(head[cy * cols + cx]);
      head[cy * cols + cx] = dots.length;
      dots.push({ x, y, r, inside, u: random(), w: random() });
    }
  }
  return dots;
}

const packCache = new Map<string, PackedDot[]>();

function getPack(glyph: string | null, hole: PlateHole | null, grain = 1): PackedDot[] {
  const key = `${glyph ?? ''}|${grain}|${hole ? `${hole.x},${hole.y},${hole.r}` : ''}`;
  let pack = packCache.get(key);
  if (!pack) {
    pack = packDots(glyph, hole, grain);
    packCache.set(key, pack);
  }
  return pack;
}

/** 等字体就绪后再取字形，否则会拿回退字体的轮廓 */
export async function loadPlateGlyphs(glyphs: string): Promise<void> {
  await document.fonts.load(`${GLYPH_WEIGHT} 100px ${GLYPH_FONT}`, glyphs).catch(() => undefined);
}

/** 趁空闲把可能用到的排布先算好，切换时就不会卡顿 */
export function warmPlates(glyphs: string[], hole: PlateHole | null): () => void {
  let cancelled = false;
  const queue = [...glyphs];
  const step = () => {
    if (cancelled) return;
    const glyph = queue.shift();
    if (!glyph) return;
    getPack(glyph, hole);
    window.setTimeout(step, 60);
  };
  const timer = window.setTimeout(step, 400);
  return () => {
    cancelled = true;
    window.clearTimeout(timer);
  };
}

const colorCache = new Map<string, Rgb>();

function toRgb(hex: string): Rgb {
  let rgb = colorCache.get(hex);
  if (!rgb) {
    const n = parseInt(hex.slice(1), 16);
    rgb = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    colorCache.set(hex, rgb);
  }
  return rgb;
}

/** 把底色略微压深，作为「还没看清」的点 */
export function deriveBlank(ground: string): string[] {
  const [r, g, b] = toRgb(ground);
  return [0.93, 0.9, 0.955].map(
    (k) =>
      `#${[r, g, b]
        .map((v) => Math.round(v * k).toString(16).padStart(2, '0'))
        .join('')}`
  );
}

function pick(list: string[], u: number): string {
  return list[Math.min(list.length - 1, Math.floor(u * list.length))];
}

function colorOf(dot: PackedDot, scene: PlateScene, mixed: string[]): string {
  if (scene.reveal <= 0) return pick(scene.blank, dot.u);
  if (scene.reveal < 1) {
    // 边界加一点抖动，像晕染开而不是一条硬边
    const edge = Math.hypot(dot.x, dot.y) + (dot.w - 0.5) * 0.16;
    if (edge > Math.sqrt(scene.reveal) * 1.04) return pick(scene.blank, dot.u);
  }
  if (!scene.glyph) return pick(mixed, dot.u);
  return pick(dot.inside ? scene.figure : scene.field, dot.u);
}

const easeOutQuint = (t: number) => 1 - (1 - t) ** 5;

export class PlateEngine {
  private ctx: CanvasRenderingContext2D;
  private radius = 0;
  private particles: Particle[] = [];
  private startedAt = 0;
  private duration = 0;
  private frame = 0;
  private lens = { x: 0, y: 0, tx: 0, ty: 0, power: 0, target: 0 };

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  /** minRatio 用于要打印的小图，避免屏幕倍率为 1 时印出来发虚 */
  resize(cssSize: number, minRatio = 1) {
    const ratio = Math.max(minRatio, Math.min(2, window.devicePixelRatio || 1));
    const size = Math.round(cssSize * ratio);
    if (!size || size === this.radius * 2) return;
    this.canvas.width = size;
    this.canvas.height = size;
    this.radius = size / 2;
    if (!this.frame) this.draw();
  }

  /** 切换到新画面：就近把旧点挪成新点，多出来的长出来，没用上的缩回去 */
  setScene(scene: PlateScene, animate: boolean, origin: { x: number; y: number } = { x: 0, y: 0 }) {
    const pack = getPack(scene.glyph, scene.hole, scene.grain);
    const mixed = [...scene.field, ...scene.figure];
    const cell = 0.06;
    const cols = Math.ceil(2 / cell) + 3;
    const buckets: number[][] = Array.from({ length: cols * cols }, () => []);
    const cellOf = (v: number) => Math.min(cols - 2, Math.max(1, Math.floor((v + 1) / cell) + 1));
    const old = this.particles.filter((p) => p.r > 0.0004);
    old.forEach((p, i) => buckets[cellOf(p.y) * cols + cellOf(p.x)].push(i));

    const nextParticles: Particle[] = pack.map((dot) => {
      const color = toRgb(colorOf(dot, scene, mixed));
      const cx = cellOf(dot.x);
      const cy = cellOf(dot.y);
      let best = -1;
      let bestBucket: number[] | null = null;
      let bestAt = -1;
      let bestDist = cell * cell;
      for (let gy = cy - 1; gy <= cy + 1; gy++) {
        for (let gx = cx - 1; gx <= cx + 1; gx++) {
          const bucket = buckets[gy * cols + gx];
          for (let i = 0; i < bucket.length; i++) {
            const o = old[bucket[i]];
            const d = (o.x - dot.x) ** 2 + (o.y - dot.y) ** 2;
            if (d < bestDist) {
              bestDist = d;
              best = bucket[i];
              bestBucket = bucket;
              bestAt = i;
            }
          }
        }
      }
      if (bestBucket) bestBucket.splice(bestAt, 1);
      const source = best >= 0 ? old[best] : null;
      const spread = Math.min(1, Math.hypot(dot.x - origin.x, dot.y - origin.y) / 1.6);
      return {
        x: source?.x ?? dot.x,
        y: source?.y ?? dot.y,
        r: source?.r ?? 0,
        c: source?.c ?? color,
        fromX: source?.x ?? dot.x,
        fromY: source?.y ?? dot.y,
        fromR: source?.r ?? 0,
        fromC: source?.c ?? color,
        toX: dot.x,
        toY: dot.y,
        toR: dot.r,
        toC: color,
        delay: (spread * 0.78 + dot.w * 0.22) * SPREAD_MS,
      };
    });

    for (const bucket of buckets) {
      for (const i of bucket) {
        const o = old[i];
        const spread = Math.min(1, Math.hypot(o.x - origin.x, o.y - origin.y) / 1.6);
        nextParticles.push({
          ...o,
          fromX: o.x,
          fromY: o.y,
          fromR: o.r,
          fromC: o.c,
          toX: o.x,
          toY: o.y,
          toR: 0,
          toC: o.c,
          delay: spread * SPREAD_MS * 0.6,
        });
      }
    }

    this.particles = nextParticles;
    if (animate) {
      this.startedAt = performance.now();
      this.duration = MOVE_MS + SPREAD_MS;
      this.start();
    } else {
      this.duration = 0;
      this.settle();
      this.draw();
    }
  }

  /** 指针当作透镜：靠近的点被放大并轻轻推开。坐标为图内坐标，null 表示移开 */
  setPointer(point: { x: number; y: number } | null) {
    if (point) {
      this.lens.tx = point.x;
      this.lens.ty = point.y;
      if (this.lens.power < 0.02) {
        this.lens.x = point.x;
        this.lens.y = point.y;
      }
      this.lens.target = LENS_POWER;
    } else {
      this.lens.target = 0;
    }
    this.start();
  }

  destroy() {
    cancelAnimationFrame(this.frame);
    this.frame = 0;
  }

  private start() {
    if (!this.frame) this.frame = requestAnimationFrame(this.tick);
  }

  private settle() {
    this.particles = this.particles.filter((p) => p.toR > 0);
    for (const p of this.particles) {
      p.x = p.toX;
      p.y = p.toY;
      p.r = p.toR;
      p.c = p.toC;
    }
  }

  private tick = (now: number) => {
    this.frame = 0;
    const moving = this.duration > 0;
    if (moving) {
      const elapsed = now - this.startedAt;
      if (elapsed >= this.duration) {
        this.duration = 0;
        this.settle();
      } else {
        for (const p of this.particles) {
          const t = Math.min(1, Math.max(0, (elapsed - p.delay) / MOVE_MS));
          const e = easeOutQuint(t);
          p.x = p.fromX + (p.toX - p.fromX) * e;
          p.y = p.fromY + (p.toY - p.fromY) * e;
          p.r = p.fromR + (p.toR - p.fromR) * e;
          p.c =
            e >= 1
              ? p.toC
              : [
                  p.fromC[0] + (p.toC[0] - p.fromC[0]) * e,
                  p.fromC[1] + (p.toC[1] - p.fromC[1]) * e,
                  p.fromC[2] + (p.toC[2] - p.fromC[2]) * e,
                ];
        }
      }
    }

    const lens = this.lens;
    lens.power += (lens.target - lens.power) * 0.14;
    lens.x += (lens.tx - lens.x) * 0.22;
    lens.y += (lens.ty - lens.y) * 0.22;
    const lensBusy =
      Math.abs(lens.target - lens.power) > 0.004 ||
      (lens.power > 0.01 && Math.hypot(lens.tx - lens.x, lens.ty - lens.y) > 0.0015);
    if (!lensBusy && lens.target === 0) lens.power = 0;

    this.draw();
    if (this.duration > 0 || lensBusy) this.start();
  };

  private draw() {
    const { ctx, radius: R, lens } = this;
    if (!R) return;
    ctx.clearRect(0, 0, R * 2, R * 2);
    let lastColor: Rgb | null = null;
    for (const p of this.particles) {
      let { x, y, r } = p;
      if (r <= 0.0004) continue;
      if (lens.power > 0.01) {
        const dx = x - lens.x;
        const dy = y - lens.y;
        const d = Math.hypot(dx, dy);
        if (d < LENS_RADIUS) {
          const q = d / LENS_RADIUS;
          const bend = (1 + lens.power) / (1 + lens.power * q);
          x = lens.x + dx * bend;
          y = lens.y + dy * bend;
          // 中心放大；靠近镜片边缘处点距被压缩，点也略收小，避免叠在一起
          r *= 1 + lens.power * ((1 - q) ** 1.4 - 1.3 * q * q * (1 - q));
        }
      }
      if (p.c !== lastColor) {
        ctx.fillStyle = `rgb(${p.c[0] | 0},${p.c[1] | 0},${p.c[2] | 0})`;
        lastColor = p.c;
      }
      ctx.beginPath();
      ctx.arc(R + x * R, R + y * R, r * R, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
