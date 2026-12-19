// Procedural, tileable surface patterns (drawn on a 512px canvas, cached): tile layouts, wood, stucco, stone, brick, siding.
// No image files or licenses involved. `tile` = meters one texture repeat covers, so patterns stay true to scale on any wall / floor.
import * as THREE from 'three';

type Draw = (g: CanvasRenderingContext2D, N: number, rnd: () => number) => void;
export interface Pattern { label: string; color: string; tile: number; rough: number; draw: Draw; wall?: boolean; floor?: boolean }
const shade = (hex: string, k: number) => { const c = new THREE.Color(hex); const t = k >= 0 ? new THREE.Color('#ffffff') : new THREE.Color('#000000'); return '#' + c.lerp(t, Math.abs(k)).getHexString(); };
const grout = (g: CanvasRenderingContext2D, c: string, w: number) => { g.strokeStyle = c; g.lineWidth = w; };
function tiles(base: string, gr: string, cols: number, rows: number, offset: number, vary = 0.06): Draw { return (g, N, r) => { const tw = N / cols, th = N / rows; for (let y = 0; y < rows; y++) for (let x = -1; x < cols + 1; x++) { const ox = (y % 2) * offset * tw; g.fillStyle = shade(base, (r() - 0.5) * vary * 2); g.fillRect(x * tw + ox, y * th, tw, th); } grout(g, gr, 4); for (let y = 0; y <= rows; y++) { g.beginPath(); g.moveTo(0, y * th); g.lineTo(N, y * th); g.stroke(); } for (let y = 0; y < rows; y++) for (let x = 0; x <= cols + 1; x++) { const ox = (y % 2) * offset * tw; g.beginPath(); g.moveTo(x * tw + ox, y * th); g.lineTo(x * tw + ox, (y + 1) * th); g.stroke(); } }; }
function planks(base: string, rows: number, grain = true): Draw { return (g, N, r) => { const th = N / rows; for (let y = 0; y < rows; y++) { const L = N / (1 + Math.floor(r() * 2)); const off = r() * N; for (let x = -1; x < N / L + 1; x++) { g.fillStyle = shade(base, (r() - 0.5) * 0.22); g.fillRect(off % L + x * L - L, y * th, L, th); if (grain) { g.strokeStyle = 'rgba(60,35,15,0.12)'; g.lineWidth = 1; for (let k = 0; k < 6; k++) { g.beginPath(); const yy = y * th + r() * th; g.moveTo(off % L + x * L - L, yy); g.bezierCurveTo(x * L, yy + 3, x * L + L / 2, yy - 3, off % L + x * L, yy); g.stroke(); } } g.fillStyle = 'rgba(40,25,10,0.45)'; g.fillRect(off % L + x * L - L, y * th, 2, th); } g.fillStyle = grain ? 'rgba(40,25,10,0.5)' : 'rgba(60,55,45,0.55)'; g.fillRect(0, y * th, N, grain ? 2 : 4); if (!grain) { g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(0, y * th + 4, N, 2); } } }; }
const herring: Draw = (g, N, r) => { const base = '#b98a5a'; const u = N / 8; g.fillStyle = shade(base, -0.2); g.fillRect(0, 0, N, N); for (let k = -16; k < 24; k++) for (let j = -4; j < 12; j++) { const x = k * u, y = j * 2 * u + k * u; for (const vert of [0, 1]) { g.save(); g.translate(vert ? x + u : x, vert ? y : y); g.fillStyle = shade(base, (r() - 0.5) * 0.25); if (vert) { g.fillRect(0, 0, u - 2, 2 * u - 2); } else { g.fillRect(0, u, 2 * u - 2, u - 2); } g.restore(); } } };
const diag: Draw = (g, N, r) => { g.fillStyle = '#bfb8ab'; g.fillRect(0, 0, N, N); g.save(); g.translate(N / 2, N / 2); g.rotate(Math.PI / 4); const t = N / 2 / Math.SQRT2 * Math.SQRT2 / 2 * 1.0; const s = N * Math.SQRT2 / 4; for (let a = -4; a < 4; a++) for (let b = -4; b < 4; b++) { g.fillStyle = shade('#e7e1d6', (r() - 0.5) * 0.08); g.fillRect(a * s + 2, b * s + 2, s - 4, s - 4); } g.restore(); void t; };
const stucco: Draw = (g, N, r) => { g.fillStyle = '#ece5d8'; g.fillRect(0, 0, N, N); for (let k = 0; k < 9000; k++) { const v = r(); g.fillStyle = v > 0.5 ? 'rgba(255,255,255,0.3)' : 'rgba(90,80,60,0.2)'; const s = 1 + r() * 3; g.fillRect(r() * N, r() * N, s, s); } };
const stone: Draw = (g, N, r) => { g.fillStyle = '#5d564d'; g.fillRect(0, 0, N, N); let y = 0; while (y < N) { const h = N / 10 + r() * N / 12; let x = -r() * 60; while (x < N) { const w = N / 6 + r() * N / 5; g.fillStyle = shade(['#a39686', '#8d8276', '#b8ab98', '#776c60'][Math.floor(r() * 4)], (r() - 0.5) * 0.15); g.beginPath(); g.roundRect(x + 3, y + 3, w - 6, h - 6, 6); g.fill(); x += w; } y += h; } };
const brick: Draw = (g, N, r) => tiles('#a5533b', '#e2dacb', 4, 12, 0.5, 0.22)(g, N, r);
const siding: Draw = (g, N, r) => { const n = 8; for (let k = 0; k < n; k++) { const y = k * N / n; const gr = g.createLinearGradient(0, y, 0, y + N / n); gr.addColorStop(0, '#f4f1ea'); gr.addColorStop(0.85, '#e4dfd4'); gr.addColorStop(1, '#a9a397'); g.fillStyle = gr; g.fillRect(0, y, N, N / n); } void r; };
const travP: Draw = (g, N, r) => { g.fillStyle = '#cdbfa6'; g.fillRect(0, 0, N, N); const U = N / 4; const lay = [[0, 0, 2, 2], [2, 0, 1, 1], [3, 0, 1, 1], [2, 1, 2, 1], [0, 2, 1, 2], [1, 2, 1, 1], [1, 3, 1, 1], [2, 2, 2, 2]]; for (const [x, y, w, h] of lay) { g.fillStyle = shade('#e6d8bf', (r() - 0.5) * 0.12); g.fillRect(x * U + 2, y * U + 2, w * U - 4, h * U - 4); for (let k = 0; k < 40; k++) { g.fillStyle = 'rgba(150,120,80,0.15)'; g.fillRect(x * U + r() * w * U, y * U + r() * h * U, 2 + r() * 10, 1); } } };

