// Pro tools: wall elevations, measure-by-numbers room, resize room W×L, same-camera Option A/B compare, CSV / GLB / OBJ export, sketch sheet PDF,
// and the finish schedule + elevation pages for the proposal PDF.
import * as THREE from 'three';
import { store, Project, Room, Wall, polyArea, polyPerimeter, polyCentroid, pointInPoly, projectOnSeg, roomOutline, wallLen, FLOORS, uid } from './model';
import { findEnclosure } from './plan';
import { getBiz } from './share';
import { netOf } from './layers';
import { takeoff, money2 } from './takeoff';
import { h, toast, modal } from './ui';
import { fmtLen, fmtArea, parseLen, getUnits } from './units';
import { elevData, drawElevation, insideSide, elevWalls } from './elevation';
import { PATTERNS, patternTex } from './patterns';
import * as SK from './sketch';
import type { View3D } from './view3d';

export function parseSizeFt(t: string): number | null { let s = t.trim().toLowerCase().replace(/\s*(feet|foot|ft)\b\.?/g, "'").replace(/\s*(inches|inch|in)\b\.?/g, '"'); s = s.replace(/^(\d+),(\d+)$/, '$1.$2').replace(/^(\d+)\s*-\s*(\d+(?:\.\d+)?)$/, `$1' $2"`); if (/^\d+(\.\d+)?$/.test(s)) s += "'"; const v = parseLen(s); return v && v > 0 ? v : null; }
const wallName = (P: Project, i: number) => `Wall ${i + 1} · ${fmtLen(wallLen(P.walls[i]), { short: true })}`;

// ---------- 📐 Elevation ----------
let elevState = { id: '', side: 1 as 1 | -1 };
export function openElevation(wallId?: string) {
  const P = store.p; const walls = P.walls.filter(w => !w.hidden && !w.curve); if (!walls.length) { toast('Draw some walls first'); return; }
  const start = walls.find(w => w.id === wallId) || walls.find(w => w.id === elevState.id) || elevWalls(P)[0]?.w || walls[0]; elevState = { id: start.id, side: insideSide(P, start) };
  document.getElementById('elev')?.remove(); const cv = h('canvas', { id: 'elevcv' }) as HTMLCanvasElement;
  const sel = h('select', { class: 'inp', 'aria-label': 'Wall' }, ...P.walls.map((w, i) => w.hidden || w.curve ? null : h('option', { value: w.id }, wallName(P, i))).filter(Boolean) as any) as HTMLSelectElement;
  const sideB = h('button', { class: 'chip', 'aria-label': 'Flip face' }) as HTMLButtonElement;
  const step = (k: number) => { const i = walls.findIndex(w => w.id === elevState.id); const w = walls[(i + k + walls.length) % walls.length]; elevState = { id: w.id, side: insideSide(store.p, w) }; draw(); };
  const box = h('div', { id: 'elev' }, h('div', { class: 'elevbar' }, h('b', { class: 'elt' }, '📐 Elevation'), h('button', { class: 'chip', 'aria-label': 'Previous wall', onclick: () => step(-1) }, '◀'), sel, h('button', { class: 'chip', 'aria-label': 'Next wall', onclick: () => step(1) }, '▶'), sideB, h('button', { class: 'btn', 'aria-label': 'Close elevation', onclick: () => box.remove() }, '✕')), cv);
  sel.addEventListener('change', () => { const w = store.p.walls.find(x => x.id === sel.value); if (w) elevState = { id: w.id, side: insideSide(store.p, w) }; draw(); });
  sideB.onclick = () => { elevState.side = elevState.side === 1 ? -1 : 1; draw(); };
  function draw() { const P = store.p; const w = P.walls.find(x => x.id === elevState.id); if (!w) return; sel.value = w.id; const E = elevData(P, w, elevState.side); sideB.textContent = E.inside ? '🏠 Inside face' : '🌳 Outside face';
    const r = cv.getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.max(300, r.width * dpr); cv.height = Math.max(200, r.height * dpr); const c = cv.getContext('2d')!; c.setTransform(dpr, 0, 0, dpr, 0, 0); const bx = drawElevation(c, E, r.width, r.height, 0, 0, wallName(P, P.walls.indexOf(w))); (window as any).__elev = { box: bx, id: w.id, ops: E.ops.length, items: E.items.length, L: E.L, H: E.H, inside: E.inside }; }
  document.querySelector('#stage')!.append(box); requestAnimationFrame(draw); new ResizeObserver(() => draw()).observe(cv);
}

