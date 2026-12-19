import * as THREE from 'three';
import { patternMat, meterUV } from './patterns';
import { openingParts } from './openings3d';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CSS2DRenderer, CSS2DObject } from 'three/examples/jsm/renderers/CSS2DRenderer.js';
import { store, visibleProject, Project, Wall, wallLen, wallDir, wallOpenings, FLOORS, dist, projectOnSeg, polyArea, polyCentroid, V3, uid } from './model';
import { fmtLen, fmtArea } from './units';
import { netOf, worldRings, localRings, isSurfaceObj } from './layers';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { loadScanObject } from './importers';
import { CAT_BY_KEY, MATS, syncSizeName } from './catalog';
import { roomOutline, pointInPoly, wallArc, wallPts } from './model';
let catalog3d: typeof import('./catalog3d') | null = null; let catalogLoading = false;
import { type Underlay, assetImage } from './plan';

export type Mode3D = 'orbit' | 'walk';
export type Tool3D = 'select' | 'measure' | 'calScan' | 'floorScan';
export interface Hooks3D { askDistance(m: number): Promise<number | null>; toast(msg: string): void; onScanUnderlay(u: Underlay | null): void }

let roof3d: typeof import('./roof3d') | null = null; let roofLoading = false; let cage3d: typeof import('./cage3d') | null = null; let cageLoading = false;
export class View3D {
  renderer: THREE.WebGLRenderer; scene = new THREE.Scene(); camera: THREE.PerspectiveCamera;
  controls: OrbitControls; labels: CSS2DRenderer;
  model = new THREE.Group(); handles = new THREE.Group(); scanHolder = new THREE.Group(); scanObj: THREE.Object3D | null = null; scanKey = ''; marks = new THREE.Group();
  mode: Mode3D = 'orbit'; lowWalls = false; tool: Tool3D = 'select'; active = false; showCeilings = false; showDims = true; cutScan = false; showHeaders = true; presenting = false; showRoof = false;
  ray = new THREE.Raycaster(); needsBuild = true; private pendA: THREE.Vector3 | null = null;
  // walk state
  private yaw = 0; private pitch = 0; private keys = new Set<string>(); private joy = { x: 0, y: 0 }; private lastT = 0;
  private drag: any = null;
  clipPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 2.4);
  /** presentation post-processing (AO) render + resize hook */ renderFn: (() => void) | null = null; sizeHook: ((w: number, h: number) => void) | null = null;
  dollhouse = false; eyeH = 1.6; walkSegs: { ax: number; ay: number; bx: number; by: number; r: number }[] = [];
  glide: { fx: number; fz: number; tx: number; tz: number; t: number; dur: number } | null = null; walkTarget: { x: number; z: number; stuck: number } | null = null;
  tour: { curve: THREE.CatmullRomCurve3; t: number; dur: number } | null = null; onWalkTick: (() => void) | null = null; onWallTap: ((kind: string, id: string, floor?: string) => void) | null = null;
  private dirty = 2; private renders = 0; private inCtrl = false; private lastAnimT = 0; interacting = false; isAnimating: (() => boolean) | null = null;
  requestRender(frames = 2) { if (frames > this.dirty) this.dirty = frames; }
  renderCount() { return this.renders; }
  getYaw() { return this.yaw; }
  renderFrame() { this.renders++; if (this.renderFn) this.renderFn(); else this.renderer.render(this.scene, this.camera); }

  constructor(public host: HTMLElement, public hooks: Hooks3D) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2)); this.renderer.localClippingEnabled = true;
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    host.appendChild(this.renderer.domElement); this.renderer.domElement.style.touchAction = 'none';
    this.renderer.domElement.addEventListener('webglcontextlost', e => { e.preventDefault(); }, false);
    this.renderer.domElement.addEventListener('webglcontextrestored', () => { this.needsBuild = true; this.resize(); }, false);
    this.labels = new CSS2DRenderer(); this.labels.domElement.className = 'labels3d'; host.appendChild(this.labels.domElement);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.05, 2000); this.camera.position.set(8, 9, 12);
    this.controls = new OrbitControls(this.camera, this.renderer.domElement); this.controls.enableDamping = true; this.controls.dampingFactor = 0.12; this.controls.zoomToCursor = true; this.controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.PAN, RIGHT: THREE.MOUSE.PAN }; this.controls.zoomSpeed = 1.2; this.controls.screenSpacePanning = true; this.controls.maxPolarAngle = Math.PI * 0.495;
    this.controls.target.set(0, 0, 0);
    this.controls.addEventListener('change', () => { if (!this.inCtrl) this.requestRender(2); });
    this.scene.background = new THREE.Color('#dfe7ee');
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x8d8a80, 1.6); this.scene.add(this.hemi);
    const sun = new THREE.DirectionalLight(0xffffff, 1.4); sun.position.set(10, 20, 8); this.scene.add(sun, sun.target); this.sun = sun;
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: '#cfd6c4', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2; ground.position.y = -0.005; ground.name = 'ground'; this.scene.add(ground); this.ground = ground;
    const grid = new THREE.GridHelper(200, 200 / 0.3048 | 0, 0xb7bfae, 0xc5ccbb); (grid.material as any).opacity = 0.35; (grid.material as any).transparent = true; grid.position.y = -0.003; this.scene.add(grid); this.grid = grid;
    this.scene.add(this.model, this.scanHolder, this.marks, this.handles);
    store.on(w => { if (w !== 'select') this.needsBuild = true; else this.highlight(); this.requestRender(2); });
    new ResizeObserver(() => this.resize()).observe(host);
    const el = this.renderer.domElement;
    el.addEventListener('pointerdown', e => { this.interacting = true; this.requestRender(3); if (e.pointerType === 'mouse') el.style.cursor = e.button === 0 ? 'grabbing' : 'move'; this.onDown(e); }); el.addEventListener('pointerup', () => { this.syncCursor(); this.requestRender(2); }); el.addEventListener('pointerenter', () => this.syncCursor()); el.addEventListener('wheel', () => { this.interacting = true; this.requestRender(4); }, { passive: true }); el.addEventListener('contextmenu', e => e.preventDefault());
     el.addEventListener('pointermove', e => { if (this.pointers.size || this.drag) this.requestRender(2); this.onMove(e); }); el.addEventListener('pointerup', e => { this.onUp(e); this.requestRender(2); });
    window.addEventListener('keydown', e => { if (this.active && this.mode === 'walk' && !(e.target as any)?.closest?.('input,textarea,select')) { this.keys.add(e.key.toLowerCase()); this.requestRender(2); } });
    window.addEventListener('keyup', e => this.keys.delete(e.key.toLowerCase()));
    this.renderer.setAnimationLoop(t => this.loop(t));
  }
  resize() { const r = this.host.getBoundingClientRect(); if (!r.width) return; this.renderer.setSize(r.width, r.height); this.labels.setSize(r.width, r.height); this.camera.aspect = r.width / r.height; this.camera.updateProjectionMatrix(); this.requestRender(2); }
  setActive(a: boolean) { this.active = a; if (a) { this.resize(); this.needsBuild = true; this.requestRender(3); } }

  // ------------- build model -------------
  aerial: THREE.Group | null = null; aerialKey = ''; hemi!: THREE.HemisphereLight; sun!: THREE.DirectionalLight; ground!: THREE.Mesh; grid!: THREE.GridHelper;
  onBuilt: (() => void) | null = null; onTick: ((dt: number) => void) | null = null;
  /** The aerial photo (or traced image) as the 3D ground, under the house; follows Hide/Show and the "on the 3D ground" switch. */
  syncAerial() {
    const bg = store.p.background; const show = !!bg && bg.visible && bg.in3d !== false;
    const key = show ? [bg!.assetId, bg!.x, bg!.y, bg!.mpp, bg!.rot, bg!.wpx, bg!.hpx].join('|') : '';
    if (key === this.aerialKey) return;
    if (this.aerial) { this.scene.remove(this.aerial); disposeGroup(this.aerial); this.aerial = null; } this.aerialKey = '';
    if (!show) return; const im = assetImage(bg!.assetId, () => { this.needsBuild = true; }); if (!im) return;
    const tex = new THREE.Texture(im); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4; tex.needsUpdate = true;
    const w = bg!.wpx * bg!.mpp, h = bg!.hpx * bg!.mpp; const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: tex, roughness: 1 }));
    m.rotation.x = -Math.PI / 2; m.position.set(w / 2, 0, h / 2); m.receiveShadow = true; m.name = 'aerial';
    const g = new THREE.Group(); g.add(m); g.position.set(bg!.x, -0.003, bg!.y); g.rotation.y = -bg!.rot; this.aerial = g; this.aerialKey = key; this.scene.add(g);
  }
  build() {
    this.needsBuild = false; const P = visibleProject(store.p); this.syncAerial();
    disposeGroup(this.model); this.model.clear();
    const wallMat = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.85 });
    const wallMats = new Map<string, THREE.Material>(); const wm = (c: string) => { if (!wallMats.has(c)) { const m = wallMat.clone(); (m as any).color.set(c); wallMats.set(c, m); } return wallMats.get(c)!; };
    for (const w of P.walls) { const ww = this.lowWalls && this.mode === 'orbit' ? { ...w, height: Math.min(w.height, 1.0) } : w; if (wallArc(w)) { const cg = buildCurvedWall(ww as Wall, wm(w.color || '#f4f1ea'), this.dollhouse); cg.userData.wallGroup = true; this.model.add(cg); continue; } const sides = (w.insideFinish || w.outsideFinish || w.insideColor || w.outsideColor) ? sideMats(P, w, wm(w.color || '#f4f1ea'), wm) : null; const wg = buildWall(P, ww as Wall, wm(w.color || '#f4f1ea'), this.showHeaders && this.mode === 'orbit' && !this.presenting, sides); wg.userData.wallGroup = true; if (this.dollhouse) { const L = wallLen(w), d = wallDir(w); const cap = new THREE.Mesh(new THREE.BoxGeometry(L + w.thickness, 0.012, w.thickness + 0.004), CAP_MAT); cap.position.set((w.a.x + w.b.x) / 2, ww.height + 0.006, (w.a.y + w.b.y) / 2); cap.rotation.y = -Math.atan2(d.y, d.x); cap.userData = { kind: 'wall', id: w.id }; wg.add(cap); } this.model.add(wg); }
    this.walkSegs = walkSegments(P);
    if (P.mockups?.length && !P.mockHidden) this.model.add(buildMockups(P.mockups));
    // pool screen cages on areas
    if (!this.dollhouse && P.rooms.some(r => (r as any).cage && !r.hidden)) { if (cage3d) { for (const r of P.rooms) if ((r as any).cage && !r.hidden) { try { const g = cage3d.buildCage(r); if (g) this.model.add(g); } catch (e) { console.warn('cage', e); } } }
      else if (!cageLoading) { cageLoading = true; import('./cage3d').then(m => { cage3d = m; this.needsBuild = true; }); } }
    // automatic roof: always in Present (unless turned off), on demand in the 3D editor
    if (this.mode !== 'walk' && !this.lowWalls && !this.dollhouse && P.walls.length >= 3 && (this.presenting ? (P as any).roof?.show !== false : this.showRoof)) {
      if (roof3d) { try { const g = roof3d.buildRoof(P); if (g) { g.userData.roof = true; this.model.add(g); } } catch (e) { console.warn('roof', e); } }
      else if (!roofLoading) { roofLoading = true; import('./roof3d').then(m => { roof3d = m; this.needsBuild = true; }); } }
    const NET = netOf(P);
    for (const r of P.rooms) {
      if (r.pts.length < 3) continue; const outl = roomOutline(r); const nr = r.outdoor ? NET.get(r.id) : undefined;
      let g: THREE.BufferGeometry;
      if (nr?.cut && nr.mp.length) { const parts = worldRings(nr.mp).filter(q => q.outer.length >= 3).map(q => { const sh = new THREE.Shape(q.outer.map(p => new THREE.Vector2(p.x, -p.y))); for (const hl of q.holes) if (hl.length >= 3) sh.holes.push(new THREE.Path(hl.map(p => new THREE.Vector2(p.x, -p.y)))); return new THREE.ShapeGeometry(sh); }); g = (parts.length > 1 ? mergeGeometries(parts) : parts[0]) || new THREE.ShapeGeometry(new THREE.Shape(outl.map(p => new THREE.Vector2(p.x, -p.y)))); }
      else g = new THREE.ShapeGeometry(new THREE.Shape(outl.map(p => new THREE.Vector2(p.x, -p.y))));
      g.rotateX(-Math.PI / 2);
      const m = new THREE.Mesh(g, patternMat(r.floor, true) || new THREE.MeshStandardMaterial({ color: FLOORS[r.floor]?.color || '#ccc', roughness: 0.8, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1 }));
      m.position.y = 0.002; m.userData = { kind: 'room', id: r.id, floor: r.floor }; this.model.add(m);
      if (r.curb) { const pts = outl.map(p => new THREE.Vector3(p.x, 0.06, p.y)); pts.push(pts[0].clone()); const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0), Math.max(16, pts.length * 3), 0.07, 6, false), new THREE.MeshStandardMaterial({ color: '#cfc9bd', roughness: 0.95 })); tube.userData = { kind: 'room', id: r.id }; this.model.add(tube); }
      if (!r.outdoor && r.showCeiling && !this.dollhouse && (this.showCeilings || this.mode === 'walk')) { const c = new THREE.Mesh(g.clone(), new THREE.MeshStandardMaterial({ color: '#fbfaf6', side: THREE.DoubleSide })); c.position.y = r.ceilingHeight; c.userData = { kind: 'room', id: r.id }; this.model.add(c); }
      if (!r.outdoor && !this.lowWalls && outl.length >= 3) {
        const bg = new THREE.Group(); bg.userData.wallGroup = true;
        const bm = new THREE.MeshStandardMaterial({ color: '#f7f5f0', roughness: 0.55 });
        const bh = 0.095, bt = 0.014;
        for (let i = 0; i < outl.length; i++) {
          const a = outl[i], b = outl[(i + 1) % outl.length]; const L = Math.hypot(b.x - a.x, b.y - a.y); if (L < 0.25) continue;
          const ang = Math.atan2(b.y - a.y, b.x - a.x);
          const m2 = new THREE.Mesh(new THREE.BoxGeometry(L, bh, bt), bm);
          m2.position.set((a.x + b.x) / 2, bh / 2 + 0.003, (a.y + b.y) / 2); m2.rotation.y = -ang; m2.userData = { kind: 'room', id: r.id };
          bg.add(m2);
        }
        if (bg.children.length) this.model.add(bg);
      }
      if (this.showDims) { const c = polyCentroid(outl); this.model.add(lbl(`${r.name}<br><small>${fmtArea(nr ? nr.area : polyArea(outl))}${nr?.cut ? ' net' : ''}</small>`, c.x, 0.05, c.y, 'room')); }
    }
    if (P.objects.length && !catalog3d && !catalogLoading) { catalogLoading = true; import('./catalog3d').then(m => { catalog3d = m; this.needsBuild = true; }); }
    for (const o of P.objects) {
      const it = CAT_BY_KEY[o.kind]; if (this.dollhouse && it?.ceiling) continue; let g: THREE.Object3D;
      if (catalog3d) { const ms = MATS[it?.mset || '']?.[o._mi ?? o.mat ?? 0]; g = catalog3d.buildItem(it?.shape || 'box', o.w, o.d, o.h, o.color, o.finish || it?.finish, { top: ms?.top, water: ms?.water, shape: o.shape ?? it?.init?.shape, spa: o.spa ?? it?.init?.spa, sink: o.sink ?? it?.init?.sink, deck: o.deck }); }
      else g = new THREE.Mesh(new THREE.BoxGeometry(o.w, o.h, o.d), new THREE.MeshStandardMaterial({ color: o.color })), g.position.y = o.h / 2;
      const nt = NET.get(o.id); if (catalog3d && nt?.cut && nt.cuttable && isSurfaceObj(o)) g = catalog3d.buildCutSlab(localRings(nt.mp, o), o.h, o.color, o.finish || it?.finish);
      let lift = 0; if (it?.shape === 'pool') for (const n of P.objects) { const ni = CAT_BY_KEY[n.kind]; if (n === o || !ni || n.h > 0.35 || !/Patios|Decks|Ground/.test(ni.cat)) continue; const c = Math.cos(n.rot), sn = Math.sin(n.rot); const lx = (o.x - n.x) * c + (o.y - n.y) * sn, ly = -(o.x - n.x) * sn + (o.y - n.y) * c; if (Math.abs(lx) < n.w / 2 && Math.abs(ly) < n.d / 2) lift = Math.max(lift, n.elev + n.h); }
      // anything that is not itself a ground surface sits ON the patio / deck / drive under it (no sinking into the slab)
      if (it?.shape !== 'pool' && !isSurfaceObj(o) && o.elev < 0.05) for (const n of P.objects) { if (n === o || !isSurfaceObj(n) || /pool|spa/.test(n.kind) || CAT_BY_KEY[n.kind]?.shape === 'pool') continue; const c = Math.cos(n.rot), sn = Math.sin(n.rot); const lx = (o.x - n.x) * c + (o.y - n.y) * sn, ly = -(o.x - n.x) * sn + (o.y - n.y) * c; if (Math.abs(lx) < n.w / 2 && Math.abs(ly) < n.d / 2 && (!nt || true)) { const nn = NET.get(n.id); if (nn?.cut && nn.area < 1e-3) continue; lift = Math.max(lift, n.elev + n.h); } }
      const holder = new THREE.Group(); holder.add(g); holder.position.set(o.x, o.elev + lift, o.y); holder.rotation.y = -o.rot;
      holder.traverse((m: any) => { if (m.isMesh) m.userData = { kind: 'object', id: o.id }; }); holder.userData.objHolder = true;
      if (it && !isSurfaceObj(o) && !/pool|spa/.test(o.kind) && !it.ceiling && o.elev < 0.05 && o.h > 0.25 && !['fence', 'fenceRail', 'hedge', 'ribbon', 'steppers', 'cage'].includes(it.shape)) { const sh = new THREE.Mesh(new THREE.PlaneGeometry(o.w * 1.18 + 0.12, o.d * 1.18 + 0.12), contactMat()); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.006; sh.renderOrder = 1; sh.userData = { contact: true }; sh.raycast = () => {}; holder.add(sh); }
      this.model.add(holder);
    }
    if (this.showDims) for (const w of P.walls) { const L = wallLen(w); if (L < 0.3) continue; this.model.add(lbl(fmtLen(L, { short: true }), (w.a.x + w.b.x) / 2, w.height + 0.15, (w.a.y + w.b.y) / 2, 'dim')); }
    for (const ms of P.measures) {
      const a = new THREE.Vector3(ms.a.x, ms.a.y, ms.a.z), b = new THREE.Vector3(ms.b.x, ms.b.y, ms.b.z);
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), new THREE.LineBasicMaterial({ color: '#7048e8', depthTest: false }));
      line.renderOrder = 10; line.userData = { kind: 'measure', id: ms.id }; this.model.add(line);
      for (const q of [a, b]) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.03), new THREE.MeshBasicMaterial({ color: '#7048e8', depthTest: false })); s.position.copy(q); s.renderOrder = 10; this.model.add(s); }
      const mid = a.clone().add(b).multiplyScalar(0.5); this.model.add(lbl(fmtLen(a.distanceTo(b)), mid.x, mid.y + 0.1, mid.z, 'meas'));
    }
    this.highlight(); this.syncScan(); this.onBuilt?.();
  }
  /** 3D resize handles on the selected item: width (along its length), depth, and a height knob on top. Opposite side stays put. */
  syncHandles() {
    disposeGroup(this.handles); this.handles.clear(); const s = store.sel;
    if (!s || s.kind !== 'object' || this.mode === 'walk' || this.presenting || this.tool !== 'select') return;
    const o = store.p.objects.find(q => q.id === s.id); if (!o || o.locked) return;
    const c = Math.cos(o.rot), sn = Math.sin(o.rot); const y = o.elev + Math.max(0.05, o.h / 2); const r = Math.max(0.07, Math.min(0.16, Math.max(o.w, o.d) * 0.06));
    const mk = (k: 'w' | 'd' | 'h', x: number, yy: number, z: number, col: string) => { const m = new THREE.Mesh(k === 'h' ? new THREE.ConeGeometry(r, r * 2, 16) : new THREE.SphereGeometry(r, 16, 12), new THREE.MeshBasicMaterial({ color: col, depthTest: false, transparent: true, opacity: 0.95 }));
      m.position.set(x, yy, z); m.renderOrder = 20; m.userData = { handle: k, id: o.id }; this.handles.add(m); };
    mk('w', o.x + (o.w / 2) * c, y, o.y + (o.w / 2) * sn, '#f76707');
    mk('d', o.x - (o.d / 2) * sn, y, o.y + (o.d / 2) * c, '#f76707');
    mk('h', o.x, o.elev + o.h + r * 1.4, o.y, '#1c7ed6');
    const l = lbl(`${fmtLen(o.w, { short: true })} × ${fmtLen(o.d, { short: true })} × ${fmtLen(o.h, { short: true })} h`, o.x, o.elev + o.h + r * 3.2, o.y, 'dim hsz'); this.handles.add(l);
  }
  highlight() {
    this.syncHandles();
    const s = store.sel;
    this.model.traverse((m: any) => {
      if (!m.isMesh || !m.userData?.kind) return; const on = !!s && (m.userData.id === s.id);
      const mat = m.material as THREE.MeshStandardMaterial; if (mat.userData?.keep) return; if (mat.emissive) mat.emissive.set(on ? '#1c5fd6' : '#000000'); if (mat.emissive) mat.emissiveIntensity = on ? 0.35 : 0;
    });
  }

  // ------------- scan -------------
  async syncScan() {
    const sc = store.p.scan;
    if (!sc) { if (this.scanObj) { this.scanHolder.remove(this.scanObj); disposeGroup(this.scanObj); this.scanObj = null; this.scanKey = ''; this.hooks.onScanUnderlay(null); } return; }
    if (this.scanKey !== sc.assetId) {
      this.scanKey = sc.assetId; const blob = store.assets.get(sc.assetId); if (!blob) return;
      try { const o = await loadScanObject(blob, sc.format); if (this.scanObj) { this.scanHolder.remove(this.scanObj); disposeGroup(this.scanObj); } this.scanObj = o; this.scanHolder.add(o); }
      catch (e: any) { this.hooks.toast('Could not load scan: ' + e.message); return; }
    }
    this.applyScanXf();
  }
  applyScanXf() {
    const sc = store.p.scan; if (!sc || !this.scanObj) return;
    this.scanHolder.visible = sc.visible; this.scanHolder.scale.setScalar(sc.scale); this.scanHolder.position.set(sc.x, sc.y, sc.z); this.scanHolder.rotation.set(0, sc.rotY, 0);
    this.scanObj.rotation.set(sc.upZ ? -Math.PI / 2 : 0, 0, 0);
    this.scanObj.traverse((m: any) => { if (m.material) { const mats = Array.isArray(m.material) ? m.material : [m.material]; for (const mm of mats) { mm.transparent = sc.opacity < 1; mm.opacity = sc.opacity; mm.clippingPlanes = this.cutScan ? [this.clipPlane] : null; mm.needsUpdate = true; } } });
    this.clipPlane.constant = sc.cutHeight;
    this.scheduleUnderlay();
  }
  private ulTimer: any = 0;
  scheduleUnderlay() { clearTimeout(this.ulTimer); this.ulTimer = setTimeout(() => this.renderUnderlay(), 250); }
  /** Top-down render of the scan for tracing in the plan view: textured floor below the cut + dark slice of everything near cut height. */
  renderUnderlay() {
    const sc = store.p.scan; if (!sc || !this.scanObj || !sc.showInPlan || !sc.visible) { this.hooks.onScanUnderlay(null); return; }
    this.scanHolder.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(this.scanHolder); if (box.isEmpty()) return;
    const pad = 0.2; box.min.x -= pad; box.min.z -= pad; box.max.x += pad; box.max.z += pad;
    const wM = box.max.x - box.min.x, hM = box.max.z - box.min.z; const res = Math.min(2048 / Math.max(wM, hM), 200);
    const W = Math.max(16, Math.round(wM * res)), H = Math.max(16, Math.round(hM * res));
    const cam = new THREE.OrthographicCamera(box.min.x, box.max.x, -box.min.z, -box.max.z, 0.01, 1000);
    cam.position.set(0, box.max.y + 10, 0); cam.up.set(0, 0, -1); cam.lookAt(0, -1000, 0); cam.updateMatrixWorld();
    // camera looks down -Y with up -Z: screen right=+X, screen up=-Z
    cam.left = box.min.x; cam.right = box.max.x; cam.top = -box.min.z; cam.bottom = -box.max.z; cam.updateProjectionMatrix();
    const tmp = new THREE.Scene(); tmp.background = new THREE.Color('#ffffff'); tmp.add(new THREE.AmbientLight(0xffffff, 2.5));
    const parent = this.scanHolder.parent!; tmp.add(this.scanHolder);
    const plane = new THREE.Plane(new THREE.Vector3(0, -1, 0), sc.cutHeight);
    const saved: any[] = [];
    this.scanObj.traverse((m: any) => { if (m.material) { const mats = Array.isArray(m.material) ? m.material : [m.material]; for (const mm of mats) { saved.push([mm, mm.clippingPlanes, mm.opacity]); mm.clippingPlanes = [plane]; mm.opacity = 0.3; mm.transparent = true; mm.needsUpdate = true; } } });
    // slice points band
    const band = new THREE.Group(); const lo = sc.cutHeight - 0.35, hi = sc.cutHeight + 0.05; const v = new THREE.Vector3();
    this.scanObj.traverse((m: any) => {
      if (!(m.isMesh || m.isPoints) || !m.geometry?.attributes?.position) return; const pos = m.geometry.attributes.position; const arr: number[] = [];
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); if (v.y > lo && v.y < hi) arr.push(v.x, 0, v.z); }
      if (arr.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); band.add(new THREE.Points(g, new THREE.PointsMaterial({ color: '#111111', size: Math.max(2, res * 0.03), sizeAttenuation: false }))); }
    });
    band.position.y = box.max.y + 1; tmp.add(band);
    const rt = new THREE.WebGLRenderTarget(W, H); const r = this.renderer; const prevRT = r.getRenderTarget();
    r.setRenderTarget(rt); r.render(tmp, cam); const px = new Uint8Array(W * H * 4); r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(prevRT);
    for (const [mm, cp, op] of saved) { mm.clippingPlanes = cp; mm.opacity = op; mm.transparent = op < 1; mm.needsUpdate = true; }
    parent.add(this.scanHolder); band.traverse((m: any) => { m.geometry?.dispose(); m.material?.dispose(); }); rt.dispose();
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const ctx = cv.getContext('2d')!; const id = ctx.createImageData(W, H);
    for (let y = 0; y < H; y++) id.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    ctx.putImageData(id, 0, 0);
    this.hooks.onScanUnderlay({ img: cv, x: box.min.x, y: box.min.z, w: wM, h: hM, opacity: 0.85 });
  }

  // ------------- camera / modes -------------
  setMode(m: Mode3D) {
    this.mode = m; this.needsBuild = true; this.syncCursor();
    if (m === 'walk') {
      this.controls.enabled = false; const t = this.controls.target; const c0 = this.modelCenter(); const sp = this.inRoom(c0.x, c0.z, true); const c = { x: sp.x, z: sp.y };
      this.camera.position.set(c.x, this.eyeH, c.z); this.moveWalk(0, 0); this.yaw = Math.atan2(-(t.x - this.camera.position.x), -(t.z - this.camera.position.z)) || 0; this.pitch = 0; this.camera.fov = 70;
    } else { this.controls.enabled = true; this.camera.fov = 55; this.fitView(); }
    this.camera.updateProjectionMatrix();
  }
  modelCenter() { const b = new THREE.Box3().setFromObject(this.model); if (this.scanObj && store.p.scan?.visible) b.union(new THREE.Box3().setFromObject(this.scanHolder)); return b.isEmpty() ? new THREE.Vector3() : b.getCenter(new THREE.Vector3()); }
  /** Point on the ground (y = 0) under a canvas pixel, in plan coordinates, or null when the ray misses. */
  groundAt(sx: number, sy: number): { x: number; y: number } | null { const r = this.renderer.domElement.getBoundingClientRect(); const ndc = new THREE.Vector2((sx / r.width) * 2 - 1, -(sy / r.height) * 2 + 1); const rc = new THREE.Raycaster(); rc.setFromCamera(ndc, this.camera); const hit = new THREE.Vector3(); return rc.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), hit) ? { x: hit.x, y: hit.z } : null; }
  fitView() {
    if (this.needsBuild) this.build();
    const b = new THREE.Box3().setFromObject(this.model); if (this.scanObj && store.p.scan?.visible) b.union(new THREE.Box3().setFromObject(this.scanHolder));
    if (b.isEmpty()) b.set(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 2.7, 3));
    const c = b.getCenter(new THREE.Vector3()); const s = b.getSize(new THREE.Vector3()).length();
    this.controls.target.copy(c); this.camera.position.set(c.x + s * 0.55, c.y + s * (this.presenting ? 0.48 : 0.75), c.z + s * (this.presenting ? 0.84 : 0.75)); this.controls.update(); this.requestRender(2);
  }
  setJoy(x: number, y: number) { this.joy.x = x; this.joy.y = y; if (x || y) this.requestRender(2); }
  loop(t: number) {
    if (!this.active) { this.lastT = t; return; }
    const dt = Math.min(0.1, (t - this.lastT) / 1000 || 0); this.lastT = t;
    if (this.needsBuild) { this.build(); this.requestRender(2); }
    if (this.mode === 'walk') {
      const sp = (this.keys.has('shift') ? 3 : 1.4) * dt; let f = -this.joy.y, s = this.joy.x;
      if (this.keys.has('w') || this.keys.has('arrowup')) f += 1; if (this.keys.has('s') || this.keys.has('arrowdown')) f -= 1;
      if (this.keys.has('a')) s -= 1; if (this.keys.has('d')) s += 1;
      let turn = 0; if (this.keys.has('arrowleft')) turn += 1; if (this.keys.has('arrowright')) turn -= 1;
      const walking = !!(f || s || turn || this.tour || this.glide || this.walkTarget);
      if (walking) this.requestRender(1);
      if (turn) this.yaw += dt * 1.5 * turn;
      const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
      if (f || s) { this.glide = null; this.walkTarget = null; this.tour = null; }
      if (this.tour) { const T = this.tour; T.t = Math.min(1, T.t + dt / T.dur); this.tourPose(T.t); if (T.t >= 1) this.tour = null; }
      else if (this.glide) { const G = this.glide; G.t = Math.min(1, G.t + dt / G.dur); const e = G.t * G.t * (3 - 2 * G.t); this.camera.position.x = G.fx + (G.tx - G.fx) * e; this.camera.position.z = G.fz + (G.tz - G.fz) * e; if (G.t >= 1) this.glide = null; }
      else if (this.walkTarget) { const W = this.walkTarget; const p = this.camera.position; const dx = W.x - p.x, dz = W.z - p.z, L = Math.hypot(dx, dz); if (L < 0.08) this.walkTarget = null; else { const st = Math.min(L, 2.2 * dt); const bx = p.x, bz = p.z; this.moveWalk(dx / L * st, dz / L * st); if (Math.hypot(p.x - bx, p.z - bz) < st * 0.2 && ++W.stuck > 12) this.walkTarget = null; } }
      else if (f || s) this.moveWalk((fx * f + -fz * s) * sp, (fz * f + fx * s) * sp);
      this.camera.position.y = this.eyeH;
      if (this.tour) { this.dirty = Math.max(0, this.dirty - 1); this.onWalkTick?.(); this.onTick?.(dt); this.renderFrame(); this.labels.render(this.scene, this.camera); return; }
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); if (walking) this.onWalkTick?.();
    } else if (this.dirty > 0) {
      const p0 = this.camera.position, t0 = this.controls.target;
      const px = p0.x, py = p0.y, pz = p0.z, tx = t0.x, ty = t0.y, tz = t0.z;
      this.inCtrl = true; this.controls.update(); this.inCtrl = false;
      const moved = Math.hypot(p0.x - px, p0.y - py, p0.z - pz) + Math.hypot(t0.x - tx, t0.y - ty, t0.z - tz);
      if (moved > 2e-3) { this.interacting = true; this.requestRender(2); }
      else if (this.interacting && this.pointers.size === 0) { this.interacting = false; this.requestRender(1); }
    }
    if (this.dirty <= 0 && this.isAnimating?.()) {
      if (t - this.lastAnimT >= 42) { this.lastAnimT = t; this.requestRender(1); }
    }
    if (this.dirty <= 0) return;
    this.dirty--;
    this.onTick?.(dt);
    this.renderFrame(); this.labels.render(this.scene, this.camera);
  }

  // ------------- picking / tools -------------
  ndc(e: PointerEvent) { const r = this.renderer.domElement.getBoundingClientRect(); return new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); }
  pick(e: PointerEvent, targets: THREE.Object3D[]) { this.ray.setFromCamera(this.ndc(e), this.camera); (this.ray.params as any).Points = { threshold: 0.03 }; return this.ray.intersectObjects(targets, true).filter(h => h.object.visible && (h.object as any).isMesh || (h.object as any).isPoints); }
  private pointers = new Map<number, any>();
  /** ✏️ 3D mockup drawing (set by mockup.ts while the tool is on) */
  mock: { down(e: PointerEvent): boolean; move(e: PointerEvent): boolean; up(e: PointerEvent): boolean } | null = null;
  onDown(e: PointerEvent) {
    if (this.mock && this.mode === 'orbit' && e.button === 0 && this.pointers.size === 0 && this.mock.down(e)) { this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now(), mock: true }); this.controls.enabled = false; this.renderer.domElement.setPointerCapture(e.pointerId); return; }
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, x0: e.clientX, y0: e.clientY, t: performance.now() });
    if (this.pointers.size > 1) { this.cancelDrag(); return; }
    if (this.mode === 'walk') { this.renderer.domElement.setPointerCapture(e.pointerId); return; }
    if (e.button === 0 && this.tool === 'select' && this.handles.children.length) {
      this.ray.setFromCamera(this.ndc(e), this.camera); const hh = this.ray.intersectObjects(this.handles.children.filter((m: any) => m.isMesh), false)[0];
      if (hh) { const k = hh.object.userData.handle; const o = store.p.objects.find(q => q.id === hh.object.userData.id); if (o) {
        this.controls.enabled = false; this.renderer.domElement.setPointerCapture(e.pointerId);
        const n = k === 'h' ? this.camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize().negate() : new THREE.Vector3(0, 1, 0);
        const plane = new THREE.Plane().setFromNormalAndCoplanarPoint(n, hh.object.position.clone());
        this.drag = { id: o.id, kind: 'resize', k, plane, o0: { x: o.x, y: o.y, w: o.w, d: o.d, h: o.h }, started: false }; return; } }
    }
    if (e.button === 0 && this.tool === 'select' && store.sel && ['object', 'wall', 'opening'].includes(store.sel.kind)) {
      const hits = this.pick(e, [this.model]); const h = hits.find(h => h.object.userData?.kind);
      if (h && h.object.userData.id === store.sel.id) {
        this.controls.enabled = false; this.renderer.domElement.setPointerCapture(e.pointerId);
        const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0); const p0 = this.ray.ray.intersectPlane(plane, new THREE.Vector3());
        if (p0) { this.drag = { id: store.sel.id, kind: store.sel.kind, p0, last: p0.clone(), started: false }; }
      }
    }
  }
  /** Mouse cursor: crosshair for measuring tools, open hand when orbiting. */
  syncCursor() { const el = this.renderer.domElement; el.style.cursor = this.mode === 'walk' ? 'crosshair' : this.tool === 'select' ? 'grab' : 'crosshair'; }
  /** Keyboard +/-: move the camera toward/away from the orbit target. */
  dolly(f: number) { const t = this.controls.target; this.camera.position.sub(t).multiplyScalar(1 / f).add(t); this.controls.update(); }
  cancelDrag() { if (this.drag?.started) store.end(); this.drag = null; this.controls.enabled = this.mode === 'orbit'; }
  onMove(e: PointerEvent) {
    if (this.pointers.get(e.pointerId)?.mock) { this.mock?.move(e); return; }
    const pt = this.pointers.get(e.pointerId); if (!pt) return; const dx = e.clientX - pt.x, dy = e.clientY - pt.y; pt.x = e.clientX; pt.y = e.clientY;
    if (this.mode === 'walk') { this.yaw -= dx * 0.005; this.pitch = Math.max(-1.3, Math.min(1.3, this.pitch - dy * 0.005)); return; }
    if (!this.drag) return;
    if (this.drag.kind === 'resize') { this.ray.setFromCamera(this.ndc(e), this.camera); const q = this.ray.ray.intersectPlane(this.drag.plane, new THREE.Vector3()); if (!q) return;
      if (!this.drag.started) { this.drag.started = true; store.begin(); }
      const o = store.p.objects.find(x => x.id === this.drag.id); if (!o) return; const o0 = this.drag.o0; const IN = 0.0254; const rd = (v: number) => Math.max(IN, Math.round(v / IN) * IN);
      if (this.drag.k === 'h') o.h = rd(q.y - o.elev);
      else { const c = Math.cos(o.rot), sn = Math.sin(o.rot); const isW = this.drag.k === 'w';
        const ax = o0.x - (isW ? o0.w / 2 * c : -o0.d / 2 * sn), ay = o0.y - (isW ? o0.w / 2 * sn : o0.d / 2 * c); // far edge
        const len = isW ? rd((q.x - ax) * c + (q.z - ay) * sn) : rd(-(q.x - ax) * sn + (q.z - ay) * c);
        if (isW) { o.w = len; o.x = ax + len / 2 * c; o.y = ay + len / 2 * sn; } else { o.d = len; o.x = ax - len / 2 * sn; o.y = ay + len / 2 * c; } }
      syncSizeName(o); store.emit('live'); return; }
    this.ray.setFromCamera(this.ndc(e), this.camera); const p = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()); if (!p) return;
    if (!this.drag.started) { this.drag.started = true; store.begin(); }
    const ddx = p.x - this.drag.last.x, ddz = p.z - this.drag.last.z; this.drag.last.copy(p); const P = store.p;
    if (this.drag.kind === 'object') { const o = P.objects.find(o => o.id === this.drag.id); if (o) { o.x += ddx; o.y += ddz; } }
    else if (this.drag.kind === 'wall') { const w = P.walls.find(w => w.id === this.drag.id); if (w) { const ends = [{ ...w.a }, { ...w.b }]; for (const o of P.walls) for (const k of ['a', 'b'] as const) for (const e0 of ends) if (dist(o[k], e0) < 1e-4) o[k] = { x: o[k].x + ddx, y: o[k].y + ddz }; } }
    else if (this.drag.kind === 'opening') { const o = P.openings.find(o => o.id === this.drag.id); const w = o && store.wall(o.wallId); if (o && w) { const t = projectOnSeg({ x: p.x, y: p.z }, w.a, w.b).t; o.t = Math.max(o.width / 2, Math.min(wallLen(w) - o.width / 2, t)); } }
    store.emit('live');
  }
  onUp(e: PointerEvent) {
    if (this.pointers.get(e.pointerId)?.mock) { this.pointers.delete(e.pointerId); this.mock?.up(e); this.controls.enabled = this.mode === 'orbit'; return; }
    const pt = this.pointers.get(e.pointerId); this.pointers.delete(e.pointerId);
    if (this.drag) { const moved = this.drag.started; this.cancelDrag(); if (moved) return; }
    if (!pt) return;
    const moved = Math.hypot(e.clientX - pt.x0, e.clientY - pt.y0) > 6 || performance.now() - pt.t > 600; if (moved) return;
    if (this.mode === 'walk') { const h = this.pick(e, [this.model])[0]; if (h && h.point.y < 0.3) { this.glide = null; this.tour = null; this.walkTarget = { x: h.point.x, z: h.point.z, stuck: 0 }; } return; }
    this.onTap(e);
  }
  onTap(e: PointerEvent) {
    const scanT = this.scanObj && store.p.scan?.visible ? [this.scanHolder] : [];
    if (this.tool === 'select') {
      const h = this.pick(e, [this.model]).find(h => h.object.userData?.kind);
      store.select(h ? { kind: h.object.userData.kind, id: h.object.userData.id } : null); if (h && this.onWallTap && (h.object.userData.kind === 'wall' || h.object.userData.kind === 'room')) this.onWallTap(h.object.userData.kind, h.object.userData.id, h.object.userData.floor); return;
    }
    const targets = this.tool === 'measure' ? [this.model, ...scanT] : scanT;
    const h = this.pick(e, targets)[0]; let p = h?.point.clone();
    if (!p && this.tool === 'measure') p = this.ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), new THREE.Vector3()) || undefined;
    if (!p) { this.hooks.toast(scanT.length || this.tool === 'measure' ? 'Tap on the model' : 'Load a 3D scan first'); return; }
    this.addMark(p);
    if (this.tool === 'floorScan') { const y = p.y; store.mutate(P => { P.scan!.y -= y; }); this.clearMarks(); this.hooks.toast('Floor level set to 0'); this.tool = 'select'; return; }
    if (!this.pendA) { this.pendA = p; return; }
    const a = this.pendA, b = p; this.pendA = null; const d = a.distanceTo(b);
    if (this.tool === 'measure') {
      const m: V3[] = [{ x: a.x, y: a.y, z: a.z }, { x: b.x, y: b.y, z: b.z }]; store.mutate(P => P.measures.push({ id: uid(), a: m[0], b: m[1] }));
      this.clearMarks(); this.hooks.toast(`Measured ${fmtLen(d)}`);
    } else if (this.tool === 'calScan') {
      this.hooks.askDistance(d).then(real => {
        this.clearMarks(); if (!real || !d) return; const k = real / d;
        store.mutate(P => { const s = P.scan!; s.scale *= k; s.x = a.x + (s.x - a.x) * k; s.z = a.z + (s.z - a.z) * k; s.y = s.y * k; s.calibrated = true; });
        this.hooks.toast('Scan scale calibrated'); this.tool = 'select';
      });
    }
  }
  addMark(p: THREE.Vector3) { const s = new THREE.Mesh(new THREE.SphereGeometry(0.04), new THREE.MeshBasicMaterial({ color: '#e03131', depthTest: false })); s.renderOrder = 11; s.position.copy(p); this.marks.add(s); this.requestRender(2); }
  clearMarks() { disposeGroup(this.marks); this.marks.clear(); this.pendA = null; this.requestRender(2); }
  setTool(t: Tool3D) { this.tool = t; this.clearMarks(); this.syncCursor(); }
  /** Walk move with wall collision: a 0.25 m circle slides along solid walls; door openings are gaps. */
  moveWalk(dx: number, dz: number) {
    const p = this.camera.position; const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.08));
    for (let k = 0; k < n; k++) { let x = p.x + dx / n, z = p.z + dz / n;
      for (let it = 0; it < 3; it++) for (const s of this.walkSegs) { const vx = s.bx - s.ax, vy = s.by - s.ay; const L2 = vx * vx + vy * vy || 1e-9; const t = Math.max(0, Math.min(1, ((x - s.ax) * vx + (z - s.ay) * vy) / L2)); const qx = s.ax + vx * t, qy = s.ay + vy * t; const d = Math.hypot(x - qx, z - qy); const min = s.r + 0.18;
        if (d < min) { if (d > 1e-6) { x = qx + (x - qx) / d * min; z = qy + (z - qy) / d * min; } else { x = p.x; z = p.z; } } }
      p.x = x; p.z = z; }
  }
  glideTo(x: number, z: number, dur = 0.9) { this.walkTarget = null; this.tour = null; const q = this.inRoom(x, z); const p = this.camera.position; this.glide = { fx: p.x, fz: p.z, tx: q.x, tz: q.y, t: 0, dur }; this.requestRender(2); }
  /** A standing spot inside a room: the point itself when it is in a room, else the middle of the nearest (or, for spawn, the largest) indoor room; kept 0.3 m off the walls. */
  inRoom(x: number, z: number, spawn = false): { x: number; y: number } {
    const P = store.p; const R = P.rooms.filter(r => !r.outdoor && !r.hidden && r.pts.length >= 3).map(r => { const ol = roomOutline(r); let c = polyCentroid(ol); if (!pointInPoly(c, ol)) { for (let i = 0; i < ol.length; i++) { const q = { x: (ol[i].x + ol[(i + 2) % ol.length].x) / 2, y: (ol[i].y + ol[(i + 2) % ol.length].y) / 2 }; if (pointInPoly(q, ol)) { c = q; break; } } } return { ol, c, a: polyArea(ol) }; });
    if (!R.length) return { x, y: z }; const here = { x, y: z }; let pick = spawn ? null : R.find(r => pointInPoly(here, r.ol));
    if (pick) { // nudge off walls
      const seg = this.walkSegs || []; let px = x, pz = z; for (let it = 0; it < 3; it++) for (const s of seg) { const vx = s.bx - s.ax, vy = s.by - s.ay, L2 = vx * vx + vy * vy || 1e-9; const t = Math.max(0, Math.min(1, ((px - s.ax) * vx + (pz - s.ay) * vy) / L2)); const qx = s.ax + vx * t, qy = s.ay + vy * t, d = Math.hypot(px - qx, pz - qy), m = s.r + 0.3; if (d < m && d > 1e-6) { px = qx + (px - qx) / d * m; pz = qy + (pz - qy) / d * m; } }
      return pointInPoly({ x: px, y: pz }, pick.ol) ? { x: px, y: pz } : pick.c; }
    pick = spawn ? R.reduce((a, b) => (b.a > a.a ? b : a)) : R.reduce((a, b) => (Math.hypot(b.c.x - x, b.c.y - z) < Math.hypot(a.c.x - x, a.c.y - z) ? b : a)); return pick.c;
  }
  setYaw(y: number) { this.yaw = y; this.pitch = 0; this.requestRender(2); }
  tourPose(t: number) { const T = this.tour; if (!T) return; const c = T.curve; const L = c.getLength() || 1; const p = c.getPointAt(Math.min(1, t)); const q = c.getPointAt(Math.min(1, t + 1.2 / L)); this.camera.position.set(p.x, this.eyeH, p.z); if (q.distanceTo(p) > 0.05) { const want = Math.atan2(-(q.x - p.x), -(q.z - p.z)); let d = want - this.yaw; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; this.yaw += d * 0.12; } this.pitch = -0.04; this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ'); }
  startTour(pts: { x: number; y: number }[], speed = 1.0) { if (pts.length < 2) return 0; const curve = new THREE.CatmullRomCurve3(pts.map(q => new THREE.Vector3(q.x, this.eyeH, q.y)), false, 'centripetal'); const dur = Math.max(8, Math.min(60, curve.getLength() / speed)); this.glide = null; this.walkTarget = null; this.tour = { curve, t: 0, dur }; this.camera.position.set(pts[0].x, this.eyeH, pts[0].y); this.yaw = Math.atan2(-(pts[1].x - pts[0].x), -(pts[1].y - pts[0].y)); this.requestRender(2); return dur; }
  /** Clean high-res PNG: rendered at 2x the output size and scaled down (supersampled), UI hidden. */
  async snapshot(scale = 2, type = 'image/png', quality = 0.88): Promise<Blob> {
    if (this.needsBuild) this.build(); const R = this.renderer; const size = R.getSize(new THREE.Vector2()); const pr = R.getPixelRatio();
    const maxT = Math.min(4096, (R.capabilities as any).maxTextureSize || 4096); let ow = Math.round(size.x * scale), oh = Math.round(size.y * scale); const k0 = Math.min(1, 2560 / Math.max(ow, oh)); ow = Math.round(ow * k0); oh = Math.round(oh * k0);
    let ss = Math.min(2, maxT / Math.max(ow, oh)); ss = Math.min(ss, Math.sqrt(6e6 / (ow * oh))); ss = Math.max(1, ss); const W = Math.round(ow * ss), H = Math.round(oh * ss); // ≤ ~6 MP render: safe on iPhone
    const hv = this.handles.visible, gv = this.grid.visible, mv = this.marks.visible; this.handles.visible = false; this.marks.visible = false; if (!this.presenting) this.grid.visible = false; const em: [any, number][] = []; if (!(this as any).keepEmissive) this.model.traverse((m: any) => { const mt = m.material; if (mt?.emissiveIntensity) { em.push([mt, mt.emissiveIntensity]); mt.emissiveIntensity = 0; } });
    const out = document.createElement('canvas'); out.width = ow; out.height = oh;
    try { R.setPixelRatio(1); R.setSize(W, H, false); this.camera.aspect = W / H; this.camera.updateProjectionMatrix(); this.sizeHook?.(W, H); this.renderFrame();
      const c = out.getContext('2d')!; c.imageSmoothingEnabled = true; (c as any).imageSmoothingQuality = 'high'; c.drawImage(R.domElement, 0, 0, ow, oh);
    } finally { R.setPixelRatio(pr); R.setSize(size.x, size.y, false); this.camera.aspect = size.x / size.y; this.camera.updateProjectionMatrix(); this.sizeHook?.(size.x * pr, size.y * pr); this.handles.visible = hv; this.marks.visible = mv; this.grid.visible = gv; for (const [m, v] of em) m.emissiveIntensity = v; this.resize(); }
    // the screen is back to normal before the (slow) PNG encode
    return await new Promise<Blob>((res, rej) => out.toBlob(b => b ? res(b) : rej(new Error('snapshot failed')), type, quality));
  }
  async snapshotDataURL(scale = 2, type = 'image/jpeg', quality = 0.85): Promise<string> {
    const b = await this.snapshot(scale, type, quality);
    return await new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result as string); r.onerror = rej; r.readAsDataURL(b); });
  }
  screenshot(type = 'image/png', quality = 0.88): string { if (this.needsBuild) this.build(); this.renderFrame(); return this.renderer.domElement.toDataURL(type, quality); }
}

