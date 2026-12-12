// Exterior chain dimensions: on each side of the building, a string of corner-to-corner segments + an overall dimension,
// drawn in screen space just outside the wall footprint (like an architect's plan).
import type { Project, Pt } from './model';
import { fmtLen } from './units';

type Lab = (c: CanvasRenderingContext2D, x: number, y: number, t: string, col?: string, size?: number, rot?: number, bg?: string) => void;
const uniq = (a: number[], tol = 0.08) => { const s = [...a].sort((x, y) => x - y); const o: number[] = []; for (const v of s) if (!o.length || v - o[o.length - 1] > tol) o.push(v); return o; };
/** Corner stations for each side: N/S use x, E/W use y. Exported for tests. */
export function chainStations(P: Project) {
  const W = P.walls.filter(w => !w.hidden); if (W.length < 3) return null; const E: Pt[] = W.flatMap(w => [w.a, w.b]);
  const x0 = Math.min(...E.map(p => p.x)), x1 = Math.max(...E.map(p => p.x)), y0 = Math.min(...E.map(p => p.y)), y1 = Math.max(...E.map(p => p.y)); const bw = x1 - x0, bh = y1 - y0; if (bw < 1 || bh < 1) return null;
  const band = (k: number) => Math.max(0.6, k * 0.22);
  return { x0, x1, y0, y1,
    top: uniq(E.filter(p => p.y - y0 < band(bh)).map(p => p.x)), bottom: uniq(E.filter(p => y1 - p.y < band(bh)).map(p => p.x)),
    left: uniq(E.filter(p => p.x - x0 < band(bw)).map(p => p.y)), right: uniq(E.filter(p => x1 - p.x < band(bw)).map(p => p.y)) };
}
export function drawChainDims(c: CanvasRenderingContext2D, P: Project, toS: (p: Pt) => Pt, scale: number, label: Lab, print = false) {
  const S = chainStations(P); if (!S) return; const g1 = (print ? 34 : 30), g2 = g1 + 22; const col = '#495057';
  const run = (pts: Pt[], horiz: boolean, out: number, small: boolean) => { if (pts.length < 2) return; c.save(); c.strokeStyle = col; c.lineWidth = 1; c.beginPath();
    const P2 = pts.map(toS).map(q => horiz ? { x: q.x, y: q.y + out } : { x: q.x + out, y: q.y }); c.moveTo(P2[0].x, P2[0].y); c.lineTo(P2[P2.length - 1].x, P2[P2.length - 1].y);
    for (const q of P2) { c.moveTo(q.x - 4, q.y + 4); c.lineTo(q.x + 4, q.y - 4); if (horiz) { c.moveTo(q.x, q.y - 6); c.lineTo(q.x, q.y + 6); } else { c.moveTo(q.x - 6, q.y); c.lineTo(q.x + 6, q.y); } } c.stroke(); c.restore();
    for (let k = 1; k < pts.length; k++) { const L = horiz ? pts[k].x - pts[k - 1].x : pts[k].y - pts[k - 1].y; if (L * scale < (small ? 34 : 20)) continue; const m = { x: (P2[k].x + P2[k - 1].x) / 2, y: (P2[k].y + P2[k - 1].y) / 2 }; label(c, m.x, m.y, fmtLen(L, { short: true }), small ? '#495057' : '#212529', small ? 10 : 11, horiz ? 0 : -Math.PI / 2, 'rgba(251,250,247,0.95)'); } };
  const sides: [number[], boolean, number, number][] = [[S.top, true, S.y0, -1], [S.bottom, true, S.y1, 1], [S.left, false, S.x0, -1], [S.right, false, S.x1, 1]];
  for (const [st, horiz, at, sg] of sides) { const pts = st.map(v => horiz ? { x: v, y: at } : { x: at, y: v }); if (st.length > 2) run(pts, horiz, sg * g1, true); run([pts[0], pts[pts.length - 1]], horiz, sg * (st.length > 2 ? g2 : g1), false); }
}
/** Small north arrow (screen space, top-right). */
export function drawNorth(c: CanvasRenderingContext2D, W: number, deg = 0, top = 54) { const x = W - 34, y = top; c.save(); c.translate(x, y); c.rotate(-deg * Math.PI / 180); c.fillStyle = 'rgba(255,255,255,0.9)'; c.beginPath(); c.arc(0, 0, 17, 0, 7); c.fill(); c.strokeStyle = '#adb5bd'; c.lineWidth = 1; c.stroke();
  c.fillStyle = '#212529'; c.beginPath(); c.moveTo(0, -13); c.lineTo(6, 7); c.lineTo(0, 3); c.closePath(); c.fill(); c.fillStyle = '#adb5bd'; c.beginPath(); c.moveTo(0, -13); c.lineTo(-6, 7); c.lineTo(0, 3); c.closePath(); c.fill(); c.rotate(deg * Math.PI / 180); c.fillStyle = '#212529'; c.font = 'bold 10px system-ui'; c.textAlign = 'center'; c.fillText('N', 0, -20 + 0); c.restore(); }
