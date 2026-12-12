// 2D wall elevations: the selected wall face drawn flat, with doors / windows, wall-mounted items and dimension lines.
import { Project, Wall, wallLen, wallDir, wallOpenings, roomOutline, pointInPoly } from './model';
import { CAT_BY_KEY } from './catalog';
import { fmtLen } from './units';
import { patternTex, PATTERNS } from './patterns';

export interface ElevItem { name: string; x0: number; x1: number; y0: number; y1: number; color: string; kind: string }
export interface ElevData { L: number; H: number; ops: { kind: string; x0: number; x1: number; y0: number; y1: number }[]; items: ElevItem[]; finish?: string; color: string; side: 1 | -1; inside: boolean }
/** Which side of a wall faces a room (1 = left of a→b). */
export function insideSide(P: Project, w: Wall): 1 | -1 { const d = wallDir(w), n = { x: -d.y, y: d.x }, m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }; const off = w.thickness / 2 + 0.25;
  const inner = P.rooms.filter(r => !r.outdoor && r.pts.length >= 3).map(r => roomOutline(r)); return inner.some(pl => pointInPoly({ x: m.x + n.x * off, y: m.y + n.y * off }, pl)) || !inner.some(pl => pointInPoly({ x: m.x - n.x * off, y: m.y - n.y * off }, pl)) ? 1 : -1; }
