import { FT, IN, UnitSystem, setUnits } from './units';
import { CAT_BY_KEY, MATS } from './catalog';

export interface Pt { x: number; y: number }
export interface V3 { x: number; y: number; z: number }
export interface Wall { id: string; a: Pt; b: Pt; thickness: number; height: number; color: string; hidden?: boolean; /** curved wall: signed bulge (sagitta, m) at the chord middle, + = to the left of a→b; 0 / missing = straight */ curve?: number;
  /** per-side finish (PATTERNS key; missing = paint in `color`). Inside = the side facing a room. */ insideFinish?: string; outsideFinish?: string; /** per-side solid paint (falls back to color) */ insideColor?: string; outsideColor?: string }
export type OpeningKind = 'door' | 'window' | 'opening' | 'slider';
export interface Opening { id: string; kind: OpeningKind; style?: string; wallId: string; t: number; width: number; height: number; sill: number; flip: boolean; hingeRight: boolean; hidden?: boolean; /** header over the opening (HEADERS key) */ header?: string }
export interface Room { id: string; name: string; pts: Pt[]; floor: string; ceilingHeight: number; showCeiling: boolean; outdoor?: boolean; smooth?: boolean; curb?: boolean; thickness?: number; hidden?: boolean }
export interface Obj { id: string; kind: string; name: string; x: number; y: number; w: number; d: number; h: number; elev: number; rot: number; color: string; finish?: string; hidden?: boolean; /** chosen material (index into the item's Good/Better/Best set) */ mat?: number; /** shown material index in a tier preview */ _mi?: number; [k: string]: any }
export interface Measure { id: string; a: V3; b: V3 }
export interface Background { assetId: string; x: number; y: number; mpp: number; rot: number; opacity: number; wpx: number; hpx: number; locked: boolean; visible: boolean; name: string; in3d?: boolean; inPdf?: boolean; year?: number; source?: string }
export interface ScanRef { assetId: string; name: string; format: string; scale: number; x: number; y: number; z: number; rotY: number; visible: boolean; opacity: number; cutHeight: number; showInPlan: boolean; calibrated: boolean; upZ: boolean; source: string }
export interface PhotoItem { id: string; kind: string; x: number; y: number; s: number; flip?: boolean; pts?: { x: number; y: number }[]; mat?: string }
export interface PhotoDesign { id: string; assetId: string; name: string; wpx: number; hpx: number; horizon: number; items: PhotoItem[]; ref?: { pts: { x: number; y: number }[]; w: number; h: number }; meas?: { a: { x: number; y: number }; b: { x: number; y: number } }[] }
export interface Defaults { wallHeight: number; wallThickness: number; doorW: number; doorH: number; winW: number; winH: number; sill: number; ceiling: number }
export interface Mockup { id: string; color: string; size: number; kind: 'free' | 'line' | 'rect'; pts: [number, number, number][]; n: [number, number, number] }
export interface Project {
  id: string; name: string; client: string; address: string; notes: string; units: UnitSystem;
  walls: Wall[]; openings: Opening[]; rooms: Room[]; objects: Obj[]; measures: Measure[];
  /** 3D freehand mockup ink stuck on walls / floors (world meters; y up) */ mockups?: Mockup[]; mockHidden?: boolean;
  background: Background | null; scan: ScanRef | null; defaults: Defaults; prices: Record<string, number>; markup: number; photos: PhotoDesign[]; created: number; updated: number; version: number;
  lot?: Pt[] | null; geo?: { lat: number; lon: number; address: string; parcel?: string; source?: string } | null;
  lineCfg?: Record<string, { waste?: number; markup?: number }>; /** labor $ per unit for this job (overrides the price book) */ labor?: Record<string, number>; tcfg?: Partial<TakeoffCfg>; options?: ProposalOption[];
  setbacks?: { front: number; side: number; rear: number; pool: number } | null; northDeg?: number;
}
export interface TakeoffCfg { palletSf: number; baseIn: number; sandIn: number; baseTonsPerYd: number; slabIn: number; mulchIn: number; rockIn: number; soilIn: number; sodWaste: number; paverWaste: number }
export const TCFG_DEFAULTS: TakeoffCfg = { palletSf: 450, baseIn: 4, sandIn: 1, baseTonsPerYd: 1.4, slabIn: 4, mulchIn: 3, rockIn: 2, soilIn: 4, sodWaste: 5, paverWaste: 5 };
export interface ProposalOption { name: string; desc: string; factor: number; price?: number | null; skin?: Record<string, string> }
export const DEFAULT_OPTIONS: ProposalOption[] = [
  { name: 'Good', desc: 'Standard materials, as drawn.', factor: 1 },
  { name: 'Better', desc: 'Upgraded materials and finishes.', factor: 1.15, skin: { concrete: 'pavers', stamped: 'pavers', carpet: 'lvp' } },
  { name: 'Best', desc: 'Premium materials, extended warranty.', factor: 1.3, skin: { concrete: 'travertine', pavers: 'travertine', stamped: 'travertine', carpet: 'wood', lvp: 'wood', tile: 'marble' } },
];
export type SelKind = 'wall' | 'opening' | 'room' | 'object' | 'measure' | 'background' | 'scan' | 'joint';
export interface Selection { kind: SelKind; id: string; pt?: Pt }

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);

