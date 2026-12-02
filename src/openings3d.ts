// Style-specific 3D doors and windows (procedural), plus headers over openings.
import * as THREE from 'three';
import type { Opening } from './model';
import { HEADER_BY_KEY, headerLen } from './catalog';

const IN = 0.0254;
const M = (c: string, r = 0.6, metal = 0, op = 1) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: metal, transparent: op < 1, opacity: op });
const B = (w: number, h: number, d: number, m: THREE.Material, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(Math.max(w, 1e-3), Math.max(h, 1e-3), Math.max(d, 1e-3)), m); o.position.set(x, y + h / 2, z); return o; };
const HEADER_COL: Record<string, string> = { lumber: '#d9b77e', lvl: '#e3c46f', lintel: '#a9a59c', steel: '#6d7378' };

/** Leaf hinged at local x=hx (swinging toward +z or -z), as a pivot group. */
function hinged(leaf: THREE.Object3D, hx: number, dir: 1 | -1, open: number, y = 0) { const p = new THREE.Group(); p.position.set(hx, y, 0); const g = new THREE.Group(); g.rotation.y = open; g.add(leaf); p.add(g); leaf.position.x += dir * 0; return p; }
function glassPanel(w: number, h: number, frame: THREE.Material, glass: THREE.Material, rail = 2.5 * IN, depth = 1.5 * IN): THREE.Object3D[] {
  return [B(w, rail, depth, frame, 0, 0), B(w, rail, depth, frame, 0, h - rail), B(rail, h, depth, frame, -w / 2 + rail / 2), B(rail, h, depth, frame, w / 2 - rail / 2), B(w - 2 * rail, h - 2 * rail, 0.006, glass, 0, rail)];
}
function leafSolid(w: number, h: number, m: THREE.Material, glass?: THREE.Material): THREE.Object3D[] {
  const out: THREE.Object3D[] = [B(w, h, 1.75 * IN, m)];
  if (glass) out.push(B(w * 0.6, h * 0.45, 1.8 * IN, glass, 0, h * 0.45));
  else for (const [y, hh] of [[h * 0.08, h * 0.38], [h * 0.52, h * 0.4]]) for (const s of [-1, 1]) out.push(B(w * 0.3, hh, 0.2 * IN, M('#000', 1, 0, 0.06), s * w * 0.2, y, s * 0 + 0.9 * IN), B(w * 0.3, hh, 0.2 * IN, M('#000', 1, 0, 0.06), s * w * 0.2, y, -0.9 * IN));
  return out;
}
const grp = (kids: THREE.Object3D[], x = 0, y = 0, z = 0) => { const g = new THREE.Group(); kids.forEach(k => g.add(k)); g.position.set(x, y, z); return g; };

