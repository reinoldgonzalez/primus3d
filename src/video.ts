/** Flythrough video: an orbit around the model rendered frame by frame.
 *  MP4 via WebCodecs (H.264) + mp4-muxer (MIT); falls back to MediaRecorder (MP4 on Safari, WebM elsewhere) in real time. */
import * as THREE from 'three';
import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

export interface VideoOpts { seconds: number; fps: number; w: number; h: number; onProgress?: (f: number) => void }
export interface VideoOut { blob: Blob; ext: 'mp4' | 'webm'; how: 'webcodecs' | 'recorder' }

async function pickCodec(w: number, h: number, fps: number): Promise<string | null> {
  const VE = (globalThis as any).VideoEncoder; if (!VE?.isConfigSupported) return null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42001f']) { try { const r = await VE.isConfigSupported({ codec, width: w, height: h, bitrate: 6e6, framerate: fps }); if (r?.supported) return codec; } catch { /* next */ } }
  return null;
}

export async function recordFlythrough(v3: any, o: VideoOpts, force?: 'recorder', pose?: (t: number) => void): Promise<VideoOut> {
  const w = o.w & ~1, h = o.h & ~1; const R: THREE.WebGLRenderer = v3.renderer; const cam: THREE.PerspectiveCamera = v3.camera;
  const size = R.getSize(new THREE.Vector2()); const pr = R.getPixelRatio(); const pos0 = cam.position.clone(), tgt0 = v3.controls.target.clone(), wasActive = v3.active;
  if (v3.needsBuild) v3.build();
  const box = new THREE.Box3().setFromObject(v3.model); if (box.isEmpty()) box.set(new THREE.Vector3(-3, 0, -3), new THREE.Vector3(3, 2.7, 3));
  const c = box.getCenter(new THREE.Vector3()); const s = Math.max(4, box.getSize(new THREE.Vector3()).length()); const a0 = Math.atan2(pos0.z - c.z, pos0.x - c.x);
  const frames = Math.round(o.seconds * o.fps);
  const orbit = (t: number) => { const ang = a0 + t * Math.PI * 2 * 0.85, k = Math.sin(Math.PI * t); const r = s * (1.1 - 0.2 * k); cam.position.set(c.x + r * Math.cos(ang), c.y + s * (0.5 - 0.15 * k), c.z + r * Math.sin(ang)); cam.lookAt(c); };
  const place = (t: number) => { if (pose) pose(t); else orbit(t); }; const draw = () => { if (v3.renderFrame) v3.renderFrame(); else R.render(v3.scene, cam); };
  v3.active = false; R.setPixelRatio(1); R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); v3.sizeHook?.(w, h);
  const restore = () => { R.setPixelRatio(pr); R.setSize(size.x, size.y, false); cam.position.copy(pos0); v3.controls.target.copy(tgt0); cam.aspect = size.x / size.y; cam.updateProjectionMatrix(); v3.controls.update(); v3.active = wasActive; v3.sizeHook?.(size.x * pr, size.y * pr); v3.resize?.(); };
  try {
    const codec = force ? null : await pickCodec(w, h, o.fps);
    if (codec) {
      const muxer = new Muxer({ target: new ArrayBufferTarget(), video: { codec: 'avc', width: w, height: h, frameRate: o.fps }, fastStart: 'in-memory' });
      let err: any = null; const VE = (globalThis as any).VideoEncoder, VF = (globalThis as any).VideoFrame;
      const enc = new VE({ output: (chunk: any, meta: any) => muxer.addVideoChunk(chunk, meta), error: (e: any) => { err = e; } });
      enc.configure({ codec, width: w, height: h, bitrate: w >= 1900 ? 8e6 : 5e6, framerate: o.fps });
      for (let i = 0; i < frames; i++) {
        if (err) throw err; place(i / (frames - 1)); draw();
        const fr = new VF(R.domElement, { timestamp: Math.round(i * 1e6 / o.fps), duration: Math.round(1e6 / o.fps) }); enc.encode(fr, { keyFrame: i % (o.fps * 2) === 0 }); fr.close();
        while (enc.encodeQueueSize > 8) await new Promise(r => setTimeout(r, 5));
        if (i % 10 === 0) { o.onProgress?.(i / frames); await new Promise(r => setTimeout(r, 0)); }
      }
      await enc.flush(); enc.close(); if (err) throw err; muxer.finalize();
      return { blob: new Blob([(muxer.target as ArrayBufferTarget).buffer], { type: 'video/mp4' }), ext: 'mp4', how: 'webcodecs' };
    }
    // fallback: record the canvas in real time
    const MR = (globalThis as any).MediaRecorder; if (!MR || !(R.domElement as any).captureStream) throw new Error('This browser cannot record video');
    const type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(t => MR.isTypeSupported?.(t)) || '';
    const stream = (R.domElement as any).captureStream(o.fps); const rec = new MR(stream, type ? { mimeType: type, videoBitsPerSecond: 5e6 } : {}); const chunks: Blob[] = [];
    rec.ondataavailable = (e: any) => { if (e.data?.size) chunks.push(e.data); }; const done = new Promise(r => { rec.onstop = r; }); rec.start(250);
    const t0 = performance.now(); const ms = o.seconds * 1000;
    await new Promise<void>(res => { const step = () => { const t = Math.min(1, (performance.now() - t0) / ms); place(t); draw(); o.onProgress?.(t); if (t < 1) requestAnimationFrame(step); else res(); }; requestAnimationFrame(step); });
    rec.stop(); stream.getTracks().forEach((t: any) => t.stop()); await done; const mp4 = /mp4/.test(rec.mimeType || type);
    return { blob: new Blob(chunks, { type: mp4 ? 'video/mp4' : 'video/webm' }), ext: mp4 ? 'mp4' : 'webm', how: 'recorder' };
  } finally { restore(); }
}
