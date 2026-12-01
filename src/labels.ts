/** Simple label de-overlap for one canvas frame. Boxes are kept in device pixels so labels drawn in world
 *  coordinates (site/setbacks) and in screen coordinates (dimensions) avoid each other. */
type Box = { x0: number; y0: number; x1: number; y1: number };
let boxes: Box[] | null = null;
export function labelsReset(on = true) { boxes = on ? [] : null; }
/** Returns a (possibly nudged) position for a w×h label centred at x,y (rotated by rot) in the current transform. */
export function placeLabel(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, rot = 0): { x: number; y: number } {
  if (!boxes || boxes.length > 3000) return { x, y };
  const T = c.getTransform(); const k = Math.hypot(T.a, T.b) || 1; const cs = Math.abs(Math.cos(rot)), sn = Math.abs(Math.sin(rot));
  const bw = (w * cs + h * sn) / 2 * k, bh = (w * sn + h * cs) / 2 * k;
  const dev = (X: number, Y: number) => ({ x: T.a * X + T.c * Y + T.e, y: T.b * X + T.d * Y + T.f });
  const box = (X: number, Y: number): Box => { const d = dev(X, Y); return { x0: d.x - bw, y0: d.y - bh, x1: d.x + bw, y1: d.y + bh }; };
  const hit = (b: Box) => boxes!.some(q => b.x0 < q.x1 && b.x1 > q.x0 && b.y0 < q.y1 && b.y1 > q.y0);
  let best = { x, y }; const nx = -Math.sin(rot), ny = Math.cos(rot);
  if (hit(box(x, y))) for (const s of [1, -1, 2, -2, 3, -3]) { const tx = x + nx * s * h * 1.05, ty = y + ny * s * h * 1.05; if (!hit(box(tx, ty))) { best = { x: tx, y: ty }; break; } }
  boxes.push(box(best.x, best.y)); return best;
}
