/** Automatic hip / gable roof over the house walls. Outline from the walls (raster + trace), roof faces from a straight skeleton
 *  (straight-skeleton v1.1.0, MIT, pure TypeScript — NOT v2/v3, which wrap GPL CGAL). Gables: triangular end faces stand up as gable walls. */
import { Project, Pt } from './model';
import { FT } from './units';

export interface RoofCfg { show: boolean; type: 'hip' | 'gable' | 'flat'; pitch: number; overhang: number; color: string }
export const ROOF_DEFAULT: RoofCfg = { show: true, type: 'hip', pitch: 5, overhang: 1.5 * FT, color: '#7b8691' };
export function roofCfg(P: Project): RoofCfg { return { ...ROOF_DEFAULT, ...((P as any).style?.roof ? { color: (P as any).style.roof } : {}), ...((P as any).roof || {}) }; }

/** Outer outlines of the walled buildings (meters, plan coords), one per building. */
export function houseOutlines(P: Project): Pt[][] {
  const W = P.walls.filter(w => !w.hidden); if (W.length < 3) return [];
  const cs = 0.1; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const w of W) for (const q of [w.a, w.b]) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
  const pad = 14; const nx = Math.ceil((x1 - x0) / cs) + 2 * pad, ny = Math.ceil((y1 - y0) / cs) + 2 * pad; if (nx * ny > 4e6) return [];
  const ox = x0 - pad * cs, oy = y0 - pad * cs;
  for (const r of [0, 3, 6, 10]) { // grow the walls a little if they leave gaps, then take it back off the outline
    const G = new Uint8Array(nx * ny);
    for (const w of W) { const L = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y); const n = Math.max(1, Math.ceil(L / (cs / 2))); const rad = w.thickness / 2 / cs + r;
      for (let k = 0; k <= n; k++) { const cx = (w.a.x + (w.b.x - w.a.x) * k / n - ox) / cs, cy = (w.a.y + (w.b.y - w.a.y) * k / n - oy) / cs;
        for (let yy = Math.floor(cy - rad); yy <= Math.ceil(cy + rad); yy++) for (let xx = Math.floor(cx - rad); xx <= Math.ceil(cx + rad); xx++) if (xx >= 0 && yy >= 0 && xx < nx && yy < ny && (xx + 0.5 - cx) ** 2 + (yy + 0.5 - cy) ** 2 <= rad * rad + 0.5) G[yy * nx + xx] = 1; } }
    const out = new Uint8Array(nx * ny); const st = [0]; out[0] = 1;
    while (st.length) { const i = st.pop()!; const x = i % nx, y = (i / nx) | 0; for (const j of [x > 0 ? i - 1 : -1, x < nx - 1 ? i + 1 : -1, y > 0 ? i - nx : -1, y < ny - 1 ? i + nx : -1]) if (j >= 0 && !out[j] && !G[j]) { out[j] = 1; st.push(j); } }
    // inside = not outside; only count it as a building if it encloses floor (not just the wall strokes)
    let inner = 0; for (let i = 0; i < G.length; i++) if (!out[i] && !G[i]) inner++;
    if (inner * cs * cs < 4) continue;
    const rings = traceRings((x, y) => x >= 0 && y >= 0 && x < nx && y < ny && !out[y * nx + x], nx, ny);
    const res: Pt[][] = [];
    for (const ring of rings) { let pts = simplify(ring.map(([x, y]) => ({ x: ox + x * cs, y: oy + y * cs })), cs * 1.6); if (pts.length < 3 || Math.abs(area(pts)) < 6) continue; if (r) pts = offset(pts, -r * cs); res.push(pts); }
    if (res.length) return res;
  }
  return [];
}
export function area(p: Pt[]) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a.x * b.y - b.x * a.y; } return s / 2; }
/** Boundary of the inside cells as closed rings of grid corners. */
function traceRings(inside: (x: number, y: number) => boolean, nx: number, ny: number): [number, number][][] {
  const next = new Map<string, [number, number][]>(); const key = (x: number, y: number) => x + ',' + y;
  const add = (ax: number, ay: number, bx: number, by: number) => { const k = key(ax, ay); (next.get(k) || next.set(k, []).get(k)!).push([bx, by]); };
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) if (inside(x, y)) { // inside kept on the left (y down)
    if (!inside(x, y - 1)) add(x + 1, y, x, y); if (!inside(x, y + 1)) add(x, y + 1, x + 1, y + 1);
    if (!inside(x - 1, y)) add(x, y, x, y + 1); if (!inside(x + 1, y)) add(x + 1, y + 1, x + 1, y); }
  const rings: [number, number][][] = [];
  for (const [k0, l0] of next) while (l0.length) { const [sx, sy] = k0.split(',').map(Number); const ring: [number, number][] = [[sx, sy]]; let cur = l0.pop()!; let px = sx, py = sy; let guard = 0;
    while (!(cur[0] === sx && cur[1] === sy) && guard++ < 1e6) { ring.push(cur); const l = next.get(key(cur[0], cur[1])); if (!l || !l.length) break;
      let pick = 0; if (l.length > 1) { const dx = cur[0] - px, dy = cur[1] - py; let best = -9; l.forEach((c, i) => { const ex = c[0] - cur[0], ey = c[1] - cur[1]; const turn = dx * ey - dy * ex; if (turn > best) { best = turn; pick = i; } }); }
      px = cur[0]; py = cur[1]; cur = l.splice(pick, 1)[0]; }
    if (ring.length > 3) rings.push(ring); }
  return rings;
}
function simplify(p0: Pt[], eps: number): Pt[] {
  let s0 = 0; for (let i = 1; i < p0.length; i++) if (p0[i].x + p0[i].y < p0[s0].x + p0[s0].y) s0 = i; let p = p0.slice(s0).concat(p0.slice(0, s0)); // start on a real corner
  const dp = (a: number, b: number, out: number[]) => { let md = 0, mi = -1; const A = p[a], B = p[b % p.length]; const L = Math.hypot(B.x - A.x, B.y - A.y) || 1e-9;
    for (let i = a + 1; i < b; i++) { const q = p[i]; const d = Math.abs((B.x - A.x) * (A.y - q.y) - (A.x - q.x) * (B.y - A.y)) / L; if (d > md) { md = d; mi = i; } }
    if (md > eps && mi > 0) { dp(a, mi, out); out.push(mi); dp(mi, b, out); } };
  // start from the point farthest from the first one so the closing seam is a real corner
  let far = 0, fd = -1; for (let i = 0; i < p.length; i++) { const d = Math.hypot(p[i].x - p[0].x, p[i].y - p[0].y); if (d > fd) { fd = d; far = i; } }
  const idx = [0]; dp(0, far, idx); idx.push(far); const tail: number[] = []; const pp = p.concat([p[0]]); const save = p; p = pp; dp(far, pp.length - 1, tail); p = save; idx.push(...tail.filter(i => i < save.length));
  return [...new Set(idx)].sort((a, b) => a - b).map(i => save[i]);
}
/** Mitred offset (d > 0 grows the outline). */
export function offset(pts: Pt[], d: number): Pt[] {
  const s = area(pts) > 0 ? -1 : 1; const n = pts.length;
  return pts.map((p, i) => { const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n]; const e1 = { x: p.x - a.x, y: p.y - a.y }, e2 = { x: b.x - p.x, y: b.y - p.y }; const l1 = Math.hypot(e1.x, e1.y) || 1, l2 = Math.hypot(e2.x, e2.y) || 1;
    const n1 = { x: e1.y / l1, y: -e1.x / l1 }, n2 = { x: e2.y / l2, y: -e2.x / l2 }; let mx = n1.x + n2.x, my = n1.y + n2.y; const L = Math.hypot(mx, my) || 1; mx /= L; my /= L; const k = 1 / Math.max(0.3, mx * n1.x + my * n1.y);
    return { x: p.x - s * mx * d * k, y: p.y - s * my * d * k }; });
}

