// Presentation look for showing customers: real sky (HDRI), soft sun shadows, real-looking ground/paver/grass textures,
// moving pool water and a day → night slider with pool and house lights. All assets are CC0 / MIT and self-hosted (public/pbr).
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { View3D } from './view3d';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { store, roomOutline, pointInPoly, wallDir, wallOpenings } from './model';
import { styleTint } from './styles';
import { buildSheet, disposeSheet } from './dollhouse';
export type Mood = 'day' | 'golden' | 'evening';
export const MOOD_T: Record<Mood, number> = { day: 0.12, golden: 0.5, evening: 0.86 };

const BASE = (import.meta as any).env?.BASE_URL || '/';
// texture size in meters (one picture covers this much ground)
const PBR: Record<string, { size: number; tint?: string }> = {
  pavers: { size: 1.2, tint: '#f0d2b8' }, concrete: { size: 3 }, grass: { size: 2 }, travertine: { size: 2.4 }, mulch: { size: 1.2, tint: '#b07a50' },
  rock: { size: 1 }, wood: { size: 2 }, lvp: { size: 2, tint: '#d8c4ac' }, darkwood: { size: 2, tint: '#7a5a40' }, marble: { size: 2 }, stamped: { size: 2, tint: '#e0c8b0' }, soil: { size: 2 },
};
const FILE: Record<string, string> = { lvp: 'wood', darkwood: 'wood' };

