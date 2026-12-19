// Lazy catalog thumbnails: one small offscreen WebGL renderer draws each item's procedural 3D model once, cached as an image URL.
import * as THREE from 'three';
import { buildItem } from './catalog3d';
import { openingParts } from './openings3d';
import { CAT_BY_KEY, OPENING_BY_KEY, MATS } from './catalog';

const SZ = 160; const cache = new Map<string, string>(); let R: THREE.WebGLRenderer | null = null; let failed = false;
const queue: { key: string; img: HTMLImageElement }[] = []; let busy = false;
let io: IntersectionObserver | null = null;
// faster thumbnails: one reused scene, async WebP blobs instead of PNG data URLs, a persistent Cache Storage copy (instant on the next visit),
// time-sliced drawing, and idle pre-drawing of the rest of the open list so scrolling finds them ready.
const CACHE = 'p3d-thumbs-2'; const store: Promise<Cache | null> = (typeof caches !== 'undefined' ? caches.open(CACHE).catch(() => null) : Promise.resolve(null));
const later = new Set<string>(); let idleOn = false;
function sig(key: string) { const it: any = CAT_BY_KEY[key] || OPENING_BY_KEY[key]; const s = JSON.stringify(it ? [it.shape, it.w, it.d, it.h, it.color, it.finish, it.mset, it.init, it.width, it.height, it.sill, it.style, it.kind] : key); let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
const reqFor = (key: string) => new Request(`${location.origin}/__p3d_thumb/${encodeURIComponent(key)}-${sig(key)}`);

function renderer() {
  if (R || failed) return R; try { const cv = document.createElement('canvas'); cv.width = cv.height = SZ; R = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: true }); R.setPixelRatio(1); R.setSize(SZ, SZ, false); R.outputColorSpace = THREE.SRGBColorSpace; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1.05; } catch { failed = true; } return R;
}
function disposeTree(o: THREE.Object3D) { o.traverse((m: any) => { m.geometry?.dispose?.(); }); }

/** The 3D model for one catalog key (object or opening), centred at the origin. */
export function modelFor(key: string): THREE.Object3D | null {
  const it = CAT_BY_KEY[key];
  if (it) { const ms = MATS[it.mset || '']?.[0]; const g = buildItem(it.shape, it.w, it.d, it.h, it.color, it.finish, { top: ms?.top, water: ms?.water, shape: it.init?.shape, spa: it.init?.spa, sink: it.init?.sink }); return g; }
  const op = OPENING_BY_KEY[key]; if (!op) return null;
  const g = new THREE.Group(); const t = 0.15, H = Math.max(2.44, op.sill + op.height + 0.3), W = op.width + 0.8;
  const wm = new THREE.MeshStandardMaterial({ color: '#ece6da', roughness: 0.9 });
  const bx = (x0: number, x1: number, y0: number, y1: number) => { if (x1 - x0 < 1e-3 || y1 - y0 < 1e-3) return; const m = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, y1 - y0, t), wm); m.position.set((x0 + x1) / 2, (y0 + y1) / 2, 0); g.add(m); };
  const top = op.sill + op.height; bx(-W / 2, -op.width / 2, 0, H); bx(op.width / 2, W / 2, 0, H); bx(-op.width / 2, op.width / 2, top, H); if (op.sill > 0) bx(-op.width / 2, op.width / 2, 0, op.sill);
  const o: any = { id: '', kind: op.kind, style: op.style, wallId: '', t: 0, width: op.width, height: op.height, sill: op.sill, flip: false, hingeRight: false };
  for (const p of openingParts(o, t, H, false)) g.add(p); return g;
}

let SC: { sc: THREE.Scene; cam: THREE.PerspectiveCamera } | null = null;
function scene() { if (SC) return SC; const sc = new THREE.Scene();
  const bg = document.createElement('canvas'); bg.width = 4; bg.height = 128; const g = bg.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 0, 128); gr.addColorStop(0, '#eef1f5'); gr.addColorStop(1, '#dde2e8'); g.fillStyle = gr; g.fillRect(0, 0, 4, 128);
  const bt = new THREE.CanvasTexture(bg); bt.colorSpace = THREE.SRGBColorSpace; sc.background = bt;
  sc.add(new THREE.HemisphereLight('#ffffff', '#9a9488', 1.8)); const dl = new THREE.DirectionalLight('#fffdf8', 2.8); dl.position.set(3, 6, 4); sc.add(dl); const dl2 = new THREE.DirectionalLight('#dde6ff', 0.85); dl2.position.set(-4, 2, -3); sc.add(dl2);
  return (SC = { sc, cam: new THREE.PerspectiveCamera(30, 1, 0.01, 100) }); }