export function defaultDefaults(): Defaults {
  return { wallHeight: 9 * FT, wallThickness: 4.5 * IN, doorW: 32 * IN, doorH: 80 * IN, winW: 36 * IN, winH: 48 * IN, sill: 36 * IN, ceiling: 9 * FT };
}
export function newProject(name = 'Untitled project'): Project {
  const now = Date.now();
  return { id: uid(), name, client: '', address: '', notes: '', units: 'imperial', walls: [], openings: [], rooms: [], objects: [], measures: [], background: null, scan: null, defaults: defaultDefaults(), prices: {}, markup: 0, photos: [], created: now, updated: now, version: 1 };
}

export const FLOORS: Record<string, { label: string; color: string }> = {
  tile: { label: 'Tile', color: '#d9d4c7' },
  wood: { label: 'Wood', color: '#b98a5a' },
  lvp: { label: 'Vinyl plank', color: '#a88f74' },
  carpet: { label: 'Carpet', color: '#8f8a84' },
  concrete: { label: 'Concrete', color: '#a5a5a0' },
  pavers: { label: 'Pavers', color: '#c19a7a' },
  grass: { label: 'Grass / sod', color: '#6e9b4f' },
  pool: { label: 'Pool water', color: '#4fa3d1' },
  mulch: { label: 'Mulch', color: '#6b4a32' },
  rock: { label: 'Rock', color: '#c8c3b8' },
  marble: { label: 'Marble', color: '#ece9e4' },
  darkwood: { label: 'Dark wood', color: '#6b4a32' },
  graytile: { label: 'Gray tile', color: '#9a9a96' },
  soil: { label: 'Topsoil / fill', color: '#5a4636' },
  travertine: { label: 'Travertine', color: '#e3d5bd' },
  stamped: { label: 'Stamped concrete', color: '#a98f7a' },
  herringbone: { label: 'Herringbone wood', color: '#b98a5a' },
  plankoak: { label: 'Wide-plank oak', color: '#c39a6b' },
  tilestraight: { label: 'Straight tile 24"', color: '#e6e1d8' },
  tileoffset: { label: 'Offset tile 12x24', color: '#d9d5cc' },
  diagonal: { label: 'Diagonal tile', color: '#e7e1d6' },
  travpav: { label: 'Travertine pavers (French)', color: '#e6d8bf' },
};

export const OBJECT_PRESETS = CAT_BY_KEY;
export const FLOOR_EXTRA = 0;

type Listener = (what: string) => void;

class Store {
  p: Project = newProject();
  sel: Selection | null = null;
  assets = new Map<string, Blob>();
  private undoStack: string[] = [];
  private redoStack: string[] = [];
  private listeners: Listener[] = [];
  private pending: string | null = null;
  dirty = false;
  /** customer view-only link: every edit is rolled back */
  readOnly = false;

  on(fn: Listener) { this.listeners.push(fn); }
  emit(what = 'change') { for (const l of this.listeners) l(what); }

