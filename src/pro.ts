// Pro tools: wall elevations, measure-by-numbers room, resize room W×L, same-camera Option A/B compare, CSV / GLB / OBJ export, sketch sheet PDF,
// and the finish schedule + elevation pages for the proposal PDF.
import * as THREE from 'three';
import { store, Project, Room, polyArea, polyPerimeter, roomOutline, wallLen, FLOORS } from './model';
import { h, toast, modal } from './ui';
import { fmtLen, fmtArea, parseLen } from './units';
import { elevData, drawElevation, insideSide, elevWalls } from './elevation';
import { PATTERNS } from './patterns';
import * as SK from './sketch';
import type { View3D } from './view3d';

export function parseSizeFt(t: string): number | null { let s = t.trim().toLowerCase().replace(/\s*(feet|foot|ft)\b\.?/g, "'").replace(/\s*(inches|inch|in)\b\.?/g, '"'); if (/^\d+(\.\d+)?$/.test(s)) s += "'"; const v = parseLen(s); return v && v > 0 ? v : null; }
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
  const box = h('div', { id: 'elev' }, h('div', { class: 'elevbar' }, h('b', {}, '📐 Elevation'), h('button', { class: 'chip', 'aria-label': 'Previous wall', onclick: () => step(-1) }, '◀'), sel, h('button', { class: 'chip', 'aria-label': 'Next wall', onclick: () => step(1) }, '▶'), sideB, h('button', { class: 'btn', 'aria-label': 'Close elevation', onclick: () => box.remove() }, '✕')), cv);
  sel.addEventListener('change', () => { const w = store.p.walls.find(x => x.id === sel.value); if (w) elevState = { id: w.id, side: insideSide(store.p, w) }; draw(); });
  sideB.onclick = () => { elevState.side = elevState.side === 1 ? -1 : 1; draw(); };
  function draw() { const P = store.p; const w = P.walls.find(x => x.id === elevState.id); if (!w) return; sel.value = w.id; const E = elevData(P, w, elevState.side); sideB.textContent = E.inside ? '🏠 Inside face' : '🌳 Outside face';
    const r = cv.getBoundingClientRect(); const dpr = Math.min(2, devicePixelRatio || 1); cv.width = Math.max(300, r.width * dpr); cv.height = Math.max(200, r.height * dpr); const c = cv.getContext('2d')!; c.setTransform(dpr, 0, 0, dpr, 0, 0); drawElevation(c, E, r.width, r.height, 0, 0, wallName(P, P.walls.indexOf(w))); (window as any).__elev = { id: w.id, ops: E.ops.length, items: E.items.length, L: E.L, H: E.H, inside: E.inside }; }
  document.querySelector('#stage')!.append(box); requestAnimationFrame(draw); new ResizeObserver(() => draw()).observe(cv);
}

