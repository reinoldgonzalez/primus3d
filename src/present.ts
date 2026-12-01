// Presentation look for showing customers: real sky (HDRI), soft sun shadows, real-looking ground/paver/grass textures,
// moving pool water and a day → night slider with pool and house lights. All assets are CC0 / MIT and self-hosted (public/pbr).
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import type { View3D } from './view3d';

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
  private saved: any = null;
  constructor(public v: View3D) {}
  private tex(name: string, kind: 'c' | 'n' | 'r', size: number) {
    const t = this.loader.load(`${BASE}pbr/${name}_${kind}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / size, 1 / size); t.anisotropy = 8;
    if (kind === 'c') t.colorSpace = THREE.SRGBColorSpace; return t;
  }
  floorMat(floor: string): THREE.Material | null {
    const P = PBR[floor]; if (!P) return null; if (this.mats.has(floor)) return this.mats.get(floor)!; const f = FILE[floor] || floor;
    const m = new THREE.MeshStandardMaterial({ map: this.tex(f, 'c', P.size), normalMap: this.tex(f, 'n', P.size), roughnessMap: this.tex(f, 'r', P.size), roughness: 1, color: P.tint || '#ffffff', side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 });
    this.mats.set(floor, m); return m;
  }
  waterMat() {
    if (this.water) return this.water; const n = this.loader.load(`${BASE}pbr/waternormals.jpg`); n.wrapS = n.wrapT = THREE.RepeatWrapping; n.repeat.set(0.35, 0.35);
    this.water = new THREE.MeshPhysicalMaterial({ color: '#2a9fd6', roughness: 0.05, metalness: 0, transmission: 0, normalMap: n, normalScale: new THREE.Vector2(0.6, 0.6), clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.92, envMapIntensity: 1.4 });
    return this.water;
  }
  async enable() {
    if (this.on) return; const v = this.v; this.on = true;
    this.saved = { bg: v.scene.background, dims: v.showDims, groundMat: v.ground.material, grid: v.grid.visible };
    v.renderer.shadowMap.enabled = true; v.renderer.shadowMap.type = THREE.PCFSoftShadowMap; v.renderer.toneMapping = THREE.ACESFilmicToneMapping;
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
      if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true;
      if (o.userData?.kind === 'room' && o.userData.floor) { if (o.userData.floor === 'pool') { o.material = this.waterMat(); o.castShadow = false; } else { const m = this.floorMat(o.userData.floor); if (m) { o.material = m; o.castShadow = false; } } }
      const m = o.material as any; if (m?.color && !m.map && m.transparent && m.opacity < 0.95 && m.opacity > 0.5 && m.color.b > 0.4 && m.color.b > m.color.r * 3 && !m.transmission && !(m.metalness > 0.5)) { o.material = this.waterMat(); o.castShadow = false; pools.push(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())); }
    });
    for (const p of pools.slice(0, 4)) { const l = new THREE.PointLight('#4fc3ff', 0, 7, 1.6); l.position.set(p.x, p.y + 0.05, p.z); v.scene.add(l); this.lights.push(l); }
    // warm glow from the house at night: a few lights inside, near the middle of each indoor area
    const rooms: THREE.Vector3[] = []; v.model.traverse((o: any) => { if (o.isMesh && o.userData?.kind === 'room' && !/grass|mulch|rock|soil|pavers|concrete|travertine|stamped|pool/.test(o.userData.floor)) rooms.push(new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3())); });
    for (const p of rooms.slice(0, 6)) { const l = new THREE.PointLight('#ffc27a', 0, 9, 1.4); l.position.set(p.x, 2.2, p.z); v.scene.add(l); this.lights.push(l); }
    this.setTime(this.time);
  }
  /** 0 = midday, 0.5 = sunset, 1 = night. */
  setTime(t: number) {
    this.time = t; const v = this.v; const day = 1 - THREE.MathUtils.smoothstep(t, 0.35, 0.85); const night = THREE.MathUtils.smoothstep(t, 0.5, 0.9);
    v.sun.intensity = 0.05 + 1.8 * day; v.sun.color.set(t > 0.35 && t < 0.75 ? '#ffb070' : '#fff6e8'); v.hemi.intensity = 0.08 + 0.35 * day;
    (v.scene as any).environmentIntensity = 0.05 + 0.6 * day; (v.scene as any).backgroundIntensity = 0.04 + 0.96 * day; v.renderer.toneMappingExposure = 0.85 + 0.35 * night;
    for (const l of this.lights) l.intensity = (l.color.getHex() === 0x4fc3ff ? 18 : 10) * night;
  }
  tick(dt: number) { if (this.water?.normalMap) { this.water.normalMap.offset.x += dt * 0.02; this.water.normalMap.offset.y += dt * 0.013; } }
}