// ---------- 🔢 Measure room by numbers ----------
export function roomWizard(center: { x: number; y: number }, done: () => void) {
  const sides: { len: number; turn: number }[] = []; let turn = 90;
  const inp = h('input', { class: 'inp', id: 'rwlen', placeholder: 'Side length e.g. 12 6, 12-6 or 12.5', inputmode: 'text', autocomplete: 'off', enterkeyhint: 'next' }) as HTMLInputElement;
  const list = h('div', { class: 'rwlist' }); const turns = h('div', { class: 'pchips', 'aria-label': 'Turn' });
  const drawTurns = () => { turns.innerHTML = ''; for (const [v, l] of [[90, '↱ 90° right'], [-90, '↰ 90° left'], [45, '45° right'], [-45, '45° left']] as [number, string][]) turns.append(h('button', { class: 'chip' + (turn === v ? ' on' : ''), onclick: () => { turn = v; drawTurns(); } }, l)); };
  const pts = () => { const out = [{ x: 0, y: 0 }]; let a = 0; for (const s of sides) { const p = out[out.length - 1]; out.push({ x: p.x + Math.cos(a) * s.len, y: p.y + Math.sin(a) * s.len }); a += s.turn * Math.PI / 180; } return out; };
  const redraw = () => { list.innerHTML = ''; sides.forEach((s, i) => list.append(h('div', { class: 'rwrow' }, `Side ${i + 1}: ${fmtLen(s.len, { short: true })}`, h('span', { class: 'muted' }, ` then ${Math.abs(s.turn)}° ${s.turn > 0 ? 'right' : 'left'}`)))); const q = pts(); if (sides.length >= 2) { const e = q[q.length - 1]; list.append(h('div', { class: 'muted' }, `Closing side: ${fmtLen(Math.hypot(e.x, e.y), { short: true })}`)); } };
  const next = () => { const v = parseSizeFt(inp.value); if (!v) { inp.classList.add('bad'); toast('Type a length like 12, 12 6, 12-6 or 12.5'); return false; } inp.classList.remove('bad'); sides.push({ len: v, turn }); inp.value = ''; redraw(); inp.focus(); return true; };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); next(); } });
  const finish = () => { if (inp.value.trim() && !next()) return; if (sides.length < 2) { toast('Enter at least 2 sides'); return; } const q = pts(); const e = q[q.length - 1]; const closeGap = Math.hypot(e.x, e.y); const pp = closeGap < 0.05 ? q.slice(0, -1) : q;
    if (pp.length < 3 || polyArea(pp) < 0.5) { toast('Those sides do not enclose a room — check the turns'); return; }
    const c0 = pp.reduce((s, p) => ({ x: s.x + p.x / pp.length, y: s.y + p.y / pp.length }), { x: 0, y: 0 }); const W = pp.map(p => ({ x: p.x - c0.x + center.x, y: p.y - c0.y + center.y }));
    const segs = W.map((a, i) => ({ a, b: W[(i + 1) % W.length], curve: 0 })); let rid = '';
    store.mutate(P => { const res = SK.commitShape(P, { kind: 'poly', segs, closed: true }, 'wall'); if (res.room) P.rooms = P.rooms.filter(r => r.id !== res.room);
      const r = { id: uid(), name: `Room ${P.rooms.length + 1}`, pts: W.map(p => ({ ...p })), floor: 'tile', ceilingHeight: P.defaults.ceiling, showCeiling: true } as any; P.rooms.push(r); rid = r.id; });
    const rr = store.p.rooms.find(r => r.id === rid); toast(`Room built · ${segs.length} walls${rr ? ' · ' + fmtArea(polyArea(rr.pts)) : ''}${closeGap >= 0.05 ? ` · last side (${fmtLen(closeGap, { short: true })}) closed for you — check it against the room` : ''}`, closeGap >= 0.05 ? 5000 : 2500); done(); };
  drawTurns(); redraw();
  modal('🔢 Measure room', h('div', { class: 'rw' }, h('p', { class: 'muted' }, 'Walk around the room: type each side, pick the turn, tap Next. Close room finishes the last side for you.'), inp, h('div', { class: 'muted rwturn' }, 'Turn at the end of this side:'), turns, h('div', { class: 'pchips' }, h('button', { class: 'btn', id: 'rwnext', onclick: () => next() }, 'Next side ➜'), h('button', { class: 'btn', onclick: () => { sides.pop(); redraw(); } }, '↶')), list),
    [{ label: 'Cancel', value: null }, { label: '✓ Close room', primary: true, value: 'close' }]).then(v => { if (v === 'close') finish(); });
  setTimeout(() => inp.focus(), 50);
}