const concreteP: Draw = (g, N, r) => { g.fillStyle = '#b4b3ad'; g.fillRect(0, 0, N, N); for (let k = 0; k < 7000; k++) { g.fillStyle = r() > 0.5 ? 'rgba(255,255,255,0.16)' : 'rgba(40,40,40,0.13)'; g.fillRect(r() * N, r() * N, 1 + r() * 2, 1 + r() * 2); } g.strokeStyle = 'rgba(60,60,58,0.55)'; g.lineWidth = 3; g.strokeRect(1.5, 1.5, N - 3, N - 3); };
const stampedP: Draw = (g, N, r) => { g.fillStyle = '#a98f7a'; g.fillRect(0, 0, N, N); const U = N / 4; for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { g.fillStyle = shade(['#b39a84', '#a2866f', '#9a7f69'][(x + y * 2) % 3], (r() - 0.5) * 0.12); g.fillRect(x * U + 3, y * U + 3, U - 6, U - 6); } g.strokeStyle = '#6e5a4a'; g.lineWidth = 5; for (let k = 0; k <= 4; k++) { g.beginPath(); g.moveTo(k * U, 0); g.lineTo(k * U, N); g.moveTo(0, k * U); g.lineTo(N, k * U); g.stroke(); } };
export const PATTERNS: Record<string, Pattern> = {
  herringbone: { label: 'Herringbone wood', color: '#b98a5a', tile: 1.2, rough: 0.55, draw: herring, floor: true, wall: true },
  plankoak: { label: 'Wide-plank oak', color: '#c39a6b', tile: 2.4, rough: 0.6, draw: planks('#c39a6b', 6), floor: true, wall: true },
  tilestraight: { label: 'Straight tile 24"', color: '#e6e1d8', tile: 1.22, rough: 0.35, draw: tiles('#ece8e0', '#756d5f', 2, 2, 0, 0.08), floor: true, wall: true },
  tileoffset: { label: 'Offset tile 12x24', color: '#d9d5cc', tile: 1.22, rough: 0.35, draw: tiles('#dedad1', '#6e675c', 2, 4, 0.5, 0.09), floor: true, wall: true },
  diagonal: { label: 'Diagonal tile', color: '#e7e1d6', tile: 0.86, rough: 0.35, draw: diag, floor: true, wall: true },
  travpav: { label: 'Travertine pavers (French)', color: '#e6d8bf', tile: 1.6, rough: 0.8, draw: travP, floor: true },
  subway: { label: 'Subway tile', color: '#f5f5f2', tile: 0.6, rough: 0.2, draw: tiles('#f7f7f4', '#9b978e', 4, 8, 0.5, 0.03), wall: true },
  stucco: { label: 'Textured stucco', color: '#ece5d8', tile: 1.5, rough: 0.95, draw: stucco, wall: true },
  stone: { label: 'Stacked stone', color: '#a39686', tile: 1.4, rough: 0.95, draw: stone, wall: true },
  brick: { label: 'Brick (running bond)', color: '#a5533b', tile: 0.8, rough: 0.9, draw: brick, wall: true },
  siding: { label: 'Lap siding', color: '#efebe3', tile: 1.2, rough: 0.7, draw: siding, wall: true },
  concrete: { label: 'Broom-finish concrete', color: '#b4b3ad', tile: 3.05, rough: 0.9, draw: concreteP },
  stamped: { label: 'Stamped concrete (ashlar)', color: '#a98f7a', tile: 2.4, rough: 0.85, draw: stampedP },
  shiplap: { label: 'Shiplap', color: '#f4f1ea', tile: 1.2, rough: 0.7, draw: planks('#f4f1ea', 8, false), wall: true },
};
const texCache = new Map<string, THREE.CanvasTexture>(); const bumpCache = new Map<string, THREE.CanvasTexture>(); const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function patternTex(key: string): THREE.CanvasTexture | null {
  const P = PATTERNS[key]; if (!P) return null; const hit = texCache.get(key); if (hit) return hit;
  const N = 512, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d')!; let s = 1234567; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; P.draw(g, N, rnd);
  const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / P.tile, 1 / P.tile); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.userData.keep = true; texCache.set(key, t); return t;
}
/** Shared material for a pattern (tinted by `tint` for paintable ones). Marked keep so rebuilds don't dispose it. */
/** Procedural luminance bump map derived from the pattern canvas so tile grout, stone, brick and wood catch grazing light. */
export function patternBump(key: string): THREE.CanvasTexture | null {
  const P = PATTERNS[key]; if (!P) return null; const hit = bumpCache.get(key); if (hit) return hit;
  const src = patternTex(key)?.image as HTMLCanvasElement | undefined; if (!src) return null;
  const N = src.width, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d')!;
  g.drawImage(src, 0, 0); const id = g.getImageData(0, 0, N, N), d = id.data;
  for (let k = 0; k < d.length; k += 4) { const l = Math.round(0.299 * d[k] + 0.587 * d[k + 1] + 0.114 * d[k + 2]); d[k] = d[k + 1] = d[k + 2] = l; d[k + 3] = 255; }
  g.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / P.tile, 1 / P.tile); t.anisotropy = 4; t.userData.keep = true; bumpCache.set(key, t); return t;
}
export function patternMat(key: string, floor = false): THREE.MeshStandardMaterial | null {
  const P = PATTERNS[key]; if (!P) return null; const mk = key + (floor ? '|f' : ''); const hit = matCache.get(mk); if (hit) return hit;
  const bs = /stone|brick|stucco|travpav|stamped/.test(key) ? 0.022 : 0.01;
  const m = new THREE.MeshStandardMaterial({ map: patternTex(key), bumpMap: patternBump(key), bumpScale: bs, roughness: P.rough, side: floor ? THREE.DoubleSide : THREE.FrontSide, ...(floor ? { polygonOffset: true, polygonOffsetFactor: -1 } : {}) }); m.userData.keep = true; matCache.set(mk, m); return m;
}
/** Rewrite a BoxGeometry's UVs in meters (s along the wall, y up) so patterns keep their real size. */
export function meterUV(geo: THREE.BufferGeometry, s0: number, y0: number) {
  const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
  for (let k = 0; k < p.count; k++) { const nx = Math.abs(n.getX(k)), ny = Math.abs(n.getY(k)); const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
    if (ny > 0.5) uv.setXY(k, x + s0, z); else if (nx > 0.5) uv.setXY(k, z, y + y0); else uv.setXY(k, (n.getZ(k) > 0 ? 1 : -1) * (x + s0), y + y0); }
  uv.needsUpdate = true;
}
export const wallPatterns = () => Object.entries(PATTERNS).filter(([, p]) => p.wall);