  load(p: Project) {
    this.p = migrate(p); this.sel = null; this.undoStack = []; this.redoStack = [];
    setUnits(this.p.units); this.emit('load');
  }
  /** One-shot mutation with undo. */
  mutate(fn: (p: Project) => void, what = 'change') {
    if (this.readOnly) return;
    const before = JSON.stringify(this.p);
    fn(this.p);
    this.pushUndo(before); this.emit(what);
  }
  /** For continuous drags: begin() then live edits + emit, then end(). */
  begin() { if (this.pending == null) this.pending = JSON.stringify(this.p); }
  end() {
    if (this.pending == null) return;
    const before = this.pending; this.pending = null;
    if (this.readOnly) { this.p = JSON.parse(before); this.emit('change'); return; }
    if (before !== JSON.stringify(this.p)) this.pushUndo(before);
    this.emit('change');
  }
  private pushUndo(before: string) {
    this.undoStack.push(before); if (this.undoStack.length > 150) this.undoStack.shift();
    this.redoStack = []; this.p.updated = Date.now(); this.dirty = true;
  }
  canUndo() { return this.undoStack.length > 0; }
  canRedo() { return this.redoStack.length > 0; }
  undo() { const s = this.undoStack.pop(); if (!s) return; this.redoStack.push(JSON.stringify(this.p)); this.p = JSON.parse(s); this.validateSel(); setUnits(this.p.units); this.dirty = true; this.emit('change'); }
  redo() { const s = this.redoStack.pop(); if (!s) return; this.undoStack.push(JSON.stringify(this.p)); this.p = JSON.parse(s); this.validateSel(); setUnits(this.p.units); this.dirty = true; this.emit('change'); }
  select(s: Selection | null) { this.sel = s; this.emit('select'); }
  validateSel() { if (this.sel && !findSel(this.p, this.sel)) this.sel = null; }

  wall(id: string) { return this.p.walls.find(w => w.id === id); }
}
export const store = new Store();

export function findSel(p: Project, s: Selection): any {
  switch (s.kind) {
    case 'wall': return p.walls.find(w => w.id === s.id);
    case 'opening': return p.openings.find(w => w.id === s.id);
    case 'room': return p.rooms.find(w => w.id === s.id);
    case 'object': return p.objects.find(w => w.id === s.id);
    case 'measure': return p.measures.find(w => w.id === s.id);
    case 'background': return p.background;
    case 'scan': return p.scan;
    case 'joint': return p.walls.find(w => w.id === s.id);
  }
}

export function migrate(p: any): Project {
  const base = newProject();
  const out = { ...base, ...p };
  out.defaults = { ...base.defaults, ...(p.defaults || {}) };
  if (!out.prices) out.prices = {}; if (out.markup == null) out.markup = 0; if (!out.lineCfg) out.lineCfg = {}; if (out.lot === undefined) out.lot = null;
  for (const k of ['walls', 'openings', 'rooms', 'objects', 'measures', 'photos']) if (!Array.isArray(out[k])) out[k] = [];
  return out as Project;
}

