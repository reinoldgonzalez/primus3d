/** Freehand "Sketch" → clean walls. A rough mouse / finger / pencil stroke is resampled and smoothed, then recognised as
 *  one straight wall, one neat curved wall, or a multi-corner run (L, U, closed box…) whose sides are straightened, angle-snapped
 *  and joined (a closed loop is solved so it closes exactly). Plus "set exact length" for any wall with connected corners kept. */
import { Pt, Project, Wall, Obj, uid, dist, wallLen, wallDir, wallArc, wallTrueLen, projectOnSeg, pointInPoly, polyArea, polyCentroid, OBJECT_PRESETS } from './model';
import { findEnclosure } from './plan';

export type SketchAs = 'wall' | 'retaining' | 'fence';
export interface SketchOpts { snap: 90 | 45 | 0; close: boolean }
export interface Seg { a: Pt; b: Pt; curve: number }
export interface Shape { kind: 'line' | 'curve' | 'poly'; segs: Seg[]; closed: boolean }

const FT = 0.3048;
function pathLen(p: Pt[]) { let s = 0; for (let i = 1; i < p.length; i++) s += dist(p[i - 1], p[i]); return s; }
/** Even spacing + light smoothing (removes hand jitter, keeps corners). */
export function resample(raw: Pt[], n = 96): Pt[] {
  const pts = raw.filter((q, i) => i === 0 || dist(q, raw[i - 1]) > 1e-4); if (pts.length < 2) return pts.map(q => ({ ...q }));
  const L = pathLen(pts), step = L / (n - 1); const out: Pt[] = [{ ...pts[0] }]; let acc = 0;
  for (let i = 1; i < pts.length; i++) { let a = pts[i - 1]; const b = pts[i]; let d = dist(a, b);
    while (acc + d >= step && out.length < n - 1) { const t = (step - acc) / d; const q = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }; out.push(q); a = q; d = dist(a, b); acc = 0; } acc += d; }
  out.push({ ...pts[pts.length - 1] });
  const sm = out.map((q, i) => { if (i === 0 || i === out.length - 1) return q; const a = out[i - 1], b = out[i + 1]; return { x: (a.x + 2 * q.x + b.x) / 4, y: (a.y + 2 * q.y + b.y) / 4 }; });
  return sm;
}
function rdp(p: Pt[], eps: number, i0 = 0, i1 = p.length - 1, out: number[] = []): number[] {
  let md = -1, mi = -1; for (let i = i0 + 1; i < i1; i++) { const d = projectOnSeg(p[i], p[i0], p[i1]).d; if (d > md) { md = d; mi = i; } }
  if (md > eps) { rdp(p, eps, i0, mi, out); rdp(p, eps, mi, i1, out); } else { if (!out.length || out[out.length - 1] !== i0) out.push(i0); out.push(i1); } return [...new Set(out)];
}
/** Signed bulge of points between a and b (perpendicular offset of the point farthest from the chord). */
function bulge(p: Pt[], a: Pt, b: Pt) { const L = dist(a, b) || 1e-9; const nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L; let best = 0; for (const q of p) { const s = (q.x - a.x) * nx + (q.y - a.y) * ny; if (Math.abs(s) > Math.abs(best)) best = s; } return best; }
/** Does the point run look like one smooth arc (consistent turning, fits a circle)? Returns its sagitta or 0. */
function arcFit(p: Pt[], a: Pt, b: Pt): number {
  const L = dist(a, b); if (L < 0.3 || p.length < 5) return 0; const s = bulge(p, a, b); if (Math.abs(s) / L < 0.07) return 0;
  const R = (L * L / 4 + s * s) / (2 * Math.abs(s)); const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; const nx = -(b.y - a.y) / L, ny = (b.x - a.x) / L; const sg = Math.sign(s); const c = { x: m.x + nx * (s - sg * R), y: m.y + ny * (s - sg * R) };
  let err = 0; for (const q of p) err = Math.max(err, Math.abs(dist(q, c) - R)); return err / Math.max(R, 0.3) < 0.16 ? s : 0;
}
const snapAng = (a: number, mode: 90 | 45 | 0) => { if (!mode) return a; const step = mode === 90 ? Math.PI / 2 : Math.PI / 4; const r = Math.round(a / step) * step; return Math.abs(r - a) < 0.21 ? r : a; }; // within ~12°
const rIn = (L: number) => Math.round(L / 0.0254) * 0.0254;

