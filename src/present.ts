// Presentation look for showing customers: real sky (HDRI), soft sun shadows, real-looking ground/paver/grass textures,
// moving pool water and a day → night slider with pool and house lights. All assets are CC0 / MIT and self-hosted (public/pbr).
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { solarPosition, sliderToHour, type Season } from './solar';
import type { View3D } from './view3d';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { CAT_BY_KEY } from './catalog';
import { store, roomOutline, pointInPoly, wallDir, wallOpenings, polyArea, polyCentroid } from './model';
import { styleTint } from './styles';
import { buildSheet, disposeSheet } from './dollhouse';
export type Mood = 'day' | 'golden' | 'evening' | 'night';
export const MOOD_T: Record<Mood, number> = { day: 0.12, golden: 0.5, evening: 0.86, night: 1 };
/** Placed fixtures that become real lights at dusk / night: [light colour, height factor of the item, reach m] */
export const FIXTURES: Record<string, [string, number, number]> = { 'path-light': ['#ffd9a0', 0.9, 3.5], bollard: ['#ffd9a0', 0.9, 4], uplight: ['#ffe2b0', 1.2, 6], 'string-lights': ['#ffcf88', 0.85, 6], 'pergola-lights': ['#ffcf88', 0.8, 7], 'pool-light': ['#5fd0ff', 0.5, 5], lantern: ['#ffc27a', 0.7, 4], flood: ['#f4f6ff', 0.9, 9], postlight: ['#ffd9a0', 0.92, 5], chandelier: ['#ffd8a0', 0.3, 6], pendant: ['#ffd8a0', 0.3, 4], can: ['#fff0d8', 0, 4], 'can-grid': ['#fff0d8', 0, 6], sconce: ['#ffd8a0', 0.6, 3], 'entry-pillars': ['#ffc27a', 1, 5], 'patio-heater': ['#ff8a3c', 0.75, 3.5], 'lit-mirror': ['#fff1cf', 0.5, 2.5] };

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
  private texCache = new Map<string, THREE.Texture>(); private groundMat: THREE.MeshStandardMaterial | null = null; private ro: ResizeObserver | null = null; private sheetKey = '';
  private ctr = new THREE.Vector3(); private rad = 12; private dusk: THREE.Texture | null = null; private nightSky: THREE.Texture | null = null; stars: THREE.Points | null = null; private hasWater = false; private depthTex: THREE.CanvasTexture | null = null; season: Season = 'equinox'; private procSky: Sky | null = null; private clouds: THREE.Mesh | null = null; private moonDisc: THREE.Mesh | null = null; solarLabel = '';
  bloom: UnrealBloomPass | null = null; private caustic: THREE.CanvasTexture | null = null; private flowTex: THREE.CanvasTexture | null = null; private glowTex: THREE.CanvasTexture | null = null; private bulbs: { m: THREE.MeshStandardMaterial; k: number }[] = []; private decals: THREE.Mesh[] = []; fixtureLights = 0;
  constructor(public v: View3D) {}
  private tex(name: string, kind: 'c' | 'n' | 'r', size: number) {
    const key = name + kind + size; const hit = this.texCache.get(key); if (hit) return hit;
    const t = this.loader.load(`${BASE}pbr/${name}_${kind}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / size, 1 / size); t.anisotropy = 8;
    if (kind === 'c') t.colorSpace = THREE.SRGBColorSpace; this.texCache.set(key, t); return t;
  }
  floorMat(floor: string): THREE.Material | null {
    const P = PBR[floor]; if (!P) return null; const tint = styleTint(store.p, floor) || P.tint; const mk = floor + '|' + (tint || ''); if (this.mats.has(mk)) return this.mats.get(mk)!; const f = FILE[floor] || floor;
    const m = new THREE.MeshStandardMaterial({ map: this.tex(f, 'c', P.size), normalMap: this.tex(f, 'n', P.size), roughnessMap: this.tex(f, 'r', P.size), roughness: 1, color: tint || '#ffffff', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }); m.userData.keep = true;
    this.mats.set(mk, m); return m;
  }
  waterMat() {
    if (this.water) return this.water; const n = this.loader.load(`${BASE}pbr/waternormals.jpg`); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.repeat.set(0.35, 0.35);
    this.water = new THREE.MeshPhysicalMaterial({ color: '#2194cc', roughness: 0.04, metalness: 0, transmission: 0, normalMap: n, normalScale: new THREE.Vector2(0.65, 0.65), clearcoat: 1, clearcoatRoughness: 0.04, reflectivity: 1, transparent: true, opacity: 0.58, envMapIntensity: 2.2, depthWrite: false, sheen: 0.65, sheenColor: new THREE.Color('#d8f3ff'), ior: 1.33, specularIntensity: 1 }); this.water.userData.keep = true;
    return this.water;
  }
  async enable() {
    if (this.on) return; const v = this.v; this.on = true;
    this.saved = { bg: v.scene.background, dims: v.showDims, groundMat: v.ground.material, grid: v.grid.visible, aerial: v.aerial ? v.aerial.visible : true };
    v.renderer.shadowMap.enabled = true; v.renderer.shadowMap.autoUpdate = false; v.renderer.shadowMap.needsUpdate = true; v.renderer.shadowMap.type = THREE.PCFShadowMap; v.renderer.toneMapping = THREE.AgXToneMapping; this.setupComposer();
    v.sun.castShadow = true; v.sun.shadow.mapSize.set(2048, 2048); v.sun.shadow.bias = -0.0005; v.sun.shadow.normalBias = 0.02; v.sun.shadow.radius = 3;
    v.showDims = false; v.grid.visible = false;
    if (!this.groundMat) this.groundMat = new THREE.MeshStandardMaterial({ map: this.tex('grass', 'c', 2.5), normalMap: this.tex('grass', 'n', 2.5), roughness: 1, color: '#d8e8c8' });
    v.ground.material = this.groundMat; v.ground.receiveShadow = true;
    // PlaneGeometry UVs are 0..1: scale to meters
    for (const k of ['map', 'normalMap'] as const) { const t = (v.ground.material as any)[k] as THREE.Texture; t.repeat.set(400 / 2.5, 400 / 2.5); }
    v.onBuilt = () => this.decorate(); v.onTick = dt => this.tick(dt); v.isAnimating = () => this.on && this.hasWater;
    if (!this.sky) { try { const hdr = await new HDRLoader().loadAsync(`${BASE}pbr/sky.hdr`); hdr.mapping = THREE.EquirectangularReflectionMapping; this.sky = hdr; const pm = new THREE.PMREMGenerator(v.renderer); this.env = pm.fromEquirectangular(hdr).texture; pm.dispose(); } catch (e) { console.warn('sky', e); } }
    if (!this.on) return;
    if (this.sky) { v.scene.background = this.sky; v.scene.environment = this.env; }
    this.setTime(this.time); v.needsBuild = true;
  }
  disable() {
    if (!this.on) return; const v = this.v; this.on = false; const s = this.saved;
    v.renderer.shadowMap.enabled = false; v.sun.castShadow = false; v.renderer.toneMapping = THREE.NoToneMapping; v.renderer.toneMappingExposure = 1;
    v.scene.background = s.bg; v.scene.environment = null; v.showDims = s.dims; v.grid.visible = s.grid; v.ground.material = s.groundMat;
    this.setDollhouse(false, true); v.ground.visible = true; if (v.aerial) v.aerial.visible = s.aerial !== false; v.presenting = false;
    v.renderFn = null; v.sizeHook = null; this.ro?.disconnect(); this.ro = null; this.gtao?.dispose(); this.bloom?.dispose(); if (this.stars) { this.stars.parent?.remove(this.stars); this.stars.geometry.dispose(); (this.stars.material as THREE.Material).dispose(); this.stars = null; } this.caustic?.dispose(); this.caustic = null; this.flowTex?.dispose(); this.flowTex = null; this.bloom = null; this.composer?.renderTarget1.dispose(); this.composer?.renderTarget2.dispose(); this.composer?.dispose(); this.composer = null; this.gtao = null; v.hemi.color.set(0xffffff); v.hemi.groundColor.set(0x8d8a80);
    v.sun.intensity = 1.4; v.hemi.intensity = 1.6; if (this.procSky) this.procSky.visible = false; if (this.clouds) this.clouds.visible = false; if (this.moonDisc) this.moonDisc.visible = false; if (this.stars) this.stars.visible = false; v.renderer.shadowMap.autoUpdate = true; v.onBuilt = null; v.onTick = null; v.isAnimating = null; this.hasWater = false; this.clearLights(); v.needsBuild = true; v.requestRender(3);
  }
  private clearLights() { for (const l of this.lights) l.parent?.remove(l); this.lights = []; for (const d of this.decals) { d.parent?.remove(d); d.geometry.dispose(); (d.material as THREE.Material).dispose(); } this.decals = []; this.bulbs = []; }
  /** Scrolling caustic shimmer (procedural, tiles seamlessly) for pool floors. */
  private causticTex() { if (this.caustic) return this.caustic; const N = 256, cv = document.createElement('canvas'); cv.width = cv.height = N; const g = cv.getContext('2d')!; g.fillStyle = '#4aa9cf'; g.fillRect(0, 0, N, N);
    const img = g.getImageData(0, 0, N, N); const d = img.data; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N * Math.PI * 2, v = y / N * Math.PI * 2; let c = 0; for (let k = 1; k <= 3; k++) c += Math.abs(Math.sin(u * k * 2 + Math.sin(v * 3 + k) * 1.6) + Math.sin(v * k * 2 + Math.cos(u * 3 - k) * 1.6)); c = Math.pow(Math.max(0, 1 - c / 3.2), 3); const q = (y * N + x) * 4; d[q] = Math.min(255, d[q] + c * 210); d[q + 1] = Math.min(255, d[q + 1] + c * 195); d[q + 2] = Math.min(255, d[q + 2] + c * 155); }
    g.putImageData(img, 0, 0); const t = new THREE.CanvasTexture(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(0.5, 0.5); t.colorSpace = THREE.SRGBColorSpace; t.userData.keep = true; this.caustic = t; return t; }
  private flowMat() { if (!this.flowTex) { const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128; const g = cv.getContext('2d')!; for (let x = 0; x < 64; x++) { const a = 0.35 + 0.45 * Math.abs(Math.sin(x * 0.7) * Math.cos(x * 0.23)); g.fillStyle = `rgba(225,245,255,${a})`; g.fillRect(x, 0, 1, 128); } for (let k = 0; k < 40; k++) { g.fillStyle = 'rgba(255,255,255,0.8)'; g.fillRect((k * 37) % 64, (k * 53) % 128, 1, 6 + (k % 5) * 3); } this.flowTex = new THREE.CanvasTexture(cv); this.flowTex.wrapS = this.flowTex.wrapT = THREE.RepeatWrapping; this.flowTex.colorSpace = THREE.SRGBColorSpace; this.flowTex.userData.keep = true; }
    const m = new THREE.MeshStandardMaterial({ map: this.flowTex, transparent: true, opacity: 0.93, roughness: 0.1, depthWrite: false, emissive: new THREE.Color('#9fdcff'), emissiveIntensity: 0.12 }); return m; }
  /** Darker deep-end in the middle of the pool floor (reads as depth under the water). */
  private depthGrad() { if (this.depthTex) return this.depthTex; const cv = document.createElement('canvas'); cv.width = cv.height = 128; const g = cv.getContext('2d')!; const gr = g.createRadialGradient(64, 64, 4, 64, 64, 64); gr.addColorStop(0, 'rgba(3,30,62,0.68)'); gr.addColorStop(0.58, 'rgba(4,38,70,0.34)'); gr.addColorStop(1, 'rgba(4,38,70,0)'); g.fillStyle = gr; g.fillRect(0, 0, 128, 128); this.depthTex = new THREE.CanvasTexture(cv); this.depthTex.colorSpace = THREE.SRGBColorSpace; this.depthTex.userData.keep = true; return this.depthTex; }
  private glowDecal() { if (this.glowTex) return this.glowTex; const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!; const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); this.glowTex = new THREE.CanvasTexture(cv); return this.glowTex; }
  /** A real phone / tablet (touch-first device), not just a small window. */
  private isSmall() { return isMobileDevice(); }
  /** Placed light fixtures → warm point lights (capped) + soft additive light pools on the ground; bulbs glow at night. */
  private fixtures() { const v = this.v; let n = 0;
    const list = store.p.objects.filter(o => !o.hidden && FIXTURES[o.kind]); for (const o of list) { const [col, hf, reach] = FIXTURES[o.kind]; const it = CAT_BY_KEY[o.kind]; const wh = (store.p.walls[0]?.height || 2.75);
      const y = it?.ceiling ? wh - 0.15 : o.elev + o.h * hf; const outdoorish = !it?.ceiling && !['chandelier', 'pendant', 'sconce', 'lit-mirror'].includes(o.kind);
      { const l = new THREE.PointLight(col, 0, reach * (o.kind === 'can-grid' ? 1.4 : 1), 2); l.position.set(o.x, Math.max(0.15, y), o.y); l.userData.fixture = true; l.userData.poolish = /pool|spa|fountain|water|koi|sheer/.test(o.kind); v.scene.add(l); this.lights.push(l); n++; }
      if (outdoorish) { const r = Math.min(4, reach * 0.55); const dm = new THREE.MeshBasicMaterial({ map: this.glowDecal(), color: col, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, opacity: 0 }); const dc = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, r * 2), dm); dc.rotation.x = -Math.PI / 2; dc.position.set(o.x, o.elev + 0.03, o.y); dc.userData.decal = true; dc.renderOrder = 2; v.scene.add(dc); this.decals.push(dc); } }
    // one budget for every night light (pool, fixtures, room glow, window bounce): pool lights first, then the fixtures nearest the camera
    const cap = this.isSmall() ? 6 : 16; const cam = v.camera.position; const pri = (l: THREE.PointLight) => l.userData.pool || l.userData.poolish ? 0 : l.userData.fixture ? 1 + l.position.distanceTo(cam) / 1000 : l.userData.room ? 3 : 4;
    const keep = [...this.lights].sort((a, b) => pri(a) - pri(b)); for (const l of keep.slice(cap)) l.parent?.remove(l); this.lights = keep.slice(0, cap); n = this.lights.filter(l => l.userData.fixture).length;
    this.fixtureLights = n;
    v.model.traverse((o: any) => { const m = o.material; if (!o.isMesh || !m || Array.isArray(m) || !m.emissive) return; if (m.userData.bulb || m.emissiveIntensity >= 0.9) { if (m.userData.baseE === undefined) m.userData.baseE = m.emissiveIntensity; this.bulbs.push({ m, k: m.userData.baseE }); } }); }
  /** After each 3D rebuild: textures, shadows, water, lights. */
  decorate() {
    const v = this.v; const box = new THREE.Box3().setFromObject(v.model); const c = box.getCenter(new THREE.Vector3()); const r = Math.max(8, box.getSize(new THREE.Vector3()).length() / 2);
    const cam = v.sun.shadow.camera; cam.left = cam.bottom = -r; cam.right = cam.top = r; cam.near = 0.5; cam.far = 4 * r + 40; cam.updateProjectionMatrix();
    this.ctr.copy(c); this.rad = r; v.sun.target.position.copy(c);
    this.clearLights(); this.hasWater = false; const pools: THREE.Vector3[] = []; const P = store.p; const inner = P.rooms.filter(r => !r.outdoor && r.pts.length >= 3).map(r => roomOutline(r));
    const indoor = (q: THREE.Vector3) => inner.some(pl => pointInPoly({ x: q.x, y: q.z }, pl));
    v.model.traverse((o: any) => {
      if (!o.isMesh) return; if (o.userData?.contact) { o.castShadow = false; o.receiveShadow = false; return; } o.castShadow = true; o.receiveShadow = true;
      if (o.userData?.kind === 'room' && o.userData.floor) { if (o.userData.floor === 'pool') { o.material = this.waterMat(); o.castShadow = false; this.hasWater = true; } else { const m = this.floorMat(o.userData.floor); if (m) { o.material = m; o.castShadow = false; } } }
      if (o.material?.userData?.poolFloor) { this.hasWater = true; o.material = new THREE.MeshStandardMaterial({ map: this.causticTex(), roughness: 0.55, emissive: new THREE.Color('#0b3550'), emissiveIntensity: 0 }); o.material.userData.causticFloor = true; o.castShadow = false; const bb = new THREE.Box3().setFromObject(o), sz = bb.getSize(new THREE.Vector3()), cc = bb.getCenter(new THREE.Vector3()); if (sz.x > 0.5 && sz.z > 0.5) { const dm = new THREE.MeshBasicMaterial({ map: this.depthGrad(), transparent: true, depthWrite: false, opacity: 0.75 }); const dc = new THREE.Mesh(new THREE.PlaneGeometry(sz.x, sz.z), dm); dc.rotation.x = -Math.PI / 2; dc.position.set(cc.x, bb.max.y + 0.006, cc.z); dc.userData.depth = true; dc.renderOrder = 1; v.scene.add(dc); this.decals.push(dc); } }
      if (o.material?.userData?.flow) { o.material = this.flowMat(); o.castShadow = false; this.hasWater = true; }
      const m = o.material as any; if (m?.transparent && m.opacity < 0.95) { m.depthWrite = false; o.castShadow = false; }
      if (m?.color && !m.map && m.transparent && m.opacity < 0.95 && m.opacity > 0.5 && m.color.b > 0.4 && m.color.b > m.color.r * 3 && !m.transmission && !(m.metalness > 0.5)) { const pc = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()); if (!indoor(pc)) { o.material = this.waterMat(); o.castShadow = false; this.hasWater = true; pools.push(pc); } }
    });
    for (const p of pools.slice(0, 4)) { const l = new THREE.PointLight('#4fc3ff', 0, 6, 2); l.position.set(p.x, p.y - 0.35, p.z); l.userData.pool = true; v.scene.add(l); this.lights.push(l); }
    // warm glow from the house at night: a few lights inside, near the middle of each indoor area
    const rooms = P.rooms.filter(r => !r.outdoor && r.pts.length >= 3 && !/grass|mulch|rock|soil|pavers|concrete|travertine|stamped|pool/.test((r as any).floor || '')).map(r => ({ r, o: roomOutline(r) })).sort((a, b) => polyArea(b.o) - polyArea(a.o)).slice(0, 6);
    for (const { o } of rooms) { let q = polyCentroid(o); if (!pointInPoly(q, o)) q = o[0]; const l = new THREE.PointLight('#ffc27a', 0, 7, 2); l.position.set(q.x, 2.1, q.y); l.userData.room = true; v.scene.add(l); this.lights.push(l); }
    // window-portal bounce: a soft warm light just inside each window / glass door (interior side)
    let nW = 0;
    for (const w of P.walls) { if (nW >= 6) break; const d = wallDir(w); const n = { x: -d.y, y: d.x };
      for (const o of wallOpenings(P, w)) { if (nW >= 6 || !(o.kind === 'window' || o.kind === 'slider')) continue; const c = { x: w.a.x + d.x * o.t, y: w.a.y + d.y * o.t };
        for (const s of [1, -1]) { const q = { x: c.x + n.x * 0.7 * s, y: c.y + n.y * 0.7 * s }; if (!inner.some(pl => pointInPoly(q, pl))) continue; const l = new THREE.PointLight('#ffe6c4', 0, 3.5, 2); l.position.set(q.x, Math.min(w.height - 0.3, o.sill + o.height * 0.6), q.y); l.userData.portal = true; v.scene.add(l); this.lights.push(l); nW++; break; } } }
    this.fixtures();
    if (v.dollhouse) this.syncSheet();
    v.renderer.shadowMap.needsUpdate = true;
    this.setTime(this.time);
  }
  /** 0 = midday, 0.5 = golden hour (low warm sun), 1 = night. The sun really moves: high in the south-east at midday, low in the west at golden hour. */
  setTime(t: number) {
    this.time = t; const v = this.v; const day = 1 - THREE.MathUtils.smoothstep(t, 0.4, 0.8); const night = THREE.MathUtils.smoothstep(t, 0.55, 0.9); const gold = Math.max(0, 1 - Math.abs(t - 0.5) / 0.22);
    const sol = solarPosition(sliderToHour(t), this.season); this.solarLabel = sol.label;
    const elev = Math.max(0.10, sol.alt), az = sol.az;
    const D = this.rad * 2 + 20, c = this.ctr;
    v.sun.position.set(c.x + Math.sin(az) * Math.cos(elev) * D, c.y + Math.sin(elev) * D, c.z - Math.cos(az) * Math.cos(elev) * D); v.sun.target.position.copy(c); v.sun.target.updateMatrixWorld();
    v.renderer.shadowMap.needsUpdate = true;
    const deep = THREE.MathUtils.smoothstep(t, 0.91, 0.99);
    const dusk = Math.max(0, night * (1 - deep)); // Evening: warm amber dusk, clearly lighter than deep Night
    const moon = deep; // Night: cool moonlight fill so silhouettes stay legible
    v.sun.intensity = 0.04 + 2.4 * day * (1 - 0.25 * gold) + 0.42 * dusk + 0.22 * moon;
    v.sun.color.set(moon > 0.5 ? '#9ec0ff' : dusk > 0.25 ? '#ff8e4d' : gold > 0.15 ? '#ffa860' : '#fff6e8');
    v.hemi.intensity = 0.12 + 0.45 * day + 0.18 * dusk + 0.10 * moon;
    (v.scene as any).environmentIntensity = 0.08 + 0.7 * day * (1 - 0.3 * gold) + 0.18 * dusk + 0.04 * moon;
    (v.scene as any).backgroundIntensity = night > 0.3 ? 1 : 0.35 + 0.65 * day;
    const dh = !!v.dollhouse;
    if (!dh) {
      if (deep > 0.5) {
        if (this.procSky) this.procSky.visible = false;
        if (this.clouds) this.clouds.visible = false;
        v.scene.background = this.nightBg();
        this.starField().visible = true;
        this.ensureMoon().visible = true;
      } else {
        if (this.stars) this.stars.visible = false;
        if (this.moonDisc) this.moonDisc.visible = false;
        const ps = this.ensureProcSky(); ps.visible = true;
        const u = ps.material.uniforms;
        u['turbidity'].value = 3.5 + 5.5 * gold + 4.0 * dusk;
        u['rayleigh'].value = 1.6 + 1.8 * gold + 0.8 * dusk;
        u['mieCoefficient'].value = 0.004 + 0.012 * gold;
        u['mieDirectionalG'].value = 0.82;
        const skyElev = Math.max(0.015, THREE.MathUtils.lerp(Math.max(0.18, sol.alt), 0.025, Math.max(gold * 0.7, dusk)));
        u['sunPosition'].value.set(Math.sin(az) * Math.cos(skyElev), Math.sin(skyElev), -Math.cos(az) * Math.cos(skyElev));
        v.scene.background = night > 0.3 ? this.duskSky() : (this.sky || new THREE.Color('#c8ddf0'));
        const cl = this.ensureClouds(); cl.visible = true;
        const cm = cl.material as THREE.MeshBasicMaterial;
        cm.color.set(dusk > 0.3 ? '#f4a878' : gold > 0.25 ? '#ffe0b8' : '#ffffff');
        cm.opacity = Math.max(0.08, 0.42 * (1 - 0.65 * dusk));
      }
    } else {
      if (this.procSky) this.procSky.visible = false;
      if (this.clouds) this.clouds.visible = false;
      if (this.stars) this.stars.visible = false;
      if (this.moonDisc) this.moonDisc.visible = false;
    }
    const lightK = Math.max(sol.afterSunset ? 0.65 : 0, 0.55 * dusk + 1.0 * moon);
    for (const l of this.lights) { l.intensity = l.userData.fixture ? 4.5 * lightK : l.userData.portal ? 0.5 * day + 2.4 * lightK : l.userData.pool ? 4.8 * lightK : 6.5 * lightK + 0.6 * day; l.visible = l.intensity > 0.01; }
    for (const d of this.decals) { if (d.userData.depth) continue; const op = dh ? 0 : 0.55 * Math.max(night, sol.afterSunset ? 0.55 : 0); (d.material as THREE.MeshBasicMaterial).opacity = op; d.visible = op > 0.01; }
    (v as any).keepEmissive = night > 0.35 || sol.afterSunset;
    for (const b of this.bulbs) b.m.emissiveIntensity = b.k * (0.35 + 2.2 * Math.max(night, sol.afterSunset ? 0.6 : 0));
    if (this.bloom) { this.bloom.enabled = (night > 0.35 || sol.afterSunset) && !dh; this.bloom.strength = 0.22 + 0.12 * deep; }
    v.renderer.toneMappingExposure = (1.28 - 0.18 * gold * day + 0.1 * night) * ((store.p as any).style?.exposure || 1); v.hemi.color.set(moon > 0.5 ? '#8aa4d6' : dusk > 0.25 ? '#ffc494' : gold > 0.15 ? '#ffd8b0' : '#fff4e2'); v.hemi.groundColor.set(moon > 0.5 ? '#2a3448' : dusk > 0.25 ? '#6e5c52' : '#b8a58a'); v.requestRender(3);
  }
  /** Evening sky: deep blue overhead fading to a warm glow at the horizon (instead of a dimmed noon sky). */
  private duskSky() {
    if (this.dusk) return this.dusk; const cv = document.createElement('canvas'); cv.width = 4; cv.height = 256; const g = cv.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 0, 256);
    gr.addColorStop(0, '#182b5c'); gr.addColorStop(0.30, '#364d84'); gr.addColorStop(0.45, '#b87668'); gr.addColorStop(0.50, '#ffb46e'); gr.addColorStop(0.53, '#3a3440'); gr.addColorStop(1, '#141418'); g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
    const t = new THREE.CanvasTexture(cv); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; this.dusk = t; return t;
  }
  setSeason(s: Season) { this.season = s; this.setTime(this.time); }
  private ensureProcSky() {
    if (this.procSky) return this.procSky;
    const sk = new Sky(); sk.scale.setScalar(4500); sk.renderOrder = -20; sk.frustumCulled = false;
    this.v.scene.add(sk); this.procSky = sk; return sk;
  }
  private ensureClouds() {
    if (this.clouds) return this.clouds;
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const g = cv.getContext('2d')!;
    let seed = 42; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 42; i++) {
      const x = rnd() * 512, y = 18 + rnd() * 110, rx = 24 + rnd() * 58, ry = 8 + rnd() * 18;
      const gr = g.createRadialGradient(x, y, 2, x, y, rx);
      gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.22)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.save(); g.translate(x, y); g.scale(1, ry / rx); g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, Math.PI * 2); g.fill(); g.restore();
    }
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapS = THREE.RepeatWrapping;
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.BackSide, fog: false }); m.userData.keep = true;
    const dome = new THREE.Mesh(new THREE.SphereGeometry(260, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.48), m);
    dome.renderOrder = -15; dome.frustumCulled = false; dome.raycast = () => {};
    dome.onBeforeRender = (_r, _s, cam) => { dome.position.copy(cam.position); dome.updateMatrixWorld(); };
    this.v.scene.add(dome); this.clouds = dome; return dome;
  }
  private ensureMoon() {
    if (this.moonDisc) return this.moonDisc;
    const m = new THREE.MeshBasicMaterial({ color: '#e6eeff', fog: false, toneMapped: false }); m.userData.keep = true;
    const disc = new THREE.Mesh(new THREE.SphereGeometry(5.5, 16, 12), m);
    disc.renderOrder = -9; disc.frustumCulled = false; disc.raycast = () => {};
    disc.onBeforeRender = (_r, _s, cam) => { disc.position.set(cam.position.x - 120, cam.position.y + 135, cam.position.z - 160); disc.updateMatrixWorld(); };
    this.v.scene.add(disc); this.moonDisc = disc; return disc;
  }
  setMood(m: Mood) { this.mood = m; this.setTime(MOOD_T[m]); this.v.requestRender(3); }
  /** Night sky: deep navy with a faint horizon glow and a few stars (procedural). */
  private nightBg() { if (this.nightSky) return this.nightSky; const cv = document.createElement('canvas'); cv.width = 512; cv.height = 256; const g = cv.getContext('2d')!; const gr = g.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, '#03060f'); gr.addColorStop(0.4, '#0a1430'); gr.addColorStop(0.5, '#27304f'); gr.addColorStop(0.53, '#101218'); gr.addColorStop(1, '#08090c'); g.fillStyle = gr; g.fillRect(0, 0, 512, 256);
    const t = new THREE.CanvasTexture(cv); t.mapping = THREE.EquirectangularReflectionMapping; t.colorSpace = THREE.SRGBColorSpace; this.nightSky = t; return t; }
  /** Crisp stars: 1-2 px screen-space points on a far dome that follows the camera. */
  starField() { if (this.stars) return this.stars; const n = 1400, pos = new Float32Array(n * 3), col = new Float32Array(n * 3); let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
    for (let k = 0; k < n; k++) { const u = rnd() * Math.PI * 2, z = 0.06 + Math.pow(rnd(), 0.8) * 0.94, r = Math.sqrt(1 - z * z); pos.set([Math.cos(u) * r, z, Math.sin(u) * r], k * 3); const b = 0.45 + rnd() * 0.55; col.set([b, b, Math.min(1, b * 1.08)], k * 3); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const m = new THREE.PointsMaterial({ size: 1.6, sizeAttenuation: false, vertexColors: true, transparent: true, depthWrite: false, fog: false, toneMapped: false }); m.userData.keep = true;
    const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = -10; p.userData.stars = true; p.onBeforeRender = (_r, _s, cam) => { p.position.copy(cam.position); const R = (cam as THREE.PerspectiveCamera).far * 0.9; p.scale.setScalar(R); p.updateMatrixWorld(); };
    this.v.scene.add(p); this.stars = p; return p; }
  private setupComposer() {
    const v = this.v; if (this.composer) return; const R = v.renderer; const sz = R.getSize(new THREE.Vector2()); const small = Math.min(sz.x, sz.y) < 700 || matchMedia('(pointer: coarse)').matches;
    const rt = new THREE.WebGLRenderTarget(sz.x, sz.y, { type: THREE.HalfFloatType, samples: 4 }); // MSAA: crisp edges in Realistic
    const comp = new EffectComposer(R, rt); comp.setPixelRatio(small ? 1 : Math.min(R.getPixelRatio(), 1.5)); comp.setSize(sz.x, sz.y);
    comp.addPass(new RenderPass(v.scene, v.camera)); const g = new GTAOPass(v.scene, v.camera, sz.x, sz.y); g.blendIntensity = 0.8; (g as any).updateGtaoMaterial?.({ radius: 0.45, distanceExponent: 1.5, thickness: 1, scale: 1, samples: small ? 8 : 16 }); comp.addPass(g); const bl = new UnrealBloomPass(new THREE.Vector2(sz.x / 2, sz.y / 2), 0.28, 0.5, 0.85); bl.enabled = false; comp.addPass(bl); this.bloom = bl; comp.addPass(new OutputPass());
    // see-through things (screen cage, glass, water) must not cast AO halos or hide the interior
    const ov = (g as any)._overrideVisibility.bind(g); (g as any)._overrideVisibility = () => { ov(); v.scene.traverse((o: any) => { const m = o.material; if (o.isMesh && o.visible && m && !Array.isArray(m) && m.transparent && m.opacity < 0.95) { o.visible = false; (g as any)._visibilityCache.push(o); } }); };
    this.composer = comp; this.gtao = g; v.renderFn = () => { if (this.ao && this.composer && !v.interacting) this.composer.render(); else v.renderer.render(v.scene, v.camera); };
    v.sizeHook = (w, h) => { const pr = v.renderer.getPixelRatio(); this.composer?.setPixelRatio(pr === 1 ? 1 : (small ? 1 : Math.min(pr, 1.5))); this.composer?.setSize(w / pr, h / pr); };
    this.ro = new ResizeObserver(() => { if (!this.composer) return; const s2 = v.renderer.getSize(new THREE.Vector2()); this.composer.setSize(s2.x, s2.y); }); this.ro.observe(v.host);
  }
  /** Blueprint dollhouse: plan sheet on a drafting table, roof and ceilings off, white wall caps. */
  setDollhouse(on: boolean, quiet = false) {
    const v = this.v; if (v.dollhouse === on && !quiet) return; v.dollhouse = on;
    if (!on) { if (this.sheet) { v.scene.remove(this.sheet); disposeSheet(this.sheet); this.sheet = null; this.sheetKey = ''; } if (!quiet) { v.ground.visible = true; if (v.aerial) v.aerial.visible = true; this.setTime(this.time); } v.needsBuild = true; return; }
    v.ground.visible = false; if (v.aerial) v.aerial.visible = false; v.scene.background = new THREE.Color('#e9e2d6'); v.needsBuild = true;
  }
  /** Rebuild the paper only when the plan or title block changed (a 2048px canvas is costly). */
  syncSheet() { const v = this.v; const P: any = store.p; const key = hashStr(JSON.stringify([P.walls, P.rooms, P.objects, P.name, P.address, P.northDeg, P.units]));
    if (this.sheet && key === this.sheetKey) { if (!this.sheet.parent) v.scene.add(this.sheet); v.ground.visible = false; return; }
    if (this.sheet) { v.scene.remove(this.sheet); disposeSheet(this.sheet); } this.sheet = buildSheet(store.p, v.renderer); this.sheetKey = key; v.scene.add(this.sheet); v.ground.visible = false; }
  tick(dt: number) { if (this.water?.normalMap) { this.water.normalMap.offset.x += dt * 0.02; this.water.normalMap.offset.y += dt * 0.013; } if (this.caustic) { this.caustic.offset.x += dt * 0.025; this.caustic.offset.y = Math.sin(performance.now() / 2400) * 0.05; } if (this.flowTex) this.flowTex.offset.y += dt * 0.9; }
}

/** Phone / tablet by user agent or a touch-only pointer — a small desktop window still gets the desktop light budget. */
export function isMobileDevice() { const ua = navigator.userAgent || ''; return /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(ua) || (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches); }
function hashStr(s: string) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); }
