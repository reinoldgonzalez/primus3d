/** Layering of flat ground surfaces (lawn, sod, mulch, drives, patios, decks, pools…): where one covers another, the
 *  covered part is cut out of the lower one (polygon difference, polygon-clipping, MIT). Areas, labels, takeoff, PDFs
 *  and the 2D/3D drawing all use the net shape. Walls, the house footprint and furniture are not affected. */
import polygonClipping from 'polygon-clipping';
import { Project, Pt, Obj, Room, roomOutline, objCorners } from './model';
import { CAT_BY_KEY } from './catalog';
import { poolOutline, offsetOutline } from './outline';

export type Ring = [number, number][]; export type MP = Ring[][]; // polygon-clipping: [polygon][ring][point]; ring 0 = outer, rest = holes
export interface Net { id: string; mp: MP; area: number; perim: number; gross: number; cut: boolean; cuttable: boolean }
interface Surf { id: string; kind: 'room' | 'object'; key: number; poly: Pt[]; cuttable: boolean; bb: [number, number, number, number]; cutOnly?: boolean }

const GROUND_ROOM = new Set(['grass', 'mulch', 'soil', 'rock', 'dirt']);
export function isPoolObj(o: Obj) { const sh = CAT_BY_KEY[o.kind]?.shape; return sh === 'pool' || sh === 'poolRect' || /^spa/.test(o.kind); }
/** Flat ground item that takes part in layering. */
export function isSurfaceObj(o: Obj) {
  const it = CAT_BY_KEY[o.kind]; if (!it || o.hidden) return false; if (isPoolObj(o)) return true;
  if (!(o.h < 0.3) || /step|light/i.test(o.kind)) return false;
  return it.shape === 'slab' || it.shape === 'mulchBed' || (it.cat === 'Decks & docks' && it.shape === 'deck');
}
/** Raised decks / docks sit above the ground: they don't get cut themselves, but the lawn under them isn't sold twice. */
export function isCutterObj(o: Obj) { const it = CAT_BY_KEY[o.kind]; return !!it && !o.hidden && !isSurfaceObj(o) && (it.cat === 'Decks & docks' && /^(deck|deckRail)$/.test(it.shape) || /ribbon|rock-bed/.test(o.kind)); }
export function isSurfaceRoom(r: Room) { return !!r.outdoor && !r.hidden && r.pts.length >= 3; }
/** Default stacking: ground cover < hardscape < pool/water; within a rank the newer item is on top (objects above drawn areas). */
function rank(kind: 'room' | 'object', it: Room | Obj) {
  if (kind === 'room') return GROUND_ROOM.has((it as Room).floor) ? 0 : 1;
  const o = it as Obj; if (isPoolObj(o)) return 2; return CAT_BY_KEY[o.kind]?.cat === 'Ground cover' ? 0 : 1;
}
function objPoly(o: Obj): Pt[] {
  const it = CAT_BY_KEY[o.kind]; const c = Math.cos(o.rot), s = Math.sin(o.rot); const xf = (q: Pt) => ({ x: o.x + q.x * c - q.y * s, y: o.y + q.x * s + q.y * c });
  if (it?.shape === 'pool') return poolOutline((o as any).shape || it.init?.shape || 'rect', o.w, o.d).map(xf);
  if (it?.fp === 'circle') { const out: Pt[] = []; for (let k = 0; k < 48; k++) { const t = k / 48 * Math.PI * 2; out.push(xf({ x: Math.cos(t) * o.w / 2, y: Math.sin(t) * o.d / 2 })); } return out; }
  return objCorners(o);
}
function surfaces(P: Project): Surf[] {
  const out: Surf[] = []; let i = 0;
  const add = (id: string, kind: 'room' | 'object', it: Room | Obj, poly: Pt[], cuttable: boolean, cutOnly = false) => {
    const L = (it as any).layer; let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of poly) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    out.push({ id, kind, key: typeof L === 'number' ? L : rank(kind, it) * 1e6 + (kind === 'object' ? 1e4 : 0) + i, poly, cuttable, bb: [x0, y0, x1, y1], cutOnly }); i++; };
  for (const r of P.rooms) if (isSurfaceRoom(r)) add(r.id, 'room', r, roomOutline(r), true);
  for (const o of P.objects) { if (isSurfaceObj(o)) add(o.id, 'object', o, objPoly(o), !isPoolObj(o)); else if (isCutterObj(o)) add(o.id, 'object', o, objPoly(o), false, true);
    // the auto pool-deck ring (coping + deck around a pool) covers the lawn under it too
    const q: any = o; if (isPoolObj(o) && !o.hidden && CAT_BY_KEY[o.kind]?.shape === 'pool' && q.deck > 0.05) { try { const it = CAT_BY_KEY[o.kind]; const c = Math.cos(o.rot), sn = Math.sin(o.rot); const ol = offsetOutline(offsetOutline(poolOutline(q.shape || it?.init?.shape || 'rect', o.w, o.d), 0.3048), q.deck).map(p => ({ x: o.x + p.x * c - p.y * sn, y: o.y + p.x * sn + p.y * c })); add(o.id + '#deck', 'object', o, ol, false, true); } catch { /* odd outline */ } } }
  return out;
}
const ring = (p: Pt[]): Ring => { const r: Ring = p.map(q => [q.x, q.y]); return r; };
const ringArea = (r: Ring) => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; };
const ringLen = (r: Ring) => { let s = 0; for (let i = 0; i < r.length; i++) { const a = r[i], b = r[(i + 1) % r.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); } return s; };
function measure(mp: MP) { let area = 0, perim = 0; for (const poly of mp) poly.forEach((r, i) => { const a = ringArea(r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r); area += i ? -a : a; perim += ringLen(r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r); }); return { area, perim }; }