/** Recognise a raw stroke (world meters). */
export function recognize(raw: Pt[], o: SketchOpts): Shape | null {
  if (raw.length < 2) return null; const p = resample(raw); const total = pathLen(p); if (total < 0.25) return null;
  const a = p[0], b = p[p.length - 1]; const chord = dist(a, b);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of p) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); } const diag = Math.hypot(x1 - x0, y1 - y0);
  const closed = o.close && chord < Math.max(0.15 * total, 1.2 * FT) && total > 3 * chord + 0.5;
  // 1) straight
  let dev = 0; for (const q of p) dev = Math.max(dev, projectOnSeg(q, a, b).d);
  if (!closed && dev / Math.max(chord, 1e-6) < 0.06 && total / chord < 1.1) { const ang = snapAng(Math.atan2(b.y - a.y, b.x - a.x), o.snap); const L = rIn(chord); return { kind: 'line', closed: false, segs: [{ a: { ...a }, b: { x: a.x + Math.cos(ang) * L, y: a.y + Math.sin(ang) * L }, curve: 0 }] }; }
  // corners (RDP + turning angle)
  const eps = Math.max(0.045 * diag, 0.06); let idx = rdp(p, eps).sort((x, y) => x - y);
  const turn = (i: number) => { const A = p[idx[i - 1]], B = p[idx[i]], C = p[idx[i + 1]]; let t = Math.atan2(C.y - B.y, C.x - B.x) - Math.atan2(B.y - A.y, B.x - A.x); while (t > Math.PI) t -= 2 * Math.PI; while (t < -Math.PI) t += 2 * Math.PI; return Math.abs(t); };
  let changed = true; while (changed && idx.length > 2) { changed = false; for (let i = 1; i < idx.length - 1; i++) if (turn(i) < 0.61) { idx.splice(i, 1); changed = true; break; } }
  // 2) one smooth curve
  if (!closed && idx.length <= 3) { const s = arcFit(p, a, b); if (s) return { kind: 'curve', closed: false, segs: [{ a: { ...a }, b: { ...b }, curve: s }] }; }
  if (idx.length < 2) return null;
  // 3) multi-corner run: each side straight (or arc), angle-snapped, chained; a closed loop is solved to close exactly
  if (closed) { idx[idx.length - 1] = p.length - 1; if (idx.length > 3) { /* the start point sits mid-side if it isn't a corner */ const A = p[idx[idx.length - 2]], B = p[0], C = p[idx[1]]; let t = Math.atan2(C.y - B.y, C.x - B.x) - Math.atan2(B.y - A.y, B.x - A.x); while (t > Math.PI) t -= 2 * Math.PI; while (t < -Math.PI) t += 2 * Math.PI; if (Math.abs(t) < 0.61) { const rot = p.slice(idx[1]).concat(p.slice(1, idx[1] + 1)); return recognizeLoop(rot, o); } } }
  return closed ? recognizeLoop(p, o, idx) : chain(p, idx, o);
}
function sideFits(p: Pt[], idx: number[], o: SketchOpts) {
  return idx.slice(0, -1).map((i0, k) => { const i1 = idx[k + 1]; const A = p[i0], B = p[i1]; const run = p.slice(i0, i1 + 1); const s = arcFit(run, A, B); const dir = snapAng(Math.atan2(B.y - A.y, B.x - A.x), s ? 0 : o.snap); return { L: dist(A, B), dir, s: s / Math.max(dist(A, B), 1e-6) }; });
}
function chain(p: Pt[], idx: number[], o: SketchOpts): Shape {
  const S = sideFits(p, idx, o); let cur = { ...p[0] }; const segs: Seg[] = [];
  for (const f of S) { const L = rIn(f.L); const nb = { x: cur.x + Math.cos(f.dir) * L, y: cur.y + Math.sin(f.dir) * L }; segs.push({ a: cur, b: nb, curve: f.s * L }); cur = nb; }
  return { kind: segs.length === 1 ? (segs[0].curve ? 'curve' : 'line') : 'poly', closed: false, segs };
}
function recognizeLoop(p: Pt[], o: SketchOpts, idx?: number[]): Shape | null {
  if (!idx) { let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (const q of p) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); } const eps = Math.max(0.045 * Math.hypot(x1 - x0, y1 - y0), 0.06); idx = rdp(p, eps).sort((a, b) => a - b); }
  idx = [...idx]; idx[idx.length - 1] = p.length - 1; if (idx.length < 4) return null; // need ≥ 3 sides
  const S = sideFits(p, idx, o); const n = S.length; const L = S.map(f => f.L); const u = S.map(f => ({ x: Math.cos(f.dir), y: Math.sin(f.dir) }));
  // least-squares length change so Σ Lᵢ uᵢ = 0 (the loop closes exactly)
  let gx = 0, gy = 0; for (let i = 0; i < n; i++) { gx += L[i] * u[i].x; gy += L[i] * u[i].y; }
  let a = 0, b = 0, d = 0; for (const v of u) { a += v.x * v.x; b += v.x * v.y; d += v.y * v.y; } const det = a * d - b * b;
  if (Math.abs(det) > 1e-6) { const lx = (d * gx - b * gy) / det, ly = (-b * gx + a * gy) / det; for (let i = 0; i < n; i++) L[i] -= u[i].x * lx + u[i].y * ly; }
  if (L.some(x => x < 0.1)) return null;
  const segs: Seg[] = []; let cur = { ...p[0] }; for (let i = 0; i < n; i++) { const nb = i === n - 1 ? segs[0]?.a ?? cur : { x: cur.x + u[i].x * L[i], y: cur.y + u[i].y * L[i] }; segs.push({ a: cur, b: nb, curve: S[i].s * L[i] }); cur = nb; }
  return { kind: 'poly', closed: true, segs };
}
/** Snap the shape's open ends onto existing wall corners (or onto a wall line, a T) within ~1.2 ft. Moves the whole shape for the start, the last point for the end. */
export function snapEnds(P: Project, sh: Shape, tol = 1.2 * FT): Shape {
  if (sh.closed || !sh.segs.length) return sh; const corners: Pt[] = []; P.walls.forEach(w => corners.push(w.a, w.b));
  const snap = (q: Pt): Pt | null => { let best: Pt | null = null, bd = tol; for (const c of corners) { const d = dist(q, c); if (d < bd) { bd = d; best = c; } } if (best) return { ...best }; for (const w of P.walls) { if (wallArc(w)) continue; const pr = projectOnSeg(q, w.a, w.b); if (pr.d < tol * 0.8 && pr.uc > 0.02 && pr.uc < 0.98) return pr.q; } return null; };
  const s0 = snap(sh.segs[0].a); if (s0) { const dx = s0.x - sh.segs[0].a.x, dy = s0.y - sh.segs[0].a.y; for (const g of sh.segs) { g.a = { x: g.a.x + dx, y: g.a.y + dy }; if (g !== sh.segs[sh.segs.length - 1] || true) g.b = { x: g.b.x + dx, y: g.b.y + dy }; } for (let i = 1; i < sh.segs.length; i++) sh.segs[i].a = sh.segs[i - 1].b; }
  const last = sh.segs[sh.segs.length - 1]; const s1 = snap(last.b); if (s1 && dist(s1, last.a) > 0.1) last.b = s1;
  return sh;
}
/** Turn a recognised shape into walls (or retaining-wall / fence objects) inside an open store.mutate. Returns new ids. */
export function commitShape(P: Project, sh: Shape, as: SketchAs): { walls: string[]; objects: string[]; room?: string } {
  const D = P.defaults; const out = { walls: [] as string[], objects: [] as string[], room: undefined as string | undefined };
  for (const g of sh.segs) { if (dist(g.a, g.b) < 0.05) continue;
    if (as === 'wall') { const w: Wall = { id: uid(), a: { ...g.a }, b: { ...g.b }, thickness: D.wallThickness, height: D.wallHeight, color: '#f4f1ea', ...(Math.abs(g.curve) > 0.02 ? { curve: g.curve } : {}) }; P.walls.push(w); out.walls.push(w.id); }
    else { const kind = as === 'fence' ? 'fence' : (Math.abs(g.curve) > 0.02 ? 'ret-curve' : 'ret-block'); const pr = OBJECT_PRESETS[kind] || OBJECT_PRESETS.box; const L = dist(g.a, g.b); const curved = kind === 'ret-curve';
      const nx = -(g.b.y - g.a.y) / L, ny = (g.b.x - g.a.x) / L; const dd = curved ? Math.abs(g.curve) + pr.d * 0.3 : pr.d; const off = curved ? Math.sign(g.curve) * (dd / 2 - pr.d * 0.15) : 0;
      const o: Obj = { id: uid(), kind, name: (pr as any).name || kind, x: (g.a.x + g.b.x) / 2 + nx * off, y: (g.a.y + g.b.y) / 2 + ny * off, w: L, d: curved ? dd : pr.d, h: pr.h, elev: 0, rot: Math.atan2(g.b.y - g.a.y, g.b.x - g.a.x) + (curved && g.curve > 0 ? Math.PI : 0), color: pr.color, finish: (pr as any).finish || 'satin' } as Obj; P.objects.push(o); out.objects.push(o.id); } }
  if (as === 'wall' && out.walls.length >= 2) { const ws = P.walls.filter(w => out.walls.includes(w.id)); let cx = 0, cy = 0; for (const w of ws) { cx += w.a.x; cy += w.a.y; } const c = { x: cx / ws.length, y: cy / ws.length };
    const poly = findEnclosure(P, c); if (poly && polyArea(poly) > 1 && !P.rooms.some(r => pointInPoly(polyCentroid(poly), r.pts))) { const r = { id: uid(), name: `Room ${P.rooms.length + 1}`, pts: poly, floor: 'tile', ceilingHeight: D.ceiling, showCeiling: true } as any; P.rooms.push(r); out.room = r.id; } }
  return out;
}
/** Re-shape the last sketched walls: straight ↔ curved. */
export function flipCurve(P: Project, ids: string[], toCurve: boolean) { for (const w of P.walls) if (ids.includes(w.id)) { if (toCurve) { if (!w.curve) w.curve = wallLen(w) * 0.18; } else delete w.curve; } refreshRooms(P, ids); }
/** Rooms bounded by these walls: re-trace their outline (so curved sides / new sizes stay exact). */
export function refreshRooms(P: Project, wallIds: string[], moved: Pt[] = []) {
  const ws = P.walls.filter(w => wallIds.includes(w.id)); for (const r of P.rooms) { if (r.pts.length < 3) continue; const touches = r.pts.some(q => ws.some(w => dist(q, w.a) < 0.02 || dist(q, w.b) < 0.02 || projectOnSeg(q, w.a, w.b).d < 0.02 || (w.curve && dist(q, w.a) < Math.abs(w.curve) + wallLen(w))) || moved.some(m => dist(q, m) < 0.02)); if (!touches) continue;
    let c = polyCentroid(r.pts); if (!pointInPoly(c, r.pts)) c = r.pts[0]; const poly = findEnclosure(P, c); if (poly && poly.length >= 3) r.pts = poly; }
}
/** Set a wall's exact length. anchor: which end stays. Connected corners move with the free end; a perpendicular wall at that end
 *  slides along with it (its far corner too) so rectangles stay square. Curved walls keep their shape (bulge scales). */
