/** Roof faces + 3D mesh (lazy-loaded). Straight skeleton from straight-skeleton v1.1.0 (MIT, pure TS) — never v2/v3 (GPL CGAL inside). */
import * as THREE from 'three';
import { SkeletonBuilder } from 'straight-skeleton';
import { Project, Pt } from './model';
import { RoofCfg, roofCfg, houseOutlines, offset, area, roofFacesCache, roofSig } from './roof';

export interface RoofFace { pts: { x: number; y: number; h: number }[]; wall?: boolean }
/** Roof faces for one outline (heights in meters above the eave). */
export function roofFaces(outline: Pt[], cfg: RoofCfg): RoofFace[] {
  const k = cfg.pitch / 12; let ring = outline.map(p => [p.x, p.y] as [number, number]); if (area(outline) < 0) ring = ring.reverse();
  if (cfg.type === 'flat') return [{ pts: outline.map(p => ({ ...p, h: 0.25 })) }];
  let sk: any; try { sk = SkeletonBuilder.BuildFromGeoJSON([[ring]]); } catch (e) { console.warn('roof skeleton failed', e); return [{ pts: outline.map(p => ({ ...p, h: 0.2 })) }]; }
  const faces: RoofFace[] = []; const H = new Map<string, number>(); const K = (x: number, y: number) => x.toFixed(4) + ',' + y.toFixed(4);
  const dLine = (p: any, a: any, b: any) => { const L = Math.hypot(b.X - a.X, b.Y - a.Y) || 1; return Math.abs((b.X - a.X) * (a.Y - p.Y) - (a.X - p.X) * (b.Y - a.Y)) / L; };
  for (const er of sk.Edges) for (const p of er.Polygon) { const h = dLine(p, er.Edge.Begin, er.Edge.End) * k; const kk = K(p.X, p.Y); if (!H.has(kk) || h > H.get(kk)!) H.set(kk, h); }
  const n = ring.length; const convex = (i: number) => { const a = ring[(i - 1 + n) % n], b = ring[i], c = ring[(i + 1) % n]; return (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) > 0; };
  const findIdx = (x: number, y: number) => ring.findIndex(r => Math.abs(r[0] - x) < 1e-6 && Math.abs(r[1] - y) < 1e-6);
  const move = new Map<string, { x: number; y: number }>(); const gables: RoofFace[] = [];
  if (cfg.type === 'gable') for (const er of sk.Edges) { const P = er.Polygon as any[]; if (P.length !== 3) continue; const a = er.Edge.Begin, b = er.Edge.End; const ia = findIdx(a.X, a.Y), ib = findIdx(b.X, b.Y); if (ia < 0 || ib < 0 || !convex(ia) || !convex(ib)) continue;
    const apex = P.find((q: any) => !(Math.abs(q.X - a.X) < 1e-6 && Math.abs(q.Y - a.Y) < 1e-6) && !(Math.abs(q.X - b.X) < 1e-6 && Math.abs(q.Y - b.Y) < 1e-6)); if (!apex) continue;
    const L = Math.hypot(b.X - a.X, b.Y - a.Y); if (L > 14) continue; // only sensible spans become gables
    const m = { x: (a.X + b.X) / 2, y: (a.Y + b.Y) / 2 }; const kk = K(apex.X, apex.Y); if (move.has(kk)) continue; move.set(kk, m); const h = H.get(kk) || 0;
    gables.push({ wall: true, pts: [{ x: a.X, y: a.Y, h: 0 }, { x: b.X, y: b.Y, h: 0 }, { x: m.x, y: m.y, h }] }); er.__gable = true; }
  for (const er of sk.Edges) { if (er.__gable) continue; const pts = (er.Polygon as any[]).map(q => { const kk = K(q.X, q.Y); const h = H.get(kk) || 0; const mv = move.get(kk); return mv ? { x: mv.x, y: mv.y, h } : { x: q.X, y: q.Y, h }; });
    const clean = pts.filter((q, i) => { const r = pts[(i + 1) % pts.length]; return Math.hypot(q.x - r.x, q.y - r.y) > 1e-6; }); if (clean.length >= 3) faces.push({ pts: clean }); }
  return [...faces, ...gables];
}

