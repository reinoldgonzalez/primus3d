import * as SK from './sketch';
import { drawChainDims, drawNorth } from './dims';
import { PATTERNS, patternTex } from './patterns';
/** 2D plan floor texture overlays (subtle, real scale). */
const FLOOR_PAT: Record<string, string> = { tile: 'tilestraight', wood: 'plankoak', lvp: 'plankoak', darkwood: 'plankoak', graytile: 'tileoffset', marble: 'tilestraight', pavers: 'travpav', travertine: 'travpav', concrete: 'concrete', stamped: 'stamped' };
const patCache = new WeakMap<CanvasRenderingContext2D, Map<string, CanvasPattern | null>>();
function floorPattern(c: CanvasRenderingContext2D, key: string): CanvasPattern | null { let m = patCache.get(c); if (!m) { m = new Map(); patCache.set(c, m); } if (m.has(key)) return m.get(key)!; const t = patternTex(key); let p: CanvasPattern | null = null;
  try { p = c.createPattern(t!.image as HTMLCanvasElement, 'repeat'); const k = PATTERNS[key].tile / 512; p?.setTransform(new DOMMatrix([k, 0, 0, k, 0, 0])); } catch { p = null; } m.set(key, p); return p; }
import { roomOutline, wallArc, wallPts, wallTrueLen, distToWall, wallMid } from './model';
import { drawSite } from './site';
import { placeLabel, labelsReset } from './labels';
import { store, visibleProject, Pt, Wall, Opening, Obj, Project, uid, dist, wallLen, wallDir, pointOnWall, projectOnSeg, polyArea, polyCentroid, pointInPoly, objCorners, wallOpenings, FLOORS, OBJECT_PRESETS, Selection, OpeningKind } from './model';
import { fmtLen, fmtArea, getUnits, FT, IN } from './units';
import { OPENING_BY_KEY, HEADER_BY_KEY, headerLen, syncSizeName } from './catalog';
import { poolOutline, offsetOutline, arcBand } from './outline';
import { roofPlanShape } from './roof';
import { netOf, Net } from './layers';
import { cageCfg, cagePosts } from './cage';

export type Tool = 'select' | 'sketch' | 'wall' | 'room' | 'door' | 'window' | 'opening' | 'slider' | 'object' | 'measure' | 'calibrate' | 'pan';
export interface PlanHooks {
  askDistance(measuredM: number): Promise<number | null>;
  onDraftChange(): void;
  toast(msg: string): void;
  onSketch?(res: { walls: string[]; objects: string[]; room?: string }, kind: string): void;
  onDimTap?(wallId: string, sx: number, sy: number): void;
}
export interface ViewXf { cx: number; cy: number; scale: number }
export interface Underlay { img: CanvasImageSource; x: number; y: number; w: number; h: number; opacity: number }

const images = new Map<string, HTMLImageElement>();
export function assetImage(id: string, onload: () => void): HTMLImageElement | null {
  let im = images.get(id);
  if (im) return im.complete && im.naturalWidth ? im : null;
  const b = store.assets.get(id); if (!b) return null;
  im = new Image(); im.onload = onload; im.src = URL.createObjectURL(b); images.set(id, im); return null;
}

export class PlanView {
  ctx: CanvasRenderingContext2D;
  v: ViewXf = { cx: 0, cy: 0, scale: 40 };
  tool: Tool = 'select';
  objectPreset = 'base';
  snap = true; showDims = true;
  /** auto-convert review: colour walls/doors/windows */
  review = false;
  /** 'Place on lot': one-finger drag moves this set of walls/rooms/objects together */
  place: null | { walls: Set<string>; rooms: Set<string>; objects: Set<string> } = null;
  /** Apple Pencil palm rejection: while the pen is down (and shortly after), ignore touches */
  private penUntil = 0;
  wallStart: Pt | null = null; cursor: Pt | null = null; chainCount = 0;
  roomPts: Pt[] = [];
  measA: Pt | null = null;
  calA: Pt | null = null; calB: Pt | null = null;
  scanUnderlay: Underlay | null = null;
  private pointers = new Map<number, { x: number; y: number }>();
  private pinch: { d: number; mid: { x: number; y: number }; scale: number; world: Pt } | null = null;
  private drag: null | { kind: string; start: Pt; last: Pt; data?: any; moved: boolean; screen: { x: number; y: number } } = null;
  private raf = 0; private visible = true;
  /** desktop: hold Space to pan with the left mouse button */
  spaceDown = false;
  hover: Selection | null = null;
  lastDir = 0;
  /** ✏️ Sketch: raw stroke + settings */
  sketchPts: Pt[] = []; sketchOpts: SK.SketchOpts = { snap: 90, close: true }; sketchAs: SK.SketchAs = 'wall'; sketchMove = false;