// ---- geometry helpers ----
export const dist = (a: Pt, b: Pt) => Math.hypot(b.x - a.x, b.y - a.y);
export const wallLen = (w: Wall) => dist(w.a, w.b);
export const wallAngle = (w: Wall) => Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x);
export function wallDir(w: Wall): Pt { const L = wallLen(w) || 1; return { x: (w.b.x - w.a.x) / L, y: (w.b.y - w.a.y) / L }; }
export function pointOnWall(w: Wall, t: number): Pt { const d = wallDir(w); return { x: w.a.x + d.x * t, y: w.a.y + d.y * t }; }
/** Curved wall geometry (null when straight): circle center, radius, start angle, signed sweep. */
export function wallArc(w: Wall): { c: Pt; R: number; a0: number; sweep: number } | null {
  const s = w.curve || 0; const L = wallLen(w); if (Math.abs(s) < 0.01 || L < 0.05) return null; const d = wallDir(w), n = { x: -d.y, y: d.x }; const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
  const R = (L * L / 4 + s * s) / (2 * Math.abs(s)); const top = { x: m.x + n.x * s, y: m.y + n.y * s }; const sg = Math.sign(s); const c = { x: top.x - n.x * sg * R, y: top.y - n.y * sg * R };
  const half = 2 * Math.atan(2 * Math.abs(s) / L); const a0 = Math.atan2(w.a.y - c.y, w.a.x - c.x); let sweep = 2 * half; const tm = a0 + sweep / 2; if (Math.hypot(c.x + R * Math.cos(tm) - top.x, c.y + R * Math.sin(tm) - top.y) > Math.hypot(c.x + R * Math.cos(a0 - sweep / 2) - top.x, c.y + R * Math.sin(a0 - sweep / 2) - top.y)) sweep = -sweep;
  return { c, R, a0, sweep };
}
/** Points along the wall centerline (2 for straight walls, n+1 along an arc). */
export function wallPts(w: Wall, n = 24): Pt[] { const A = wallArc(w); if (!A) return [w.a, w.b]; const out: Pt[] = []; for (let k = 0; k <= n; k++) { const t = A.a0 + A.sweep * k / n; out.push(k === 0 ? { ...w.a } : k === n ? { ...w.b } : { x: A.c.x + A.R * Math.cos(t), y: A.c.y + A.R * Math.sin(t) }); } return out; }
/** True length along the wall (arc length for curved walls). */
export function wallTrueLen(w: Wall) { const A = wallArc(w); return A ? A.R * Math.abs(A.sweep) : wallLen(w); }
/** Distance from p to the wall centerline (curve aware). */
export function distToWall(p: Pt, w: Wall) { const P = wallPts(w, 32); let d = Infinity; for (let i = 0; i < P.length - 1; i++) d = Math.min(d, projectOnSeg(p, P[i], P[i + 1]).d); return d; }
/** Middle of the wall centerline (top of the arc for curved walls). */
export function wallMid(w: Wall): Pt { const d = wallDir(w); const s = w.curve || 0; return { x: (w.a.x + w.b.x) / 2 - d.y * s, y: (w.a.y + w.b.y) / 2 + d.x * s }; }
export function projectOnSeg(p: Pt, a: Pt, b: Pt) {
  const dx = b.x - a.x, dy = b.y - a.y; const L2 = dx * dx + dy * dy || 1e-9;
  let u = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2; const uc = Math.max(0, Math.min(1, u));
  const q = { x: a.x + dx * uc, y: a.y + dy * uc };
  return { u, uc, q, d: dist(p, q), t: uc * Math.sqrt(L2) };
}
export function polyArea(pts: Pt[]) { let s = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; s += a.x * b.y - b.x * a.y; } return Math.abs(s) / 2; }
export function polyCentroid(pts: Pt[]): Pt {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; const f = p.x * q.y - q.x * p.y; a += f; cx += (p.x + q.x) * f; cy += (p.y + q.y) * f; }
  if (Math.abs(a) < 1e-9) { const n = pts.length || 1; return { x: pts.reduce((s, p) => s + p.x, 0) / n, y: pts.reduce((s, p) => s + p.y, 0) / n }; }
  return { x: cx / (3 * a), y: cy / (3 * a) };
}
export function pointInPoly(p: Pt, pts: Pt[]) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}
export function polyPerimeter(pts: Pt[]) { let s = 0; for (let i = 0; i < pts.length; i++) s += dist(pts[i], pts[(i + 1) % pts.length]); return s; }
export function objCorners(o: Obj): Pt[] {
  const c = Math.cos(o.rot), s = Math.sin(o.rot); const hw = o.w / 2, hd = o.d / 2;
  return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => ({ x: o.x + x * c - y * s, y: o.y + x * s + y * c }));
}
/** Openings on a wall, clamped. */
export function wallOpenings(p: Project, w: Wall) { return p.openings.filter(o => o.wallId === w.id).sort((a, b) => a.t - b.t); }

/** Room/area outline; smooth=true turns corner points into a closed Catmull-Rom curve (beds, paths, kidney shapes). */
export function roomOutline(r: Room): Pt[] {
  const P = r.pts; if (!r.smooth || P.length < 3) return P;
  const out: Pt[] = []; const n = P.length; const seg = 10;
  for (let i = 0; i < n; i++) {
    const p0 = P[(i - 1 + n) % n], p1 = P[i], p2 = P[(i + 1) % n], p3 = P[(i + 2) % n];
    for (let k = 0; k < seg; k++) { const t = k / seg, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push({ x: f(p0.x, p1.x, p2.x, p3.x), y: f(p0.y, p1.y, p2.y, p3.y) }); }
  }
  return out;
}