let memo: { sig: string; res: Map<string, Net> } = { sig: '', res: new Map() };
/** Net shape of every flat surface after the layers above it are cut out (meters / sq m). */
export function netOf(P: Project): Map<string, Net> {
  const S = surfaces(P); const sig = S.map(s => s.id + ':' + s.key + ':' + s.poly.map(q => Math.round(q.x * 1e4) + ',' + Math.round(q.y * 1e4)).join(';') + (s.cuttable ? '' : 'p')).join('|');
  if (memo.sig === sig) return memo.res;
  const res = new Map<string, Net>(); const sorted = [...S].sort((a, b) => a.key - b.key);
  sorted.forEach((s, idx) => {
    const g: MP = [[ring(s.poly)]]; const gm = measure(g); let mp: MP = g; let cut = false;
    if (s.cuttable) { const tops = sorted.slice(idx + 1).filter(t => t.bb[0] < s.bb[2] && t.bb[2] > s.bb[0] && t.bb[1] < s.bb[3] && t.bb[3] > s.bb[1]);
      if (tops.length) { try { const r = polygonClipping.difference(g as any, ...tops.map(t => [[ring(t.poly)]] as any)) as MP; const m = measure(r); if (m.area < gm.area - 1e-6) { mp = r; cut = true; } } catch { /* degenerate outline: keep it whole */ } } }
    const m = cut ? measure(mp) : gm; res.set(s.id, { id: s.id, mp, area: Math.max(0, m.area), perim: m.perim, gross: gm.area, cut, cuttable: s.cuttable });
  });
  memo = { sig, res }; return res;
}
export const netArea = (P: Project, id: string) => netOf(P).get(id)?.area;
/** Stacking order, bottom to top. */
export function layerOrder(P: Project): { id: string; kind: 'room' | 'object' }[] { return surfaces(P).filter(s => !s.cutOnly).sort((a, b) => a.key - b.key).map(s => ({ id: s.id, kind: s.kind })); }
/** Move a surface to the top / bottom of the stack (call inside store.mutate). */
export function setLayer(P: Project, id: string, where: 'front' | 'back' | 'up' | 'down') {
  const S = surfaces(P).filter(s => !s.cutOnly).sort((a, b) => a.key - b.key); const i = S.findIndex(s => s.id === id); if (i < 0) return; const me = S[i]; const it: any = me.kind === 'room' ? P.rooms.find(r => r.id === id) : P.objects.find(o => o.id === id);
  if (where === 'front') it.layer = S[S.length - 1].key + 1; else if (where === 'back') it.layer = S[0].key - 1;
  else if (where === 'up' && i < S.length - 1) { const a = S[i + 1].key, b = S[i + 2]?.key ?? a + 2; it.layer = (a + b) / 2; }
  else if (where === 'down' && i > 0) { const a = S[i - 1].key, b = S[i - 2]?.key ?? a - 2; it.layer = (a + b) / 2; }
}
/** Net rings in an object's local frame (for 3D extrusion). */
export function localRings(mp: MP, o: Obj): { outer: Pt[]; holes: Pt[][] }[] {
  const c = Math.cos(o.rot), s = Math.sin(o.rot); const lp = (q: [number, number]) => ({ x: (q[0] - o.x) * c + (q[1] - o.y) * s, y: -(q[0] - o.x) * s + (q[1] - o.y) * c });
  return mp.map(poly => { const rs = poly.map(r => { const rr = r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r; return rr.map(lp); }); return { outer: rs[0], holes: rs.slice(1) }; });
}
export function worldRings(mp: MP): { outer: Pt[]; holes: Pt[][] }[] {
  return mp.map(poly => { const rs = poly.map(r => (r.length > 1 && r[0][0] === r[r.length - 1][0] && r[0][1] === r[r.length - 1][1] ? r.slice(0, -1) : r).map(q => ({ x: q[0], y: q[1] }))); return { outer: rs[0], holes: rs.slice(1) }; });
}