// ---------- ↔ Resize room W×L ----------
export async function resizeRoom(r: Room, ask: (t: string, m: string, v: string) => Promise<string | null>) {
  const ol = r.pts; const xs = ol.map(p => p.x), ys = ol.map(p => p.y); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const cur = `${fmtLen(x1 - x0, { short: true })} x ${fmtLen(y1 - y0, { short: true })}`; const a = await ask('Resize room', 'Width × Length (e.g. 12 x 14 or 12\'6" x 15\')', cur); if (!a) return false;
  const [ws, ls] = a.split(/\s*[x×*]\s*/i); const W = parseSizeFt(ws || ''), L = parseSizeFt(ls || ''); if (!W || !L) { toast('Try 12 x 14'); return false; } return applyResize(r.id, W, L);
}
/** Inset a simple polygon by d (inner wall faces from the wall centerlines). */
export function insetPoly(pts: { x: number; y: number }[], d: number) { const n = pts.length; let A = 0; for (let i = 0; i < n; i++) { const a = pts[i], b = pts[(i + 1) % n]; A += a.x * b.y - b.x * a.y; } const sg = A > 0 ? 1 : -1;
  const lines = pts.map((a, i) => { const b = pts[(i + 1) % n]; const L = Math.hypot(b.x - a.x, b.y - a.y) || 1; const nx = -(b.y - a.y) / L * sg, ny = (b.x - a.x) / L * sg; return { p: { x: a.x + nx * d, y: a.y + ny * d }, d: { x: (b.x - a.x) / L, y: (b.y - a.y) / L } }; });
  return pts.map((_, i) => { const l1 = lines[(i - 1 + n) % n], l2 = lines[i]; const den = l1.d.x * l2.d.y - l1.d.y * l2.d.x; if (Math.abs(den) < 1e-6) return { ...l2.p }; const t = ((l2.p.x - l1.p.x) * l2.d.y - (l2.p.y - l1.p.y) * l2.d.x) / den; return { x: l1.p.x + l1.d.x * t, y: l1.p.y + l1.d.y * t }; }); }