  constructor(public canvas: HTMLCanvasElement, public hooks: PlanHooks) {
    this.ctx = canvas.getContext('2d')!;
    store.on(() => this.redraw());
    new ResizeObserver(() => this.resize()).observe(canvas);
    canvas.addEventListener('pointerdown', e => this.onDown(e));
    canvas.addEventListener('pointermove', e => this.onMove(e));
    canvas.addEventListener('pointerup', e => this.onUp(e));
    canvas.addEventListener('pointercancel', e => this.onUp(e, true));
    canvas.addEventListener('wheel', e => { e.preventDefault(); const dy = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1); const f = Math.exp(-Math.max(-240, Math.min(240, dy)) * (e.ctrlKey ? 0.01 : 0.0015)); const r = canvas.getBoundingClientRect(); this.zoomAt(e.clientX - r.left, e.clientY - r.top, f); }, { passive: false });
    canvas.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !this.drag) { this.cursor = null; this.setHover(null); this.redraw(); } });
    canvas.addEventListener('dblclick', e => { if (this.tool === 'wall') this.finishWall(); if (this.tool === 'room') this.finishRoom(); e.preventDefault(); });
    canvas.addEventListener('contextmenu', e => e.preventDefault());
  }
  setVisible(v: boolean) { this.visible = v; if (v) { this.resize(); } }
  resize() {
    const r = this.canvas.getBoundingClientRect(); const dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (!r.width) return;
    this.canvas.width = Math.round(r.width * dpr); this.canvas.height = Math.round(r.height * dpr); this.redraw();
  }
  get w() { return this.canvas.clientWidth; } get h() { return this.canvas.clientHeight; }
  toWorld(sx: number, sy: number): Pt { return { x: this.v.cx + (sx - this.w / 2) / this.v.scale, y: this.v.cy + (sy - this.h / 2) / this.v.scale }; }
  toScreen(p: Pt) { return { x: (p.x - this.v.cx) * this.v.scale + this.w / 2, y: (p.y - this.v.cy) * this.v.scale + this.h / 2 }; }
  zoomAt(sx: number, sy: number, f: number) {
    const before = this.toWorld(sx, sy); this.v.scale = Math.max(2, Math.min(2000, this.v.scale * f));
    const after = this.toWorld(sx, sy); this.v.cx += before.x - after.x; this.v.cy += before.y - after.y; this.redraw();
  }
  setHover(h: Selection | null) { const a = this.hover, b = h; if (a?.kind === b?.kind && a?.id === b?.id) return; this.hover = h; this.updateCursor(); this.redraw(); }
  /** Mouse cursor per tool / what is under the pointer. */
  updateCursor() {
    const t = this.tool; let c = 'default';
    if (this.drag?.kind === 'pan' || (this.drag?.kind === 'pan-select' && this.drag.moved)) c = 'grabbing';
    else if (this.spaceDown || t === 'pan') c = 'grab';
    else if (this.eraser) c = this.hover ? 'pointer' : 'not-allowed';
    else if (t === 'select') c = this.hover ? (store.sel && store.sel.id === this.hover.id ? 'move' : 'pointer') : 'default';
    else c = 'crosshair';
    this.canvas.style.cursor = c;
  }
  setTool(t: Tool) {
    this.tool = t; this.wallStart = null; this.roomPts = []; this.measA = null; this.calA = this.calB = null; this.chainCount = 0;
    this.updateCursor(); this.hooks.onDraftChange(); this.redraw();
  }
  fit(p = store.p) {
    const pts: Pt[] = [];
    p.walls.forEach(w => pts.push(w.a, w.b)); p.rooms.forEach(r => pts.push(...r.pts)); p.objects.forEach(o => pts.push(...objCorners(o)));
    const bg = p.background; if (bg && bg.visible) { pts.push({ x: bg.x, y: bg.y }, { x: bg.x + bg.wpx * bg.mpp, y: bg.y + bg.hpx * bg.mpp }); }
    if (this.scanUnderlay) { const u = this.scanUnderlay; pts.push({ x: u.x, y: u.y }, { x: u.x + u.w, y: u.y + u.h }); }
    if (!pts.length) { this.v = { cx: 3, cy: 2, scale: Math.min(this.w, this.h) / 12 || 40 }; this.redraw(); return; }
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const q of pts) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
    const bw = Math.max(x1 - x0, 1), bh = Math.max(y1 - y0, 1);
    this.v = { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, scale: Math.min(this.w / (bw * 1.25), this.h / (bh * 1.35)) };
    this.redraw();
  }
  redraw() { if (this.raf) return; this.raf = requestAnimationFrame(() => { this.raf = 0; if (this.visible) this.draw(); }); }

  // ---------- snapping ----------
  gridStep() { return getUnits() === 'metric' ? 0.05 : 3 * IN; }
  snapPoint(p: Pt, from?: Pt | null, excludeWall?: string): Pt {
    if (!this.snap) return p;
    const tol = 14 / this.v.scale; let best: Pt | null = null, bd = tol;
    for (const w of store.p.walls) { if (w.id === excludeWall) continue; for (const q of [w.a, w.b]) { const d = dist(p, q); if (d < bd) { bd = d; best = q; } } }
    for (const r of store.p.rooms) for (const q of r.pts) { const d = dist(p, q); if (d < bd) { bd = d; best = q; } }
    if (best) return { ...best };
    if (from) {
      // angle snap to 15deg, length to grid
      const dx = p.x - from.x, dy = p.y - from.y; let L = Math.hypot(dx, dy); let a = Math.atan2(dy, dx);
      const step = Math.PI / 12; const as = Math.round(a / step) * step;
      if (Math.abs(as - a) < 0.06) a = as;
      const g = this.gridStep(); L = Math.round(L / g) * g;
      let q = { x: from.x + Math.cos(a) * L, y: from.y + Math.sin(a) * L };
      // snap onto wall line
      for (const w of store.p.walls) { if (w.id === excludeWall) continue; const pr = projectOnSeg(p, w.a, w.b); if (pr.d < tol * 0.6 && pr.u > 0 && pr.u < 1) { q = pr.q; break; } }
      return q;
    }
    for (const w of store.p.walls) { if (w.id === excludeWall) continue; const pr = projectOnSeg(p, w.a, w.b); if (pr.d < tol * 0.6) return pr.q; }
    const g = this.gridStep(); return { x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g };
  }

  // ---------- hit testing ----------
  hit(p: Pt): Selection | null {
    const tol = 10 / this.v.scale; const P = visibleProject(store.p); const sel = store.sel;
    // handles of current selection
    if (sel) {
      if (sel.kind === 'wall' || sel.kind === 'joint') { const w = store.wall(sel.id); if (w) { for (const q of [w.a, w.b]) if (dist(p, q) < tol * 1.6) return { kind: 'joint', id: w.id, pt: { ...q } }; if (dist(p, wallMid(w)) < tol * 1.6) return { kind: 'bulge' as any, id: w.id }; } }
      if (sel.kind === 'object') { const o = P.objects.find(o => o.id === sel.id); if (o) {
        // bigger hit areas (fingers); the nearest handle wins when several overlap on a small item
        const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches; const hr = (coarse ? 30 : 20) / this.v.scale;
        const L = (lx: number, ly: number) => ({ x: o.x + lx * Math.cos(o.rot) - ly * Math.sin(o.rot), y: o.y + lx * Math.sin(o.rot) + ly * Math.cos(o.rot) });
        const cands: [number, number][] = [[-1, dist(p, this.objRotHandle(o))], [-2, dist(p, objCorners(o)[2])], [-3, dist(p, L(o.w / 2, 0))], [-4, dist(p, L(0, o.d / 2))]];
        // on a tiny item the handles sit on top of each other: shrink the radius to a third of the item's smaller side so each one stays reachable
        const rr = Math.min(hr, Math.max(10 / this.v.scale, Math.min(o.w, o.d) / 2.2)); const best = cands.filter(([, d]) => d < (rr)).sort((a, b) => a[1] - b[1])[0] || cands.filter(([, d]) => d < hr).sort((a, b) => a[1] - b[1])[0];
        if (best) return { kind: 'object', id: o.id, pt: { x: best[0], y: best[0] } };
      } }
      if (sel.kind === 'room') { const r = P.rooms.find(r => r.id === sel.id); if (r) { for (let i = 0; i < r.pts.length; i++) if (dist(p, r.pts[i]) < tol * 1.6) return { kind: 'room', id: r.id, pt: { x: i, y: -9 } };
        for (let i = 0; i < r.pts.length; i++) { const a = r.pts[i], b = r.pts[(i + 1) % r.pts.length]; if (dist(p, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }) < tol * 1.6) return { kind: 'room', id: r.id, pt: { x: i, y: -8 } }; } } }
      if (sel.kind === 'measure') { const m = P.measures.find(m => m.id === sel.id); if (m) { if (dist(p, { x: m.a.x, y: m.a.z }) < tol * 1.6) return { kind: 'measure', id: m.id, pt: { x: 0, y: -9 } }; if (dist(p, { x: m.b.x, y: m.b.z }) < tol * 1.6) return { kind: 'measure', id: m.id, pt: { x: 1, y: -9 } }; } }
    }
    for (const o of P.openings) { const w = store.wall(o.wallId); if (!w) continue; const c = pointOnWall(w, o.t); const pr = projectOnSeg(p, w.a, w.b); if (pr.d < w.thickness / 2 + tol && Math.abs(pr.t - o.t) < o.width / 2) return { kind: 'opening', id: o.id }; void c; }
    for (const m of P.measures) { const pr = projectOnSeg(p, { x: m.a.x, y: m.a.z }, { x: m.b.x, y: m.b.z }); if (pr.d < tol) return { kind: 'measure', id: m.id }; }
    for (let i = P.objects.length - 1; i >= 0; i--) { const o = P.objects[i]; if (pointInPoly(p, objCorners(o))) return { kind: 'object', id: o.id }; }
    for (const w of P.walls) { if (distToWall(p, w) < w.thickness / 2 + tol) return { kind: 'wall', id: w.id }; }
    for (let i = P.rooms.length - 1; i >= 0; i--) { const r = P.rooms[i]; if (pointInPoly(p, roomOutline(r))) return { kind: 'room', id: r.id }; }
    return null;
  }
  objRotHandle(o: Obj): Pt { const off = o.d / 2 + 18 / this.v.scale; return { x: o.x + Math.sin(o.rot) * off, y: o.y - Math.cos(o.rot) * off }; }

  // ---------- pointer ----------
  private sp(e: PointerEvent) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  onDown(e: PointerEvent) {
    if (e.pointerType === 'pen') { this.penUntil = Infinity; for (const id of [...this.pointers.keys()]) this.pointers.delete(id); this.drag = null; this.pinch = null; }
    else if (e.pointerType === 'touch' && performance.now() < this.penUntil) return;
    try { this.canvas.setPointerCapture(e.pointerId); } catch { /* synthetic or already-lifted pointer */ }
    const s = this.sp(e); this.pointers.set(e.pointerId, s);
    if (this.pointers.size === 2) {
      // start pinch; cancel single-finger drag
      if (this.drag && this.drag.moved && this.drag.kind !== 'pan') store.end();
      this.drag = null; this.sketchPts = [];
      const [a, b] = [...this.pointers.values()]; const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mid, scale: this.v.scale, world: this.toWorld(mid.x, mid.y) }; return;
    }
    if (this.pointers.size > 2) return;
    const p = this.toWorld(s.x, s.y);
    if (e.button === 1 || e.button === 2 || this.tool === 'pan' || (this.spaceDown && e.button === 0)) { this.drag = { kind: 'pan', start: p, last: p, moved: false, screen: s }; this.updateCursor(); return; }
    if (this.tool === 'sketch' && this.sketchMove && e.button === 0) { this.drag = { kind: 'pan', start: p, last: p, moved: false, screen: s }; return; }
    if (this.tool === 'sketch' && e.button === 0) { this.sketchPts = [p]; document.getElementById('sketchchip')?.remove(); document.getElementById('hint')?.classList.add('fade'); this.drag = { kind: 'sketch', start: p, last: p, moved: false, screen: s }; this.redraw(); return; }
    if (this.tool === 'select' && !this.place && !this.eraser && this.hooks.onDimTap) { const wd = this.dimAt(s.x, s.y); if (wd) { this.hooks.onDimTap(wd, s.x, s.y); return; } }
    if (this.tool === 'select' && this.place) { this.drag = { kind: 'place', start: p, last: p, moved: false, screen: s }; return; }
    if (this.tool === 'select' && this.eraser) { const h = this.hit(p); if (h && h.kind !== 'background' && h.kind !== 'scan') this.onErase?.({ kind: h.kind === 'joint' ? 'wall' : h.kind, id: h.id }); else this.drag = { kind: 'pan', start: p, last: p, moved: false, screen: s }; return; }
    if (this.tool === 'select') {
      const h = this.hit(p);
      if (h) {
        // keep selection kind for handles
        if (h.kind === 'joint' || (h.kind as any) === 'bulge') { if (store.sel?.kind !== 'wall' || store.sel.id !== h.id) store.select({ kind: 'wall', id: h.id }); } else if (!(store.sel && store.sel.id === h.id && h.pt)) store.select({ kind: h.kind, id: h.id });
        this.drag = { kind: h.kind, start: p, last: p, data: h, moved: false, screen: s };
        if (h.kind === 'room' && h.pt && h.pt.y === -9) { const dd = this.drag; clearTimeout(this.lpTimer); this.lpTimer = setTimeout(() => { if (this.drag !== dd || dd.moved) return; const r = store.p.rooms.find(q => q.id === h.id); if (!r || r.pts.length <= 3) { this.hooks.toast?.('An area needs at least 3 points'); return; } this.drag = null; store.mutate(p => { const rr = p.rooms.find(q => q.id === h.id); rr?.pts.splice(h.pt!.x, 1); }); navigator.vibrate?.(30); this.hooks.toast?.('Point removed'); this.redraw(); }, 550); }
      } else if (store.p.background && store.sel?.kind === 'background' && !store.p.background.locked) {
        this.drag = { kind: 'background', start: p, last: p, moved: false, screen: s };
      } else { this.drag = { kind: 'pan-select', start: p, last: p, moved: false, screen: s }; }
      return;
    }
    // drawing tools: track for tap
    this.drag = { kind: 'tap', start: p, last: p, moved: false, screen: s };
    this.cursor = this.toolSnap(p); this.redraw();
  }
  private toolSnap(p: Pt): Pt {
    if (this.tool === 'wall') return this.snapPoint(p, this.wallStart);
    if (this.tool === 'room') return this.snapPoint(p, this.roomPts[this.roomPts.length - 1] || null);
    if (this.tool === 'measure') return this.snapPoint(p, this.measA);
    if (this.tool === 'calibrate') return p;
    if (this.tool === 'object') return this.snapPoint(p);
    return p;
  }
  onMove(e: PointerEvent) {
    if (e.pointerType === 'touch' && performance.now() < this.penUntil) return;
    const s = this.sp(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, s);
    if (this.pinch && this.pointers.size >= 2) {
      const [a, b] = [...this.pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      this.v.scale = Math.max(2, Math.min(2000, this.pinch.scale * d / (this.pinch.d || 1)));
      this.v.cx = this.pinch.world.x - (mid.x - this.w / 2) / this.v.scale; this.v.cy = this.pinch.world.y - (mid.y - this.h / 2) / this.v.scale;
      this.redraw(); return;
    }
    const p = this.toWorld(s.x, s.y);
    const d = this.drag;
    if (d?.kind === 'sketch') { const ev = (e as any).getCoalescedEvents?.() as PointerEvent[] | undefined; for (const ce of ev && ev.length ? ev : [e]) { const q = this.toWorld(this.sp(ce).x, this.sp(ce).y); const last = this.sketchPts[this.sketchPts.length - 1]; if (!last || dist(q, last) * this.v.scale > 1.5) this.sketchPts.push(q); } d.moved = true; this.cursor = p; this.redraw(); return; }
    if (!d) { // hover preview (mouse)
      if (e.pointerType === 'mouse') { if ((this.tool === 'select' && !this.place) && !this.spaceDown) { const h = this.hit(p); this.setHover(h && h.kind !== 'joint' && h.kind !== 'background' && h.kind !== 'scan' && !h.pt ? { kind: h.kind, id: h.id } : h && h.pt ? { kind: h.kind === 'joint' ? 'wall' : h.kind, id: h.id } : null); } else this.setHover(null); }
      if (this.tool !== 'select' && this.tool !== 'pan') { this.cursor = this.toolSnap(p); if (this.wallStart && this.cursor) this.lastDir = Math.atan2(this.cursor.y - this.wallStart.y, this.cursor.x - this.wallStart.x); this.hooks.onDraftChange(); this.redraw(); }
      return;
    }
    if (!d.moved && Math.hypot(s.x - d.screen.x, s.y - d.screen.y) < 6) return;
    if (!d.moved) { d.moved = true; if (!['pan', 'pan-select', 'tap'].includes(d.kind)) store.begin(); this.updateCursor(); }
    const P = store.p;
    switch (d.kind) {
      case 'pan': case 'pan-select': { this.v.cx -= (s.x - d.screen.x) / this.v.scale; this.v.cy -= (s.y - d.screen.y) / this.v.scale; d.screen = s; this.redraw(); return; }
      case 'tap': { if (this.tool === 'room' && !this.roomPts.length) { this.rectDraft = { a: this.toolSnap(d.start), b: this.toolSnap(p) }; this.redraw(); return; } this.cursor = this.toolSnap(p); if (this.wallStart && this.cursor) this.lastDir = Math.atan2(this.cursor.y - this.wallStart.y, this.cursor.x - this.wallStart.x); this.hooks.onDraftChange(); this.redraw(); return; }
      case 'bulge': {
        const w = store.wall(d.data.id); if (!w) break; const dd = wallDir(w); const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }; let sv = (p.x - m.x) * -dd.y + (p.y - m.y) * dd.x; if (Math.abs(sv) < 0.08) sv = 0; sv = Math.max(-wallLen(w) * 0.5, Math.min(wallLen(w) * 0.5, sv)); w.curve = sv || undefined; break;
      }
      case 'joint': {
        const pt0 = d.data.pt as Pt; const q = this.snapPoint(p, null, d.data.id);
        for (const w of P.walls) { if (dist(w.a, pt0) < 1e-4) w.a = { ...q }; if (dist(w.b, pt0) < 1e-4) w.b = { ...q }; }
        d.data.pt = { ...q }; break;
      }
      case 'wall': {
        const w = store.wall(d.data.id)!; const g = this.snap ? this.gridStep() : 0;
        let dx = p.x - d.start.x, dy = p.y - d.start.y; if (g) { dx = Math.round(dx / g) * g; dy = Math.round(dy / g) * g; }
        const ddx = dx - (d.data.ox || 0), ddy = dy - (d.data.oy || 0); d.data.ox = dx; d.data.oy = dy;
        const ends = [{ ...w.a }, { ...w.b }];
        for (const o of P.walls) for (const k of ['a', 'b'] as const) for (const e0 of ends) if (dist(o[k], e0) < 1e-4) o[k] = { x: o[k].x + ddx, y: o[k].y + ddy };
        break;
      }
      case 'opening': {
        const o = P.openings.find(o => o.id === d.data.id)!; let w = store.wall(o.wallId)!;
        // allow moving to another wall
        let best = w, bd = projectOnSeg(p, w.a, w.b).d;
        for (const ww of P.walls) { const pr = projectOnSeg(p, ww.a, ww.b); if (pr.d < bd - 0.05) { bd = pr.d; best = ww; } }
        if (best !== w && bd < 0.6) { o.wallId = best.id; w = best; }
        const L = wallLen(w); let t = projectOnSeg(p, w.a, w.b).t; if (this.snap) t = Math.round(t / IN) * IN;
        o.t = Math.max(o.width / 2, Math.min(L - o.width / 2, t)); break;
      }
      case 'object': {
        const o = P.objects.find(o => o.id === d.data.id)!;
        if (d.data.pt?.x === -1) { let a = Math.atan2(p.x - o.x, -(p.y - o.y)); if (this.snap) a = Math.round(a / (Math.PI / 12)) * (Math.PI / 12); o.rot = a; }
        else if (d.data.pt?.x === -2 || d.data.pt?.x === -3 || d.data.pt?.x === -4) { // resize: corner = width + depth, side handles = one size; the opposite side stays put
          const k = d.data.pt.x; if (!d.data.o0) d.data.o0 = { x: o.x, y: o.y, w: o.w, d: o.d }; const o0 = d.data.o0; const c = Math.cos(o.rot), sn = Math.sin(o.rot);
          const ax = o0.x - (k !== -4 ? o0.w / 2 : 0) * c + (k !== -3 ? o0.d / 2 : 0) * sn, ay = o0.y - (k !== -4 ? o0.w / 2 : 0) * sn - (k !== -3 ? o0.d / 2 : 0) * c; // anchor: the far edge/corner
          const lx = (p.x - ax) * c + (p.y - ay) * sn, ly = -(p.x - ax) * sn + (p.y - ay) * c;
          const g = this.snap ? IN : 0; let w2 = k === -4 ? o0.w : Math.max(2 * IN, lx), d2 = k === -3 ? o0.d : Math.max(2 * IN, ly); if (g) { w2 = Math.round(w2 / g) * g; d2 = Math.round(d2 / g) * g; }
          const cx = (k === -4 ? 0 : w2 / 2), cy = (k === -3 ? 0 : d2 / 2); o.w = w2; o.d = d2; o.x = ax + cx * c - cy * sn; o.y = ay + cx * sn + cy * c; syncSizeName(o);
        } else {
          const g = this.snap ? IN : 0; if (!d.data.o0) d.data.o0 = { x: o.x, y: o.y };
          let nx = d.data.o0.x + p.x - d.start.x, ny = d.data.o0.y + p.y - d.start.y; if (g) { nx = Math.round(nx / g) * g; ny = Math.round(ny / g) * g; } o.x = nx; o.y = ny; if (this.snap) this.snapObject(o);
        }
        break;
      }
      case 'room': {
        const r = P.rooms.find(r => r.id === d.data.id)!;
        if (d.data.pt && d.data.pt.y === -8) { r.pts.splice(d.data.pt.x + 1, 0, this.snapPoint(p)); d.data.pt = { x: d.data.pt.x + 1, y: -9 }; }
        else if (d.data.pt && d.data.pt.y === -9) { r.pts[d.data.pt.x] = this.snapPoint(p); }
        else { if (!d.data.p0) d.data.p0 = r.pts.map((q: Pt) => ({ ...q })); const g = this.snap ? this.gridStep() : 0; let dx = p.x - d.start.x, dy = p.y - d.start.y; if (g) { dx = Math.round(dx / g) * g; dy = Math.round(dy / g) * g; } r.pts = d.data.p0.map((q: Pt) => ({ x: q.x + dx, y: q.y + dy })); }
        break;
      }
      case 'measure': {
        const m = P.measures.find(m => m.id === d.data.id)!; const q = this.snapPoint(p);
        if (d.data.pt && d.data.pt.y === -9) { const k = d.data.pt.x === 0 ? 'a' : 'b'; m[k] = { x: q.x, y: m[k].y, z: q.y }; }
        else { const dx = p.x - d.last.x, dy = p.y - d.last.y; m.a = { ...m.a, x: m.a.x + dx, z: m.a.z + dy }; m.b = { ...m.b, x: m.b.x + dx, z: m.b.z + dy }; }
        break;
      }
      case 'place': { const dx = p.x - d.last.x, dy = p.y - d.last.y; const S = this.place!; const mv = (q: Pt) => { q.x += dx; q.y += dy; };
        for (const w of P.walls) if (S.walls.has(w.id)) { mv(w.a); mv(w.b); } for (const r of P.rooms) if (S.rooms.has(r.id)) r.pts.forEach(mv); for (const o of P.objects) if (S.objects.has(o.id)) mv(o); break; }
      case 'background': { const bg = P.background!; bg.x += p.x - d.last.x; bg.y += p.y - d.last.y; break; }
    }
    d.last = p; store.emit('live');
  }
  onUp(e: PointerEvent, cancel = false) {
    if (e.pointerType === 'pen') this.penUntil = performance.now() + 600;
    else if (e.pointerType === 'touch' && !this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    if (this.pinch) { if (this.pointers.size < 2) { this.pinch = null; this.drag = null; } return; }
    clearTimeout(this.lpTimer); const d = this.drag; this.drag = null; this.updateCursor(); if (!d) return;
    if (d.kind === 'sketch') { if (cancel) { this.sketchPts = []; this.redraw(); } else this.finishSketch(); return; }
    if (d.moved) { if (!['pan', 'pan-select', 'tap'].includes(d.kind)) store.end(); if (d.kind !== 'tap') return; }
    if (cancel) return;
    if (d.kind === 'pan-select' && !d.moved) { store.select(null); return; }
    if (d.kind === 'room' && !d.moved && d.data?.pt?.y === -8) { const i = d.data.pt.x; store.mutate(p => { const r = p.rooms.find(q => q.id === d.data.id); if (r) { const a = r.pts[i], b = r.pts[(i + 1) % r.pts.length]; r.pts.splice(i + 1, 0, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); } }); this.hooks.toast?.('Point added — drag it into place. Press and hold a point to remove it.'); return; }
    if (d.kind === 'tap' && this.rectDraft) { const r = this.rectDraft; this.rectDraft = null; if (Math.abs(r.a.x - r.b.x) > 0.3 && Math.abs(r.a.y - r.b.y) > 0.3) { this.roomPts = [{ x: r.a.x, y: r.a.y }, { x: r.b.x, y: r.a.y }, { x: r.b.x, y: r.b.y }, { x: r.a.x, y: r.b.y }]; this.finishRoom(); } else this.redraw(); return; }
    if (d.kind === 'tap') { const s = this.sp(e); this.onTap(this.toolSnap(this.toWorld(s.x, s.y)), this.toWorld(s.x, s.y)); }
  }

  // ---------- tool actions ----------
  onTap(p: Pt, raw: Pt) {
    const P = store.p;
    switch (this.tool) {
      case 'wall': {
        if (!this.wallStart) { this.wallStart = p; this.chainCount = 0; }
        else {
          if (dist(p, this.wallStart) < 0.02) { this.finishWall(); break; }
          this.addWall(this.wallStart, p);
          // close chain if returned to a previous joint
          const closed = this.chainCount > 1 && P.walls.some(w => dist(w.a, p) < 1e-4 && w.id !== P.walls[P.walls.length - 1].id);
          if (closed) { this.wallStart = null; this.chainCount = 0; } else this.wallStart = p;
        }
        break;
      }
      case 'room': {
        if (this.roomPts.length >= 3 && dist(p, this.roomPts[0]) < 14 / this.v.scale) { this.finishRoom(); break; }
        this.roomPts.push(p); break;
      }
      case 'door': case 'window': case 'opening': case 'slider': this.placeOpening(this.tool, raw); break;
      case 'object': { this.placeObject(this.objectPreset, p); this.setTool('select'); break; }
      case 'measure': {
        if (!this.measA) this.measA = p; else { const a = this.measA; store.mutate(pp => pp.measures.push({ id: uid(), a: { x: a.x, y: 0, z: a.y }, b: { x: p.x, y: 0, z: p.y } })); this.measA = null; this.hooks.toast(`Measured ${fmtLen(dist(a, p))}`); }
        break;
      }
      case 'calibrate': {
        if (!this.calA) { this.calA = raw; this.calB = null; this.hooks.onDraftChange(); }
        else {
          this.calB = raw; const a = this.calA, b = raw; const measured = dist(a, b); this.redraw();
          this.hooks.askDistance(measured).then(real => {
            if (real && real > 0 && measured > 0) {
              const k = real / measured; const P2 = store.p; const bg = P2.background;
              if (bg) store.mutate(pp => { const b2 = pp.background!; // scale about point a
                b2.x = a.x + (b2.x - a.x) * k; b2.y = a.y + (b2.y - a.y) * k; b2.mpp *= k; });
              this.hooks.toast('Blueprint scale set. Now trace walls with the Wall tool.'); this.fitBackground();
            }
            this.calA = this.calB = null; this.setTool('wall');
          });
        }
        break;
      }
    }
    this.hooks.onDraftChange(); this.redraw();
  }
  placeObject(key: string, p: Pt) {
    const P = store.p; const pr = OBJECT_PRESETS[key] || OBJECT_PRESETS.box;
    const o: Obj = { id: uid(), kind: key, name: pr.name, x: p.x, y: p.y, w: pr.w, d: pr.d, h: pr.h, elev: pr.ceiling ? Math.max(0, P.defaults.ceiling - pr.h) : (pr.elev || 0), rot: 0, color: pr.color, finish: pr.finish || 'satin' };
    if (key === 'column' || key === 'column-rnd') o.h = P.defaults.wallHeight;
    if (pr.init) Object.assign(o, JSON.parse(JSON.stringify(pr.init)));
    if (pr.mset) o.mat = 0;
    this.snapObject(o, true);
    store.mutate(pp => pp.objects.push(o)); store.select({ kind: 'object', id: o.id }); return o;
  }
  /** Snap a placed / dragged object: cabinets etc. back against a wall, fences / pools along a lot line, otherwise flush with a neighbour (within 3"). */
  snapObject(o: Obj, placing = false): string {
    const P = store.p; const pr = OBJECT_PRESETS[o.kind]; if (!pr) return '';
    if (pr.wallAlign) {
      let best: Wall | null = null, bd = placing ? 1.2 : 0.3; const p = { x: o.x, y: o.y };
      for (const w of P.walls) { const q = projectOnSeg(p, w.a, w.b); const dd = q.d - w.thickness / 2 - o.d / 2; if (placing ? q.d < bd : Math.abs(dd) < bd) { bd = placing ? q.d : Math.abs(dd); best = w; } }
      if (best) { const q = projectOnSeg(p, best.a, best.b); const dir = wallDir(best); let nx = -dir.y, ny = dir.x; if ((p.x - q.q.x) * nx + (p.y - q.q.y) * ny < 0) { nx = -nx; ny = -ny; }
        o.rot = Math.atan2(nx, -ny) + Math.PI; const off = best.thickness / 2 + o.d / 2; o.x = q.q.x + nx * off; o.y = q.q.y + ny * off; return 'wall'; }
    }
    if (pr.lotAlign && P.lot && P.lot.length > 2) {
      const L = P.lot; const cx = L.reduce((a, q) => a + q.x, 0) / L.length, cy = L.reduce((a, q) => a + q.y, 0) / L.length;
      let best = -1, bd = placing ? 3 : 0.5; const p = { x: o.x, y: o.y };
      for (let k = 0; k < L.length; k++) { const a = L[k], b = L[(k + 1) % L.length]; const q = projectOnSeg(p, a, b); const dd = Math.abs(q.d - o.d / 2); if (dd < bd) { bd = dd; best = k; } }
      if (best >= 0) { const a = L[best], b = L[(best + 1) % L.length]; const q = projectOnSeg(p, a, b); const ang = Math.atan2(b.y - a.y, b.x - a.x); let nx = -Math.sin(ang), ny = Math.cos(ang); if ((cx - q.q.x) * nx + (cy - q.q.y) * ny < 0) { nx = -nx; ny = -ny; }
        o.rot = ang; o.x = q.q.x + nx * o.d / 2; o.y = q.q.y + ny * o.d / 2; return 'lot'; }
    }
    // flush with a neighbour that has the same rotation (to 90°)
    const tol = 3 * IN; let sx = 0, sy = 0, fx = tol, fy = tol;
    for (const n of P.objects) { if (n === o || n.hidden) continue; let dr = ((o.rot - n.rot) % (Math.PI / 2) + Math.PI / 2) % (Math.PI / 2); if (Math.min(dr, Math.PI / 2 - dr) > 0.02) continue;
      const c = Math.cos(n.rot), sn = Math.sin(n.rot); const lx = (o.x - n.x) * c + (o.y - n.y) * sn, ly = -(o.x - n.x) * sn + (o.y - n.y) * c;
      const quarter = Math.round(((o.rot - n.rot) / (Math.PI / 2))) & 1; const ow = quarter ? o.d : o.w, od = quarter ? o.w : o.d;
      const ovY = Math.abs(ly) < (od + n.d) / 2 - 1e-3, ovX = Math.abs(lx) < (ow + n.w) / 2 - 1e-3;
      if (ovY) for (const tgt of [(ow + n.w) / 2, -(ow + n.w) / 2]) { const e = Math.abs(lx - tgt); if (e < fx) { fx = e; sx = (tgt - lx); } }
      if (ovX) for (const tgt of [(od + n.d) / 2, -(od + n.d) / 2]) { const e = Math.abs(ly - tgt); if (e < fy) { fy = e; sy = (tgt - ly); } }
      if (sx || sy) { o.x += sx * c - sy * sn; o.y += sx * sn + sy * c; return 'object'; }
    }
    return '';
  }
  fitBackground() { const bg = store.p.background; if (!bg) return; this.fit(); }
  addWall(a: Pt, b: Pt) {
    if (this.fenceKind) { const pr = OBJECT_PRESETS[this.fenceKind] || OBJECT_PRESETS.box; const L = dist(a, b); if (L < 0.05) return null as any;
      const o: Obj = { id: uid(), kind: this.fenceKind, name: this.fenceKind === 'fence-alum' ? 'Aluminum fence' : 'Fence', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, w: L, d: pr.d, h: pr.h, elev: 0, rot: Math.atan2(b.y - a.y, b.x - a.x), color: pr.color, finish: pr.finish || 'satin' };
      store.mutate(p => p.objects.push(o)); this.chainCount++; this.lastDir = o.rot; return null as any; }
    const D = store.p.defaults; const w: Wall = { id: uid(), a: { ...a }, b: { ...b }, thickness: D.wallThickness, height: D.wallHeight, color: '#f4f1ea' };
    store.mutate(p => p.walls.push(w)); this.chainCount++; this.lastDir = Math.atan2(b.y - a.y, b.x - a.x); return w;
  }
  /** Add wall of exact length/angle from the current start point. */
  addWallExact(len: number, angleRad: number) {
    if (!this.wallStart) return; const a = this.wallStart; const b = { x: a.x + Math.cos(angleRad) * len, y: a.y + Math.sin(angleRad) * len };
    this.addWall(a, b); this.wallStart = b; this.hooks.onDraftChange(); this.redraw();
  }
  finishWall() { this.wallStart = null; this.chainCount = 0; this.hooks.onDraftChange(); this.redraw(); }
  roomPreset: { name: string; floor: string; outdoor: boolean } | null = null;
  rectDraft: { a: Pt; b: Pt } | null = null; lpTimer: any = 0; eraser = false; fenceKind: string | null = null; onErase: ((s: { kind: any; id: string }) => void) | null = null;
  finishRoom() {
    if (this.roomPts.length >= 3) { const pts = this.roomPts; const n = store.p.rooms.length + 1; const pr = this.roomPreset; const same = pr ? store.p.rooms.filter(x => x.name.startsWith(pr.name)).length : 0; const r = { id: uid(), name: pr ? pr.name + (same ? ' ' + (same + 1) : '') : `Room ${n}`, pts, floor: pr ? pr.floor : 'tile', ceilingHeight: store.p.defaults.ceiling, showCeiling: !pr, outdoor: pr ? true : undefined };
      store.mutate(p => p.rooms.push(r)); store.select({ kind: 'room', id: r.id }); }
    this.roomPts = []; this.hooks.onDraftChange(); this.redraw();
  }
  /** Detect room from walls enclosing the tapped point (uses wall graph cycle). */
  /** Clean up the stroke just drawn and add it as walls (or retaining walls / fence). */
  finishSketch() {
    const pts = this.sketchPts; this.sketchPts = []; let sh = SK.recognize(pts, this.sketchOpts); if (!sh) { if (pts.length > 1) this.hooks.toast('Draw a little longer'); this.redraw(); return; }
    sh = SK.snapEnds(store.p, sh); let res: any = null; store.mutate(P => { res = SK.commitShape(P, sh!, this.sketchAs); });
    if (res && (res.walls.length || res.objects.length)) this.hooks.onSketch?.(res, sh.kind + (sh.closed ? ' closed' : '')); this.redraw();
  }
  /** Wall dimension label under a screen point (tap it to type the exact length). */
  dimAt(sx: number, sy: number): string | null {
    if (!this.showDims) return null; const P = store.p; let gcx = 0, gcy = 0; for (const w of P.walls) { gcx += w.a.x + w.b.x; gcy += w.a.y + w.b.y; } gcx /= (2 * P.walls.length || 1); gcy /= (2 * P.walls.length || 1);
    const coarse = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches; let best: string | null = null, bd = coarse ? 26 : 18;
    for (const w of P.walls) { if (w.hidden) continue; const m = dimPoint(w, gcx, gcy, this.v.scale); if (!m) continue; const q = this.toScreen(m); const dd = Math.hypot(q.x - sx, q.y - sy); if (dd < bd) { bd = dd; best = w.id; } } return best;
  }
  autoRoomAt(p: Pt): boolean {
    const poly = findEnclosure(store.p, p); if (!poly) return false;
    const r = { id: uid(), name: `Room ${store.p.rooms.length + 1}`, pts: poly, floor: 'tile', ceilingHeight: store.p.defaults.ceiling, showCeiling: true };
    store.mutate(pp => pp.rooms.push(r)); store.select({ kind: 'room', id: r.id }); return true;
  }
  openingPreset = 'door-int';
  placeOpening(kind: OpeningKind, p: Pt) {
    const it = OPENING_BY_KEY[this.openingPreset];
    const P = store.p; let best: Wall | null = null, bd = 0.6; for (const w of P.walls) { const q = projectOnSeg(p, w.a, w.b); if (q.d < bd) { bd = q.d; best = w; } }
    if (!best) { this.hooks.toast('Tap on a wall to place it'); return; }
    const D = P.defaults; if (it) kind = it.kind; const isWin = kind === 'window';
    const width = it ? it.width : kind === 'slider' ? 72 * IN : isWin ? D.winW : kind === 'opening' ? 36 * IN : D.doorW;
    const L = wallLen(best); if (L < width) { this.hooks.toast('Wall is too short for that'); return; }
    let t = projectOnSeg(p, best.a, best.b).t; t = Math.round(t / IN) * IN; t = Math.max(width / 2, Math.min(L - width / 2, t));
    const o: Opening = { id: uid(), kind, style: it?.style, wallId: best.id, t, width, height: it ? it.height : isWin ? D.winH : D.doorH, sill: it ? it.sill : isWin ? D.sill : 0, flip: false, hingeRight: false };
    // swing door into the side that was tapped
    const pr = projectOnSeg(p, best.a, best.b); const dd = wallDir(best); if ((p.x - pr.q.x) * -dd.y + (p.y - pr.q.y) * dd.x < 0) o.flip = true;
    store.mutate(pp => pp.openings.push(o)); store.select({ kind: 'opening', id: o.id });
  }

  // ---------- drawing ----------
  draw() {
    const c = this.ctx; const dpr = this.canvas.width / (this.w || 1);
    c.setTransform(dpr, 0, 0, dpr, 0, 0); c.clearRect(0, 0, this.w, this.h);
    c.fillStyle = '#fbfaf7'; c.fillRect(0, 0, this.w, this.h);
    drawPlan(c, store.p, this.v, this.w, this.h, { chain: true, review: this.review, grid: true, dims: this.showDims, sel: store.sel, underlay: this.scanUnderlay, redraw: () => this.redraw(), handles: true });
    // drafts
    c.save(); this.applyXf(c);
    const px = 1 / this.v.scale;
    if (this.tool === 'wall' && this.wallStart && this.cursor) {
      const a = this.wallStart, b = this.cursor; c.strokeStyle = '#d9480f'; c.lineWidth = store.p.defaults.wallThickness; c.globalAlpha = 0.55; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.globalAlpha = 1;
      c.restore(); c.save();
      const m = this.toScreen({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }); label(c, m.x, m.y - 16, fmtLen(dist(a, b)), '#d9480f');
      c.restore(); c.save(); this.applyXf(c);
    }
    if (this.tool === 'sketch' && this.sketchPts.length > 1) { const q = this.sketchPts; c.strokeStyle = '#e8590c'; c.lineWidth = 3 * px; c.lineCap = 'round'; c.lineJoin = 'round'; c.globalAlpha = 0.85; c.beginPath(); q.forEach((t, i) => i ? c.lineTo(t.x, t.y) : c.moveTo(t.x, t.y)); c.stroke(); c.globalAlpha = 1;
      let L = 0; for (let i = 1; i < q.length; i++) L += dist(q[i - 1], q[i]); c.restore(); c.save(); const e = this.toScreen(q[q.length - 1]); label(c, e.x + 18, e.y - 22, fmtLen(L, { short: true }), '#e8590c'); c.restore(); c.save(); this.applyXf(c); }
    if (this.rectDraft) { const r = this.rectDraft; c.fillStyle = '#1971c233'; c.strokeStyle = '#1971c2'; c.lineWidth = 2 * px; c.fillRect(Math.min(r.a.x, r.b.x), Math.min(r.a.y, r.b.y), Math.abs(r.b.x - r.a.x), Math.abs(r.b.y - r.a.y)); c.strokeRect(Math.min(r.a.x, r.b.x), Math.min(r.a.y, r.b.y), Math.abs(r.b.x - r.a.x), Math.abs(r.b.y - r.a.y));
      c.save(); c.fillStyle = '#1971c2'; c.font = `bold ${13 * px}px system-ui`; c.textAlign = 'center'; c.fillText(`${fmtLen(Math.abs(r.b.x - r.a.x), { short: true })} × ${fmtLen(Math.abs(r.b.y - r.a.y), { short: true })}`, (r.a.x + r.b.x) / 2, (r.a.y + r.b.y) / 2); c.restore(); }
    if (this.tool === 'room' && this.roomPts.length) {
      c.strokeStyle = '#1971c2'; c.lineWidth = 2 * px; c.setLineDash([6 * px, 4 * px]); c.beginPath(); this.roomPts.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); if (this.cursor) c.lineTo(this.cursor.x, this.cursor.y); c.stroke(); c.setLineDash([]);
      for (const q of this.roomPts) dot(c, q, 4 * px, '#1971c2');
    }
    if (this.tool === 'measure' && this.measA && this.cursor) {
      c.strokeStyle = '#7048e8'; c.lineWidth = 2 * px; c.beginPath(); c.moveTo(this.measA.x, this.measA.y); c.lineTo(this.cursor.x, this.cursor.y); c.stroke();
      c.restore(); c.save(); const m = this.toScreen({ x: (this.measA.x + this.cursor.x) / 2, y: (this.measA.y + this.cursor.y) / 2 }); label(c, m.x, m.y - 14, fmtLen(dist(this.measA, this.cursor)), '#7048e8'); c.restore(); c.save(); this.applyXf(c);
    }
    if (this.tool === 'calibrate' && this.calA) {
      const b = this.calB || this.cursor; dot(c, this.calA, 5 * px, '#e03131');
      if (b) { c.strokeStyle = '#e03131'; c.lineWidth = 2 * px; c.beginPath(); c.moveTo(this.calA.x, this.calA.y); c.lineTo(b.x, b.y); c.stroke(); dot(c, b, 5 * px, '#e03131'); }
    }
    if (this.cursor && this.tool !== 'select' && this.tool !== 'pan') { c.strokeStyle = '#d9480f'; c.lineWidth = 1.5 * px; c.beginPath(); c.arc(this.cursor.x, this.cursor.y, 6 * px, 0, Math.PI * 2); c.stroke(); }
    c.restore();
    if (this.hover && this.tool === 'select' && !this.drag) this.drawHover(c);
    // scale bar
    drawScaleBar(c, this.v, this.w, document.getElementById('sketchchip') ? this.h - 44 : this.h);
    if (store.p.walls.length) drawNorth(c, this.w, (store.p as any).northDeg || 0, this.w < 760 ? 70 : 54);
  }
  private drawHover(c: CanvasRenderingContext2D) {
    const hv = this.hover!; const P = visibleProject(store.p); const px = 1 / this.v.scale; const col = this.eraser ? '#e03131' : '#1c7ed6';
    c.save(); this.applyXf(c); c.strokeStyle = col; c.fillStyle = col + '1f'; c.lineWidth = 3 * px; c.lineJoin = 'round'; c.lineCap = 'round';
    if (hv.kind === 'wall') { const w = P.walls.find(w => w.id === hv.id); if (w) { c.globalAlpha = 0.45; c.lineWidth = w.thickness + 6 * px; c.beginPath(); c.moveTo(w.a.x, w.a.y); c.lineTo(w.b.x, w.b.y); c.stroke(); } }
    else if (hv.kind === 'room') { const r = P.rooms.find(r => r.id === hv.id); if (r) { const o = roomOutline(r); c.beginPath(); o.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath(); c.fill(); c.stroke(); } }
    else if (hv.kind === 'object') { const ob = P.objects.find(o => o.id === hv.id); if (ob) { c.beginPath(); objCorners(ob).forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath(); c.fill(); c.stroke(); } }
    else if (hv.kind === 'opening') { const o = P.openings.find(o => o.id === hv.id); const w = o && store.wall(o.wallId); if (o && w) { const a = pointOnWall(w, o.t - o.width / 2), b = pointOnWall(w, o.t + o.width / 2); c.globalAlpha = 0.5; c.lineWidth = w.thickness + 8 * px; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); } }
    c.restore();
  }
  applyXf(c: CanvasRenderingContext2D) { c.translate(this.w / 2, this.h / 2); c.scale(this.v.scale, this.v.scale); c.translate(-this.v.cx, -this.v.cy); }
}