/** Render one item into the shared canvas. Returns false when there is nothing to draw. */
function drawTo(key: string): boolean {
  const r = renderer(); if (!r) return false; const { sc, cam } = scene();
  const m = modelFor(key); if (!m) return false; sc.add(m); const box = new THREE.Box3().setFromObject(m); if (box.isEmpty()) { sc.remove(m); return false; }
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()); const rad = Math.max(0.05, s.length() / 2);
  const it = CAT_BY_KEY[key]; const op = !it; const flat = !op && s.y < 0.25 * Math.max(s.x, s.z);
  let tile: THREE.Mesh | null = null;
  if (it?.ceiling && flat) { tile = new THREE.Mesh(new THREE.BoxGeometry(s.x * 1.12, 0.02, s.z * 1.12), new THREE.MeshStandardMaterial({ color: '#cfd5dc', roughness: 0.9 })); tile.position.set(c.x, box.max.y + 0.015, c.z); sc.add(tile); }
  const restored: [any, any, any][] = [];
  m.traverse((o: any) => { const mt = o.material; if (!o.isMesh || !mt || Array.isArray(mt)) return; if (mt.map && (!mt.map.image || !mt.map.image.width)) { restored.push([mt, mt.map, mt.normalMap]); mt.map = null; mt.normalMap = null; mt.needsUpdate = true; } });
  cam.near = rad / 50; cam.far = rad * 50; cam.updateProjectionMatrix();
  const dir = op ? new THREE.Vector3(0.35, 0.12, 1) : (it?.ceiling && flat) ? new THREE.Vector3(0.45, -1.5, 0.85) : flat ? new THREE.Vector3(0.7, 1.5, 1) : new THREE.Vector3(0.9, 0.62, 1.2);
  dir.normalize(); const dist = rad / Math.sin((30 / 2) * Math.PI / 180) * 0.80; cam.position.copy(c).addScaledVector(dir, dist); cam.lookAt(c);
  r.setClearColor(0xeef1f5, 1); r.render(sc, cam);
  for (const [mt, mp, nm] of restored) { mt.map = mp; mt.normalMap = nm; mt.needsUpdate = true; }
  if (tile) { sc.remove(tile); tile.geometry.dispose(); (tile.material as THREE.Material).dispose(); }
  sc.remove(m); disposeTree(m); return true;
}
/** Big, sharp render for the preview card (2x the card size). */
export function drawBig(key: string, px = 480): string { const r = renderer(); if (!r) return ''; r.setSize(px, px, false); let u = ''; try { if (drawTo(key)) u = r.domElement.toDataURL('image/png'); } finally { r.setSize(SZ, SZ, false); } return u; }
/** Kept for tests / old callers: synchronous PNG data URL. */
export function draw(key: string): string { return drawTo(key) ? renderer()!.domElement.toDataURL('image/png') : ''; }
const toBlob = (cv: HTMLCanvasElement) => new Promise<Blob | null>(res => cv.toBlob(b => res(b), 'image/webp', 0.86));
/** Thumbnail URL for a key: memory → Cache Storage → draw (and save). */
async function urlFor(key: string): Promise<string> {
  const u0 = cache.get(key); if (u0 !== undefined) return u0;
  const st = await store; if (st) { try { const hit = await st.match(reqFor(key)); if (hit) { const u = URL.createObjectURL(await hit.blob()); cache.set(key, u); return u; } } catch { /* ignore */ } }
  let u = ''; try { if (drawTo(key)) { const b = await toBlob(renderer()!.domElement); if (b) { u = URL.createObjectURL(b); if (st) st.put(reqFor(key), new Response(b, { headers: { 'content-type': b.type } })).catch(() => {}); } } } catch { u = ''; }
  cache.set(key, u); return u;
}
function pump() {
  if (busy) return; busy = true;
  const step = async () => { const t0 = performance.now();
    while (queue.length && performance.now() - t0 < 14) { const q = queue.shift()!; if (!q.img.isConnected) continue; later.delete(q.key); const u = await urlFor(q.key); if (u) { q.img.src = u; q.img.classList.add('ok'); } }
    if (queue.length) setTimeout(step, 0); else { busy = false; idle(); } };
  setTimeout(step, 0);
}
/** Pre-draw the rest of the list while the phone is idle. */
function idle() {
  if (idleOn || !later.size) return; idleOn = true; const ric: any = (window as any).requestIdleCallback || ((f: any) => setTimeout(() => f({ timeRemaining: () => 8 }), 50));
  const go = (dl: any) => { (async () => { const t0 = performance.now(); while (later.size && !queue.length && performance.now() - t0 < Math.max(6, Math.min(14, dl?.timeRemaining?.() ?? 8))) { const k = later.values().next().value as string; later.delete(k); await urlFor(k); }
    if (later.size && !queue.length) ric(go); else idleOn = false; })(); };
  ric(go);
}
/** Fill <img data-key> when it scrolls into view. */
export function observeThumb(img: HTMLImageElement, key: string) {
  const u = cache.get(key); if (u) { img.src = u; img.classList.add('ok'); return; }
  if (!('IntersectionObserver' in window)) { queue.push({ key, img }); pump(); return; }
  io ||= new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io!.unobserve(e.target); const im = e.target as HTMLImageElement; queue.push({ key: im.dataset.key!, img: im }); } pump(); }, { rootMargin: '160px' });
  img.dataset.key = key; io.observe(img); later.add(key); if (!busy) setTimeout(idle, 400);
}
export const thumbCount = () => cache.size;
/** Bench: ms per thumbnail (draw + encode), no caches. */
export async function thumbBench(keys: string[]) { const t0 = performance.now(); for (const k of keys) { if (drawTo(k)) await toBlob(renderer()!.domElement); } return (performance.now() - t0) / keys.length; }
