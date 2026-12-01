// "See it in your yard": the 3D model in augmented reality on the customer's phone.
// iPhone/iPad: AR Quick Look with a USDZ made on the device (three.js USDZExporter, MIT).
// Android: <model-viewer> (Apache-2.0, self-hosted in public/mv) with WebXR / Scene Viewer.
import * as THREE from 'three';

const BASE = (import.meta as any).env?.BASE_URL || '/';
export const isIOS = () => /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** A copy of the 3D model with only solid meshes, centered on the origin, floor at 0, at the given scale. */
export function arScene(model: THREE.Object3D, scale = 1): THREE.Group {
  const src = model.clone(true); const drop: THREE.Object3D[] = [];
  src.traverse((o: any) => { if (o.isCSS2DObject || o.isLine || o.isPoints || o.isSprite) drop.push(o); });
  drop.forEach(o => o.parent?.remove(o));
  const box = new THREE.Box3().setFromObject(src); const c = box.getCenter(new THREE.Vector3());
  const g = new THREE.Group(); src.position.sub(new THREE.Vector3(c.x, box.min.y, c.z)); g.add(src); g.scale.setScalar(scale); g.updateMatrixWorld(true); return g;
}
export async function toUSDZ(g: THREE.Object3D): Promise<Blob> {
  const { USDZExporter } = await import('three/examples/jsm/exporters/USDZExporter.js');
  const arr = await new USDZExporter().parseAsync(g as any, { quickLookCompatible: true } as any); return new Blob([arr as any], { type: 'model/vnd.usdz+zip' });
}
export async function toGLB(g: THREE.Object3D): Promise<Blob> {
  const { GLTFExporter } = await import('three/examples/jsm/exporters/GLTFExporter.js');
  const buf = await new GLTFExporter().parseAsync(g, { binary: true }) as ArrayBuffer; return new Blob([buf], { type: 'model/gltf-binary' });
}
/** Opens AR Quick Look (iOS) — must run from a tap. */
export function openQuickLook(usdz: Blob) {
  const a = document.createElement('a'); a.rel = 'ar'; a.href = URL.createObjectURL(usdz); a.download = 'design.usdz'; const img = document.createElement('img'); img.alt = ''; a.appendChild(img);
  document.body.appendChild(a); a.click(); setTimeout(() => a.remove(), 1000);
}
let mvLoaded: Promise<void> | null = null;
export function loadModelViewer() {
  if (!mvLoaded) mvLoaded = new Promise((res, rej) => { if (customElements.get('model-viewer')) return res(); const s = document.createElement('script'); s.type = 'module'; s.src = BASE + 'mv/model-viewer.min.js'; s.onload = () => res(); s.onerror = rej; document.head.appendChild(s); });
  return mvLoaded;
}