export function setWallLength(P: Project, id: string, newLen: number, anchor: 'a' | 'b' | 'center' | 'auto' = 'auto') {
  const w = P.walls.find(x => x.id === id); if (!w || !(newLen > 0.05)) return false; const cur = wallTrueLen(w); if (Math.abs(cur - newLen) < 1e-4) return true;
  const conn = (q: Pt) => P.walls.filter(o => o !== w && (dist(o.a, q) < 1e-3 || dist(o.b, q) < 1e-3));
  if (anchor === 'auto') anchor = conn(w.b).length && !conn(w.a).length ? 'b' : 'a';
  const k = newLen / cur; const L = wallLen(w); const d = wallDir(w); const nL = L * k; const delta = nL - L;
  const moves: { from: Pt; to: Pt }[] = []; const plan = (end: 'a' | 'b', amt: number) => { const q = w[end]; const sgn = end === 'b' ? 1 : -1; const mv = { x: d.x * amt * sgn, y: d.y * amt * sgn }; moves.push({ from: { ...q }, to: { x: q.x + mv.x, y: q.y + mv.y } });
    for (const o of conn(q)) { const od = wallDir(o); if (Math.abs(od.x * d.x + od.y * d.y) < 0.12) { const far = dist(o.a, q) < 1e-3 ? o.b : o.a; if (!moves.some(m => dist(m.from, far) < 1e-3)) moves.push({ from: { ...far }, to: { x: far.x + mv.x, y: far.y + mv.y } }); } } };
  if (anchor === 'a') plan('b', delta); else if (anchor === 'b') plan('a', delta); else { plan('a', delta / 2); plan('b', delta / 2); }
  if (w.curve) w.curve *= k;
  const wallsTouched = new Set<string>([w.id]);
  for (const m of moves) { for (const o of P.walls) for (const e of ['a', 'b'] as const) if (dist(o[e], m.from) < 1e-3) { o[e] = { ...m.to }; wallsTouched.add(o.id); }
    for (const r of P.rooms) r.pts = r.pts.map(q => dist(q, m.from) < 1e-3 ? { ...m.to } : q); }
  refreshRooms(P, [...wallsTouched], moves.map(m => m.to)); return true;
}

export const wallLenOf = (w: Wall) => wallTrueLen(w);