/** Everything for one opening, in the opening's local frame: x along the wall (centre = 0), y up, z = wall normal (+z is the "flip=false" swing side). */
export function openingParts(o: Opening, t: number, wallH: number, showHeader: boolean): THREE.Object3D[] {
  const W = o.width, top = Math.min(wallH, o.sill + o.height), H = top - o.sill, st = o.style || '';
  const out: THREE.Object3D[] = []; const trim = M('#f6f5f1', 0.5), frame = M(st === 'garage' ? '#f4f4f2' : '#f4f4f2', 0.45), glass = M('#9ec9e6', 0.08, 0, 0.32);
  const cw = 3.25 * IN, ct = 0.75 * IN, side = o.flip ? -1 : 1;
  // casing on both faces (not garage outside)
  for (const zf of [t / 2 + ct / 2, -t / 2 - ct / 2]) { out.push(B(cw, H + cw, ct, trim, -W / 2 - cw / 2, o.sill, zf), B(cw, H + cw, ct, trim, W / 2 + cw / 2, o.sill, zf), B(W + 2 * cw, cw, ct, trim, 0, top, zf)); if (o.kind === 'window') out.push(B(W + 2 * cw + 2 * IN, 1 * IN, 3 * IN, trim, 0, o.sill - 1 * IN, zf + Math.sign(zf) * 1 * IN)); }
  if (st === 'arch') { // fill the top corners of the opening so it reads as a round-top arch
    const rise = Math.min(W / 2, H * 0.3); const sh = new THREE.Shape(); sh.moveTo(-W / 2, 0); sh.lineTo(-W / 2, rise); sh.lineTo(W / 2, rise); sh.lineTo(W / 2, 0);
    const N = 24; for (let k = 0; k <= N; k++) { const a = Math.PI * k / N; sh.lineTo(W / 2 * Math.cos(a), rise * Math.sin(a)); }
    const g = new THREE.ExtrudeGeometry(sh, { depth: t, bevelEnabled: false }); g.translate(0, 0, -t / 2); const m = new THREE.Mesh(g, M('#f4f1ea', 0.9)); m.position.y = top - rise; out.push(m);
    for (const zf of [t / 2 + ct / 2, -t / 2 - ct / 2]) { const pts: THREE.Vector3[] = []; for (let k = 0; k <= N; k++) { const a = Math.PI * k / N; pts.push(new THREE.Vector3(W / 2 * Math.cos(a), top - rise + rise * Math.sin(a), zf)); } out.push(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 32, 1 * IN, 6, false), trim)); }
  }
  if (o.kind === 'window') {
    const y0 = o.sill;
    if (st === 'single-hung' || st === 'double-hung') { const hh = H / 2; out.push(grp(glassPanel(W, hh + 1 * IN, frame, glass), 0, y0, 0.8 * IN), grp(glassPanel(W, hh + 1 * IN, frame, glass), 0, y0 + hh - 1 * IN, -0.8 * IN)); if (st === 'double-hung') out.push(B(W * 0.12, 0.6 * IN, 0.8 * IN, M('#c9ccd0', 0.3, 0.8), 0, y0 + hh + 0.5 * IN, 1.8 * IN)); }
    else if (st === 'casement') { const n = W > 40 * IN ? 2 : 1; const sw = W / n; for (let k = 0; k < n; k++) { const leaf = grp(glassPanel(sw, H, frame, glass)); leaf.position.x = (k ? -1 : 1) * sw / 2; const piv = hinged(leaf, k ? W / 2 : -W / 2, 1, (k ? 1 : -1) * 0.35, y0); piv.position.z = t / 2 * side; out.push(piv); } }
    else if (st === 'awning') { const g = grp(glassPanel(W, H, frame, glass), 0, -H, 0); const p = new THREE.Group(); p.position.set(0, top, t / 2 * side); p.rotation.x = -0.3 * side; p.add(g); out.push(p); }
    else if (st === 'slider') { out.push(grp(glassPanel(W / 2 + 1 * IN, H, frame, glass), -W / 4, y0, 0.8 * IN), grp(glassPanel(W / 2 + 1 * IN, H, frame, glass), W / 4, y0, -0.8 * IN)); }
    else if (st === 'block') { const n = Math.max(1, Math.round(W / (8 * IN))), m = Math.max(1, Math.round(H / (8 * IN))); const bm = M('#cfe6f0', 0.2, 0, 0.7); for (let a = 0; a < n; a++) for (let b = 0; b < m; b++) out.push(B(W / n - 0.4 * IN, H / m - 0.4 * IN, 3 * IN, bm, -W / 2 + W * (a + 0.5) / n, y0 + H * b / m)); }
    else out.push(grp(glassPanel(W, H, frame, glass, 2 * IN), 0, y0, 0));
  } else if (o.kind === 'slider') {
    const n = W > 10.5 * 12 * IN ? (W > 14 * 12 * IN ? 4 : 3) : 2; const pw = W / n + 1 * IN; const fr = M('#f2f2f0', 0.4);
    for (let k = 0; k < n; k++) out.push(grp(glassPanel(pw, H, fr, glass, 2.5 * IN, 1.75 * IN), -W / 2 + W * (k + 0.5) / n, 0, (k % 2 ? -1 : 1) * 1 * IN));
    out.push(B(W, 1 * IN, t * 0.8, M('#9aa0a6', 0.4, 0.6), 0, 0));
  } else if (o.kind === 'door') {
    const wood = M(st === 'exterior' || st === 'exterior-glass' || st === 'double' && H > 90 * IN ? '#7a4e2e' : '#f2f0ea', 0.55); const knob = M('#c9a85a', 0.3, 0.9);
    const leaf = (w: number, glassy = false) => grp([...(glassy ? glassPanel(w, H - 0.5 * IN, wood, glass, 3.5 * IN, 1.75 * IN) : leafSolid(w, H - 0.5 * IN, wood, st === 'exterior-glass' ? glass : undefined)), B(1 * IN, 1 * IN, 4 * IN, knob, w / 2 - 3 * IN, 36 * IN, 0)]);
    if (st === 'garage') { const gm = M('#f4f4f2', 0.5); out.push(B(W, H, 1.5 * IN, gm, 0, 0, t / 2 * side * 0.4)); for (let k = 1; k < 4; k++) out.push(B(W, 0.5 * IN, 1.7 * IN, M('#d8d8d4', 0.6), 0, H * k / 4, t / 2 * side * 0.4)); for (let k = 0; k < 4; k++) out.push(B(W * 0.9, H * 0.12, 0.3 * IN, M('#e8e8e4', 0.5), 0, H * k / 4 + H * 0.06, t / 2 * side * 0.4 + 0.9 * IN * side)); }
    else if (st === 'pocket') { const l = leaf(W); l.position.set(-W * 0.45, 0, 0); out.push(l); }
    else if (st === 'barn') { const n = W > 50 * IN ? 2 : 1; const lw = W / n + 4 * IN; const z = (t / 2 + 1.5 * IN) * side; const bw = M('#8a6a4a', 0.7); for (let k = 0; k < n; k++) { const sx = n === 2 ? (k ? 1 : -1) : 1; const g = grp([B(lw, H + 2 * IN, 1.5 * IN, bw), ...[0.25, 0.5, 0.75].map(y => B(lw, 0.3 * IN, 1.7 * IN, M('#6b5038', 0.7), 0, (H + 2 * IN) * y)), B(1 * IN, 10 * IN, 1 * IN, M('#222', 0.4, 0.6), -sx * (lw / 2 - 3 * IN), 34 * IN, 1 * IN * side)]); g.position.set(sx * (n === 2 ? W / 4 + W * 0.3 : W * 0.55), 0, z); out.push(g); } out.push(B(W * 2.1, 1 * IN, 0.6 * IN, M('#222', 0.4, 0.6), n === 2 ? 0 : W * 0.5, H + 3 * IN, z)); }
    else if (st === 'bifold') { const n = 4; const pw = W / n; for (let k = 0; k < n; k++) { const p = B(pw, H - 1 * IN, 1.1 * IN, wood); p.position.x = -W / 2 + pw * (k + 0.5); p.position.z = (k % 2 ? 1 : 0) * 2.5 * IN * side + t / 2 * side * 0.3; p.rotation.y = (k % 2 ? -1 : 1) * 0.35; out.push(p); } }
    else if (st === 'double' || st === 'french') { const lw = W / 2 - 0.25 * IN; const glassy = st === 'french'; for (const s of [-1, 1] as const) { const l = leaf(lw, glassy); l.position.x = -s * lw / 2; const p = hinged(l, s * W / 2, 1, s * side * 0.45); out.push(p); } }
    else { const l = leaf(W - 0.5 * IN); const hr = o.hingeRight ? 1 : -1; l.position.x = -hr * (W - 0.5 * IN) / 2; out.push(hinged(l, hr * W / 2, 1, hr * side * 0.5)); }
  }
  if (showHeader && o.header && HEADER_BY_KEY[o.header]) { const hd = HEADER_BY_KEY[o.header]; const L = headerLen(W, o.header); const dh = Math.min(hd.depth * IN, Math.max(0.05, wallH - top)); out.push(B(L, dh, t + 0.6 * IN, M(HEADER_COL[hd.mat], hd.mat === 'steel' ? 0.4 : 0.75, hd.mat === 'steel' ? 0.6 : 0), 0, top, 0)); }
  return out;
}