// ---------- 🔢 Measure room by numbers ----------
export function roomWizard(center: { x: number; y: number }, done: () => void) {
  const sides: { len: number; turn: number }[] = []; let turn = 90;
  const inp = h('input', { class: 'inp', id: 'rwlen', placeholder: 'Side length e.g. 12 6', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'next' }) as HTMLInputElement;
  const list = h('div', { class: 'rwlist' }); const turns = h('div', { class: 'pchips', 'aria-label': 'Turn' });
  const drawTurns = () => { turns.innerHTML = ''; for (const [v, l] of [[90, '↱ 90° right'], [-90, '↰ 90° left'], [45, '45° right'], [-45, '45° left']] as [number, string][]) turns.append(h('button', { class: 'chip' + (turn === v ? ' on' : ''), onclick: () => { turn = v; drawTurns(); } }, l)); };
  const pts = () => { const out = [{ x: 0, y: 0 }]; let a = 0; for (const s of sides) { const p = out[out.length - 1]; out.push({ x: p.x + Math.cos(a) * s.len, y: p.y + Math.sin(a) * s.len }); a += s.turn * Math.PI / 180; } return out; };
  const redraw = () => { list.innerHTML = ''; sides.forEach((s, i) => list.append(h('div', { class: 'rwrow' }, `Side ${i + 1}: ${fmtLen(s.len, { short: true })}`, h('span', { class: 'muted' }, ` then ${Math.abs(s.turn)}° ${s.turn > 0 ? 'right' : 'left'}`)))); const q = pts(); if (sides.length >= 2) { const e = q[q.length - 1]; list.append(h('div', { class: 'muted' }, `Closing side: ${fmtLen(Math.hypot(e.x, e.y), { short: true })}`)); } };
  const next = () => { const v = parseSizeFt(inp.value); if (!v) { inp.classList.add('bad'); toast('Type a length like 12 or 12 6'); return false; } inp.classList.remove('bad'); sides.push({ len: v, turn }); inp.value = ''; redraw(); inp.focus(); return true; };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); next(); } });
  const finish = () => { if (inp.value.trim()) next(); if (sides.length < 2) { toast('Enter at least 2 sides'); return; } const q = pts(); const e = q[q.length - 1]; const closeGap = Math.hypot(e.x, e.y); const pp = closeGap < 0.05 ? q.slice(0, -1) : q;
    const c0 = pp.reduce((s, p) => ({ x: s.x + p.x / pp.length, y: s.y + p.y / pp.length }), { x: 0, y: 0 }); const W = pp.map(p => ({ x: p.x - c0.x + center.x, y: p.y - c0.y + center.y }));
    const segs = W.map((a, i) => ({ a, b: W[(i + 1) % W.length], curve: 0 })); let res: any = null; store.mutate(P => { res = SK.commitShape(P, { kind: 'poly', segs, closed: true }, 'wall'); }); toast(`Room built · ${segs.length} walls${res?.room ? ' · ' + fmtArea(polyArea(store.p.rooms.find(r => r.id === res.room)!.pts)) : ''}`); done(); };
  drawTurns(); redraw();
  modal('🔢 Measure room', h('div', { class: 'rw' }, h('p', { class: 'muted' }, 'Walk around the room: type each side, pick the turn, tap Next. Close room finishes the last side for you.'), inp, turns, h('div', { class: 'pchips' }, h('button', { class: 'btn', id: 'rwnext', onclick: () => next() }, 'Next side ➜'), h('button', { class: 'btn', onclick: () => { sides.pop(); redraw(); } }, '↶')), list),
    [{ label: 'Cancel', value: null }, { label: '✓ Close room', primary: true, value: 'close' }]).then(v => { if (v === 'close') finish(); });
  setTimeout(() => inp.focus(), 50);
}

// ---------- ↔ Resize room W×L ----------
export async function resizeRoom(r: Room, ask: (t: string, m: string, v: string) => Promise<string | null>) {
  const ol = r.pts; const xs = ol.map(p => p.x), ys = ol.map(p => p.y); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const cur = `${fmtLen(x1 - x0, { short: true })} x ${fmtLen(y1 - y0, { short: true })}`; const a = await ask('Resize room', 'Width × Length (e.g. 12 x 14 or 12\'6" x 15\')', cur); if (!a) return false;
  const [ws, ls] = a.split(/\s*[x×*]\s*/i); const W = parseSizeFt(ws || ''), L = parseSizeFt(ls || ''); if (!W || !L) { toast('Try 12 x 14'); return false; } return applyResize(r.id, W, L);
}
export function applyResize(id: string, W: number, L: number) { let ok = false; store.mutate(P => { const r = P.rooms.find(x => x.id === id); if (!r) return; const xs = r.pts.map(p => p.x), ys = r.pts.map(p => p.y); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys); const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2; const kx = W / Math.max(x1 - x0, 1e-3), ky = L / Math.max(y1 - y0, 1e-3);
  const map = (p: { x: number; y: number }) => ({ x: cx + (p.x - cx) * kx, y: cy + (p.y - cy) * ky }); const old = r.pts.map(p => ({ ...p }));
  for (const w of P.walls) for (const e of ['a', 'b'] as const) if (old.some(q => Math.hypot(q.x - w[e].x, q.y - w[e].y) < 0.08)) w[e] = map(w[e]);
  r.pts = r.pts.map(map); ok = true; }); if (ok) toast(`Room is now ${fmtLen(W, { short: true })} × ${fmtLen(L, { short: true })}`); return ok; }

