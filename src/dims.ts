// Exterior chain dimensions: on each side of the building, a string of corner-to-corner segments + an overall dimension,
// drawn in screen space just outside the wall footprint (like an architect's plan).
import type { Project, Pt } from './model';
import { fmtLen, getUnits } from './units';

type Lab = (c: CanvasRenderingContext2D, x: number, y: number, t: string, col?: string, size?: number, rot?: number, bg?: string) => void;
const uniq = (a: number[], tol = 0.08) => { const s = [...a].sort((x, y) => x - y); const o: number[] = []; for (const v of s) if (!o.length || v - o[o.length - 1] > tol) o.push(v); return o; };
/** Corner stations for each side: N/S use x, E/W use y. Exported for tests. */
export function chainStations(P: Project) {
  const W = P.walls.filter(w => !w.hidden); if (W.length < 3) return null; const E: Pt[] = W.flatMap(w => [w.a, w.b]);
  const x0 = Math.min(...E.map(p => p.x)), x1 = Math.max(...E.map(p => p.x)), y0 = Math.min(...E.map(p => p.y)), y1 = Math.max(...E.map(p => p.y)); const bw = x1 - x0, bh = y1 - y0; if (bw < 1 || bh < 1) return null;
  // a corner gets a station on a side when nothing blocks the view from that side (so L / U shapes keep their notches; T-junctions of interior walls are skipped)
  const own = (p: Pt, w: typeof W[0]) => Math.hypot(p.x - w.a.x, p.y - w.a.y) < 0.05 || Math.hypot(p.x - w.b.x, p.y - w.b.y) < 0.05;
  const onMid = (p: Pt) => W.some(w => { if (own(p, w)) return false; const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, L2 = dx * dx + dy * dy || 1; const t = ((p.x - w.a.x) * dx + (p.y - w.a.y) * dy) / L2; if (t < 0.02 || t > 0.98) return false; return Math.hypot(w.a.x + dx * t - p.x, w.a.y + dy * t - p.y) < Math.max(0.05, w.thickness / 2 + 0.01); });
  const blocked = (p: Pt, ax: 'x' | 'y', dir: number) => { const o = ax === 'x' ? 'y' : 'x'; return W.some(w => { if (own(p, w)) return false; const lo = Math.min(w.a[ax], w.b[ax]), hi = Math.max(w.a[ax], w.b[ax]); if (!(lo < p[ax] - 0.03 && hi > p[ax] + 0.03)) return false; const t = (p[ax] - w.a[ax]) / (w.b[ax] - w.a[ax]); const v = w.a[o] + (w.b[o] - w.a[o]) * t; return dir < 0 ? v < p[o] - 0.05 : v > p[o] + 0.05; }); };
  const C = E.filter((p, i) => E.findIndex(q => Math.hypot(q.x - p.x, q.y - p.y) < 0.05) === i);
  return { x0, x1, y0, y1,
    top: uniq(C.filter(p => !blocked(p, 'x', -1)).map(p => p.x)), bottom: uniq(C.filter(p => !blocked(p, 'x', 1)).map(p => p.x)),
    left: uniq(C.filter(p => !blocked(p, 'y', -1)).map(p => p.y)), right: uniq(C.filter(p => !blocked(p, 'y', 1)).map(p => p.y)) };
}
export function drawChainDims(c: CanvasRenderingContext2D, P: Project, toS: (p: Pt) => Pt, scale: number, label: Lab, print = false) {
  const S = chainStations(P); if (!S) return; const g1 = (print ? 34 : 30), g2 = g1 + 22; const col = '#495057';
  const run = (pts: Pt[], horiz: boolean, out: number, small: boolean) => { if (pts.length < 2) return; c.save(); c.strokeStyle = col; c.lineWidth = 1; c.beginPath();
    const P2 = pts.map(toS).map(q => horiz ? { x: q.x, y: q.y + out } : { x: q.x + out, y: q.y }); c.moveTo(P2[0].x, P2[0].y); c.lineTo(P2[P2.length - 1].x, P2[P2.length - 1].y);
    for (const q of P2) { c.moveTo(q.x - 4, q.y + 4); c.lineTo(q.x + 4, q.y - 4); if (horiz) { c.moveTo(q.x, q.y - 6); c.lineTo(q.x, q.y + 6); } else { c.moveTo(q.x - 6, q.y); c.lineTo(q.x + 6, q.y); } } c.stroke(); c.restore();
    const RU = getUnits() === 'metric' ? 0.01 : 0.0254, rd = (v: number) => Math.round(v / RU) * RU; const base = horiz ? pts[0].x : pts[0].y;
    for (let k = 1; k < pts.length; k++) { const L = rd((horiz ? pts[k].x : pts[k].y) - base) - rd((horiz ? pts[k - 1].x : pts[k - 1].y) - base); if (L * scale < (small ? 34 : 20)) continue; const m = { x: (P2[k].x + P2[k - 1].x) / 2, y: (P2[k].y + P2[k - 1].y) / 2 }; label(c, m.x, m.y, fmtLen(L, { short: true }), small ? '#495057' : '#212529', small ? 10 : 11, horiz ? 0 : -Math.PI / 2, 'rgba(251,250,247,0.95)'); } };
  const sides: [number[], boolean, number, number][] = [[S.top, true, S.y0, -1], [S.bottom, true, S.y1, 1], [S.left, false, S.x0, -1], [S.right, false, S.x1, 1]];
  for (const [st, horiz, at, sg] of sides) { const pts = st.map(v => horiz ? { x: v, y: at } : { x: at, y: v }); if (st.length > 2) run(pts, horiz, sg * g1, true); run([pts[0], pts[pts.length - 1]], horiz, sg * (st.length > 2 ? g2 : g1), false); }
}
/** Small north arrow (screen space, top-right). */
export function drawNorth(c: CanvasRenderingContext2D, W: number, deg = 0, top = 54) { const x = W - 34, y = top; c.save(); c.translate(x, y); c.rotate(-deg * Math.PI / 180); c.fillStyle = 'rgba(255,255,255,0.9)'; c.beginPath(); c.arc(0, 0, 17, 0, 7); c.fill(); c.strokeStyle = '#adb5bd'; c.lineWidth = 1; c.stroke();
  c.fillStyle = '#212529'; c.beginPath(); c.moveTo(0, -13); c.lineTo(6, 7); c.lineTo(0, 3); c.closePath(); c.fill(); c.fillStyle = '#adb5bd'; c.beginPath(); c.moveTo(0, -13); c.lineTo(-6, 7); c.lineTo(0, 3); c.closePath(); c.fill(); c.rotate(deg * Math.PI / 180); c.fillStyle = '#212529'; c.font = 'bold 10px system-ui'; c.textAlign = 'center'; c.fillText('N', 0, -20 + 0); c.restore(); }