function dot(c: CanvasRenderingContext2D, p: Pt, r: number, col: string) { c.fillStyle = col; c.beginPath(); c.arc(p.x, p.y, r, 0, Math.PI * 2); c.fill(); }
export function label(c: CanvasRenderingContext2D, x: number, y: number, text: string, col = '#222', size = 12, rot = 0, bg = 'rgba(255,255,255,0.88)') {
  c.save(); c.font = `600 ${size}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`;
  const w = c.measureText(text).width + 8, hh = size * 1.5; ({ x, y } = placeLabel(c, x, y, w, hh, rot));
  c.translate(x, y); c.rotate(rot); c.textAlign = 'center'; c.textBaseline = 'middle';
  if (bg) { c.fillStyle = bg; c.fillRect(-w / 2, -size * 0.75, w, hh); }
  c.fillStyle = col; c.fillText(text, 0, 0); c.restore();
}
function niceStep(m: number) { const units = getUnits() === 'metric' ? [0.1, 0.25, 0.5, 1, 2, 5, 10, 20, 50] : [1, 2, 5, 10, 20, 25, 50, 100].map(f => f * FT); for (const u of units) if (u >= m) return u; return units[units.length - 1]; }
function drawScaleBar(c: CanvasRenderingContext2D, v: ViewXf, w: number, h: number) {
  const L = niceStep(90 / v.scale); const px = L * v.scale; const x = 14, y = h - 18;
  c.save(); c.strokeStyle = '#333'; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y - 5); c.lineTo(x, y); c.lineTo(x + px, y); c.lineTo(x + px, y - 5); c.stroke();
  c.font = '600 11px system-ui, sans-serif'; c.fillStyle = '#333'; c.fillText(fmtLen(L, { short: true }), x + px + 6, y + 2); c.restore();
}