function lbl(html: string, x: number, y: number, z: number, cls: string) { const d = document.createElement('div'); d.className = 'l3 ' + cls; d.innerHTML = html; const o = new CSS2DObject(d); o.position.set(x, y, z); return o; }
export function disposeGroup(g: THREE.Object3D) {
  g.traverse((m: any) => { if (m.geometry) m.geometry.dispose(); if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((x: any) => { if (x.userData?.keep) return; for (const k in x) if (x[k]?.isTexture && !x[k].userData?.keep) x[k].dispose(); x.dispose(); }); if (m.isCSS2DObject) m.element.remove(); });
}

/** Wall mesh with holes for openings, built from boxes (no CSG needed). */
/** [left side (+n), right side] materials for a wall with inside / outside finishes. Inside = the side whose probe point lands in an indoor room. */
function sideMats(P: Project, w: Wall, paint: THREE.Material, wmf?: (c: string) => THREE.Material): [THREE.Material, THREE.Material] {
  const d = wallDir(w), n = { x: -d.y, y: d.x }, m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }; const off = w.thickness / 2 + 0.25;
  const inner = P.rooms.filter(r => !r.outdoor && r.pts.length >= 3).map(r => roomOutline(r)); const isIn = (q: { x: number; y: number }) => inner.some(pl => pointInPoly(q, pl));
  const L = isIn({ x: m.x + n.x * off, y: m.y + n.y * off }), R = isIn({ x: m.x - n.x * off, y: m.y - n.y * off }); const leftInside = L || !R;
  const fin = (k?: string, col?: string) => (k && patternMat(k)) || (col && wmf ? wmf(col) : paint); const inM = fin(w.insideFinish, w.insideColor), outM = R && L ? inM : fin(w.outsideFinish, w.outsideColor);
  return leftInside ? [inM, R ? inM : outM] : [outM, inM];
}
function buildWall(P: Project, w: Wall, mat: THREE.Material, showHeaders = true, sides: [THREE.Material, THREE.Material] | null = null): THREE.Group {
  const g = new THREE.Group(); const L = wallLen(w); if (L < 1e-4) return g; const d = wallDir(w); const ang = Math.atan2(d.y, d.x);
  const ext = (pt: any) => P.walls.some(o => o !== w && (dist(o.a, pt) < 1e-3 || dist(o.b, pt) < 1e-3)) ? w.thickness / 2 : 0;
  const ea = ext(w.a), eb = ext(w.b);
  const box = (s0: number, s1: number, y0: number, y1: number) => {
    if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return; const geo = new THREE.BoxGeometry(s1 - s0, y1 - y0, w.thickness); if (sides) meterUV(geo, (s0 + s1) / 2, (y0 + y1) / 2); const m = new THREE.Mesh(geo, sides ? [mat, mat, mat, mat, sides[0], sides[1]] : mat);
    const c = (s0 + s1) / 2; m.position.set(w.a.x + d.x * c, (y0 + y1) / 2, w.a.y + d.y * c); m.rotation.y = -ang; m.userData = { kind: 'wall', id: w.id }; g.add(m);
  };
  const ops = wallOpenings(P, w); let s = -ea;
  for (const o of ops) {
    const a = Math.max(0, o.t - o.width / 2), b = Math.min(L, o.t + o.width / 2); const top = Math.min(w.height, o.sill + o.height);
    box(s, a, 0, w.height); box(a, b, top, w.height); if (o.sill > 0) box(a, b, 0, o.sill); s = Math.max(s, b);
    const c = o.t; const cx = w.a.x + d.x * c, cz = w.a.y + d.y * c;
    const part = new THREE.Group(); part.position.set(cx, 0, cz); part.rotation.y = -ang; for (const q of openingParts(o, w.thickness, w.height, showHeaders)) part.add(q);
    part.traverse((m: any) => { if (m.isMesh) m.userData = { kind: 'opening', id: o.id }; }); g.add(part);
  }
  box(s, L + eb, 0, w.height);
  return g;
}

