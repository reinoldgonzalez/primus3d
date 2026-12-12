/** ✏️ 3D Mockup: draw freehand (or neat lines / rectangles) right on walls and floors to try ideas — a TV, a niche, an accent panel.
 *  Strokes lie 8 mm proud of the surface, stay put while you orbit or walk, save with the project and undo like everything else. */
import * as THREE from 'three';
import { store, uid, Mockup } from './model';
import { h, toast } from './ui';
import { mockRibbon } from './view3d';
import type { View3D } from './view3d';

export const INKS: [string, string][] = [['#2b2b2b', 'Charcoal'], ['#ffffff', 'White'], ['#d9653b', 'Terracotta'], ['#2f6fd6', 'Blue'], ['#7a5232', 'Wood brown'], ['#c9a43a', 'Gold']];
export const SIZES: [number, string][] = [[0.012, 'Thin'], [0.03, 'Med'], [0.06, 'Thick']];
export const ink = { color: INKS[0][0], size: SIZES[1][0], kind: 'free' as Mockup['kind'] };
let cur: { n: THREE.Vector3; plane: THREE.Plane; pts: THREE.Vector3[]; start: THREE.Vector3; prev: THREE.Mesh | null } | null = null;

const v3 = (q: THREE.Vector3): [number, number, number] => [+q.x.toFixed(4), +q.y.toFixed(4), +q.z.toFixed(4)];
function rectPts(a: THREE.Vector3, b: THREE.Vector3, n: THREE.Vector3) { const up = new THREE.Vector3(0, 1, 0); let u = new THREE.Vector3().crossVectors(up, n); if (u.lengthSq() < 0.01) u.set(1, 0, 0); u.normalize(); const w = new THREE.Vector3().crossVectors(n, u).normalize(); const d = b.clone().sub(a); const du = d.dot(u), dw = d.dot(w);
  return [a.clone(), a.clone().addScaledVector(u, du), a.clone().addScaledVector(u, du).addScaledVector(w, dw), a.clone().addScaledVector(w, dw)]; }
function strokePts() { if (!cur) return []; const p = cur.pts; if (ink.kind === 'line') return [cur.start, p[p.length - 1]]; if (ink.kind === 'rect') return rectPts(cur.start, p[p.length - 1], cur.n); return p; }
function preview(v: View3D) { if (!cur) return; if (cur.prev) { v.scene.remove(cur.prev); cur.prev.geometry.dispose(); (cur.prev.material as THREE.Material).dispose(); } const m = mockRibbon({ color: ink.color, size: ink.size, kind: ink.kind, pts: strokePts().map(v3), n: v3(cur.n) }); cur.prev = m; if (m) v.scene.add(m); }

/** Turn the 3D mockup pen on / off. */
export function setMockup(v: View3D, on: boolean) {
  if (!on) { v.mock = null; return; }
  v.mock = {
    down(e) { if (store.readOnly) return false; const hits = v.pick(e, [v.model]).filter(x => !x.object.userData?.mockup && x.face && !x.object.userData?.contact); const hh = hits[0]; if (!hh) return false;
      const n = hh.face!.normal.clone().transformDirection(hh.object.matrixWorld).normalize(); if (n.dot(v.camera.position.clone().sub(hh.point)) < 0) n.negate();
      const p = hh.point.clone().addScaledVector(n, 0.008); cur = { n, plane: new THREE.Plane().setFromNormalAndCoplanarPoint(n, p), pts: [p], start: p.clone(), prev: null }; document.getElementById('sketchchip')?.remove(); document.getElementById('toast')?.classList.remove('show'); return true; },
    move(e) { if (!cur) return false; v.ray.setFromCamera(v.ndc(e), v.camera); const q = v.ray.ray.intersectPlane(cur.plane, new THREE.Vector3()); if (!q) return true; const last = cur.pts[cur.pts.length - 1]; if (q.distanceTo(last) > Math.max(0.006, ink.size * 0.35)) { cur.pts.push(q); preview(v); } return true; },
    up() { if (!cur) return false; const pts = strokePts(); const c = cur; if (c.prev) { v.scene.remove(c.prev); c.prev.geometry.dispose(); (c.prev.material as THREE.Material).dispose(); } cur = null;
      let L = 0; for (let i = 1; i < pts.length; i++) L += pts[i].distanceTo(pts[i - 1]); if (L < 0.03) return true;
      const m: Mockup = { id: uid(), color: ink.color, size: ink.size, kind: ink.kind, pts: pts.map(v3), n: v3(c.n) }; store.mutate(P => { P.mockups = [...(P.mockups || []), m]; P.mockHidden = false; }); return true; },
  };
}
/** Floating mini-bar: ink, size, Free / Line / Rect, undo stroke, clear, hide/show. */
export function mockBar(v: View3D, onClose: () => void) {
  document.getElementById('mockbar')?.remove(); const bar = h('div', { id: 'mockbar' });
  const draw = () => { bar.innerHTML = ''; const P = store.p;
    bar.append(h('span', { class: 'pt' }, '✏️ Mockup'),
      h('div', { class: 'sws' }, ...INKS.map(([c, l]) => h('button', { class: 'swb' + (ink.color === c ? ' on' : ''), style: `background:${c}`, title: l, 'aria-label': 'Ink ' + l, onclick: () => { ink.color = c; draw(); } }))),
      h('div', { class: 'pchips' }, ...SIZES.map(([s, l]) => h('button', { class: 'chip' + (ink.size === s ? ' on' : ''), 'aria-label': 'Brush ' + l, onclick: () => { ink.size = s; draw(); } }, l))),
      h('div', { class: 'pchips' }, ...([['free', '〰 Free'], ['line', '╱ Line'], ['rect', '▭ Rect']] as [Mockup['kind'], string][]).map(([k, l]) => h('button', { class: 'chip' + (ink.kind === k ? ' on' : ''), 'aria-label': 'Mode ' + l, onclick: () => { ink.kind = k; draw(); } }, l))),
      h('div', { class: 'pchips' },
        h('button', { class: 'chip', 'aria-label': 'Undo stroke', onclick: () => { if (!P.mockups?.length) return; store.mutate(p => { p.mockups = (p.mockups || []).slice(0, -1); }); draw(); } }, '↶ Stroke'),
        h('button', { class: 'chip', 'aria-label': 'Clear mockups', onclick: () => { if (!P.mockups?.length) return; store.mutate(p => { p.mockups = []; }); toast('Mockups cleared · Undo to bring them back'); draw(); } }, '🗑 Clear'),
        h('button', { class: 'chip' + (P.mockHidden ? '' : ' on'), 'aria-label': P.mockHidden ? 'Show mockups' : 'Hide mockups', onclick: () => { store.mutate(p => { p.mockHidden = !p.mockHidden; }); draw(); } }, P.mockHidden ? '🙈 Hidden' : '👁 Shown')),
      h('button', { class: 'btn', 'aria-label': 'Close mockup', onclick: onClose }, '✕')); };
  draw(); document.querySelector('#stage')!.append(bar); return bar;
}