/** The project without the items hidden in the Objects list (drawing, 3D, tapping). Same object when nothing is hidden. */
let viewSkin: Record<string, string> | null = null;
/** Show the design in another option's materials (Good / Better / Best) without changing it. */
let viewTier = 0;
export function setViewSkin(s: Record<string, string> | null, tier = 0) { viewTier = s || tier ? tier : 0; viewSkin = (s && Object.keys(s).length) || viewTier ? { ...(s || {}) } : null; }
export const getViewTier = () => viewTier;
/** The object as shown in a Good / Better / Best preview: its chosen material, upgraded to at least the tier. */
export function tierObj(o: Obj, tier: number): Obj { const set = MATS[CAT_BY_KEY[o.kind]?.mset || '']; if (!set || !tier) return o; const base = o.mat ?? 0; const k = Math.min(set.length - 1, Math.max(base, tier)); if (k === base) return o; const m = set[k]; return { ...o, color: m.color, finish: m.finish || o.finish, _mi: k }; }
export function visibleProject(P: Project): Project {
  if (viewSkin) { const sk = viewSkin; viewSkin = null; const Q = visibleProject(P); viewSkin = sk; const t = viewTier; return { ...Q, rooms: Q.rooms.map(r => sk[r.floor] ? { ...r, floor: sk[r.floor] } : r), objects: t ? Q.objects.map(o => tierObj(o, t)) : Q.objects }; }
  if (!P.walls.some(w => w.hidden) && !P.openings.some(o => o.hidden) && !P.rooms.some(r => r.hidden) && !P.objects.some(o => o.hidden)) return P;
  const walls = P.walls.filter(w => !w.hidden); const ids = new Set(walls.map(w => w.id));
  return { ...P, walls, openings: P.openings.filter(o => !o.hidden && ids.has(o.wallId)), rooms: P.rooms.filter(r => !r.hidden), objects: P.objects.filter(o => !o.hidden) };
}

/** Join straight walls that meet end to end with nothing else at the joint (an over-split run becomes one wall). Openings keep their spot. Returns how many joins were made. */
export function mergeCollinearWalls(p: Project, only?: Set<string>): number {
  const E = 0.03; let n = 0; const D = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);
  for (let again = true; again;) { again = false;
    outer: for (const w1 of p.walls) { if (w1.hidden || (only && !only.has(w1.id))) continue;
      for (const w2 of p.walls) { if (w2 === w1 || w2.hidden || (only && !only.has(w2.id)) || Math.abs(w1.thickness - w2.thickness) > 0.01 || Math.abs(w1.height - w2.height) > 0.01) continue;
        let J: Pt | null = null, f1: Pt | null = null, f2: Pt | null = null;
        for (const [j1, o1] of [[w1.a, w1.b], [w1.b, w1.a]]) for (const [j2, o2] of [[w2.a, w2.b], [w2.b, w2.a]]) if (!J && D(j1, j2) < E) { J = j1; f1 = o1; f2 = o2; }
        if (!J || !f1 || !f2) continue; const L1 = D(J, f1), L2 = D(J, f2); if (L1 < 0.01 || L2 < 0.01) continue;
        const u1 = { x: (f1.x - J.x) / L1, y: (f1.y - J.y) / L1 }, u2 = { x: (f2.x - J.x) / L2, y: (f2.y - J.y) / L2 };
        if (u1.x * u2.x + u1.y * u2.y > -0.9995) continue; // must point in opposite directions (straight through)
        const busy = p.walls.some(w => w !== w1 && w !== w2 && !w.hidden && (D(w.a, J!) < E + w1.thickness / 2 || D(w.b, J!) < E + w1.thickness / 2 || projectOnSeg(J!, w.a, w.b).d < w.thickness / 2 + E));
        if (busy) continue;
        const pos = new Map<string, Pt>(); for (const o of p.openings) if (o.wallId === w1.id || o.wallId === w2.id) { const w = o.wallId === w1.id ? w1 : w2; pos.set(o.id, pointOnWall(w, o.t)); }
        const a = { ...f1 }, b = { ...f2 }; w1.a = a; w1.b = b; const L = D(a, b);
        for (const o of p.openings) { const q = pos.get(o.id); if (!q) continue; o.wallId = w1.id; o.t = Math.max(o.width / 2, Math.min(L - o.width / 2, D(a, q))); }
        p.walls = p.walls.filter(w => w !== w2); n++; again = true; break outer; } } }
  return n;
}
