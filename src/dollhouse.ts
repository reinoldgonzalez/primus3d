/** "Dollhouse on a blueprint": the 2D plan as a paper sheet on a drafting table under the 3D model, plus the walls-rise reveal. */
import * as THREE from 'three';
import { Project, objCorners } from './model';
import { drawPlan } from './plan';
import { getBiz } from './share';

function planBounds(P: Project) { const pts: { x: number; y: number }[] = []; P.walls.forEach(w => pts.push(w.a, w.b)); P.rooms.forEach(r => pts.push(...r.pts)); P.objects.forEach(o => pts.push(...objCorners(o)));
  if (!pts.length) pts.push({ x: -3, y: -3 }, { x: 3, y: 3 }); let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const q of pts) { x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); } return { x0, y0, x1, y1 }; }
let woodTex: THREE.Texture | null = null;
function wood() { if (woodTex) return woodTex; const cv = document.createElement('canvas'); cv.width = 512; cv.height = 512; const c = cv.getContext('2d')!; c.fillStyle = '#9c6b43'; c.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 2) { const k = Math.sin(y * 0.07) * 0.5 + Math.sin(y * 0.013 + 1) * 0.5; c.fillStyle = `rgba(${k > 0 ? '70,40,20' : '200,150,100'},${0.05 + Math.abs(k) * 0.09})`; c.fillRect(0, y, 512, 2); }
  for (let i = 0; i < 6; i++) { c.fillStyle = 'rgba(60,35,18,0.25)'; c.fillRect(0, i * 85, 512, 1.5); }
  woodTex = new THREE.CanvasTexture(cv); woodTex.colorSpace = THREE.SRGBColorSpace; woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping; woodTex.repeat.set(3, 3); return woodTex; }
