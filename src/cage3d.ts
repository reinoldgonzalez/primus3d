/** Screen-cage 3D: aluminum frame (instanced), kick plate, screens. Lazy-loaded with the 3D view. */
import * as THREE from 'three';
import { Room, Pt } from './model';
import { cageCfg, cagePosts, cageFrame, cageRings, KICK, CageCfg } from './cage';
import { area } from './roof';

const SCREEN = new THREE.MeshStandardMaterial({ color: '#2f3438', transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, roughness: 1 });
type V = THREE.Vector3;
function members(segs: [V, V, number][], color: string, id: string) {
  const geo = new THREE.BoxGeometry(1, 1, 1); const mat = new THREE.MeshStandardMaterial({ color, metalness: 0.3, roughness: 0.5 });
  const m = new THREE.InstancedMesh(geo, mat, segs.length); const q = new THREE.Quaternion(), z = new THREE.Vector3(0, 0, 1), M = new THREE.Matrix4();
  segs.forEach(([a, b, t], i) => { const d = b.clone().sub(a); const L = d.length() || 1e-3; q.setFromUnitVectors(z, d.normalize()); M.compose(a.clone().add(b).multiplyScalar(0.5), q, new THREE.Vector3(t, t, L)); m.setMatrixAt(i, M); });
  m.userData = { kind: 'room', id }; m.castShadow = true; return m;
}
function tris(pos: number[], mat: THREE.Material) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); const m = new THREE.Mesh(g, mat); m.raycast = () => {}; return m; }
const quad = (pos: number[], a: V, b: V, c: V, d: V) => pos.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z, a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z);
function polyTris(pos: number[], pts: Pt[], hAt: (p: Pt) => number) { const tr = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(p.x, p.y)), []); for (const t of tr) for (const i of t) pos.push(pts[i].x, hAt(pts[i]), pts[i].y); }
/** Sutherland–Hodgman: keep the part of the polygon where s(p) >= 0 */
function clip(pts: Pt[], s: (p: Pt) => number): Pt[] { const out: Pt[] = []; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; const sa = s(a), sb = s(b); if (sa >= 0) out.push(a); if ((sa >= 0) !== (sb >= 0)) { const t = sa / (sa - sb); out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); } } return out; }

export function buildCage(r: Room): THREE.Group | null {
  const cfg = cageCfg(r); if (!cfg) return null; const pts = cagePosts(r, cfg); if (pts.length < 3 || Math.abs(area(pts)) < 1) return null;
  const g = new THREE.Group(); g.userData = { kind: 'cage' }; const H = cfg.wallH; const segs: [V, V, number][] = []; const P3 = (p: Pt, y: number) => new THREE.Vector3(p.x, y, p.y);
  const n = pts.length; const T = 0.05;
  // posts + rails
  for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; segs.push([P3(a, 0), P3(a, H), 0.07]); for (const y of [0.04, KICK, H]) segs.push([P3(a, y), P3(b, y), y === H ? 0.09 : T]); }
  const kick: number[] = []; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; quad(kick, P3(a, 0), P3(b, 0), P3(b, KICK), P3(a, KICK)); }
  const km = tris(kick, new THREE.MeshStandardMaterial({ color: cfg.color, side: THREE.DoubleSide, roughness: 0.6 })); g.add(km);
  const scr: number[] = [];
  if (cfg.style === 'gable') {
    const f = cageFrame(pts); const v = (p: Pt) => p.x * f.vx + p.y * f.vy; const z = (p: Pt) => H + cfg.rise * Math.max(0, 1 - Math.abs(v(p) - f.vc) / f.half);
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; quad(scr, P3(a, KICK), P3(b, KICK), P3(b, H), P3(a, H)); if (z(a) > H + 0.02 || z(b) > H + 0.02) quad(scr, P3(a, H), P3(b, H), P3(b, z(b)), P3(a, z(a)));
      segs.push([P3(a, z(a)), P3(b, z(b)), T]); // gable-end top chord / eave
      const ridgeP = { x: a.x + (f.vc - v(a)) * f.vx, y: a.y + (f.vc - v(a)) * f.vy }; if (Math.abs(v(a) - f.vc) > f.half * 0.7) segs.push([P3(a, H), P3(ridgeP, H + cfg.rise), T]); else if (z(a) > H + 0.05) segs.push([P3(a, H), P3(a, z(a)), T]); }
    for (const side of [1, -1]) { const half = clip(pts, p => side * (v(p) - f.vc)); if (half.length >= 3) polyTris(scr, half, z); }
    const us = pts.map(p => p.x * f.ux + p.y * f.uy); const u0 = Math.min(...us), u1 = Math.max(...us); const R = (u: number) => ({ x: u * f.ux + f.vc * f.vx, y: u * f.uy + f.vc * f.vy }); segs.push([P3(R(u0), H + cfg.rise), P3(R(u1), H + cfg.rise), 0.08]);
  } else {
    const R = cageRings(pts, cfg);
    for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; quad(scr, P3(a, KICK), P3(b, KICK), P3(b, H), P3(a, H)); }
    for (let k = 1; k < R.length; k++) { const A = R[k - 1], B = R[k]; for (let i = 0; i < n; i++) { const j = (i + 1) % n; const a0 = P3(A.pts[i], H + A.h), a1 = P3(A.pts[j], H + A.h), b0 = P3(B.pts[i], H + B.h), b1 = P3(B.pts[j], H + B.h); quad(scr, a0, a1, b1, b0); segs.push([a0, b0, T], [b0, b1, T]); } }
    const top = R[R.length - 1]; if (Math.abs(area(top.pts)) > 0.05) polyTris(scr, top.pts, () => H + top.h);
  }
  // screen door: longest straight side, framed leaf with handle and closer, set just outside the screen line
  { let bi = 0, bl = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; const L = Math.hypot(b.x - a.x, b.y - a.y); if (L > bl) { bl = L; bi = i; } }
    const a = pts[bi], b = pts[(bi + 1) % n]; if (bl > 1.2) { const dx = (b.x - a.x) / bl, dy = (b.y - a.y) / bl; const nx = dy, ny = -dx; // outward for CCW
      const w = 0.9144, dh = 2.0, c0 = bl * 0.3; const at = (u: number, y: number, o = 0.04) => new THREE.Vector3(a.x + dx * u + nx * o, y, a.y + dy * u + ny * o);
      const D: [V, V, number][] = [[at(c0, 0.02), at(c0, dh), 0.05], [at(c0 + w, 0.02), at(c0 + w, dh), 0.05], [at(c0, dh), at(c0 + w, dh), 0.05], [at(c0, 0.02), at(c0 + w, 0.02), 0.05], [at(c0, dh * 0.45), at(c0 + w, dh * 0.45), 0.04]];
      g.add(members(D, '#2b3138', r.id)); g.add(members([[at(c0 + w * 0.88, 0.95, 0.09), at(c0 + w * 0.88, 1.1, 0.09), 0.04]], '#c9a227', r.id)); // handle
      g.add(members([[at(c0 + 0.12, dh - 0.12, 0.07), at(c0 + w * 0.55, dh - 0.02, 0.07), 0.035]], '#6b7280', r.id)); } } // closer arm
  g.add(tris(scr, SCREEN)); g.add(members(segs, cfg.color, r.id));
  return g;
}
export type { CageCfg };