let roofLoadingPlan = false;
const netPath = (c: CanvasRenderingContext2D, n: Net) => { c.beginPath(); for (const poly of n.mp) for (const r of poly) { r.forEach((q, i) => i ? c.lineTo(q[0], q[1]) : c.moveTo(q[0], q[1])); c.closePath(); } };
const netCenter = (n: Net) => { let best: Net['mp'][0] | null = null, ba = -1; for (const poly of n.mp) { const r = poly[0]; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of r) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } const a = (x1 - x0) * (y1 - y0); if (a > ba) { ba = a; best = poly; } } if (!best) return null; const bb = (r: [number, number][]) => { let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const q of r) { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); } return { x0, x1, y0, y1 }; }; const o = bb(best[0]); const c = { x: (o.x0 + o.x1) / 2, y: (o.y0 + o.y1) / 2 }; for (const h of best.slice(1)) { const b = bb(h); if (c.x > b.x0 && c.x < b.x1 && c.y > b.y0 && c.y < b.y1) return { x: c.x, y: (o.y0 + b.y0) / 2 }; } let x = 0, y = 0; for (const q of best[0]) { x += q[0]; y += q[1]; } return { x: x / best[0].length, y: y / best[0].length }; };
export interface DrawOpts { chain?: boolean; roof?: boolean; review?: boolean; grid: boolean; dims: boolean; sel: Selection | null; underlay?: Underlay | null; redraw?: () => void; handles?: boolean; print?: boolean; bg?: boolean }