// ---------- 🆚 Same-camera Option A / B ----------
let optA: { img: string; pos: THREE.Vector3; tgt: THREE.Vector3; fov: number } | null = null;
export function compareAB(v: View3D, makePdf: (a: string, b: string) => void) {
  if (!optA) { optA = { img: v.screenshot(), pos: v.camera.position.clone(), tgt: v.controls.target.clone(), fov: v.camera.fov }; toast('📸 Option A saved. Change finishes / items / style, then tap 🆚 Compare again.', 4500); return 'saved'; }
  v.camera.position.copy(optA.pos); v.controls.target.copy(optA.tgt); v.camera.fov = optA.fov; v.camera.updateProjectionMatrix(); v.controls.update(); const B = v.screenshot(); const A = optA.img;
  document.getElementById('compare')?.remove(); const rng = h('input', { type: 'range', min: '0', max: '100', value: '50', 'aria-label': 'Before / after' }) as HTMLInputElement;
  const bImg = h('img', { src: B, alt: 'Option B' }); const aWrap = h('div', { class: 'cmpA' }, h('img', { src: A, alt: 'Option A' })); const lbl = h('div', { class: 'cmpL' }, h('span', {}, 'A'), h('span', {}, 'B'));
  const box = h('div', { id: 'compare' }, h('div', { class: 'cmpview' }, bImg, aWrap, h('div', { class: 'cmpbar' }), lbl), h('div', { class: 'cmpctl' }, rng, h('button', { class: 'chip', onclick: () => makePdf(A, B) }, '📄 PDF page'), h('button', { class: 'chip', onclick: () => { optA = null; box.remove(); toast('Tap 🆚 Compare to save a new Option A'); } }, '↺ New A'), h('button', { class: 'btn', 'aria-label': 'Close compare', onclick: () => box.remove() }, '✕')));
  const set = () => { box.style.setProperty('--cut', rng.value + '%'); }; rng.addEventListener('input', set); set(); document.querySelector('#stage')!.append(box); return 'shown';
}
export const hasOptionA = () => !!optA;
export async function comparePDF(A: string, B: string, name: string) { const { jsPDF } = await import('jspdf'); const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' }); const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(`${name || 'Project'} — Option A vs Option B`, 36, 40); const im = await new Promise<HTMLImageElement>(r => { const i = new Image(); i.onload = () => r(i); i.src = A; }); const w = (PW - 90) / 2, hh = Math.min(PH - 110, w * im.height / im.width);
  doc.addImage(A, 'PNG', 36, 60, w, hh); doc.addImage(B, 'PNG', 54 + w, 60, w, hh); doc.setFontSize(12); doc.text('Option A', 36, 76 + hh); doc.text('Option B', 54 + w, 76 + hh); doc.setFontSize(8); doc.setFont('helvetica', 'normal'); doc.text('Same camera, same lighting. Prepared with Primus 3D.', 36, PH - 24); return doc.output('blob'); }