/** Resize a room to W × L, anchored at its top-left (min x / min y) corner. Edge walls move as whole walls; walls meeting them follow; touching rooms are re-traced. */
export function applyResize(id: string, W: number, L: number) { let ok = false; store.mutate(P => { const r = P.rooms.find(x => x.id === id); if (!r) return;
  const xs = r.pts.map(p => p.x), ys = r.pts.map(p => p.y); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const dx = W - (x1 - x0), dy = L - (y1 - y0); const kx = W / Math.max(x1 - x0, 1e-3), ky = L / Math.max(y1 - y0, 1e-3);
  const map = (p: { x: number; y: number }) => ({ x: x0 + (p.x - x0) * kx, y: y0 + (p.y - y0) * ky }); const old = r.pts.map(p => ({ ...p })); const orig = new Map(P.walls.map(w => [w.id, { a: { ...w.a }, b: { ...w.b } }]));
  const touched = new Set<string>(); const T = (w: Wall) => Math.max(0.08, w.thickness) + 0.03;
  // Orthogonal rooms (rectangles, L-shapes, T-shapes, U-shapes): move boundary edges along X/Y keeping every corner 90° square
  const ortho = r.pts.length >= 4 && r.pts.every((p, i) => { const q = r.pts[(i + 1) % r.pts.length]; return Math.abs(p.x - q.x) < 0.03 || Math.abs(p.y - q.y) < 0.03; });
  if (ortho) {
    const ov = (a: number, b: number, lo: number, hi: number) => Math.max(Math.min(a, b), lo) < Math.min(Math.max(a, b), hi) - 0.05;
    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    const shiftX = (x: number) => Math.abs(x - x0) < 0.03 ? 0 : Math.abs(x - x1) < 0.03 ? dx : clamp(x, x0 + 0.3, x0 + Math.max(0.6, W - 0.3)) - x;
    const shiftY = (y: number) => Math.abs(y - y0) < 0.03 ? 0 : Math.abs(y - y1) < 0.03 ? dy : clamp(y, y0 + 0.3, y0 + Math.max(0.6, L - 0.3)) - y;
    const uniq = (arr: number[]) => { const u: number[] = []; for (const v of arr) if (!u.some(z => Math.abs(z - v) < 0.03)) u.push(v); return u; };
    const ux = uniq(xs), uy = uniq(ys);
    const sx: { x: number; d: number }[] = [], sy: { y: number; d: number }[] = [];
    const mx = new Map<string, number>(), my = new Map<string, number>();
    for (const w of P.walls) {
      if (w.curve) continue;
      if (Math.abs(w.a.x - w.b.x) < 0.02 && ov(w.a.y, w.b.y, y0, y1)) {
        const hit = ux.find(X => Math.abs(w.a.x - X) < T(w)); const d = hit !== undefined ? shiftX(hit) : 0;
        if (Math.abs(d) > 1e-4) { sx.push({ x: w.a.x, d }); mx.set(w.id, d); }
      } else if (Math.abs(w.a.y - w.b.y) < 0.02 && ov(w.a.x, w.b.x, x0, x1)) {
        const hit = uy.find(Y => Math.abs(w.a.y - Y) < T(w)); const d = hit !== undefined ? shiftY(hit) : 0;
        if (Math.abs(d) > 1e-4) { sy.push({ y: w.a.y, d }); my.set(w.id, d); }
      }
    }
    for (const w of P.walls) {
      const o = orig.get(w.id)!;
      if (mx.has(w.id)) { const d = mx.get(w.id)!; w.a.x += d; w.b.x += d; touched.add(w.id); }
      if (my.has(w.id)) { const d = my.get(w.id)!; w.a.y += d; w.b.y += d; touched.add(w.id); }
      for (const e of ['a', 'b'] as const) {
        const q = o[e];
        if (!mx.has(w.id)) { const hx = sx.find(S => Math.abs(q.x - S.x) < 0.03); if (hx && q.y > y0 - 1 && q.y < y1 + 1) { w[e].x = q.x + hx.d; touched.add(w.id); } }
        if (!my.has(w.id)) { const hy = sy.find(S => Math.abs(q.y - S.y) < 0.03); if (hy && q.x > x0 - 1 && q.x < x1 + 1) { w[e].y = q.y + hy.d; touched.add(w.id); } }
      }
    }
    r.pts = r.pts.map(p => ({ x: p.x + shiftX(p.x), y: p.y + shiftY(p.y) }));
  } else {
    for (const w of P.walls) for (const e of ['a', 'b'] as const) { const q = old.find(q => Math.hypot(q.x - w[e].x, q.y - w[e].y) < T(w)); if (q) { const m = map(q); w[e] = { x: m.x + (w[e].x - q.x), y: m.y + (w[e].y - q.y) }; touched.add(w.id); } }
    r.pts = r.pts.map(map);
  }
  // neighbours: only rooms that sit on a moved corner or on a wall that moved as a whole are re-traced, and only when the new outline is sane
  const movedPts: { x: number; y: number }[] = [], wholeSegs: { a: any; b: any }[] = []; for (const id of touched) { const o = orig.get(id)!, w = P.walls.find(x => x.id === id)!; const ca = Math.hypot(o.a.x - w.a.x, o.a.y - w.a.y) > 1e-4, cb = Math.hypot(o.b.x - w.b.x, o.b.y - w.b.y) > 1e-4; if (ca) movedPts.push(o.a); if (cb) movedPts.push(o.b); if (ca && cb) wholeSegs.push(o); }
  for (const r2 of P.rooms) { if (r2 === r || r2.pts.length < 3) continue; if (!r2.pts.some(q => movedPts.some(m => Math.hypot(q.x - m.x, q.y - m.y) < 0.35) || wholeSegs.some(o => projectOnSeg(q, o.a, o.b).d < 0.35))) continue; let c2 = polyCentroid(r2.pts); if (!pointInPoly(c2, r2.pts)) c2 = r2.pts[0]; const e2 = findEnclosure(P, c2); const a0 = polyArea(r2.pts); if (e2 && e2.length >= 3 && polyArea(e2) > 0.4 * a0 && polyArea(e2) < 2.5 * a0) r2.pts = e2; }
  ok = true; }); if (ok) toast(`Room is now ${fmtLen(W, { short: true })} × ${fmtLen(L, { short: true })}`); return ok; }