/** Shared plan renderer (screen + export). */
export function drawPlan(c: CanvasRenderingContext2D, P0: Project, v: ViewXf, W: number, H: number, o: DrawOpts) { labelsReset();
  const P = visibleProject(P0); const NET = netOf(P);
  const px = 1 / v.scale;
  const toS = (p: Pt) => ({ x: (p.x - v.cx) * v.scale + W / 2, y: (p.y - v.cy) * v.scale + H / 2 });
  c.save(); c.translate(W / 2, H / 2); c.scale(v.scale, v.scale); c.translate(-v.cx, -v.cy);
  // grid
  if (o.grid) {
    const step = getUnits() === 'metric' ? (v.scale > 60 ? 0.1 : 1) : (v.scale > 60 ? FT : 5 * FT); const major = getUnits() === 'metric' ? 1 : 5 * FT;
    const x0 = v.cx - W / 2 / v.scale, x1 = v.cx + W / 2 / v.scale, y0 = v.cy - H / 2 / v.scale, y1 = v.cy + H / 2 / v.scale;
    if ((x1 - x0) / step < 400) {
      c.lineWidth = px; c.beginPath(); c.strokeStyle = '#ebe8e1';
      for (let x = Math.floor(x0 / step) * step; x < x1; x += step) { c.moveTo(x, y0); c.lineTo(x, y1); }
      for (let y = Math.floor(y0 / step) * step; y < y1; y += step) { c.moveTo(x0, y); c.lineTo(x1, y); }
      c.stroke(); c.beginPath(); c.strokeStyle = '#ddd8cd';
      for (let x = Math.floor(x0 / major) * major; x < x1; x += major) { c.moveTo(x, y0); c.lineTo(x, y1); }
      for (let y = Math.floor(y0 / major) * major; y < y1; y += major) { c.moveTo(x0, y); c.lineTo(x1, y); }
      c.stroke();
    }
  }
  // blueprint background
  const bg = P.background;
  if (bg && bg.visible && o.bg !== false && !(o.print && bg.inPdf === false)) {
    const im = assetImage(bg.assetId, () => o.redraw?.());
    if (im) { c.save(); c.globalAlpha = bg.opacity; c.translate(bg.x, bg.y); c.rotate(bg.rot); c.drawImage(im, 0, 0, bg.wpx * bg.mpp, bg.hpx * bg.mpp); c.restore();
      if (o.sel?.kind === 'background') { c.strokeStyle = '#1971c2'; c.lineWidth = 2 * px; c.setLineDash([8 * px, 6 * px]); c.strokeRect(bg.x, bg.y, bg.wpx * bg.mpp, bg.hpx * bg.mpp); c.setLineDash([]); } }
  }
  const u = o.underlay; if (u && o.bg !== false) { c.save(); c.globalAlpha = u.opacity; c.drawImage(u.img, u.x, u.y, u.w, u.h); c.restore(); }
  // rooms
  for (const r of P.rooms) {
    if (r.pts.length < 3) continue; const col = FLOORS[r.floor]?.color || '#ddd';
    const ol = roomOutline(r); const nr = r.outdoor ? NET.get(r.id) : undefined; if (nr?.cut) netPath(c, nr); else { c.beginPath(); ol.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath(); }
    c.fillStyle = col + (r.outdoor ? 'aa' : '55'); c.fill(nr?.cut ? 'evenodd' : 'nonzero');
    { const pk = FLOOR_PAT[r.floor] || (PATTERNS[r.floor] ? r.floor : ''); const pt = pk && floorPattern(c, pk); if (pt) { c.save(); c.globalAlpha = r.outdoor ? 0.45 : 0.38; c.fillStyle = pt; c.fill(nr?.cut ? 'evenodd' : 'nonzero'); c.restore(); } }
    if (r.outdoor) { c.strokeStyle = '#00000040'; c.lineWidth = 1 * px; c.stroke(); }
    if (r.curb) { c.strokeStyle = '#bdb6a8'; c.lineWidth = Math.max(0.15, 3 * px); c.stroke(); }
    if (o.sel?.kind === 'room' && o.sel.id === r.id) { c.strokeStyle = '#1971c2'; c.lineWidth = 2.5 * px; c.stroke(); if (o.handles) { if (r.smooth) { c.setLineDash([4 * px, 4 * px]); c.lineWidth = 1 * px; c.beginPath(); r.pts.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath(); c.stroke(); c.setLineDash([]); }
      for (let k = 0; k < r.pts.length; k++) { const q = r.pts[k], q2 = r.pts[(k + 1) % r.pts.length]; c.fillStyle = '#1971c2'; c.beginPath(); c.arc((q.x + q2.x) / 2, (q.y + q2.y) / 2, 4 * px, 0, 7); c.fill(); }
      for (const q of r.pts) { c.fillStyle = '#fff'; c.strokeStyle = '#1971c2'; c.lineWidth = 2 * px; c.beginPath(); c.arc(q.x, q.y, 7 * px, 0, 7); c.fill(); c.stroke(); } } }
  }
  drawSite(c, P, px, o.dims, !!o.print);
  // walls
  const selWall = o.sel && (o.sel.kind === 'wall' || o.sel.kind === 'joint') ? o.sel.id : null;
  for (const w of P.walls) {
    const L = wallLen(w); if (L < 1e-6) continue; const d = wallDir(w); const n = { x: -d.y, y: d.x }; const h = w.thickness / 2;
    if (wallArc(w)) { // curved wall: a thick arc
      const pts = wallPts(w, 40); c.strokeStyle = selWall === w.id ? '#1c7ed6' : o.review ? 'rgba(224,49,49,0.78)' : (o.print ? '#2b2b2b' : (document.body.classList.contains('sun') ? '#000' : '#3d3a35')); c.lineWidth = w.thickness; c.lineCap = 'square'; c.lineJoin = 'round';
      c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.stroke(); c.lineCap = 'butt'; if (selWall === w.id && o.handles) wallHandles(c, w, px); continue; }
    // extend ends that connect to other walls (for clean corners)
    const ext = (pt: Pt) => P.walls.some(o2 => o2 !== w && (dist(o2.a, pt) < 1e-3 || dist(o2.b, pt) < 1e-3)) ? h : 0;
    const ea = ext(w.a), eb = ext(w.b);
    const ops = wallOpenings(P, w);
    // solid segments
    const segs: [number, number][] = []; let s0 = -ea;
    for (const op of ops) { const a = op.t - op.width / 2, b = op.t + op.width / 2; if (a > s0) segs.push([s0, a]); s0 = Math.max(s0, b); }
    if (L + eb > s0) segs.push([s0, L + eb]);
    c.fillStyle = selWall === w.id ? '#1c7ed6' : o.review ? 'rgba(224,49,49,0.78)' : (o.print ? '#2b2b2b' : (document.body.classList.contains('sun') ? '#000' : '#3d3a35'));
    for (const [s1, s2] of segs) {
      const p1 = { x: w.a.x + d.x * s1, y: w.a.y + d.y * s1 }, p2 = { x: w.a.x + d.x * s2, y: w.a.y + d.y * s2 };
      c.beginPath(); c.moveTo(p1.x + n.x * h, p1.y + n.y * h); c.lineTo(p2.x + n.x * h, p2.y + n.y * h); c.lineTo(p2.x - n.x * h, p2.y - n.y * h); c.lineTo(p1.x - n.x * h, p1.y - n.y * h); c.closePath(); c.fill();
    }
    // openings symbols
    for (const op of ops) {
      const ctr = pointOnWall(w, op.t); const a = { x: ctr.x - d.x * op.width / 2, y: ctr.y - d.y * op.width / 2 }, b = { x: ctr.x + d.x * op.width / 2, y: ctr.y + d.y * op.width / 2 };
      const isSel = o.sel?.kind === 'opening' && o.sel.id === op.id; const col = isSel ? '#1c7ed6' : o.review ? (op.kind === 'window' ? '#2b8a3e' : '#1864ab') : '#444';
      c.strokeStyle = col; c.lineWidth = 1.5 * px;
      // jamb lines
      c.beginPath(); for (const q of [a, b]) { c.moveTo(q.x + n.x * h, q.y + n.y * h); c.lineTo(q.x - n.x * h, q.y - n.y * h); } c.stroke();
      if (op.kind === 'window' && op.style === 'bay') {
        const sg = op.flip ? -1 : 1; const dep = 0.45 * sg; const e = h * sg; c.beginPath();
        c.moveTo(a.x + n.x * e, a.y + n.y * e); c.lineTo(a.x + d.x * op.width * 0.25 + n.x * (e + dep), a.y + d.y * op.width * 0.25 + n.y * (e + dep)); c.lineTo(b.x - d.x * op.width * 0.25 + n.x * (e + dep), b.y - d.y * op.width * 0.25 + n.y * (e + dep)); c.lineTo(b.x + n.x * e, b.y + n.y * e); c.stroke();
        c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
      } else if (op.kind === 'window') {
        c.beginPath(); for (const f of [-h, 0, h]) { c.moveTo(a.x + n.x * f, a.y + n.y * f); c.lineTo(b.x + n.x * f, b.y + n.y * f); } c.stroke();
      } else if (op.kind === 'door' && (op.style === 'pocket' || op.style === 'garage' || op.style === 'bifold')) {
        c.setLineDash([5 * px, 3 * px]); c.beginPath();
        if (op.style === 'pocket') { c.moveTo(a.x, a.y); c.lineTo(a.x - d.x * op.width, a.y - d.y * op.width); }
        else if (op.style === 'garage') { const sg = op.flip ? -1 : 1; const dep = Math.min(op.height, 2.2) * sg; c.moveTo(a.x, a.y); c.lineTo(a.x + n.x * dep, a.y + n.y * dep); c.lineTo(b.x + n.x * dep, b.y + n.y * dep); c.lineTo(b.x, b.y); }
        else { const sg = op.flip ? -1 : 1; const k = 4; for (let j = 0; j <= k; j++) { const t = j / k; const z = (j % 2) * 0.12 * sg; const q = { x: a.x + (b.x - a.x) * t + n.x * z, y: a.y + (b.y - a.y) * t + n.y * z }; j ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y); } }
        c.stroke(); c.setLineDash([]);
      } else if (op.kind === 'door' && op.style === 'barn') {
        const sg = op.flip ? -1 : 1; const z = (h + 0.05) * sg; const two = op.width > 50 * IN; c.lineWidth = 3 * px;
        c.beginPath(); if (two) { for (const [q, dir] of [[a, -1], [b, 1]] as [Pt, number][]) { c.moveTo(q.x + n.x * z, q.y + n.y * z); c.lineTo(q.x + d.x * dir * op.width / 2 + n.x * z, q.y + d.y * dir * op.width / 2 + n.y * z); } }
        else { c.moveTo(b.x + n.x * z, b.y + n.y * z); c.lineTo(b.x + d.x * op.width + n.x * z, b.y + d.y * op.width + n.y * z); } c.stroke();
        c.lineWidth = 1 * px; c.setLineDash([5 * px, 3 * px]); c.beginPath(); c.moveTo(a.x + n.x * z, a.y + n.y * z); c.lineTo(b.x + n.x * z, b.y + n.y * z); c.stroke(); c.setLineDash([]);
      } else if (op.kind === 'door' && (op.style === 'french' || op.style === 'double')) {
        const sgn = op.flip ? -1 : 1; const hw = op.width / 2;
        for (const [hinge, other] of [[a, ctr], [b, ctr]] as [Pt, Pt][]) {
          const open = { x: hinge.x + n.x * sgn * hw, y: hinge.y + n.y * sgn * hw }; c.beginPath(); c.moveTo(hinge.x, hinge.y); c.lineTo(open.x, open.y); c.stroke();
          const a0 = Math.atan2(other.y - hinge.y, other.x - hinge.x), a1 = Math.atan2(open.y - hinge.y, open.x - hinge.x); let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
          c.setLineDash([4 * px, 3 * px]); c.beginPath(); c.arc(hinge.x, hinge.y, hw, a0, a1, da < 0); c.stroke(); c.setLineDash([]);
        }
      } else if (op.kind === 'door') {
        const sgn = op.flip ? -1 : 1; const hinge = op.hingeRight ? b : a; const other = op.hingeRight ? a : b;
        const open = { x: hinge.x + n.x * sgn * op.width, y: hinge.y + n.y * sgn * op.width };
        c.beginPath(); c.moveTo(hinge.x, hinge.y); c.lineTo(open.x, open.y); c.stroke();
        const a0 = Math.atan2(other.y - hinge.y, other.x - hinge.x), a1 = Math.atan2(open.y - hinge.y, open.x - hinge.x);
        let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        c.setLineDash([4 * px, 3 * px]); c.beginPath(); c.arc(hinge.x, hinge.y, op.width, a0, a1, da < 0); c.stroke(); c.setLineDash([]);
      } else if (op.kind === 'slider') {
        c.beginPath(); const m = { x: ctr.x, y: ctr.y }; const q = h * 0.4;
        c.moveTo(a.x + n.x * q, a.y + n.y * q); c.lineTo(m.x + d.x * op.width * 0.08 + n.x * q, m.y + d.y * op.width * 0.08 + n.y * q);
        c.moveTo(m.x - d.x * op.width * 0.08 - n.x * q, m.y - d.y * op.width * 0.08 - n.y * q); c.lineTo(b.x - n.x * q, b.y - n.y * q); c.stroke();
      } else { c.setLineDash([3 * px, 3 * px]); c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke(); c.setLineDash([]); }
      if (op.header && HEADER_BY_KEY[op.header] && !o.print) { const L2 = headerLen(op.width, op.header) / 2; c.strokeStyle = '#b07a2a'; c.lineWidth = 2 * px; c.setLineDash([7 * px, 4 * px]); c.beginPath(); c.moveTo(ctr.x - d.x * L2, ctr.y - d.y * L2); c.lineTo(ctr.x + d.x * L2, ctr.y + d.y * L2); c.stroke(); c.setLineDash([]);
        { const sg = op.flip ? 1 : -1; c.save(); c.translate(ctr.x + n.x * (h + 14 * px) * sg, ctr.y + n.y * (h + 14 * px) * sg); let ang = Math.atan2(d.y, d.x); if (ang > Math.PI / 2 || ang < -Math.PI / 2) ang += Math.PI; c.rotate(ang); c.font = `600 ${10 * px}px system-ui`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillStyle = '#8a5a12'; c.fillText('HDR ' + HEADER_BY_KEY[op.header].name, 0, 0); c.restore(); } }
    }
    if (selWall === w.id && o.handles) wallHandles(c, w, px);
  }
  // roof (eaves + hips/ridges) and screen cages, dashed overlays so the plan shows what the takeoff includes
  if (o.roof !== false) {
    const R = roofPlanShape(P);
    if (R && !R.ready && o.redraw && !roofLoadingPlan) { roofLoadingPlan = true; import('./roof3d').then(m => { m.computePlanFaces(P); roofLoadingPlan = false; o.redraw?.(); }).catch(() => { roofLoadingPlan = false; }); }
    if (R) { c.save(); c.strokeStyle = '#b8683a'; c.lineWidth = 1.5 * px; c.setLineDash([7 * px, 4 * px]);
      for (const e of R.eaves) { c.beginPath(); e.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath(); c.stroke(); }
      c.setLineDash([]); c.lineWidth = 1 * px; for (const f of R.faces) { c.beginPath(); f.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath(); c.stroke(); }
      const e0 = R.eaves[0]; let tx = Math.min(...e0.map(q => q.x)), ty = Math.min(...e0.map(q => q.y)); tx = (tx + Math.max(...e0.map(q => q.x))) / 2;
      c.fillStyle = '#9c4a1a'; c.font = `600 ${11 * px}px system-ui`; c.textAlign = 'center'; c.fillText('\u{1F3E0} ' + R.label, tx, ty - 5 * px); c.restore(); }
    for (const rm of P.rooms) { const cg = cageCfg(rm); if (!cg) continue; const pts = cagePosts(rm, cg); if (pts.length < 3) continue; c.save(); c.strokeStyle = '#0b7285'; c.lineWidth = 2 * px; c.setLineDash([9 * px, 3 * px, 2 * px, 3 * px]);
      c.beginPath(); pts.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath(); c.stroke(); c.setLineDash([]); c.fillStyle = '#0b7285';
      for (const q of pts) c.fillRect(q.x - 2.5 * px, q.y - 2.5 * px, 5 * px, 5 * px);
      const cx = pts.reduce((a, q) => a + q.x, 0) / pts.length, cy = pts.reduce((a, q) => a + q.y, 0) / pts.length; c.font = `600 ${10 * px}px system-ui`; c.textAlign = 'center'; c.fillText('Screen cage \u00B7 ' + cg.style, cx, cy + 14 * px); c.restore(); }
  }
  // objects
  for (const ob of P.objects) {
    const cs = objCorners(ob); c.beginPath(); const fp = OBJECT_PRESETS[ob.kind]?.fp;
    const shp = OBJECT_PRESETS[ob.kind]?.shape; const isPool = shp === 'pool';
    const poly = (pts: Pt[]) => { const cr = Math.cos(ob.rot), sr = Math.sin(ob.rot); c.beginPath(); pts.forEach((q, i) => { const X = ob.x + q.x * cr - q.y * sr, Y = ob.y + q.x * sr + q.y * cr; i ? c.lineTo(X, Y) : c.moveTo(X, Y); }); c.closePath(); };
    const nt = NET.get(ob.id); const clipped = !!nt?.cut && nt.cuttable; if (clipped) { c.save(); netPath(c, nt!); c.clip('evenodd'); }
    if (isPool) { const ol = poolOutline(ob.shape || OBJECT_PRESETS[ob.kind]?.init?.shape || 'rect', ob.w, ob.d); const dk = (ob as any).deck || 0; if (dk > 0.05) { const cp = offsetOutline(ol, 12 * IN); poly(offsetOutline(cp, dk)); c.fillStyle = '#e9dcc4aa'; c.fill(); c.setLineDash([4 * px, 3 * px]); c.strokeStyle = '#a08a68'; c.lineWidth = 1 * px; c.stroke(); c.setLineDash([]); } poly(offsetOutline(ol, 12 * IN)); c.fillStyle = '#e4dccbcc'; c.fill(); c.strokeStyle = '#8a8070'; c.lineWidth = 1 * px; c.stroke(); poly(ol); }
    else if (fp === 'arc') poly(arcBand(ob.w, ob.d, Math.min(10 * IN, ob.d * 0.6)));
    else if (fp === 'circle') c.ellipse(ob.x, ob.y, ob.w / 2, ob.d / 2, ob.rot, 0, Math.PI * 2); else cs.forEach((q, i) => i ? c.lineTo(q.x, q.y) : c.moveTo(q.x, q.y)); c.closePath();
    c.fillStyle = ob.color + 'cc'; c.fill(); const isSel = o.sel?.kind === 'object' && o.sel.id === ob.id; c.strokeStyle = isSel ? '#1c7ed6' : '#555'; c.lineWidth = (isSel ? 2.5 : 1) * px; c.stroke();
    // front marker
    c.beginPath(); c.moveTo(cs[2].x, cs[2].y); c.lineTo(cs[3].x, cs[3].y); c.lineWidth = 3 * px; c.stroke();
    if (clipped) c.restore();
    if (isSel && o.handles) {
      const off = ob.d / 2 + 18 * px; const rh = { x: ob.x + Math.sin(ob.rot) * off, y: ob.y - Math.cos(ob.rot) * off };
      c.lineWidth = 1.5 * px; c.beginPath(); c.moveTo(ob.x, ob.y); c.lineTo(rh.x, rh.y); c.stroke();
      c.fillStyle = '#fff'; c.beginPath(); c.arc(rh.x, rh.y, 7 * px, 0, 7); c.fill(); c.stroke();
      const big = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches ? 1.45 : 1; c.fillStyle = '#1c7ed6'; c.fillRect(cs[2].x - 6 * px * big, cs[2].y - 6 * px * big, 12 * px * big, 12 * px * big);
      // side handles: width (right edge) and depth (front edge)
      const L2 = (lx: number, ly: number) => ({ x: ob.x + lx * Math.cos(ob.rot) - ly * Math.sin(ob.rot), y: ob.y + lx * Math.sin(ob.rot) + ly * Math.cos(ob.rot) });
      for (const q of [L2(ob.w / 2, 0), L2(0, ob.d / 2)]) { c.fillStyle = '#fff'; c.strokeStyle = '#1c7ed6'; c.lineWidth = 2 * px; c.beginPath(); c.arc(q.x, q.y, 6 * px * big, 0, 7); c.fill(); c.stroke(); }
      // live size: W × D × H
      const lbl = `${fmtLen(ob.w, { short: true })} × ${fmtLen(ob.d, { short: true })} × ${fmtLen(ob.h, { short: true })} h` + (nt?.cut && nt.cuttable ? ` · ${fmtArea(nt.area)} net` : ''); const top = L2(0, ob.d / 2 + 24 * px);
      c.font = `600 ${12 * px}px system-ui, sans-serif`; const tw = c.measureText(lbl).width; c.fillStyle = '#1c7ed6ee'; c.fillRect(top.x - tw / 2 - 5 * px, top.y - 9 * px, tw + 10 * px, 18 * px); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(lbl, top.x, top.y); c.textAlign = 'left'; c.textBaseline = 'alphabetic';
    }
  }
  // measures
  for (const m of P.measures) {
    const isSel = o.sel?.kind === 'measure' && o.sel.id === m.id; c.strokeStyle = isSel ? '#1c7ed6' : '#7048e8'; c.lineWidth = 2 * px; c.setLineDash([6 * px, 4 * px]);
    c.beginPath(); c.moveTo(m.a.x, m.a.z); c.lineTo(m.b.x, m.b.z); c.stroke(); c.setLineDash([]);
    for (const q of [m.a, m.b]) { c.fillStyle = c.strokeStyle as string; c.beginPath(); c.arc(q.x, q.z, 4 * px, 0, 7); c.fill(); }
  }
  c.restore();
  // ---- screen-space labels (with bounding-box de-overlap in print/sketch sheets) ----
  const placed: { x0: number; y0: number; x1: number; y1: number }[] = [];
  const putLabel = (x: number, y: number, text: string, col = '#222', size = 12, rot = 0, bg = 'rgba(255,255,255,0.88)', nudge = false): boolean => {
    if (!o.print) { label(c, x, y, text, col, size, rot, bg); return true; }
    c.save(); c.font = `600 ${size}px system-ui, -apple-system, Segoe UI, Roboto, sans-serif`; const tw = c.measureText(text).width + 8; c.restore();
    const th = size + 6, ca = Math.abs(Math.cos(rot)), sa = Math.abs(Math.sin(rot));
    const hw = (tw * ca + th * sa) / 2 + 2, hh = (tw * sa + th * ca) / 2 + 2;
    const hit = (cx: number, cy: number) => placed.some(b => cx - hw < b.x1 && cx + hw > b.x0 && cy - hh < b.y1 && cy + hh > b.y0);
    let cy = y;
    if (hit(x, cy)) {
      if (nudge && !hit(x, y - 16)) cy = y - 16;
      else if (nudge && !hit(x, y + 16)) cy = y + 16;
      else return false;
    }
    placed.push({ x0: x - hw, y0: cy - hh, x1: x + hw, y1: cy + hh });
    label(c, x, cy, text, col, size, rot, bg);
    return true;
  };
  for (const r of P.rooms) {
    if (r.pts.length < 3) continue; const ol = roomOutline(r); const ctr = toS(polyCentroid(ol));
    putLabel(ctr.x, ctr.y - 8, r.name, '#222', o.print ? 14 : 13, 0, '', true);
    const nr = r.outdoor ? NET.get(r.id) : undefined; putLabel(ctr.x, ctr.y + 9, fmtArea(nr ? nr.area : polyArea(ol)) + (nr?.cut ? ' net' : ''), '#555', 11, 0, '', true);
  }
  let gcx = 0, gcy = 0; for (const w of P.walls) { gcx += w.a.x + w.b.x; gcy += w.a.y + w.b.y; } gcx /= (2 * P.walls.length || 1); gcy /= (2 * P.walls.length || 1);
  if (o.dims) for (const w of P.walls) {
    const L = wallLen(w); if (L * v.scale < 45) continue; const d = wallDir(w); const n = { x: -d.y, y: d.x };
    if (wallArc(w)) { const m = wallMid(w); const sg = Math.sign(w.curve || 1); const off = w.thickness / 2 + 14 / v.scale; const s2 = toS({ x: m.x - d.y * sg * off, y: m.y + d.x * sg * off }); let ang = Math.atan2(d.y, d.x); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI; putLabel(s2.x, s2.y, '⌒ ' + fmtLen(wallTrueLen(w), { short: v.scale < 25 }), '#212529', 11, ang); continue; }
    if (((w.a.x + w.b.x) / 2 - gcx) * n.x + ((w.a.y + w.b.y) / 2 - gcy) * n.y < 0) { n.x = -n.x; n.y = -n.y; }
    const off = w.thickness / 2 + 14 / v.scale; const m = { x: (w.a.x + w.b.x) / 2 + n.x * off, y: (w.a.y + w.b.y) / 2 + n.y * off };
    const s = toS(m); let ang = Math.atan2(d.y, d.x); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
    // dimension line
    const a = toS({ x: w.a.x + n.x * off, y: w.a.y + n.y * off }), b = toS({ x: w.b.x + n.x * off, y: w.b.y + n.y * off });
    c.save(); c.strokeStyle = '#868e96'; c.lineWidth = 1; c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y);
    for (const q of [a, b]) { c.moveTo(q.x - n.x * 5 + d.x * 4, q.y - n.y * 5 + d.y * 4); c.lineTo(q.x + n.x * 5 - d.x * 4, q.y + n.y * 5 - d.y * 4); } c.stroke(); c.restore();
    putLabel(s.x, s.y, fmtLen(L, { short: v.scale < 25 }), '#212529', 11, ang);
  }
  if (o.chain && (P0 as any).chainDims !== false) drawChainDims(c, P, toS, v.scale, (cc, x, y, t, col, sz, rot, bg) => { putLabel(x, y, t, col, sz, rot, bg); }, !!o.print);
  for (const m of P.measures) { const s = toS({ x: (m.a.x + m.b.x) / 2, y: (m.a.z + m.b.z) / 2 }); const L = Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y, m.b.z - m.a.z); putLabel(s.x, s.y - 12, fmtLen(L), '#7048e8', 11); }
  // lower-priority labels (culled in dense print sheets if they collide with room/wall dims)
  if (o.dims) for (const r of P.rooms) {
    if (r.smooth || r.pts.length < 3) continue; if (!(o.sel?.kind === 'room' && o.sel.id === r.id) && !(o.print && P.rooms.length <= 3) && P.rooms.length > 1) continue; const ctr = polyCentroid(r.pts);
    for (let i = 0; i < r.pts.length; i++) { const a = r.pts[i], b = r.pts[(i + 1) % r.pts.length]; const L = dist(a, b); if (L * v.scale < 60) continue;
      const m = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }; const dx = (b.x - a.x) / L, dy = (b.y - a.y) / L; let nx = -dy, ny = dx; if ((ctr.x - m.x) * nx + (ctr.y - m.y) * ny < 0) { nx = -nx; ny = -ny; }
      const s = toS({ x: m.x + nx * 16 / v.scale, y: m.y + ny * 16 / v.scale }); let ang = Math.atan2(dy, dx); if (ang > Math.PI / 2) ang -= Math.PI; if (ang < -Math.PI / 2) ang += Math.PI;
      putLabel(s.x, s.y, fmtLen(L, { short: v.scale < 25 }), r.outdoor ? '#2b8a3e' : '#1864ab', 10, ang, 'rgba(255,255,255,0.6)'); }
  }
  const anyCut = [...NET.values()].some(n => n.cut); if (anyCut) for (const ob of P.objects) { const nt = NET.get(ob.id); if (!nt || nt.area < 1e-3 || Math.min(ob.w, ob.d) * v.scale < 40) continue; const ce = nt.cut ? netCenter(nt) : { x: ob.x, y: ob.y }; if (!ce) continue; const q = toS(ce); putLabel(q.x, q.y + 14, fmtArea(nt.area) + (nt.cut ? ' net' : ''), '#222', 11, 0, ''); }
  for (const ob of P.objects) { if (Math.min(ob.w, ob.d) * v.scale < 40) continue; const big = ob.kind === 'cage' || ob.kind === 'pergola'; const off = big ? ob.d / 2 - 0.6 : 0; const nt2 = NET.get(ob.id); if (nt2 && nt2.cut && nt2.area < 1e-3) continue; const ce2 = nt2?.cut && nt2.cuttable ? netCenter(nt2) : null; const s = ce2 ? toS(ce2) : toS({ x: ob.x + Math.sin(ob.rot) * off, y: ob.y - Math.cos(ob.rot) * off }); putLabel(s.x, s.y, ob.name, '#333', 10, 0, big ? 'rgba(255,255,255,0.7)' : ''); }
}