export function elevData(P: Project, w: Wall, side: 1 | -1): ElevData {
  const L = wallLen(w), d = wallDir(w), n = { x: -d.y, y: d.x }, ang = Math.atan2(d.y, d.x); const flip = side === -1; const X = (t: number) => flip ? L - t : t;
  const ops = wallOpenings(P, w).map(o => { const a = X(o.t - o.width / 2), b = X(o.t + o.width / 2); return { kind: o.kind, x0: Math.min(a, b), x1: Math.max(a, b), y0: o.sill, y1: Math.min(w.height, o.sill + o.height) }; });
  const items: ElevItem[] = []; for (const o of P.objects) { if (o.hidden) continue; const it = CAT_BY_KEY[o.kind]; const rx = o.x - w.a.x, ry = o.y - w.a.y; const t = rx * d.x + ry * d.y, s = rx * n.x + ry * n.y; if (t < -0.1 || t > L + 0.1 || Math.sign(s) !== side) continue;
    const ca = Math.abs(Math.cos(o.rot - ang)), sa = Math.abs(Math.sin(o.rot - ang)); const along = ca * o.w + sa * o.d, depth = sa * o.w + ca * o.d; if (Math.abs(s) - w.thickness / 2 > depth / 2 + 0.2) continue; if (it?.ceiling) continue;
    const a = X(t - along / 2), b = X(t + along / 2); items.push({ name: o.name, x0: Math.max(0, Math.min(a, b)), x1: Math.min(L, Math.max(a, b)), y0: o.elev, y1: Math.min(w.height + 0.3, o.elev + o.h), color: o.color || '#ccc', kind: o.kind }); }
  const ins = side === insideSide(P, w); return { L, H: w.height, ops, items, finish: ins ? w.insideFinish : w.outsideFinish, color: (ins ? w.insideColor : w.outsideColor) || w.color || '#f4f1ea', side, inside: ins };
}
/** Draw an elevation into a canvas box (x, y, W, H in canvas px). */
export function drawElevation(c: CanvasRenderingContext2D, E: ElevData, W: number, H: number, ox = 0, oy = 0, title = '') {
  const m = Math.max(56, Math.min(W, H) * 0.1); const k = Math.min((W - 2 * m) / E.L, (H - 2 * m - 10) / Math.max(E.H, 0.5)); const x0 = ox + (W - E.L * k) / 2, yb = oy + Math.min(H - m, (H + E.H * k) / 2 + (title ? 18 : 0)); const X = (x: number) => x0 + x * k, Y = (y: number) => yb - y * k;
  c.save(); c.fillStyle = '#ffffff'; c.fillRect(ox, oy, W, H);
  // wall face
  c.fillStyle = E.color; c.fillRect(X(0), Y(E.H), E.L * k, E.H * k); const pt = E.finish && PATTERNS[E.finish] ? (() => { try { const p = c.createPattern(patternTex(E.finish!)!.image as HTMLCanvasElement, 'repeat'); const s = PATTERNS[E.finish!].tile * k / 512; p?.setTransform(new DOMMatrix([s, 0, 0, s, X(0), Y(0)])); return p; } catch { return null; } })() : null;
  if (pt) { c.fillStyle = pt; c.fillRect(X(0), Y(E.H), E.L * k, E.H * k); }
  c.strokeStyle = '#212529'; c.lineWidth = 2; c.strokeRect(X(0), Y(E.H), E.L * k, E.H * k); c.beginPath(); c.moveTo(X(-0.4), Y(0)); c.lineTo(X(E.L + 0.4), Y(0)); c.lineWidth = 3; c.stroke();
  // openings
  for (const o of E.ops) { c.fillStyle = o.kind === 'door' || o.kind === 'opening' ? '#ffffff' : '#d7ecf7'; c.fillRect(X(o.x0), Y(o.y1), (o.x1 - o.x0) * k, (o.y1 - o.y0) * k); c.strokeStyle = '#343a40'; c.lineWidth = 1.5; c.strokeRect(X(o.x0), Y(o.y1), (o.x1 - o.x0) * k, (o.y1 - o.y0) * k);
    c.beginPath(); if (o.kind === 'window' || o.kind === 'slider') { c.moveTo((X(o.x0) + X(o.x1)) / 2, Y(o.y1)); c.lineTo((X(o.x0) + X(o.x1)) / 2, Y(o.y0)); if (o.kind === 'window') { c.moveTo(X(o.x0), (Y(o.y0) + Y(o.y1)) / 2); c.lineTo(X(o.x1), (Y(o.y0) + Y(o.y1)) / 2); } } else if (o.kind === 'door') { c.setLineDash([5, 4]); c.moveTo(X(o.x0), Y(o.y0)); c.lineTo(X(o.x1), Y(o.y1) + (o.y1 - o.y0) * k / 2); c.lineTo(X(o.x0), Y(o.y1)); } c.stroke(); c.setLineDash([]); }
  // wall-mounted / against-the-wall items
  c.font = `600 ${Math.max(10, Math.min(13, k * 0.12))}px system-ui`; c.textAlign = 'center';
  for (const it of E.items) { const w = (it.x1 - it.x0) * k, h = (it.y1 - it.y0) * k; c.globalAlpha = 0.85; c.fillStyle = it.color; c.fillRect(X(it.x0), Y(it.y1), w, h); c.globalAlpha = 1; c.fillStyle = 'rgba(33,37,41,0.07)'; c.fillRect(X(it.x0), Y(it.y1), w, h); c.strokeStyle = '#212529'; c.lineWidth = 1.6; c.strokeRect(X(it.x0), Y(it.y1), w, h); if (w > 40) { c.fillStyle = 'rgba(255,255,255,0.85)'; const t = it.name.length > 22 ? it.name.slice(0, 21) + '…' : it.name; const tw = c.measureText(t).width + 6; if (tw < w + 30) { c.fillRect(X(it.x0) + w / 2 - tw / 2, Y(it.y1) + h / 2 - 8, tw, 15); c.fillStyle = '#212529'; c.fillText(t, X(it.x0) + w / 2, Y(it.y1) + h / 2 + 4); } } }
  // dimensions
  const dimH = (a: number, b: number, y: number, t = fmtLen(b - a, { short: true })) => { if ((b - a) * k < 18) return; c.strokeStyle = '#495057'; c.lineWidth = 1; c.beginPath(); c.moveTo(X(a), y); c.lineTo(X(b), y); for (const q of [a, b]) { c.moveTo(X(q), y - 6); c.lineTo(X(q), y + 6); c.moveTo(X(q) - 4, y + 4); c.lineTo(X(q) + 4, y - 4); } c.stroke(); tag(c, (X(a) + X(b)) / 2, y, t); };
  const dimV = (a: number, b: number, x: number, t = fmtLen(b - a, { short: true })) => { if ((b - a) * k < 16) return; c.strokeStyle = '#495057'; c.lineWidth = 1; c.beginPath(); c.moveTo(x, Y(a)); c.lineTo(x, Y(b)); for (const q of [a, b]) { c.moveTo(x - 6, Y(q)); c.lineTo(x + 6, Y(q)); c.moveTo(x - 4, Y(q) + 4); c.lineTo(x + 4, Y(q) - 4); } c.stroke(); c.save(); c.translate(x, (Y(a) + Y(b)) / 2); c.rotate(-Math.PI / 2); tag(c, 0, 0, t); c.restore(); };
  dimH(0, E.L, yb + 34); const st = [0, ...E.ops.flatMap(o => [o.x0, o.x1]), E.L].sort((a, b) => a - b); if (E.ops.length) for (let i = 1; i < st.length; i++) dimH(st[i - 1], st[i], yb + 16);
  dimV(0, E.H, X(0) - 30); const used: number[] = []; const slot = (x: number, dir: number) => { let g = 0; while (used.some(u => Math.abs(u - x) < 19) && g++ < 6) x += 19 * dir; used.push(x); return x; };
  // labels sit on the dimension lines: sill on the left jamb, head on the right jamb, item heights left of the item — slotted so no two tags collide
  for (const o of E.ops) { if (o.y0 > 0.05) dimV(0, o.y0, slot(X(o.x0) - 14, -1), 'sill ' + fmtLen(o.y0, { short: true })); dimV(0, o.y1, slot(X(o.x1) + 14, 1), 'head ' + fmtLen(o.y1, { short: true })); }
  for (const it of E.items) if (it.y0 > 0.1) dimV(0, it.y0, slot(X(it.x0) - 12, -1), fmtLen(it.y0, { short: true }));
  if (title) { c.fillStyle = '#212529'; c.font = '700 15px system-ui'; c.textAlign = 'left'; c.fillText(title, ox + 16, oy + 24); c.font = '12px system-ui'; c.fillStyle = '#868e96'; c.fillText(`${E.inside ? 'Inside' : 'Outside'} face · ${fmtLen(E.L, { short: true })} × ${fmtLen(E.H, { short: true })}${E.finish && PATTERNS[E.finish] ? ' · ' + PATTERNS[E.finish].label : ''}`, ox + 16, oy + 42); }
  c.restore(); return { top: (Y(E.H) - oy) / H, bottom: (yb - oy) / H };
}
function tag(c: CanvasRenderingContext2D, x: number, y: number, t: string) { c.font = '600 11px system-ui'; c.textAlign = 'center'; const w = c.measureText(t).width + 6; c.fillStyle = 'rgba(255,255,255,0.92)'; c.fillRect(x - w / 2, y - 8, w, 15); c.fillStyle = '#212529'; c.fillText(t, x, y + 4); }
/** Walls worth an elevation sheet (openings or items on them), most interesting first. */
export function elevWalls(P: Project) { return P.walls.filter(w => !w.hidden && !w.curve).map(w => { const s = insideSide(P, w); const E = elevData(P, w, s); return { w, s, n: E.ops.length + E.items.length * 2 }; }).filter(x => x.n > 0).sort((a, b) => b.n - a.n); }