// ---------- 🆚 Same-camera Option A / B (persisted per project in sessionStorage) ----------
type OptA = { pid: string; img: string; pos: THREE.Vector3; tgt: THREE.Vector3; fov: number; total: number };
let optA: OptA | null = null;
const optKey = (pid = store.p.id) => 'p3d:optA:' + (pid || 'default');
function getOptA(): OptA | null {
  const pid = store.p.id;
  if (optA && optA.pid === pid) return optA;
  optA = null;
  try {
    const raw = sessionStorage.getItem(optKey(pid)); if (!raw) return null;
    const d = JSON.parse(raw); if (!d?.img || !Array.isArray(d.pos) || !Array.isArray(d.tgt)) return null;
    optA = { pid, img: d.img, pos: new THREE.Vector3(d.pos[0], d.pos[1], d.pos[2]), tgt: new THREE.Vector3(d.tgt[0], d.tgt[1], d.tgt[2]), fov: Number(d.fov) || 55, total: Number(d.total) || 0 };
  } catch { /* storage unavailable or corrupt */ }
  return optA;
}
function saveOptA(o: OptA) {
  optA = o;
  try { sessionStorage.setItem(optKey(o.pid), JSON.stringify({ img: o.img, pos: [o.pos.x, o.pos.y, o.pos.z], tgt: [o.tgt.x, o.tgt.y, o.tgt.z], fov: o.fov, total: o.total })); } catch { /* quota full: keep in memory */ }
}
function clearOptA() { optA = null; try { sessionStorage.removeItem(optKey()); } catch { /* ignore */ } }
/** Reset in-memory cache on project load/switch without deleting persisted sessionStorage entries. */
export const resetOptionA = () => { optA = null; };
export function compareAB(v: View3D, makePdf: (a: string, b: string, meta?: { totalA: number; totalB: number }) => void, onChange: () => void = () => {}) {
  const cur = getOptA();
  if (!cur) { saveOptA({ pid: store.p.id, img: v.screenshot('image/jpeg', 0.82), pos: v.camera.position.clone(), tgt: v.controls.target.clone(), fov: v.camera.fov, total: takeoff().total }); toast('📸 Option A saved. Change finishes / items / style, then tap 🆚 Compare again.', 4500); return 'saved'; }
  v.camera.position.copy(cur.pos); v.controls.target.copy(cur.tgt); v.camera.fov = cur.fov; v.camera.updateProjectionMatrix(); v.controls.update(); const B = v.screenshot('image/jpeg', 0.82); const A = cur.img; const meta = { totalA: cur.total, totalB: takeoff().total };
  document.getElementById('compare')?.remove(); const rng = h('input', { type: 'range', min: '0', max: '100', value: '50', 'aria-label': 'Before / after' }) as HTMLInputElement;
  const bImg = h('img', { src: B, alt: 'Option B' }); const aWrap = h('div', { class: 'cmpA' }, h('img', { src: A, alt: 'Option A' })); const lbl = h('div', { class: 'cmpL' }, h('span', {}, 'A'), h('span', {}, 'B'));
  const box = h('div', { id: 'compare' }, h('div', { class: 'cmpview' }, bImg, aWrap, h('div', { class: 'cmpbar' }), lbl), h('div', { class: 'cmpctl' }, rng, h('button', { class: 'chip', onclick: () => makePdf(A, B, meta) }, '📄 PDF page'), h('button', { class: 'chip', onclick: () => { clearOptA(); box.remove(); onChange(); toast('Tap 🆚 Compare to save a new Option A'); } }, '↺ New A'), h('button', { class: 'btn', 'aria-label': 'Close compare', onclick: () => { clearOptA(); box.remove(); onChange(); } }, '✕')));
  const set = () => { box.style.setProperty('--cut', rng.value + '%'); }; rng.addEventListener('input', set); set(); document.querySelector('#stage')!.append(box); return 'shown';
}
export const hasOptionA = () => !!getOptA();
export async function comparePDF(A: string, B: string, name: string, meta?: { totalA?: number; totalB?: number; client?: string }) { const { jsPDF } = await import('jspdf'); const doc: any = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' }); const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
  const fmtA = A.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG', fmtB = B.startsWith('data:image/jpeg') ? 'JPEG' : 'PNG';
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(`${name || 'Project'} — Option A vs Option B`, 36, 36);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9.5); doc.setTextColor(90); doc.text([meta?.client ? `Client: ${meta.client}` : '', `Date: ${new Date().toLocaleDateString()}`].filter(Boolean).join('   ·   '), 36, 52); doc.setTextColor(0);
  const im = await new Promise<HTMLImageElement>(r => { const i = new Image(); i.onload = () => r(i); i.src = A; }); const bw = (PW - 90) / 2, bh = PH - 155; const sc = Math.min(bw / im.width, bh / im.height); const w = im.width * sc, hh = im.height * sc; const ox = (PW - (2 * w + 18)) / 2;
  doc.addImage(A, fmtA, ox, 64, w, hh); doc.addImage(B, fmtB, ox + w + 18, 64, w, hh);
  const tA = meta?.totalA ?? 0, tB = meta?.totalB ?? 0, hasPrice = tA > 0 || tB > 0;
  doc.setFont('helvetica', 'bold'); doc.setFontSize(12); doc.text(hasPrice ? `Option A — ${money2(tA)}` : 'Option A', ox, 82 + hh); doc.text(hasPrice ? `Option B — ${money2(tB)}` : 'Option B', ox + w + 18, 82 + hh);
  if (hasPrice) { const rnd2 = (n: number) => Math.round(n * 100) / 100; const d = rnd2(rnd2(tB) - rnd2(tA)); doc.setFontSize(10.5); doc.setTextColor(40); doc.text(`Difference (B vs A): ${d >= 0 ? '+' : '-'}${money2(Math.abs(d))}`, ox, 99 + hh); doc.setTextColor(0); }
  doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.text('Same camera, same lighting. Prepared with Primus 3D.', 36, PH - 24); return doc.output('blob'); }