const CAP_MAT = new THREE.MeshStandardMaterial({ color: '#fbfaf7', roughness: 0.95 });
let _contact: THREE.MeshBasicMaterial | null = null;
/** Soft baked contact shadow (rounded-rect falloff) so furniture sits on the floor. */
function contactMat() {
  if (_contact) return _contact; const N = 64; const cv = document.createElement('canvas'); cv.width = cv.height = N; const c = cv.getContext('2d')!; const id = c.createImageData(N, N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = Math.abs((x + 0.5) / N - 0.5) * 2, v = Math.abs((y + 0.5) / N - 0.5) * 2; const k = 0.72; const dx = Math.max(0, u - k) / (1 - k), dy = Math.max(0, v - k) / (1 - k); const a = Math.max(0, 1 - Math.hypot(dx, dy)); id.data[(y * N + x) * 4 + 3] = Math.round(255 * a * a * 0.55); }
  c.putImageData(id, 0, 0); const t = new THREE.CanvasTexture(cv); _contact = new THREE.MeshBasicMaterial({ color: '#000000', map: t, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }); _contact.userData.keep = true; return _contact;
}
/** Solid wall pieces for walk collision (doors, sliders and openings are gaps; windows are solid). */
export function walkSegments(P: Project) { const out: { ax: number; ay: number; bx: number; by: number; r: number }[] = [];
  for (const w of P.walls) { if (w.hidden) continue; if (wallArc(w)) { const q = wallPts(w, 20); for (let i = 0; i < q.length - 1; i++) out.push({ ax: q[i].x, ay: q[i].y, bx: q[i + 1].x, by: q[i + 1].y, r: w.thickness / 2 }); continue; } const L = wallLen(w); if (L < 0.05) continue; const d = wallDir(w); const gaps = wallOpenings(P, w).filter(o => o.kind !== 'window' && !o.hidden && o.sill < 0.3).map(o => [o.t - o.width / 2, o.t + o.width / 2]);
    let s0 = 0; const push = (a: number, b: number) => { if (b - a > 0.02) out.push({ ax: w.a.x + d.x * a, ay: w.a.y + d.y * a, bx: w.a.x + d.x * b, by: w.a.y + d.y * b, r: w.thickness / 2 }); };
    for (const [a, b] of gaps.sort((p, q) => p[0] - q[0])) { push(s0, a); s0 = Math.max(s0, b); } push(s0, L); }
  return out; }

