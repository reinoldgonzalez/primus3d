// Plan outlines for shaped items (pools). Local coordinates, centred on 0,0; y is the plan "down" axis (3D z).
export type P2 = { x: number; y: number };
export function poolOutline(shape: string, w: number, d: number): P2[] {
  const a = w / 2, b = d / 2; const out: P2[] = []; const N = 64;
  if (shape === 'rect' || !shape) return [{ x: -a, y: -b }, { x: a, y: -b }, { x: a, y: b }, { x: -a, y: b }];
  if (shape === 'L') { const cx = w * 0.45, cy = d * 0.42; return [{ x: -a, y: -b }, { x: a - cx, y: -b }, { x: a - cx, y: -b + cy }, { x: a, y: -b + cy }, { x: a, y: b }, { x: -a, y: b }]; }
  for (let k = 0; k < N; k++) {
    const t = (k / N) * Math.PI * 2; let r = 1, px: number, py: number;
    if (shape === 'kidney') { px = Math.cos(t); py = Math.sin(t); const dt = Math.atan2(Math.sin(t), Math.cos(t)); px -= 0.55 * Math.exp(-(dt * dt) / 0.35) ; py *= 1 + 0.12 * Math.sin(t) * Math.sign(py); }
    else { r = 1 + 0.07 * Math.sin(3 * t + 0.6) + 0.05 * Math.cos(2 * t); px = Math.cos(t) * r; py = Math.sin(t) * r; }
    out.push({ x: px * a / (shape === 'kidney' ? 1 : 1.08), y: py * b / (shape === 'kidney' ? 1.1 : 1.08) });
  }
  return out;
}
/** Grow (or shrink, d<0) a closed outline by d, for pool coping. Simple vertex-normal offset (fine for these smooth shapes). */
export function offsetOutline(pts: P2[], d: number): P2[] {
  const n = pts.length; let area = 0; for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p.x * q.y - q.x * p.y; } const s = area > 0 ? 1 : -1;
  return pts.map((p, i) => { const a = pts[(i - 1 + n) % n], b = pts[(i + 1) % n]; const e1 = { x: p.x - a.x, y: p.y - a.y }, e2 = { x: b.x - p.x, y: b.y - p.y }; const l1 = Math.hypot(e1.x, e1.y) || 1, l2 = Math.hypot(e2.x, e2.y) || 1;
    const n1 = { x: e1.y / l1, y: -e1.x / l1 }, n2 = { x: e2.y / l2, y: -e2.x / l2 }; let nx = n1.x + n2.x, ny = n1.y + n2.y; const L = Math.hypot(nx, ny) || 1; nx /= L; ny /= L; const k = 1 / Math.max(0.35, (nx * n1.x + ny * n1.y));
    return { x: p.x + s * nx * d * k, y: p.y + s * ny * d * k }; });
}