/** Sheet canvas + world rectangle. Exposed for tests. */
export function sheetCanvas(P: Project, long = 2048) {
  const b = planBounds(P); const m = 2.2; const pw = (b.x1 - b.x0) + 2 * m, ph = (b.y1 - b.y0) + 2 * m; const tw = Math.max(3.2, pw * 0.24); const sw = pw + tw, sh = ph;
  const s = long / Math.max(sw, sh); const W = Math.round(sw * s), H = Math.round(sh * s); const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const c = cv.getContext('2d')!;
  c.fillStyle = '#fbfaf6'; c.fillRect(0, 0, W, H); const Wp = Math.round(pw * s);
  const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2;
  drawPlan(c, P, { cx, cy, scale: s }, Wp, H, { grid: false, dims: true, sel: null, underlay: null, handles: false, print: true, bg: false, roof: false });
  // border + title block
  const u = H / 100; c.strokeStyle = '#2b2b2b'; c.lineWidth = Math.max(2, u * 0.25); c.strokeRect(u * 1.5, u * 1.5, W - u * 3, H - u * 3); c.strokeRect(Wp, u * 1.5, W - Wp - u * 1.5, H - u * 3);
  const B = getBiz(); const tx = Wp + u * 2; let ty = u * 7; const font = (px: number, bold = false) => { c.font = `${bold ? '700' : '400'} ${px}px Helvetica, Arial, sans-serif`; };
  c.fillStyle = '#1d1d1d'; font(u * 3.6, true); c.fillText(B.name || 'Primus', tx, ty, W - tx - u * 3); ty += u * 3.2; font(u * 1.7); for (const t of [B.tagline, B.phone, B.license && 'Lic. ' + B.license]) if (t) { c.fillText(String(t), tx, ty, W - tx - u * 3); ty += u * 2.3; }
  ty += u * 2; c.beginPath(); c.moveTo(Wp, ty); c.lineTo(W - u * 1.5, ty); c.stroke(); ty += u * 4; font(u * 2.4, true); c.fillText(P.name || 'Project', tx, ty, W - tx - u * 3); ty += u * 3; font(u * 1.7); if (P.address) { c.fillText(P.address, tx, ty, W - tx - u * 3); ty += u * 2.4; }
  font(u * 3, true); c.fillText('FLOOR PLAN', tx, H - u * 12); font(u * 1.7); c.fillText(new Date().toLocaleDateString('en-US'), tx, H - u * 8.5); font(u * 4.5, true); c.fillText('A-1', W - u * 11, H - u * 5);
  // north arrow
  const nx = u * 7, ny = u * 9, r = u * 3.4; const a = (((P as any).northDeg || 0) - 90) * Math.PI / 180; c.fillStyle = '#1d1d1d'; c.beginPath(); c.moveTo(nx + Math.cos(a) * r, ny + Math.sin(a) * r); c.lineTo(nx + Math.cos(a + 2.6) * r * 0.7, ny + Math.sin(a + 2.6) * r * 0.7); c.lineTo(nx, ny); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(nx + Math.cos(a) * r, ny + Math.sin(a) * r); c.lineTo(nx + Math.cos(a - 2.6) * r * 0.7, ny + Math.sin(a - 2.6) * r * 0.7); c.lineTo(nx, ny); c.closePath(); c.stroke(); font(u * 2, true); c.fillText('N', nx - u * 0.7, ny - r - u * 0.8);
  return { canvas: cv, left: cx - Wp / 2 / s, top: cy - H / 2 / s, w: W / s, h: H / s };
}
export function buildSheet(P: Project, R: THREE.WebGLRenderer): THREE.Group {
  const S = sheetCanvas(P); const g = new THREE.Group(); g.name = 'blueprintSheet';
  const tex = new THREE.CanvasTexture(S.canvas); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = R.capabilities.getMaxAnisotropy(); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter;
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(S.w, S.h), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, color: '#f4f2ec' })); paper.rotation.x = -Math.PI / 2; paper.position.set(S.left + S.w / 2, -0.01, S.top + S.h / 2); paper.receiveShadow = true; paper.name = 'sheet'; paper.userData = { contact: true, sheet: true };
  const sc = document.createElement('canvas'); sc.width = sc.height = 64; const x = sc.getContext('2d')!; const gr = x.createRadialGradient(32, 32, 10, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(S.w * 1.12, S.h * 1.16), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false })); shadow.rotation.x = -Math.PI / 2; shadow.position.set(S.left + S.w / 2 + 0.25, -0.022, S.top + S.h / 2 + 0.35); shadow.userData = { contact: true };
  const L = Math.max(S.w, S.h) * 2.6; const table = new THREE.Mesh(new THREE.PlaneGeometry(L, L), new THREE.MeshStandardMaterial({ map: wood(), roughness: 0.6, color: '#d9b48c' })); table.rotation.x = -Math.PI / 2; table.position.set(S.left + S.w / 2, -0.03, S.top + S.h / 2); table.receiveShadow = true; table.userData = { contact: true };
  for (const m of [paper, shadow, table]) m.raycast = () => {}; g.add(table, shadow, paper); return g;
}
export function disposeSheet(g: THREE.Group) { g.traverse((m: any) => { m.geometry?.dispose(); if (m.material) { m.material.map && m.material.map !== woodTex && m.material.map.dispose(); m.material.dispose(); } }); }
const ease = (t: number) => { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); };
/** Walls rise 0 → full, furniture pops after, camera glides from top-down to the dollhouse angle. t in 0..1. */
export function revealPose(v: any, t: number) {
  const wt = ease(t / 0.62), ft = ease((t - 0.5) / 0.45);
  v.model.children.forEach((o: any) => { if (o.userData?.wallGroup) { o.scale.y = Math.max(0.001, wt); o.visible = wt > 0.002; } else if (o.userData?.objHolder) { o.scale.y = Math.max(0.001, ft); o.visible = ft > 0.002; } });
  const { c, s: s0 } = frame(v); const s = s0 * fitK(v); const top = new THREE.Vector3(c.x + 0.01, c.y + s * 1.25, c.z + 0.01), iso = new THREE.Vector3(c.x + s * 0.62, c.y + s * 0.62, c.z + s * 0.72); const k = ease(t / 0.9);
  v.camera.position.lerpVectors(top, iso, k); v.controls.target.copy(c); v.camera.lookAt(c);
}
/** Narrow (portrait phone) screens see less side to side: back the camera off so the whole house fits. */
function fitK(v: any) { const cam = v.camera; const vf = THREE.MathUtils.degToRad(cam.fov || 55); const hf = 2 * Math.atan(Math.tan(vf / 2) * (cam.aspect || 1)); return Math.max(1, (0.52 / Math.sin(Math.min(vf, hf) / 2)) / 1.12); }
function frame(v: any) { const b = new THREE.Box3(); v.model.children.forEach((o: any) => { if (o.userData?.wallGroup || o.userData?.objHolder) b.expandByObject(o); }); if (b.isEmpty()) b.set(new THREE.Vector3(-4, 0, -4), new THREE.Vector3(4, 2.5, 4)); const c = b.getCenter(new THREE.Vector3()); c.y = 0; return { c, s: Math.max(6, b.getSize(new THREE.Vector3()).length()) }; }
/** Clip: reveal (first 55%) then a slow turntable. */
export function clipPose(v: any, t: number) {
  if (t < 0.55) { revealPose(v, t / 0.55); return; } revealPose(v, 1); const { c, s: s0 } = frame(v); const s = s0 * fitK(v); const a0 = Math.atan2(0.72, 0.62); const a = a0 + (t - 0.55) / 0.45 * Math.PI * 0.6; const r = Math.hypot(0.62, 0.72) * s;
  v.camera.position.set(c.x + Math.cos(a) * r * 0.86, c.y + s * 0.62, c.z + Math.sin(a) * r * 0.86); v.camera.lookAt(c); v.controls.target.copy(c);
}
export function resetReveal(v: any) { v.model.children.forEach((o: any) => { if (o.userData?.wallGroup || o.userData?.objHolder) { o.scale.y = 1; o.visible = true; } }); }