// ---------- CSV / GLB / OBJ ----------
const q = (v: any) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
/** One wall face's finish, in words ("Stacked stone", "Paint #c9d6e3" or "Paint (default)"). */
export function faceLabel(w: Wall, side: 'in' | 'out') { const k = side === 'in' ? w.insideFinish : w.outsideFinish; const c = (side === 'in' ? w.insideColor : w.outsideColor) || w.color; return PATTERNS[k || '']?.label || (c && c.toLowerCase() !== '#f4f1ea' ? `Paint ${c}` : 'Paint (default)'); }
export function projectCSV(P: Project, lines: { label: string; qty: number; unit: string; price: number; total: number }[]) {
  const met = (P.units || getUnits()) === 'metric'; const LU = met ? 'm' : 'ft', AU = met ? 'm²' : 'sq ft', len = (m: number) => (met ? m : m * 3.28084).toFixed(2), area = (m2: number) => (met ? m2 : m2 * 10.7639).toFixed(1), sm = (m: number) => met ? (m * 100).toFixed(1) : (m / 0.0254).toFixed(1); const SU = met ? 'cm' : 'in';
  const rows: any[][] = [['Room schedule'], ['Room', 'Floor', `Area (${AU})`, `Perimeter (${LU})`, 'Outdoor']];
  const NET = netOf(P); for (const r of P.rooms) { const A = (r.outdoor ? NET.get(r.id)?.area : undefined) ?? polyArea(roomOutline(r)); rows.push([r.name, FLOORS[r.floor]?.label || r.floor, area(A), len(polyPerimeter(r.pts)), r.outdoor ? 'yes' : '']); }
  rows.push([], ['Openings'], ['Kind', `Width (${SU})`, `Height (${SU})`, `Sill (${SU})`, 'Wall']); for (const o of P.openings) rows.push([o.kind, sm(o.width), sm(o.height), sm(o.sill), 'Wall ' + (P.walls.findIndex(w => w.id === o.wallId) + 1)]);
  rows.push([], ['Walls & finishes'], ['Wall', `Length (${LU})`, `Height (${LU})`, 'Inside finish', 'Outside finish']); P.walls.forEach((w, i) => rows.push(['Wall ' + (i + 1), len(wallLen(w)), len(w.height), faceLabel(w, 'in'), faceLabel(w, 'out')]));
  rows.push([], ['Takeoff'], ['Item', 'Qty', 'Unit', 'Unit price', 'Total']); for (const l of lines) rows.push([l.label, l.qty, l.unit, l.price ? l.price.toFixed(2) : '', l.total ? l.total.toFixed(2) : '']);
  return '\uFEFF' + rows.map(r => r.map(q).join(',')).join('\r\n');
}
export async function export3D(v: View3D, kind: 'glb' | 'obj'): Promise<Blob> {
  v.build(); const root = v.model.clone(true); const drop: THREE.Object3D[] = []; root.traverse((o: any) => { if (o.isCSS2DObject || o.userData?.contact || o.isSprite) drop.push(o); }); for (const o of drop) o.removeFromParent(); const cnt: Record<string, number> = {}; root.name = (store.p.name || 'Primus3D').replace(/[^\w\- ]+/g, '').trim() || 'Primus3D';
  root.traverse((o: any) => { const u = o.userData || {}; let n = u.kind === 'wall' ? 'Wall' : u.kind === 'room' ? (store.p.rooms.find(r => r.id === u.id)?.name || 'Floor') : u.kind === 'object' || u.kind === 'obj' ? (store.p.objects.find(x => x.id === u.id)?.name || 'Item') : u.kind ? String(u.kind) : ''; if (!n && o.parent && o.parent.name && o.parent !== root) n = o.parent.name.replace(/_\d+$/, '') + (o.isMesh ? '_part' : ''); if (!n) return; n = n.replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_') || 'Part'; cnt[n] = (cnt[n] || 0) + 1; o.name = cnt[n] > 1 ? `${n}_${cnt[n]}` : n; });
  if (kind === 'obj') { const { OBJExporter } = await import('three/examples/jsm/exporters/OBJExporter.js'); return new Blob([new OBJExporter().parse(root)], { type: 'text/plain' }); }
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js'); const buf = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true }) as ArrayBuffer; return new Blob([buf], { type: 'model/gltf-binary' });
}

// ---------- PDF pages: finish schedule + elevations, and the dimensioned sketch sheet ----------
export function addFinishAndElevations(doc: any, P: Project, maxElev = 4) {
  const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(); doc.addPage(); doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('Finish schedule', 36, 40);
  doc.setFontSize(10); let y = 66; doc.text('Room', 36, y); doc.text('Floor', 220, y); doc.text('Area', 420, y); doc.setFont('helvetica', 'normal');
  const drawSwatch = (x: number, yy: number, patKey?: string, hex?: string) => {
    const sz = 10; doc.setDrawColor(160); doc.setLineWidth(0.4);
    if (patKey && PATTERNS[patKey]) {
      try { const t = patternTex(patKey); const cv = document.createElement('canvas'); cv.width = cv.height = 36; cv.getContext('2d')!.drawImage(t!.image as HTMLCanvasElement, 0, 0, 256, 256, 0, 0, 36, 36); doc.addImage(cv.toDataURL('image/jpeg', 0.85), 'JPEG', x, yy - 8.5, sz, sz); doc.rect(x, yy - 8.5, sz, sz, 'S'); return; } catch { /* fallback to solid fill */ }
    }
    const c = (hex && /^#[0-9a-f]{6}$/i.test(hex)) ? hex : (PATTERNS[patKey || '']?.color || FLOORS[patKey || '']?.color || '#f4f1ea');
    const n = parseInt(c.slice(1), 16); doc.setFillColor((n >> 16) & 255, (n >> 8) & 255, n & 255); doc.rect(x, yy - 8.5, sz, sz, 'FD');
  };
  const NET = netOf(P); for (const r of P.rooms) { y += 16; if (y > PH - 50) { doc.addPage(); y = 40; } const A = (r.outdoor ? NET.get(r.id)?.area : undefined) ?? polyArea(roomOutline(r)); doc.text(r.name, 36, y); drawSwatch(220, y, r.floor, FLOORS[r.floor]?.color); doc.text(PATTERNS[r.floor]?.label || FLOORS[r.floor]?.label || r.floor, 235, y); doc.text(fmtArea(A), 420, y); }
  y += 26; doc.setFont('helvetica', 'bold'); doc.text('Wall', 36, y); doc.text('Inside face', 160, y); doc.text('Outside face', 360, y); doc.text('Length', 560, y); doc.setFont('helvetica', 'normal');
  const plain: number[] = []; P.walls.forEach((w, i) => { const fi = faceLabel(w, 'in'), fo = faceLabel(w, 'out'); if (fi === 'Paint (default)' && fo === 'Paint (default)') { plain.push(i + 1); return; } y += 16; if (y > PH - 50) { doc.addPage(); y = 40; } doc.text('Wall ' + (i + 1), 36, y); drawSwatch(160, y, w.insideFinish, w.insideColor || w.color); doc.text(fi, 175, y); drawSwatch(360, y, w.outsideFinish, w.outsideColor || w.color); doc.text(fo, 375, y); doc.text(fmtLen(wallLen(w), { short: true }), 560, y); });
  if (plain.length) { y += 14; if (y > PH - 50) { doc.addPage(); y = 40; } doc.setTextColor(110); doc.text(`${plain.length === P.walls.length ? 'All' : 'Other'} walls (${plain.length}): paint, default color both faces`, 36, y); doc.setTextColor(0); }
  for (const { w, s } of elevWalls(P).slice(0, maxElev)) { doc.addPage(); titleBlock(doc, 'Wall elevation'); const cv = document.createElement('canvas'); cv.width = 2200; cv.height = 1400; const c = cv.getContext('2d')!; c.scale(2, 2); drawElevation(c, elevData(P, w, s), 1100, 700, 0, 0, 'Elevation — ' + wallName(P, P.walls.indexOf(w))); const k = Math.min((PW - 72) / 1100, (PH - 72) / 700); doc.addImage(cv.toDataURL('image/jpeg', 0.9), 'JPEG', 36, 36, 1100 * k, 700 * k); }
}
/** Contractor title block (bottom-right) for sheet pages. */
export function titleBlock(doc: any, what: string) { const P = store.p; const B: any = getBiz() || {}; const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(); doc.setDrawColor(40); doc.setLineWidth(0.8); doc.rect(PW - 238, PH - 70, 220, 54); doc.setTextColor(0);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text(B.name || 'Primus Construction', PW - 230, PH - 56); doc.setFont('helvetica', 'normal'); doc.setFontSize(7.5); doc.text([P.name || 'Project', P.address || '', `${what} · ${new Date().toLocaleDateString()}`].filter(Boolean), PW - 230, PH - 45); }
export async function sketchSheetPDF(render: (W: number, H: number, ss: number) => { canvas: HTMLCanvasElement; scale: number }) {
  const { jsPDF } = await import('jspdf'); const P = store.p; const doc: any = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' }); const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
  doc.setDrawColor(40); doc.setLineWidth(1.2); doc.rect(18, 18, PW - 36, PH - 36); doc.rect(PW - 218, PH - 78, 200, 60);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(P.name || 'Sketch', PW - 210, PH - 60); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text([P.address || '', `Dimensioned sketch · ${new Date().toLocaleDateString()}`, 'Verify all dimensions on site.'].filter(Boolean), PW - 210, PH - 48);
  // 1000 x 667 logical px drawn at 3x: plan labels land at ~7-8 pt on the sheet (readable), lines stay crisp
  const LW = 1000, LH = 667; const { canvas: cv, scale } = render(LW, LH, 3); const iw = PW - 60, ih = iw * LH / LW; doc.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 30, 26, iw, ih);
  const ptPerM = scale * iw / LW; const met = (P.units || getUnits()) === 'metric'; const unitM = met ? 1 : 0.3048; const opts = met ? [1, 2, 5, 10, 20, 50] : [1, 2, 5, 10, 20, 50, 100]; let n = opts[0]; for (const o of opts) if (o * unitM * ptPerM <= 160) n = o;
  const bx = 36, by = PH - 44, bl = n * unitM * ptPerM; doc.setLineWidth(0.6); doc.setDrawColor(30); for (let k = 0; k < 4; k++) { doc.setFillColor(k % 2 ? 255 : 30); doc.rect(bx + bl * k / 4, by, bl / 4, 5, 'FD'); }
  doc.setFontSize(7.5); doc.setTextColor(0); doc.text('0', bx, by - 3); doc.text(`${n} ${met ? 'm' : 'ft'}`, bx + bl, by - 3, { align: 'center' }); const ftPerIn = 72 / (ptPerM * 0.3048);
  doc.text(met ? `Scale bar · 1:${Math.round(100 / ptPerM * 72 / 2.54)} on letter` : `Scale bar · 1" = ${ftPerIn >= 10 ? ftPerIn.toFixed(0) : ftPerIn.toFixed(1)} ft on letter (approx.)`, bx + bl + 22, by + 5);
  const deg = (P as any).northDeg || 0, nx = PW - 56, ny = 60, a = -deg * Math.PI / 180; const R = (x: number, y: number) => [nx + x * Math.cos(a) - y * Math.sin(a), ny + x * Math.sin(a) + y * Math.cos(a)] as const;
  doc.setFillColor(255); doc.setDrawColor(120); doc.circle(nx, ny, 15, 'FD'); doc.setFillColor(30); const [p1x, p1y] = R(0, -11), [p2x, p2y] = R(5, 7), [p3x, p3y] = R(-5, 7); doc.triangle(p1x, p1y, p2x, p2y, p3x, p3y, 'F'); const [tx, ty] = R(0, -18); doc.setFont('helvetica', 'bold'); doc.setFontSize(9); doc.text('N', tx, ty, { align: 'center' });
  return doc.output('blob');
}