/** Curved wall: short straight pieces along the arc (slightly overlapped so the outside face stays sealed); white cap in Dollhouse. */
function buildCurvedWall(w: Wall, mat: THREE.Material, dollhouse: boolean): THREE.Group {
  const g = new THREE.Group(); const A = wallArc(w)!; const n = Math.max(12, Math.min(48, Math.round(Math.abs(A.sweep) * 18))); const q = wallPts(w, n); const ov = w.thickness * Math.abs(A.sweep) / n;
  for (let i = 0; i < q.length - 1; i++) { const a = q[i], b = q[i + 1]; const L = Math.hypot(b.x - a.x, b.y - a.y) + ov; const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const m = new THREE.Mesh(new THREE.BoxGeometry(L, w.height, w.thickness), mat); m.position.set((a.x + b.x) / 2, w.height / 2, (a.y + b.y) / 2); m.rotation.y = -ang; m.castShadow = m.receiveShadow = true; m.userData = { kind: 'wall', id: w.id }; g.add(m);
    if (dollhouse) { const cap = new THREE.Mesh(new THREE.BoxGeometry(L, 0.012, w.thickness + 0.004), CAP_MAT); cap.position.set((a.x + b.x) / 2, w.height + 0.006, (a.y + b.y) / 2); cap.rotation.y = -ang; cap.userData = { kind: 'wall', id: w.id }; g.add(cap); } }
  return g;
}

