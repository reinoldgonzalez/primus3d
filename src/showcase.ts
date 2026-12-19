/** Presentation extras, grouped so one tap does the job: light moods, styles, blueprint dollhouse + reveal clip, snapshot,
 *  saved views, the paint-roller swatch picker, and the walk-mode minimap / room chips / interior tour. */
import { wallPatterns, patternTex, PATTERNS } from './patterns';
import * as THREE from 'three';
import { store, roomOutline, polyCentroid, pointInPoly, polyArea, wallDir, wallOpenings, Project, FLOORS } from './model';
import { h, toast, modal } from './ui';
import { STYLES, applyStyle } from './styles';
import { revealPose, clipPose, resetReveal } from './dollhouse';
import { PAINTS } from './catalog';
import type { View3D } from './view3d';
import type { Presenter, Mood } from './present';
import { shareOrDownload } from './export';

export interface Ctx { v3: View3D; presenter: () => Presenter | null; ensurePresent: () => Promise<Presenter>; base: () => string; redraw: () => void }
const chip = (label: string, on: boolean, fn: () => void, title = '') => h('button', { class: 'chip' + (on ? ' on' : ''), title: title || label, 'aria-label': title || label, onclick: fn }, label);

export function moodChips(ctx: Ctx, cur: Mood, onPick: (m: Mood) => void) {
  const wrap = h('div', { class: 'pchips', id: 'moods' }); const draw = (m: Mood) => { wrap.innerHTML = ''; for (const [k, l] of [['day', '☀️ Day'], ['golden', '🌅 Golden'], ['evening', '🌆 Evening'], ['night', '🌙 Night']] as [Mood, string][]) wrap.append(chip(l, k === m, () => { ctx.presenter()?.setMood(k); onPick(k); draw(k); })); };
  draw(cur); return wrap;
}
// ---------- dollhouse ----------
let anim = 0, animRes: (() => void) | null = null;
/** Stop a running walls-rise reveal and put every wall / item back to full height. */
export function stopReveal(v: View3D) { cancelAnimationFrame(anim); anim = 0; resetReveal(v); const r = animRes; animRes = null; r?.(); }
export async function dollhouse(ctx: Ctx, on = true, animate = true) {
  const v = ctx.v3; stopReveal(v);
  const pr = await ctx.ensurePresent(); pr.setDollhouse(on); if (!on) { v.build(); fitDollhouse(v, false); return; }
  v.build(); if (!animate) { revealPose(v, 1); fitDollhouse(v, true); return; }
  revealPose(v, 0); // no 1-frame flash of the finished walls
  return new Promise<void>(res => { animRes = res; let last = performance.now(), el = 0; const step = () => { if (!v.dollhouse || v.mode === 'walk') { stopReveal(v); return; } const now = performance.now(); el += Math.min(now - last, 110); last = now; const t = Math.min(1, el / 2600); /* capped step: slow devices still see the walls rise */ revealPose(v, t); if (t < 1) anim = requestAnimationFrame(step); else { anim = 0; resetReveal(v); animRes = null; res(); } }; anim = requestAnimationFrame(step); });
}
function fitDollhouse(v: View3D, on: boolean) { if (!on) { v.fitView(); return; } revealPose(v, 1); }
export async function revealClip(ctx: Ctx, seconds = 6) {
  const pr = await ctx.ensurePresent(); if (!ctx.v3.dollhouse) pr.setDollhouse(true); ctx.v3.build(); const V = await import('./video');
  toast('Making the reveal clip… keep this screen open', 60000);
  try { const out = await V.recordFlythrough(ctx.v3, { seconds, fps: 30, w: 1280, h: 720, onProgress: f => toast(`Making the reveal clip… ${Math.round(f * 100)}%`, 60000) }, undefined, t => clipPose(ctx.v3, t)); resetReveal(ctx.v3); toast('Clip ready'); await shareOrDownload(out.blob, ctx.base() + '-reveal.' + out.ext); return out; }
  catch (e: any) { resetReveal(ctx.v3); toast('Could not make the clip: ' + (e?.message || e)); return null; }
}
// ---------- snapshot ----------
export async function snapshot(ctx: Ctx, save = true) { const b = await ctx.v3.snapshot(2); if (save) await shareOrDownload(b, ctx.base() + '-snapshot.png'); return b; }
// ---------- styles ----------
export async function stylePicker(ctx: Ctx) {
  const cur = (store.p as any).style?.key; const body = h('div', { class: 'stylegrid' });
  for (const S of STYLES) body.append(h('button', { class: 'stylecard' + (S.key === cur ? ' on' : ''), onclick: () => { pickStyle(ctx, S.key); (document.querySelector('#modal') as any)?._close?.(null); } },
    h('div', { class: 'sw' }, ...S.swatch.map(c => h('i', { style: `background:${c}` }))), h('b', {}, S.name)));
  await modal('🎨 Style', h('div', {}, h('p', { class: 'muted' }, 'One tap restyles walls, floors, cabinets, furniture accents, roof and light. Undo works, and you can still change any single finish after.'), body), [{ label: 'Close', value: null }]);
}
export function pickStyle(ctx: Ctx, key: string) { store.mutate(p => applyStyle(p, key)); const pr = ctx.presenter(); const m = (store.p as any).style?.mood; if (pr?.on && m) pr.setMood(m); const S = STYLES.find(s => s.key === key); toast(`${S?.name} style applied · floors & bid updated · Undo to go back`, 3500); }
// ---------- saved views ----------
type SavedView = { name: string; p: number[]; t: number[]; dh?: boolean; mood?: Mood; fov?: number; real?: boolean; mode?: 'walk' | 'orbit'; yaw?: number };
const closeModal = () => (document.querySelector('#modal') as any)?._close?.(null);
/** Jump to a saved view: Realistic + mood + dollhouse first, then the camera (in Walk the walk camera is set directly so the walk loop doesn't undo it). */
export async function goView(ctx: Ctx, sv: SavedView) {
  const v = ctx.v3; if (sv.real && !ctx.presenter()?.on) await ctx.ensurePresent(); const pr = ctx.presenter();
  if (pr?.on && sv.mood && pr.mood !== sv.mood) { pr.setMood(sv.mood); const m = document.getElementById('moods'); if (m) m.replaceWith(moodChips(ctx, sv.mood, () => {})); }
  if (v.mode === 'walk') { v.tour = null; v.glide = null; v.walkTarget = null; v.camera.position.set(sv.p[0], v.eyeH, sv.p[2]); v.setYaw(sv.yaw ?? Math.atan2(-(sv.t[0] - sv.p[0]), -(sv.t[2] - sv.p[2]))); v.moveWalk(0, 0); return; }
  if (!!sv.dh !== v.dollhouse && pr) await dollhouse(ctx, !!sv.dh, false);
  if (sv.fov) { v.camera.fov = sv.fov; v.camera.updateProjectionMatrix(); } v.camera.position.fromArray(sv.p); v.controls.target.fromArray(sv.t); v.controls.update();
}
export function saveView(ctx: Ctx) {
  const v = ctx.v3; const list: SavedView[] = (store.p as any).views || []; const used = new Set(list.map(x => x.name)); let n = list.reduce((m, x) => Math.max(m, +(/^View (\d+)$/.exec(x.name)?.[1] || 0)), 0) + 1; while (used.has(`View ${n}`)) n++; const name = `View ${n}`;
  const walk = v.mode === 'walk'; const t = walk ? v.camera.getWorldDirection(new THREE.Vector3()).add(v.camera.position) : v.controls.target; const pr = ctx.presenter();
  const sv: SavedView = { name, p: v.camera.position.toArray().map(n => +n.toFixed(3)), t: t.toArray().map(n => +n.toFixed(3)), dh: v.dollhouse, fov: +v.camera.fov.toFixed(1), real: !!pr?.on, mood: pr?.on ? pr.mood : undefined, mode: walk ? 'walk' : 'orbit', ...(walk ? { yaw: +v.getYaw().toFixed(4) } : {}) };
  store.mutate(p => { const q: any = p; q.views = [...(q.views || []), sv].slice(-8); }); toast(`Saved “${name}”`); return name;
}
export async function viewsMenu(ctx: Ctx) {
  const v = ctx.v3; const P: any = store.p; const list: SavedView[] = P.views || [];
  const rooms = P.rooms.filter((r: any) => !r.outdoor && r.pts.length >= 3).sort((a: any, b: any) => polyArea(roomOutline(b)) - polyArea(roomOutline(a)));
  const quick: [string, () => void][] = [['🏡 Dollhouse', () => { void dollhouse(ctx, true, true); closeModal(); }]];
  for (const want of [/living|family|great/i, /kitchen/i, /master|primary|bed/i]) { const r = rooms.find((r: any) => want.test(r.name)); if (r) quick.push([r.name, () => { const c = polyCentroid(roomOutline(r)); if (v.mode === 'walk') v.glideTo(c.x, c.y, 0.9); else { const a = new THREE.Vector3(c.x, 1.1, c.y); v.controls.target.copy(a); v.camera.position.set(c.x + 2.2, 2.6, c.y + 3.2); v.controls.update(); } closeModal(); }]); }
  const saved = h('div', { class: 'col', style: 'margin-top:10px;gap:6px' });
  const draw = () => { saved.innerHTML = ''; const L: SavedView[] = (store.p as any).views || []; if (!L.length) { saved.append(h('p', { class: 'muted' }, 'Save the camera angles you like and jump back to them for snapshots.')); return; }
    for (const sv of L) saved.append(h('div', { class: 'row viewrow' }, chip('🔖 ' + sv.name + (sv.mode === 'walk' ? ' · walk' : sv.dh ? ' · dollhouse' : ''), false, () => { closeModal(); void goView(ctx, sv); }), h('button', { class: 'btn small', 'aria-label': 'Delete ' + sv.name, title: 'Delete', onclick: () => { store.mutate(p => { (p as any).views = ((p as any).views || []).filter((x: SavedView) => x.name !== sv.name); }); draw(); } }, '🗑️'))); };
  draw();
  const body = h('div', {}, h('div', { class: 'row wrap' }, ...quick.map(([l, f]) => chip(l, false, f))), saved);
  const r = await modal('🔖 Views', body, [{ label: 'Close', value: null }, { label: '＋ Save this view', primary: true, value: 'save' }]);
  if (r === 'save') saveView(ctx);
}
// ---------- paint roller ----------
const WALL_SW = ['#fbfaf7', '#f6f2ea', '#ece6dc', '#e3dcd2', '#d9d4c7', '#cfe3dc', '#c9d6e3', '#b9c4b0', '#8a8f94', '#3a3a3c'];
let matchMode: 'off' | 'pick' | 'apply' = 'off';
let matchedWall: { color?: string; insideColor?: string; outsideColor?: string; insideFinish?: string; outsideFinish?: string } | null = null;
let matchedFloor: string | null = null;
export function resetPaintMatch() { matchMode = 'off'; matchedWall = null; matchedFloor = null; }
export function handlePaintTap(ctx: Ctx, kind: string, id: string) {
  if (store.readOnly) return;
  const P = store.p;
  if (matchMode === 'pick') {
    if (kind === 'wall') {
      const w = P.walls.find(x => x.id === id); if (!w) return;
      matchedWall = { color: w.color, insideColor: w.insideColor, outsideColor: w.outsideColor, insideFinish: w.insideFinish, outsideFinish: w.outsideFinish };
      matchedFloor = null; matchMode = 'apply'; toast('💧 Wall finish copied — tap any wall to apply', 3000);
    } else {
      const r = P.rooms.find(x => x.id === id); if (!r) return;
      matchedFloor = r.floor; matchedWall = null; matchMode = 'apply'; toast(`💧 ${FLOORS[r.floor]?.label || r.floor} copied — tap any floor to apply`, 3000);
    }
    paintBar(ctx, kind, id); return;
  }
  if (matchMode === 'apply') {
    if (kind === 'wall' && matchedWall) {
      store.mutate(p => { const w = p.walls.find(x => x.id === id); if (!w) return; w.color = matchedWall!.color || w.color; if (matchedWall!.insideColor) w.insideColor = matchedWall!.insideColor; else delete w.insideColor; if (matchedWall!.outsideColor) w.outsideColor = matchedWall!.outsideColor; else delete w.outsideColor; if (matchedWall!.insideFinish) w.insideFinish = matchedWall!.insideFinish; else delete w.insideFinish; if (matchedWall!.outsideFinish) w.outsideFinish = matchedWall!.outsideFinish; else delete w.outsideFinish; });
      toast('💧 Applied wall finish', 2000); return;
    }
    if (kind !== 'wall' && matchedFloor) {
      store.mutate(p => { const r = p.rooms.find(x => x.id === id); if (r) r.floor = matchedFloor!; });
      toast(`💧 Applied ${FLOORS[matchedFloor]?.label || matchedFloor}`, 2000); return;
    }
  }
  paintBar(ctx, kind, id);
}
export function paintBar(ctx: Ctx, kind: string, id: string) {
  document.getElementById('paintbar')?.remove(); if (store.readOnly) return; const P = store.p;
  const bar = h('div', { id: 'paintbar' });
  const close = h('button', { class: 'btn pclose', 'aria-label': 'Close', onclick: () => { resetPaintMatch(); bar.remove(); } }, '✕');
  const matchBtn = h('button', { class: 'chip pmatch' + (matchMode !== 'off' ? ' on' : ''), 'aria-label': 'Match finish eyedropper', title: 'Copy finish from one surface to another', onclick: () => { if (matchMode !== 'off') { resetPaintMatch(); matchBtn.classList.remove('on'); toast('Match off', 1500); } else { matchMode = 'pick'; matchBtn.classList.add('on'); toast('💧 Tap any wall or floor to copy its finish', 3000); } } }, matchMode === 'apply' ? '💧 Apply' : '💧 Match');
  if (kind === 'wall') { let all = false; const sc = h('div', { class: 'pchips' }, chip('This wall', true, () => { all = false; sc.querySelectorAll('.chip').forEach((c, i) => c.classList.toggle('on', i === 0)); }), chip('All walls', false, () => { all = true; sc.querySelectorAll('.chip').forEach((c, i) => c.classList.toggle('on', i === 1)); }));
    let side: 'both' | 'in' | 'out' = 'both'; const sd = h('div', { class: 'pchips', 'aria-label': 'Wall side' }, ...([['both', 'Both'], ['in', 'Inside'], ['out', 'Outside']] as const).map(([k, l], i) => chip(l, i === 0, () => { side = k; sd.querySelectorAll('.chip').forEach((c, j) => c.classList.toggle('on', j === i)); })));
    const fin = (w: any, key: string | undefined) => { if (side !== 'out') w.insideFinish = key; if (side !== 'in') w.outsideFinish = key; if (!w.insideFinish) delete w.insideFinish; if (!w.outsideFinish) delete w.outsideFinish; };
    const set = (col: string) => store.mutate(p => { for (const w of p.walls) if (all || w.id === id) { if (side === 'both') { w.color = col; delete w.insideColor; delete w.outsideColor; fin(w, undefined); } else if (side === 'in') { w.insideColor = col; delete w.insideFinish; } else { w.outsideColor = col; delete w.outsideFinish; } } });
    const setPat = (key: string) => store.mutate(p => { for (const w of p.walls) if (all || w.id === id) fin(w, key); });
    const pats = h('div', { class: 'sws pats' }, ...wallPatterns().map(([k, pt]) => h('button', { class: 'swb pat', style: `background:${pt.color};background-image:url(${patternThumb(k)});background-size:cover`, title: pt.label, 'aria-label': 'Finish ' + pt.label, onclick: () => setPat(k) })));
    const cols = [...WALL_SW, ...(PAINTS || []).slice(0, 0).map((p: any) => p.color)]; const custom = h('input', { type: 'color', 'aria-label': 'Custom color', value: P.walls.find(w => w.id === id)?.color || '#f4f1ea' }) as HTMLInputElement; custom.addEventListener('change', () => set(custom.value));
    bar.append(h('div', { class: 'phead' }, h('span', { class: 'pt' }, '🖌️ Wall'), sc, sd, matchBtn, close), h('div', { class: 'prail' }, h('div', { class: 'sws' }, ...cols.map(c => h('button', { class: 'swb', style: `background:${c}`, 'aria-label': 'Paint ' + c, onclick: () => set(c) })), custom), pats));
  } else { const r = P.rooms.find(q => q.id === id); if (!r) return; const keys = Object.keys(FLOORS).filter(k => r.outdoor ? !['carpet', 'lvp', 'wood', 'darkwood', 'marble', 'graytile', 'herringbone', 'plankoak'].includes(k) : ['tile', 'wood', 'lvp', 'darkwood', 'marble', 'graytile', 'carpet', 'concrete', 'herringbone', 'plankoak', 'tilestraight', 'tileoffset', 'diagonal', 'travpav'].includes(k));
    bar.append(h('div', { class: 'phead' }, h('span', { class: 'pt' }, '🧱 ' + r.name), matchBtn, close), h('div', { class: 'prail' }, h('div', { class: 'sws' }, ...keys.map(k => h('button', { class: 'swb' + (r.floor === k ? ' on' : '') + (PATTERNS[k] ? ' pat' : ''), style: `background:${FLOORS[k].color}` + (PATTERNS[k] ? `;background-image:url(${patternThumb(k)});background-size:cover` : ''), title: FLOORS[k].label, 'aria-label': 'Floor ' + FLOORS[k].label, onclick: () => { store.mutate(p => { const x = p.rooms.find(q => q.id === id); if (x) x.floor = k; }); toast(FLOORS[k].label + ' · takeoff updated'); } }))))); }
  document.querySelector('#stage')!.append(bar);
}
// ---------- walk: minimap, room chips, interior tour ----------
export function indoorRooms(P: Project) { return P.rooms.filter(r => !r.outdoor && !r.hidden && r.pts.length >= 3).map(r => { const ol = roomOutline(r); let c = polyCentroid(ol); if (!pointInPoly(c, ol)) { let best = ol[0], bd = -1; for (let i = 0; i < ol.length; i++) { const q = { x: (ol[i].x + ol[(i + 2) % ol.length].x) / 2, y: (ol[i].y + ol[(i + 2) % ol.length].y) / 2 }; if (pointInPoly(q, ol)) { best = q; bd = 1; break; } } if (bd > 0) c = best; } return { r, ol, c }; }); }
/** Room-to-room route through the doors (depth-first), as plan points. */
export function tourPoints(P: Project) {
  const R = indoorRooms(P); if (!R.length) return []; const at = (q: { x: number; y: number }) => R.findIndex(x => pointInPoly(q, x.ol));
  const edges: { a: number; b: number; pa: any; pb: any; c: any }[] = []; let entry: any = null;
  for (const w of P.walls) { const d = wallDir(w); const n = { x: -d.y, y: d.x }; for (const o of wallOpenings(P, w)) { if (o.kind === 'window' || o.sill > 0.3) continue; const c = { x: w.a.x + d.x * o.t, y: w.a.y + d.y * o.t }; const pa = { x: c.x + n.x * 0.7, y: c.y + n.y * 0.7 }, pb = { x: c.x - n.x * 0.7, y: c.y - n.y * 0.7 }; const a = at(pa), b = at(pb);
    if (a >= 0 && b >= 0 && a !== b) edges.push({ a, b, pa, pb, c }); else if ((a >= 0) !== (b >= 0) && !entry) entry = a >= 0 ? { room: a, out: pb, c, inn: pa } : { room: b, out: pa, c, inn: pb }; } }
  const start = entry ? entry.room : R.reduce((bi, x, i) => polyArea(x.ol) > polyArea(R[bi].ol) ? i : bi, 0);
  const pts: { x: number; y: number }[] = entry ? [entry.out, entry.c, entry.inn, R[start].c] : [R[start].c]; const seen = new Set([start]);
  const dfs = (i: number) => { for (const e of edges) { const j = e.a === i ? e.b : e.b === i ? e.a : -1; if (j < 0 || seen.has(j)) continue; seen.add(j); const [p1, p2] = e.a === i ? [e.pa, e.pb] : [e.pb, e.pa]; pts.push(p1, e.c, p2, R[j].c); dfs(j); if (pts.length < 60) pts.push(p2, e.c, p1, R[i].c); } };
  dfs(start); while (pts.length > 2 && seen.size > 1 && Math.hypot(pts[pts.length - 1].x - R[start].c.x, pts[pts.length - 1].y - R[start].c.y) < 0.01) { // drop the final walk back to the start
    let k = pts.length - 1; while (k > 0 && !(pts[k].x === R[start].c.x && pts[k].y === R[start].c.y && k < pts.length - 1)) k--; break; }
  const out: { x: number; y: number }[] = []; for (const q of pts) if (!out.length || Math.hypot(q.x - out[out.length - 1].x, q.y - out[out.length - 1].y) > 0.3) out.push(q); return out;
}
export function walkUI(ctx: Ctx, on: boolean) {
  document.getElementById('minimap')?.remove(); document.getElementById('roomchips')?.remove(); ctx.v3.onWalkTick = null; if (!on) return;
  const v = ctx.v3; const P = store.p; const R = indoorRooms(P); const stage = document.querySelector('#stage')!;
  const cv = h('canvas', { id: 'minimap', width: '320', height: '320', 'aria-label': 'Mini map: tap to go there' }) as HTMLCanvasElement; stage.append(cv);
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const w of P.walls) for (const q of [w.a, w.b]) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); } if (x0 > x1) { x0 = y0 = -5; x1 = y1 = 5; }
  const pad = 1; const sc = 300 / Math.max(x1 - x0 + 2 * pad, y1 - y0 + 2 * pad); const ox = 160 - ((x0 + x1) / 2) * sc, oy = 160 - ((y0 + y1) / 2) * sc; const T = (x: number, y: number) => [ox + x * sc, oy + y * sc];
  const bg = document.createElement('canvas'); bg.width = bg.height = 320; const b = bg.getContext('2d')!; b.fillStyle = '#fbfaf6'; b.fillRect(0, 0, 320, 320);
  for (const x of R) { b.beginPath(); x.ol.forEach((q, i) => { const [X, Y] = T(q.x, q.y); i ? b.lineTo(X, Y) : b.moveTo(X, Y); }); b.closePath(); b.fillStyle = '#ece6da'; b.fill(); }
  b.strokeStyle = '#3d3a35'; b.lineCap = 'round'; for (const s of v.walkSegs) { b.lineWidth = Math.max(2, s.r * 2 * sc); b.beginPath(); const [ax, ay] = T(s.ax, s.ay), [bx, by] = T(s.bx, s.by); b.moveTo(ax, ay); b.lineTo(bx, by); b.stroke(); }
  const c = cv.getContext('2d')!; v.onWalkTick = () => { c.drawImage(bg, 0, 0); const p = v.camera.position; const [X, Y] = T(p.x, p.z); const yaw = v.getYaw(); const a = Math.atan2(-Math.cos(yaw), -Math.sin(yaw)); c.fillStyle = 'rgba(249,115,22,0.28)'; c.beginPath(); c.moveTo(X, Y); c.arc(X, Y, 46, a - 0.6, a + 0.6); c.closePath(); c.fill(); c.fillStyle = '#f97316'; c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.arc(X, Y, 8, 0, 7); c.fill(); c.stroke(); };
  cv.addEventListener('pointerup', e => { const r = cv.getBoundingClientRect(); const X = (e.clientX - r.left) / r.width * 320, Y = (e.clientY - r.top) / r.height * 320; v.glideTo((X - ox) / sc, (Y - oy) / sc, 0.8); });
  const chips = h('div', { id: 'roomchips' }); for (const x of R) chips.append(chip(x.r.name, false, () => { v.glideTo(x.c.x, x.c.y, 0.9); }, 'Go to ' + x.r.name));
  chips.append(h('button', { class: 'chip tourbtn', 'aria-label': 'Interior tour', onclick: () => { const pts = tourPoints(store.p); if (pts.length < 2) { toast('Add doors between rooms for a tour'); return; } v.startTour(pts); } }, '🎥 Tour'));
  stage.append(chips);
}
export async function tourClip(ctx: Ctx) {
  const v = ctx.v3; const pts = tourPoints(store.p); if (pts.length < 2) { toast('Add doors between rooms for a tour'); return null; } const dur = Math.min(40, v.startTour(pts)); v.tour = null; const V = await import('./video');
  const curve = new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(q.x, v.eyeH, q.y)), false, 'centripetal'); toast('Making the tour video…', 60000);
  try { const out = await V.recordFlythrough(v, { seconds: dur, fps: 30, w: 1280, h: 720, onProgress: f => toast(`Making the tour video… ${Math.round(f * 100)}%`, 60000) }, undefined, t => { v.tour = { curve, t, dur }; v.tourPose(t); }); v.tour = null; toast('Tour video ready'); await shareOrDownload(out.blob, ctx.base() + '-tour.' + out.ext); return out; }
  catch (e: any) { v.tour = null; toast('Could not make the tour: ' + (e?.message || e)); return null; }
}

const thumbs = new Map<string, string>();
/** Small swatch image of a pattern for the paint bar. */
function patternThumb(k: string) { if (thumbs.has(k)) return thumbs.get(k)!; const t = patternTex(k); let u = ''; try { const c = document.createElement('canvas'); c.width = c.height = 64; c.getContext('2d')!.drawImage(t!.image as HTMLCanvasElement, 0, 0, 256, 256, 0, 0, 64, 64); u = c.toDataURL(); } catch { /* */ } thumbs.set(k, u); return u; }
