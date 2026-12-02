/** Pool screen enclosure ("cage") on a drawn area: config, post layout and takeoff quantities. No three.js here. */
import { Pt, Room, roomOutline } from './model';
import { FT } from './units';
import { area, offset } from './roof';

export type CageStyle = 'mansard' | 'gable' | 'dome';
export interface CageCfg { style: CageStyle; wallH: number; rise: number; bay: number; color: string }
export const CAGE_DEFAULT: CageCfg = { style: 'mansard', wallH: 8 * FT, rise: 4 * FT, bay: 6 * FT, color: '#f4f4f2' };
export const KICK = 2 * FT; // kick plate / chair rail height
export function cageCfg(r: Room): CageCfg | null { const c = (r as any).cage; return c ? { ...CAGE_DEFAULT, ...c } : null; }

/** Outline, counter-clockwise, with a post point at most every `bay` along each side. */
export function cagePosts(r: Room, cfg: CageCfg): Pt[] {
  let o = roomOutline(r).map(p => ({ x: p.x, y: p.y })); if (area(o) < 0) o = o.reverse(); const out: Pt[] = [];
  for (let i = 0; i < o.length; i++) { const a = o[i], b = o[(i + 1) % o.length]; const L = Math.hypot(b.x - a.x, b.y - a.y); if (L < 0.05) continue; const n = Math.max(1, Math.ceil(L / cfg.bay - 0.01)); for (let k = 0; k < n; k++) out.push({ x: a.x + (b.x - a.x) * k / n, y: a.y + (b.y - a.y) * k / n }); }
  return out;
}
/** Long axis frame (for gables): ridge runs along u. */
export function cageFrame(pts: Pt[]) {
  let best = 0, ux = 1, uy = 0; for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; const L = Math.hypot(b.x - a.x, b.y - a.y); if (L > best) { best = L; ux = (b.x - a.x) / L; uy = (b.y - a.y) / L; } }
  const vx = -uy, vy = ux; const vs = pts.map(p => p.x * vx + p.y * vy), us = pts.map(p => p.x * ux + p.y * uy);
  const vmin = Math.min(...vs), vmax = Math.max(...vs); return { ux, uy, vx, vy, vc: (vmin + vmax) / 2, half: Math.max(0.1, (vmax - vmin) / 2), len: Math.max(...us) - Math.min(...us) };
}
/** How far in the mansard / dome slopes reach. */
export function cageInset(pts: Pt[], cfg: CageCfg) { const f = cageFrame(pts); return cfg.style === 'mansard' ? Math.min(Math.max(cfg.rise * 1.25, 1.5), f.half * 0.8) : f.half * 0.92; }
export function cageRings(pts: Pt[], cfg: CageCfg): { pts: Pt[]; h: number }[] {
  const ins = cageInset(pts, cfg);
  if (cfg.style === 'mansard') return [{ pts, h: 0 }, { pts: offset(pts, -ins), h: cfg.rise }];
  const T = [0, 0.3, 0.55, 0.75, 0.9, 1]; return T.map(t => ({ pts: t ? offset(pts, -ins * t) : pts, h: cfg.rise * Math.sqrt(Math.max(0, 1 - (1 - t) ** 2)) }));
}
const len = (p: Pt[], closed = true) => { let s = 0; for (let i = 0; i < p.length - (closed ? 0 : 1); i++) { const a = p[i], b = p[(i + 1) % p.length]; s += Math.hypot(b.x - a.x, b.y - a.y); } return s; };

/** Takeoff numbers (meters / square meters). */
export function cageTakeoff(r: Room) {
  const cfg = cageCfg(r); if (!cfg) return null; const pts = cagePosts(r, cfg); const A = Math.abs(area(pts)); const per = len(pts); const f = cageFrame(pts);
  let roofA = 0, rafters = 0, rings = 0, endA = 0;
  if (cfg.style === 'gable') { roofA = A * Math.hypot(1, cfg.rise / f.half); endA = 2 * f.half * cfg.rise; rafters = pts.length * Math.hypot(f.half, cfg.rise) / 2 + pts.length * cfg.rise / 4; rings = f.len; }
  else { const R = cageRings(pts, cfg); for (let k = 1; k < R.length; k++) { const a0 = Math.abs(area(R[k - 1].pts)), a1 = Math.abs(area(R[k].pts)); const run = cageInset(pts, cfg) * (cfg.style === 'mansard' ? 1 : (k === 1 ? 0.3 : 0.2)); roofA += (a0 - a1) * Math.hypot(1, (R[k].h - R[k - 1].h) / Math.max(0.05, run)); rafters += pts.length * Math.hypot(run, R[k].h - R[k - 1].h); rings += len(R[k].pts); }
    roofA += Math.abs(area(R[R.length - 1].pts)); }
  const wallScreen = per * (cfg.wallH - KICK) + endA; const posts = pts.length;
  const frame = per * 3 + posts * cfg.wallH + rafters + rings; // top beam, chair rail, kick rail + posts + roof members
  return { cfg, footprint: A, perimeter: per, screen: wallScreen + roofA, roofScreen: roofA, posts, frame, kick: per };
}