/** Where a wall's length label sits (world), or null when it's too short to show one. */
export function dimPoint(w: Wall, gcx: number, gcy: number, scale: number): Pt | null {
  const L = wallLen(w); if (L * scale < 45) return null; const d = wallDir(w);
  if (wallArc(w)) { const m = wallMid(w); const sg = Math.sign(w.curve || 1); const off = w.thickness / 2 + 14 / scale; return { x: m.x - d.y * sg * off, y: m.y + d.x * sg * off }; }
  const n = { x: -d.y, y: d.x }; if (((w.a.x + w.b.x) / 2 - gcx) * n.x + ((w.a.y + w.b.y) / 2 - gcy) * n.y < 0) { n.x = -n.x; n.y = -n.y; } const off = w.thickness / 2 + 14 / scale; return { x: (w.a.x + w.b.x) / 2 + n.x * off, y: (w.a.y + w.b.y) / 2 + n.y * off };
}
/** End handles + the orange curve (bulge) handle in the middle of a selected wall. */
function wallHandles(c: CanvasRenderingContext2D, w: Wall, px: number) {
  for (const q of [w.a, w.b]) { c.fillStyle = '#fff'; c.strokeStyle = '#1c7ed6'; c.lineWidth = 2 * px; c.beginPath(); c.arc(q.x, q.y, 7 * px, 0, 7); c.fill(); c.stroke(); }
  const m = wallMid(w); const r = 7 * px; c.fillStyle = '#fff4e6'; c.strokeStyle = '#e8590c'; c.lineWidth = 2 * px; c.beginPath(); c.moveTo(m.x, m.y - r); c.lineTo(m.x + r, m.y); c.lineTo(m.x, m.y + r); c.lineTo(m.x - r, m.y); c.closePath(); c.fill(); c.stroke();
}
/** Find smallest enclosing polygon formed by wall centerlines around point p. */
export function findEnclosure(P: Project, p: Pt): Pt[] | null {
  // Build planar graph from walls (split walls at junctions where endpoints touch other walls).
  const key = (q: Pt) => `${Math.round(q.x * 200)},${Math.round(q.y * 200)}`;
  const nodes = new Map<string, Pt>(); const adj = new Map<string, Set<string>>();
  const pts: Pt[] = []; P.walls.forEach(w => pts.push(w.a, w.b));
  const add = (a: Pt, b: Pt) => { const ka = key(a), kb = key(b); if (ka === kb) return; nodes.set(ka, a); nodes.set(kb, b); if (!adj.has(ka)) adj.set(ka, new Set()); if (!adj.has(kb)) adj.set(kb, new Set()); adj.get(ka)!.add(kb); adj.get(kb)!.add(ka); };
  for (const w of P.walls) {
    if (wallArc(w)) { const ap = wallPts(w, 16); for (let i = 0; i < ap.length - 1; i++) add(ap[i], ap[i + 1]); continue; }
    const L = wallLen(w); const cuts = [0, L];
    for (const q of pts) { const pr = projectOnSeg(q, w.a, w.b); if (pr.d < 0.01 && pr.t > 0.01 && pr.t < L - 0.01) cuts.push(pr.t); }
    cuts.sort((a, b) => a - b); for (let i = 0; i < cuts.length - 1; i++) add(pointOnWall(w, cuts[i]), pointOnWall(w, cuts[i + 1]));
  }
  // Traverse faces: for each directed edge, follow next edge turning most to the right (smallest CCW angle).
  let best: Pt[] | null = null, bestA = Infinity;
  const used = new Set<string>();
  for (const [ka, set] of adj) for (const kb of set) {
    const ek = ka + '>' + kb; if (used.has(ek)) continue;
    const face: string[] = [ka]; let prev = ka, cur = kb; let guard = 0; used.add(ek);
    while (cur !== ka && guard++ < 500) {
      face.push(cur); const pc = nodes.get(cur)!, pp = nodes.get(prev)!; const inAng = Math.atan2(pp.y - pc.y, pp.x - pc.x);
      let bestN: string | null = null, bestTurn = Infinity;
      for (const nk of adj.get(cur)!) { if (nk === prev && adj.get(cur)!.size > 1) continue; const pn = nodes.get(nk)!; let a = Math.atan2(pn.y - pc.y, pn.x - pc.x) - inAng; while (a <= 0) a += 2 * Math.PI; if (a < bestTurn) { bestTurn = a; bestN = nk; } }
      if (!bestN) break; used.add(cur + '>' + bestN); prev = cur; cur = bestN;
    }
    if (cur !== ka) continue;
    const poly = face.map(k => nodes.get(k)!); if (poly.length < 3) continue;
    if (pointInPoly(p, poly)) { const A = polyArea(poly); if (A < bestA) { bestA = A; best = poly.map(q => ({ ...q })); } }
  }
  return best;
}
