// Lazy catalog thumbnails: one small offscreen WebGL renderer draws each item's procedural 3D model once, cached as an image URL.
import * as THREE from 'three';
import { buildItem } from './catalog3d';
import { openingParts } from './openings3d';
import { CAT_BY_KEY, OPENING_BY_KEY, MATS } from './catalog';

const SZ = 160; const cache = new Map<string, string>(); let R: THREE.WebGLRenderer | null = null; let failed = false;
const queue: { key: string; img: HTMLImageElement }[] = []; let busy = false;
let io: IntersectionObserver | null = null;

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

function draw(key: string): string {
  const r = renderer(); if (!r) return ''; const sc = new THREE.Scene();
  sc.add(new THREE.HemisphereLight('#ffffff', '#8a8478', 1.6)); const dl = new THREE.DirectionalLight('#ffffff', 2.2); dl.position.set(3, 6, 4); sc.add(dl); const dl2 = new THREE.DirectionalLight('#dde6ff', 0.6); dl2.position.set(-4, 2, -3); sc.add(dl2);
  const m = modelFor(key); if (!m) return ''; sc.add(m); const box = new THREE.Box3().setFromObject(m); if (box.isEmpty()) return '';
  const c = box.getCenter(new THREE.Vector3()), s = box.getSize(new THREE.Vector3()); const rad = Math.max(0.05, s.length() / 2);
  const op = !CAT_BY_KEY[key]; const flat = !op && s.y < 0.25 * Math.max(s.x, s.z);
  const cam = new THREE.PerspectiveCamera(30, 1, rad / 50, rad * 50); const dir = op ? new THREE.Vector3(0.35, 0.12, 1) : flat ? new THREE.Vector3(0.7, 1.6, 1) : new THREE.Vector3(0.9, 0.62, 1.2);
  dir.normalize(); const dist = rad / Math.sin((30 / 2) * Math.PI / 180) * 0.92; cam.position.copy(c).addScaledVector(dir, dist); cam.lookAt(c);
  r.setClearColor(0x000000, 0); r.render(sc, cam); const url = r.domElement.toDataURL('image/png'); disposeTree(m); return url;
}
function pump() {
  if (busy) return; busy = true;
  const step = () => { let n = 0; while (queue.length && n < 3) { const q = queue.shift()!; if (!q.img.isConnected) continue; let u = cache.get(q.key); if (u === undefined) { try { u = draw(q.key); } catch { u = ''; } cache.set(q.key, u); } if (u) { q.img.src = u; q.img.classList.add('ok'); } n++; }
    if (queue.length) setTimeout(step, 16); else busy = false; };
  setTimeout(step, 0);
}
/** Fill <img data-key> when it scrolls into view. */
export function observeThumb(img: HTMLImageElement, key: string) {
  const u = cache.get(key); if (u) { img.src = u; img.classList.add('ok'); return; }
  if (!('IntersectionObserver' in window)) { queue.push({ key, img }); pump(); return; }
  io ||= new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { io!.unobserve(e.target); const im = e.target as HTMLImageElement; queue.push({ key: im.dataset.key!, img: im }); } pump(); }, { rootMargin: '120px' });
  img.dataset.key = key; io.observe(img);
}
export const thumbCount = () => cache.size;