export class Presenter {
  on = false; time = 0.3; private sky: THREE.Texture | null = null; private env: THREE.Texture | null = null; private loader = new THREE.TextureLoader();
  private mats = new Map<string, THREE.MeshStandardMaterial>(); private water: THREE.MeshPhysicalMaterial | null = null; private lights: THREE.PointLight[] = [];
  private saved: any = null; composer: EffectComposer | null = null; private gtao: GTAOPass | null = null; ao = true; mood: Mood = 'day'; sheet: THREE.Group | null = null;
  constructor(public v: View3D) {}
  private tex(name: string, kind: 'c' | 'n' | 'r', size: number) {
    const t = this.loader.load(`${BASE}pbr/${name}_${kind}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / size, 1 / size); t.anisotropy = 8;
    if (kind === 'c') t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  floorMat(floor: string): THREE.Material | null {
    const P = PBR[floor]; if (!P) return null; const tint = styleTint(store.p, floor) || P.tint; const mk = floor + '|' + (tint || ''); if (this.mats.has(mk)) return this.mats.get(mk)!; const f = FILE[floor] || floor;
    const m = new THREE.MeshStandardMaterial({ map: this.tex(f, 'c', P.size), normalMap: this.tex(f, 'n', P.size), roughnessMap: this.tex(f, 'r', P.size), roughness: 1, color: tint || '#ffffff', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
    this.mats.set(mk, m); return m;
  }
  waterMat() {
    if (this.water) return this.water; const n = this.loader.load(`${BASE}pbr/waternormals.jpg`); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.repeat.set(0.35, 0.35);
    this.water = new THREE.MeshPhysicalMaterial({ color: '#2a9fd6', roughness: 0.05, metalness: 0, transmission: 0, normalMap: n, normalScale: new THREE.Vector2(0.6, 0.6), clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.92, envMapIntensity: 1.4 });
    return this.water;
  }
  async enable() {
    if (this.on) return; const v = this.v; this.on = true;
    this.saved = { bg: v.scene.background, dims: v.showDims, groundMat: v.ground.material, grid: v.grid.visible };
    v.renderer.shadowMap.enabled = true; v.renderer.shadowMap.type = THREE.PCFSoftShadowMap; v.renderer.toneMapping = THREE.AgXToneMapping; this.setupComposer();
    v.sun.castShadow = true; v.sun.shadow.mapSize.set(2048, 2048); v.sun.shadow.bias = -0.0005; v.sun.shadow.normalBias = 0.02;
    v.showDims = false; v.grid.visible = false;
    v.ground.material = new THREE.MeshStandardMaterial({ map: this.tex('grass', 'c', 2.5), normalMap: this.tex('grass', 'n', 2.5), roughness: 1, color: '#d8e8c8' }); v.ground.receiveShadow = true;
    // PlaneGeometry UVs are 0..1: scale to meters
    for (const k of ['map', 'normalMap'] as const) { const t = (v.ground.material as any)[k] as THREE.Texture; t.repeat.set(400 / 2.5, 400 / 2.5); }
    v.onBuilt = () => this.decorate(); v.onTick = dt => this.tick(dt);
    if (!this.sky) { try { const hdr = await new HDRLoader().loadAsync(`${BASE}pbr/sky.hdr`); hdr.mapping = THREE.EquirectangularReflectionMapping; this.sky = hdr; const pm = new THREE.PMREMGenerator(v.renderer); this.env = pm.fromEquirectangular(hdr).texture; pm.dispose(); } catch (e) { console.warn('sky', e); } }
    if (!this.on) return;
    if (this.sky) { v.scene.background = this.sky; v.scene.environment = this.env; }
    this.setTime(this.time); v.needsBuild = true;
  }
  disable() {
    if (!this.on) return; const v = this.v; this.on = false; const s = this.saved;
    v.renderer.shadowMap.enabled = false; v.sun.castShadow = false; v.renderer.toneMapping = THREE.NoToneMapping; v.renderer.toneMappingExposure = 1;
    v.scene.background = s.bg; v.scene.environment = null; v.showDims = s.dims; v.grid.visible = s.grid; v.ground.material = s.groundMat;
    this.setDollhouse(false, true); v.renderFn = null; v.sizeHook = null; this.composer?.dispose(); this.composer = null; this.gtao = null; v.hemi.color.set(0xffffff); v.hemi.groundColor.set(0x8d8a80);
    v.sun.intensity = 1.4; v.hemi.intensity = 1.6; v.onBuilt = null; v.onTick = null; this.clearLights(); v.needsBuild = true;
  }
  private clearLights() { for (const l of this.lights) l.parent?.remove(l); this.lights = []; }
  /** After each 3D rebuild: textures, shadows, water, lights. */
  decorate() {
    const v = this.v; const box = new THREE.Box3().setFromObject(v.model); const c = box.getCenter(new THREE.Vector3()); const r = Math.max(8, box.getSize(new THREE.Vector3()).length() / 2);
    const cam = v.sun.shadow.camera; cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 0.5; cam.far = 4 * r + 40; cam.updateProjectionMatrix();
    v.sun.target.position.copy(c); v.sun.position.set(c.x + r * 0.6, r * 1.6 + 10, c.z + r * 0.8);
    this.clearLights(); const pools: THREE.Vector3[] = [];
    v.model.traverse((o: any) => {
      if (!o.isMesh) return; if (o.userData?.contact) { o.castShadow = false; o.receiveShadow = false; return; } o.castShadow = true; o.receiveShadow = true;
      if (o.userData?.kind === 'room' && o.userData.floor) { if (o.userData.floor === 'pool') { o.material = this.waterMat(); o.castShadow = false; } else { const m = this.floorMat(o.userData.floor); if (m) { o.material = m; o.castShadow = false; } } }
      const m = o.material as any; if (m?.color && !m.map && m.transparent && m.opacity < 0.95 && m.opacity > 0.5 && m.color.b > 0.4 && m.color.b > m.color.r * 3 && !m.transmission && !(m.metalness > 0.5)) { o.material = this.waterMat(); o.castShadow = false; pools.push(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())); }
    });
    for (const p of pools.slice(0, 4)) { const l = new THREE.PointLight('#4fc3ff', 0, 7, 1.6); l.position.set(p.x, p.y + 0.05, p.z); v.scene.add(l); this.lights.push(l); }
    // warm glow from the house at night: a few lights inside, near the middle of each indoor area
    const rooms: THREE.Vector3[] = []; v.model.traverse((o: any) => { if (o.isMesh && o.userData?.kind === 'room' && !/grass|mulch|rock|soil|pavers|concrete|travertine|stamped|pool/.test(o.userData.floor)) rooms.push(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())); });
    for (const p of rooms.slice(0, 6)) { const l = new THREE.PointLight('#ffc27a', 0, 9, 1.4); l.position.set(p.x, 2.2, p.z); v.scene.add(l); this.lights.push(l); }
    // window-portal bounce: a soft warm light just inside each window / glass door (interior side)
    const P = store.p; const inner = P.rooms.filter(r => !r.outdoor && r.pts.length >= 3).map(r => roomOutline(r)); let nW = 0;
    for (const w of P.walls) { if (nW >= 8) break; const d = wallDir(w); const n = { x: -d.y, y: d.x };
      for (const o of wallOpenings(P, w)) { if (nW >= 8 || !(o.kind === 'window' || o.kind === 'slider')) continue; const c = { x: w.a.x + d.x * o.t, y: w.a.y + d.y * o.t };
        for (const s of [1, -1]) { const q = { x: c.x + n.x * 0.7 * s, y: c.y + n.y * 0.7 * s }; if (!inner.some(pl => pointInPoly(q, pl))) continue; const l = new THREE.PointLight('#ffe6c4', 0, 4.5, 2); l.position.set(q.x, Math.min(w.height - 0.3, o.sill + o.height * 0.6), q.y); l.userData.portal = true; v.scene.add(l); this.lights.push(l); nW++; break; } } }
    if (v.dollhouse) this.syncSheet();
    this.setTime(this.time);
  }
  /** 0 = midday, 0.5 = sunset, 1 = night. */
  setTime(t: number) {
    this.time = t; const v = this.v; const day = 1 - THREE.MathUtils.smoothstep(t, 0.35, 0.85); const night = THREE.MathUtils.smoothstep(t, 0.5, 0.9);
    v.sun.intensity = 0.05 + 1.8 * day; v.sun.color.set(t > 0.35 && t < 0.75 ? '#ffb070' : '#fff6e8'); v.hemi.intensity = 0.08 + 0.35 * day;
    (v.scene as any).environmentIntensity = 0.05 + 0.6 * day; (v.scene as any).backgroundIntensity = 0.04 + 0.96 * day; v.renderer.toneMappingExposure = 0.85 + 0.35 * night;
    for (const l of this.lights) l.intensity = l.userData.portal ? 1.6 + 2.2 * night : (l.color.getHex() === 0x4fc3ff ? 18 : 10) * night + (l.color.getHex() === 0x4fc3ff ? 0 : 1.2 * day);
    v.renderer.toneMappingExposure = (0.95 + 0.45 * night) * ((store.p as any).style?.exposure || 1); v.hemi.color.set(t > 0.35 && t < 0.75 ? '#ffe2c0' : '#fff4e2'); v.hemi.groundColor.set('#b8a58a');
  }
  setMood(m: Mood) { this.mood = m; this.setTime(MOOD_T[m]); }
  private setupComposer() {
    const v = this.v; if (this.composer) return; const R = v.renderer; const sz = R.getSize(new THREE.Vector2()); const small = Math.min(sz.x, sz.y) < 700 || matchMedia('(pointer: coarse)').matches;
    const comp = new EffectComposer(R); comp.setPixelRatio(small ? 1 : Math.min(R.getPixelRatio(), 1.5)); comp.setSize(sz.x, sz.y);
    comp.addPass(new RenderPass(v.scene, v.camera)); const g = new GTAOPass(v.scene, v.camera, sz.x, sz.y); g.blendIntensity = 0.8; (g as any).updateGtaoMaterial?.({ radius: 0.45, distanceExponent: 1.5, thickness: 1, scale: 1, samples: small ? 8 : 16 }); comp.addPass(g); comp.addPass(new OutputPass());
    this.composer = comp; this.gtao = g; v.renderFn = () => { if (this.ao && this.composer) this.composer.render(); else v.renderer.render(v.scene, v.camera); };
    v.sizeHook = (w, h) => { const pr = v.renderer.getPixelRatio(); this.composer?.setPixelRatio(pr === 1 ? 1 : (small ? 1 : Math.min(pr, 1.5))); this.composer?.setSize(w / pr, h / pr); };
    new ResizeObserver(() => { if (!this.composer) return; const s2 = v.renderer.getSize(new THREE.Vector2()); this.composer.setSize(s2.x, s2.y); }).observe(v.host);
  }
  /** Blueprint dollhouse: plan sheet on a drafting table, roof and ceilings off, white wall caps. */
  setDollhouse(on: boolean, quiet = false) {
    const v = this.v; if (v.dollhouse === on && !quiet) return; v.dollhouse = on;
    if (!on) { if (this.sheet) { v.scene.remove(this.sheet); disposeSheet(this.sheet); this.sheet = null; } if (!quiet) { v.ground.visible = true; if (this.sky) v.scene.background = this.sky; if (v.aerial) v.aerial.visible = true; } v.needsBuild = true; return; }
    v.ground.visible = false; if (v.aerial) v.aerial.visible = false; v.scene.background = new THREE.Color('#e9e2d6'); v.needsBuild = true;
  }
  syncSheet() { const v = this.v; if (this.sheet) { v.scene.remove(this.sheet); disposeSheet(this.sheet); } this.sheet = buildSheet(store.p, v.renderer); v.scene.add(this.sheet); v.ground.visible = false; }
  tick(dt: number) { if (this.water?.normalMap) { this.water.normalMap.offset.x += dt * 0.02; this.water.normalMap.offset.y += dt * 0.013; } }
}