/** Roof area (sloped, sq m) and eave length (m) for the takeoff. */
export function roofTakeoff(P: Project) { const cfg = roofCfg(P); const outs = houseOutlines(P); let plan = 0, eave = 0;
  for (const o of outs) { const e = offset(o, cfg.overhang); plan += Math.abs(area(e)); for (let i = 0; i < e.length; i++) { const a = e[i], b = e[(i + 1) % e.length]; eave += Math.hypot(b.x - a.x, b.y - a.y); } }
  const slope = cfg.type === 'flat' ? 1 : Math.sqrt(1 + (cfg.pitch / 12) ** 2); return { plan, sloped: plan * slope, eave, cfg }; }

/** 2D plan overlay data: eave outlines (cached per walls+config) and, once the roof has been built, face edges (hips/ridges). */
export const roofFacesCache: { sig: string; faces: Pt[][] } = { sig: '', faces: [] };
export function roofSig(P: Project) { return JSON.stringify([P.walls.filter(w => !w.hidden).map(w => [w.a.x, w.a.y, w.b.x, w.b.y, w.thickness].map(n => Math.round(n * 100))), roofCfg(P)]); }
let planCache: { sig: string; eaves: Pt[][] } = { sig: '', eaves: [] };
export function roofPlanShape(P: Project): { eaves: Pt[][]; faces: Pt[][]; label: string; ready: boolean } | null {
  const raw = (P as any).roof; if (!raw || raw.show === false) return null; const c = roofCfg(P); const sig = roofSig(P);
  if (planCache.sig !== sig) planCache = { sig, eaves: houseOutlines(P).map(o => offset(o, c.overhang)) };
  if (!planCache.eaves.length) return null;
  return { eaves: planCache.eaves, faces: roofFacesCache.sig === sig ? roofFacesCache.faces : [], label: `Roof: ${c.type}${c.type === 'flat' ? '' : ' ' + c.pitch + '/12'}`, ready: roofFacesCache.sig === sig };
}