// ---------- CSV / GLB / OBJ ----------
const q = (v: any) => { const s = String(v ?? ''); return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
export function projectCSV(P: Project, lines: { label: string; qty: number; unit: string; price: number; total: number }[]) {
  const rows: any[][] = [['Room schedule'], ['Room', 'Floor', 'Area (sq ft)', 'Perimeter (ft)', 'Outdoor']];
  for (const r of P.rooms) rows.push([r.name, FLOORS[r.floor]?.label || r.floor, (polyArea(roomOutline(r)) * 10.7639).toFixed(1), (polyPerimeter(r.pts) * 3.28084).toFixed(1), r.outdoor ? 'yes' : '']);
  rows.push([], ['Openings'], ['Kind', 'Width (in)', 'Height (in)', 'Sill (in)', 'Wall']); for (const o of P.openings) rows.push([o.kind, (o.width / 0.0254).toFixed(1), (o.height / 0.0254).toFixed(1), (o.sill / 0.0254).toFixed(1), 'Wall ' + (P.walls.findIndex(w => w.id === o.wallId) + 1)]);
  rows.push([], ['Walls & finishes'], ['Wall', 'Length (ft)', 'Height (ft)', 'Inside finish', 'Outside finish']); P.walls.forEach((w, i) => rows.push(['Wall ' + (i + 1), (wallLen(w) * 3.28084).toFixed(2), (w.height * 3.28084).toFixed(2), PATTERNS[w.insideFinish || '']?.label || 'Paint ' + w.color, PATTERNS[w.outsideFinish || '']?.label || 'Paint ' + w.color]));
  rows.push([], ['Takeoff'], ['Item', 'Qty', 'Unit', 'Unit price', 'Total']); for (const l of lines) rows.push([l.label, l.qty, l.unit, l.price ? l.price.toFixed(2) : '', l.total ? l.total.toFixed(2) : '']);
  return '\uFEFF' + rows.map(r => r.map(q).join(',')).join('\r\n');
}
export async function export3D(v: View3D, kind: 'glb' | 'obj'): Promise<Blob> {
  v.build(); const root = v.model.clone(true); const drop: THREE.Object3D[] = []; root.traverse((o: any) => { if (o.isCSS2DObject || o.userData?.contact || o.isSprite) drop.push(o); }); for (const o of drop) o.removeFromParent();
  if (kind === 'obj') { const { OBJExporter } = await import('three/examples/jsm/exporters/OBJExporter.js'); return new Blob([new OBJExporter().parse(root)], { type: 'text/plain' }); }
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js'); const buf = await new GLTFExporter().parseAsync(root, { binary: true, onlyVisible: true }) as ArrayBuffer; return new Blob([buf], { type: 'model/gltf-binary' });
}

// ---------- PDF pages: finish schedule + elevations, and the dimensioned sketch sheet ----------
export function addFinishAndElevations(doc: any, P: Project, maxElev = 4) {
  const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight(); doc.addPage(); doc.setTextColor(0); doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text('Finish schedule', 36, 40);
  doc.setFontSize(10); let y = 66; doc.text('Room', 36, y); doc.text('Floor', 220, y); doc.text('Area', 420, y); doc.setFont('helvetica', 'normal');
  for (const r of P.rooms) { y += 15; if (y > PH - 50) { doc.addPage(); y = 40; } doc.text(r.name, 36, y); doc.text(PATTERNS[r.floor]?.label || FLOORS[r.floor]?.label || r.floor, 220, y); doc.text(fmtArea(polyArea(roomOutline(r))), 420, y); }
  y += 26; doc.setFont('helvetica', 'bold'); doc.text('Wall', 36, y); doc.text('Inside face', 160, y); doc.text('Outside face', 360, y); doc.text('Length', 560, y); doc.setFont('helvetica', 'normal');
  P.walls.forEach((w, i) => { y += 14; if (y > PH - 50) { doc.addPage(); y = 40; } doc.text('Wall ' + (i + 1), 36, y); doc.text(PATTERNS[w.insideFinish || '']?.label || `Paint ${w.color || ''}`, 160, y); doc.text(PATTERNS[w.outsideFinish || '']?.label || `Paint ${w.color || ''}`, 360, y); doc.text(fmtLen(wallLen(w), { short: true }), 560, y); });
  for (const { w, s } of elevWalls(P).slice(0, maxElev)) { doc.addPage(); const cv = document.createElement('canvas'); cv.width = 2200; cv.height = 1400; const c = cv.getContext('2d')!; c.scale(2, 2); drawElevation(c, elevData(P, w, s), 1100, 700, 0, 0, 'Elevation — ' + wallName(P, P.walls.indexOf(w))); const k = Math.min((PW - 72) / 1100, (PH - 72) / 700); doc.addImage(cv.toDataURL('image/jpeg', 0.9), 'JPEG', 36, 36, 1100 * k, 700 * k); }
}
export async function sketchSheetPDF(render: (W: number, H: number) => HTMLCanvasElement) {
  const { jsPDF } = await import('jspdf'); const P = store.p; const doc = new jsPDF({ orientation: 'landscape', unit: 'pt', format: 'letter' }); const PW = doc.internal.pageSize.getWidth(), PH = doc.internal.pageSize.getHeight();
  doc.setDrawColor(40); doc.setLineWidth(1.2); doc.rect(18, 18, PW - 36, PH - 36); doc.rect(PW - 218, PH - 78, 200, 60);
  doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text(P.name || 'Sketch', PW - 210, PH - 60); doc.setFont('helvetica', 'normal'); doc.setFontSize(8); doc.text([P.address || '', `Dimensioned sketch · ${new Date().toLocaleDateString()}`, 'Verify all dimensions on site.'].filter(Boolean), PW - 210, PH - 48);
  const cv = render(3000, 2000); const w = PW - 60, hh = Math.min(PH - 110, w * 2 / 3); doc.addImage(cv.toDataURL('image/jpeg', 0.92), 'JPEG', 30, 28, hh * 1.5, hh); return doc.output('blob');
}