/** Three.js roof group for the project (null when there is no closed house outline). */
export function buildRoof(P: Project, wallMat?: THREE.Material): THREE.Group | null {
  const cfg = roofCfg(P); const outs = houseOutlines(P); if (!outs.length) return null;
  const top = Math.max(...P.walls.map(w => w.height)); const g = new THREE.Group(); g.userData = { kind: 'roof' };
  const rm = new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.85, flatShading: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1 });
  const gm = wallMat || new THREE.MeshStandardMaterial({ color: '#f1ede4', roughness: 0.9, side: THREE.DoubleSide });
  const fascia = new THREE.MeshStandardMaterial({ color: '#f7f7f5', roughness: 0.6, side: THREE.DoubleSide });
  for (const o of outs) { const eaves = offset(o, cfg.overhang); const base = top - cfg.overhang * (cfg.type === 'flat' ? 0 : cfg.pitch / 12);
    for (const f of roofFaces(eaves, cfg)) { const c2 = f.pts.map(q => new THREE.Vector2(q.x, q.y)); let tris: number[][];
      try { tris = THREE.ShapeUtils.triangulateShape(c2, []); } catch { continue; }
      const pos: number[] = []; for (const t of tris) { const V = t.map(i => f.pts[i]); const [a, b, c] = V; const ny = (c.x - a.x) * (b.y - a.y) - (b.x - a.x) * (c.y - a.y); // keep normals pointing up so both slopes shade correctly
        for (const q of ny >= 0 ? V : [a, c, b]) pos.push(q.x, base + q.h, q.y); }
      if (f.wall) { pos.length = 0; const [a, b, m] = f.pts; pos.push(a.x, base, a.y, b.x, base, b.y, m.x, base + m.h, m.y); }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.computeVertexNormals();
      let mat: THREE.Material = f.wall ? gm : rm;
      if (!f.wall) { // bake a little directional contrast per slope so the facets read in the flat editor lighting too
        const n = new THREE.Vector3(); const pa = geo.getAttribute('position'); const A = new THREE.Vector3().fromBufferAttribute(pa, 0), B = new THREE.Vector3().fromBufferAttribute(pa, 1), C = new THREE.Vector3().fromBufferAttribute(pa, 2);
        n.crossVectors(B.clone().sub(A), C.clone().sub(A)).normalize(); if (n.y < 0) n.negate(); const lit = Math.max(0, n.dot(new THREE.Vector3(0.75, 0.45, 0.5).normalize()));
        const m2 = rm.clone(); m2.color = new THREE.Color(cfg.color).multiplyScalar(0.6 + 0.85 * lit); mat = m2; }
      const mesh = new THREE.Mesh(geo, mat); mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData = { kind: 'roof' }; g.add(mesh); }
    // fascia band along the eaves
    const fp: number[] = []; const fh = 0.18; for (let i = 0; i < eaves.length; i++) { const a = eaves[i], b = eaves[(i + 1) % eaves.length]; fp.push(a.x, base, a.y, b.x, base, b.y, b.x, base - fh, b.y, a.x, base, a.y, b.x, base - fh, b.y, a.x, base - fh, a.y); }
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3)); fg.computeVertexNormals(); const fmesh = new THREE.Mesh(fg, fascia); fmesh.userData = { kind: 'roof' }; g.add(fmesh);
    // soffit (flat underside of the overhang)
    const sh = new THREE.Shape(eaves.map(q => new THREE.Vector2(q.x, q.y))); sh.holes.push(new THREE.Path(o.map(q => new THREE.Vector2(q.x, q.y))));
    const sg = new THREE.ShapeGeometry(sh); sg.rotateX(Math.PI / 2); const sm = new THREE.Mesh(sg, fascia); sm.position.y = base - fh; sm.userData = { kind: 'roof' }; g.add(sm); }
  return g;
}

/** Fill the 2D plan's hip/ridge lines without building meshes (used when the roof was never shown in 3D). */
export function computePlanFaces(P: Project) { const cfg = roofCfg(P); const faces: Pt[][] = []; for (const o of houseOutlines(P)) for (const f of roofFaces(offset(o, cfg.overhang), cfg)) if (!f.wall) faces.push(f.pts.map(q => ({ x: q.x, y: q.y }))); roofFacesCache.sig = roofSig(P); roofFacesCache.faces = faces; }