/** Mockup ink as flat ribbons lying on the surface (works on every GPU: no wide GL lines). */
export function mockRibbon(m: { color: string; size: number; kind: string; pts: [number, number, number][]; n: [number, number, number] }): THREE.Mesh | null {
  const P = m.pts.map(q => new THREE.Vector3(q[0], q[1], q[2])); if (m.kind === 'rect' && P.length === 4) P.push(P[0].clone()); if (P.length < 2) return null;
  const N = new THREE.Vector3(...m.n).normalize(); const hw = m.size / 2; const pos: number[] = [], idx: number[] = [];
  for (let i = 0; i < P.length; i++) { const t = (i < P.length - 1 ? P[i + 1].clone().sub(P[i]) : P[i].clone().sub(P[i - 1])); if (i > 0 && i < P.length - 1) t.add(P[i].clone().sub(P[i - 1])); t.normalize(); const sd = new THREE.Vector3().crossVectors(N, t).normalize().multiplyScalar(hw);
    const ext = m.kind !== 'free' && (i === 0 || i === P.length - 1) ? t.clone().multiplyScalar(i === 0 ? -hw : hw) : new THREE.Vector3(); const q = P[i].clone().add(ext);
    pos.push(q.x + sd.x, q.y + sd.y, q.z + sd.z, q.x - sd.x, q.y - sd.y, q.z - sd.z); if (i) { const k = 2 * i; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: m.color, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })); mesh.userData = { mockup: true, contact: true }; mesh.raycast = () => {}; return mesh;
}
function buildMockups(list: any[]) { const g = new THREE.Group(); g.name = 'mockups'; g.userData.mockups = true; for (const m of list) { const r = mockRibbon(m); if (r) g.add(r); } return g; }
