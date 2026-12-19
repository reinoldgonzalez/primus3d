import { getContract, contractIssues } from './contract';
import { roofCfg } from './roof';
import { CAGE_DEFAULT, type CageCfg } from './cage';
import './style.css';
import { store, setViewSkin, DEFAULT_OPTIONS, newProject, uid, Pt, Wall, Room, Obj, Project, dist, wallLen, wallAngle, wallDir, polyArea, polyPerimeter, roomOutline, FLOORS, findSel, mergeCollinearWalls, migrate, ScanRef } from './model';
import { PlanView, Tool, findEnclosure } from './plan';
import * as SK from './sketch';
import * as MK from './mockup';
import * as PRO from './pro';
import { View3D } from './view3d';
import { PhotoView, PHOTO_MATS, PHOTO_SPRITES } from './photo';
import { fmtLen, fmtArea, parseLen, setUnits, getUnits, fmtAngle, FT, IN } from './units';
import { saveProject, listProjects, loadProject, deleteProject, lastProjectId, exportProjectJSON, importProjectJSON, requestPersist } from './storage';
import { blueprintToImageBlob, scanFormat, loadScanObject, parseRoomPlanJSON, detectArchFromScene, applyArch, pdfPageScores, blobToCanvas, pdfThumbs, type PdfText } from './importers';
import { isPhotoOfPaper, warpQuad, Quad } from './perspective';
import { warmOcr, analyze, cropPage, prepare, cropToDrawing, readAreaTable, footprintPx, deskew, lineDensity, looksLikePlan, Detection, type OcrWord } from './autoconvert';
import { geocodeExact, leeStreetLines, frontFromStreets, setbackIssues, lotFrame, leeStreet, SETBACK_DEFAULTS, leeFlood, leeParcel, leeParcelByStrap, leeStrapByAddress, aerialImage, leeBuildings, AERIALS, toLocal, setbacks, edgeName, lotArea } from './site';
import * as THREE from 'three';
import { shareUrl, decodeProject, getBiz, setBiz, useLinkBiz } from './share';
import { exportPNG, exportPDF, exportMaterialOrderPDF, exportDepositInvoicePDF, shareOrDownload, renderPlanCanvas, exportPermitPDF, download } from './export';
import { openNumpad, closeNumpad } from './numpad';
import { SEASON_LABEL, type Season } from './solar';
import { exportDXF } from './dxf';
import { CATALOG, CATEGORIES, OPENINGS, CAT_BY_KEY, PAINTS, FINISHES, MATS, HEADERS, HEADER_BY_KEY, autoHeader, CAT_GROUPS, groupOf, syncSizeName } from './catalog';
import { netArea, isSurfaceObj, isSurfaceRoom, setLayer, netOf, layerOrder } from './layers';
import { takeoff, money, money2, cfg, options, optionPrice, priceLists, savePriceList, priceBook, savePriceBook } from './takeoff';
import { TEMPLATES } from './templates';
import * as SC from './showcase';
import { $, h, toast, modal, prompt, closeModal, fileBtn, deskWords } from './ui';

type View = 'plan' | '3d' | 'walk' | 'photo';
let fitDirty = true; // re-frame the 3D camera next time 3D is shown (after load / convert / template)
let view: View = 'plan'; let split = false;

// ---------- DOM ----------
const app = $('#app');
let presenter: import('./present').Presenter | null = null;
const scx: SC.Ctx = { v3: null as any, presenter: () => presenter, ensurePresent: async () => { if (!presenter?.on) await togglePresent(true); return presenter!; }, base: () => fileBase(), redraw: () => plan.redraw() };
const plan = new PlanView($('#plan') as HTMLCanvasElement, {
  askDistance: async (m) => { const s = await prompt('Set real length', `You marked ${fmtLen(m)} on the image. What is the real length?`, '', 'Examples: 12\' 6"  ·  12 6  ·  150"  ·  3.5m'); if (s == null) return null; const v = parseLen(s); if (!v) { toast('Could not read that length'); return null; } return v; },
  onDraftChange: () => { updateHint(); updateDraftBar(); },
  toast,
  onSketch: (res, kind) => sketchChip(res, kind),
  onDimTap: (id, sx, sy) => lengthEditor(id, sx, sy),
});
let underlay: any = null;
const v3 = new View3D($('#v3d'), {
  askDistance: async (m) => { const s = await prompt('Real distance', `Those two points are ${fmtLen(m)} apart in the scan. Real distance?`, ''); if (s == null) return null; return parseLen(s); },
  toast, onScanUnderlay: (u) => { underlay = u; plan.scanUnderlay = u; plan.redraw(); },
});
scx.v3 = v3; let paintMode = false; let mockOn = false;
/** ✏️ 3D mockup pen: on = draw on walls / floors instead of orbiting (two fingers still orbit / zoom). */
function setMock(on: boolean) { mockOn = on; MK.setMockup(v3, on); if (on) { paintMode = false; document.getElementById('paintbar')?.remove(); MK.mockBar(v3, () => setMock(false)); document.documentElement.style.setProperty('--stageTop', ($('#stage').getBoundingClientRect().top | 0) + 'px'); { const mob = matchMedia('(max-width: 760px)').matches; toast(mob ? 'Draw on a wall or floor' : 'Draw on a wall or floor · two fingers or right-drag to orbit', mob ? 1800 : 3000); $('#toast').classList.add('sketchy'); setTimeout(() => $('#toast').classList.remove('sketchy'), 2200); } } else document.getElementById('mockbar')?.remove(); renderDock(); } v3.onWallTap = (kind, id) => { if (paintMode && view === '3d' && !store.readOnly) SC.handlePaintTap(scx, kind, id); };
store.on(w => { if (w === 'select' && !store.sel) document.getElementById('paintbar')?.remove(); });
const photo = new PhotoView($('#photo') as HTMLCanvasElement);
photo.onChange = () => renderDock();

// ---------- views ----------
function setView(v: View) {
  if ((v === 'plan' || v === 'photo') && presenter?.on && !split) void togglePresent(false);
  view = v; app.dataset.view = v; app.classList.toggle('split', split && (v === 'plan' || v === '3d'));
  document.querySelectorAll('#views button[data-v]').forEach(b => b.classList.toggle('on', (b as HTMLElement).dataset.v === v));
  const show3d = v === '3d' || v === 'walk' || (split && v === 'plan');
  plan.setVisible(v === 'plan' || (split && v === '3d')); v3.setActive(show3d);
  if (v === 'walk') { SC.stopReveal(v3); v3.setMode('walk'); } else if (v3.mode === 'walk') v3.setMode('orbit');
  if (v !== '3d' && mockOn) setMock(false); if (v !== '3d') document.getElementById('compare')?.remove(); if (v !== 'plan') document.getElementById('elev')?.remove(); if (v !== 'plan') document.getElementById('sketchchip')?.remove();
  scx.v3 = v3; document.getElementById('paintbar')?.remove(); if (v === 'walk') { if (v3.needsBuild) v3.build(); SC.walkUI(scx, true); } else SC.walkUI(scx, false);
  if (show3d) requestAnimationFrame(() => { v3.resize(); if (fitDirty) { v3.fitView(); fitDirty = false; } });
  if (v === 'photo') { photo.resize(); if (store.p.photos.length && !photo.design) photo.open(store.p.photos[store.p.photos.length - 1]); }
  renderPhotoEmpty();
  if (v !== 'plan') plan.setTool('select');
  renderDock(); updateHint(); renderCtx();
}
document.querySelectorAll('#views button[data-v]').forEach(b => b.addEventListener('click', () => setView((b as HTMLElement).dataset.v as View)));
$('#splitBtn').addEventListener('click', () => { split = !split; $('#splitBtn').classList.toggle('on', split); setView(view === 'walk' || view === 'photo' ? 'plan' : view); setTimeout(() => { plan.resize(); v3.resize(); }, 50); });

// ---------- dock (tools) ----------
/** Keyboard shortcut shown on the desktop toolbar and in tooltips (handled in the keydown listener). */
const DOCK_KEYS: Record<string, string> = { select: 'V', sel3: 'V', psel: 'V', wall: 'W', room: 'R', measure: 'M', meas3: 'M', door: 'D', item: 'I', quick: 'Q', erase: 'E', layers: 'L', aer: 'A', reset: 'F' };
interface DockBtn { id: string; icon: string; label: string; on?: boolean; act: () => void }
function renderDock() {
  syncSketchBar();
  const d = $('#dock'); d.innerHTML = ''; let btns: DockBtn[] = [];
  if (view === 'plan') {
    const planBtns: DockBtn[] = [
    { id: 'select', icon: '👆', label: 'Select', on: plan.tool === 'select' && !plan.eraser, act: () => setTool('select') },
    ...(store.p.background ? [{ id: 'aer', icon: store.p.background.visible ? '🙈' : '🛰️', label: store.p.background.visible ? (store.p.geo ? 'Hide aerial' : 'Hide image') : (store.p.geo ? 'Show aerial' : 'Show image'), act: () => { document.getElementById('aerpanel')?.remove(); store.mutate(p => { if (p.background) p.background.visible = !p.background.visible; }); renderDock(); plan.redraw(); } }] : []),
    ...(store.p.background && store.p.background.visible ? [{ id: 'aerfade', icon: '🎚️', label: store.p.geo ? 'Aerial fade' : 'Image fade', on: !!document.getElementById('aerpanel'), act: () => aerialPanel() }] : []),
    { id: 'site', icon: '🟩', label: 'Site area', on: (plan.tool === 'room' && !!plan.roomPreset) || (plan.tool === 'wall' && !!plan.fenceKind), act: () => siteMenu() },
    { id: 'erase', icon: '🧽', label: plan.eraser ? 'Eraser ON' : 'Eraser', on: plan.eraser, act: () => { const on = !plan.eraser; setTool('select'); plan.eraser = on; store.select(null); renderDock(); updateHint(); toast(on ? 'Eraser: tap anything to delete it, one at a time. Tap Eraser again to stop.' : 'Eraser off'); } },
    { id: 'layers', icon: '📋', label: 'Objects', act: () => objectsList() },
    { id: 'quick', icon: '⬛', label: 'Quick room', act: () => quickRoom() },
    { id: 'measroom', icon: '🔢', label: 'Measure room', act: () => PRO.roomWizard({ x: plan.v.cx, y: plan.v.cy }, () => { setTool('select'); }) },
    { id: 'sketch', icon: '✏️', label: 'Sketch', on: plan.tool === 'sketch', act: () => (plan.sketchMove = false, setTool(plan.tool === 'sketch' ? 'select' : 'sketch')) },
    { id: 'wall', icon: '📏', label: 'Draw walls', on: plan.tool === 'wall' && !plan.fenceKind, act: () => setTool('wall') },
    { id: 'room', icon: '🔷', label: 'Floor / area', on: plan.tool === 'room' && !plan.roomPreset, act: () => areaMenu() },
    { id: 'door', icon: '🚪', label: 'Door/window', on: ['door', 'window', 'slider', 'opening'].includes(plan.tool), act: () => openCatalog('Doors') },
    { id: 'item', icon: '🛋️', label: 'Add item', act: () => openCatalog() },
    { id: 'measure', icon: '📐', label: 'Measure', on: plan.tool === 'measure', act: () => setTool('measure') },
    ];
    if (!document.body.classList.contains('desk')) {
      const first = ['select', 'quick', 'wall', 'sketch', 'measroom', 'item'];
      const rank = (id: string) => { const i = first.indexOf(id); return i >= 0 ? i : 100; };
      btns = [...planBtns].sort((a, b) => rank(a.id) - rank(b.id));
    } else btns = planBtns;
  }
  else if (view === '3d') btns = [
    { id: 'sel3', icon: '👆', label: 'Select', on: v3.tool === 'select', act: () => { v3.setTool('select'); renderDock(); updateHint(); } },
    { id: 'item', icon: '🛋️', label: 'Add item', act: () => openCatalog() },
    { id: 'meas3', icon: '📐', label: 'Measure', on: v3.tool === 'measure', act: () => { v3.setTool('measure'); renderDock(); updateHint(); } },
    { id: 'top', icon: '⬇️', label: 'Top view', act: () => topView() },
    { id: 'reset', icon: '🎯', label: 'Reset view', act: () => v3.fitView() },
    { id: 'cut', icon: '✂️', label: 'Low walls', on: v3.lowWalls, act: () => { v3.lowWalls = !v3.lowWalls; store.emit('change'); renderDock(); } },
    { id: 'ar', icon: '📱', label: 'AR in yard', act: () => arMenu() },
    { id: 'present', icon: '✨', label: 'Realistic', on: !!presenter?.on, act: () => togglePresent() },
    { id: 'dollhouse', icon: '🏡', label: 'Dollhouse', on: v3.dollhouse, act: async () => { scx.v3 = v3; await SC.dollhouse(scx, !v3.dollhouse); renderDock(); } },
    { id: 'ceil', icon: '🏠', label: 'Ceilings', on: v3.showCeilings, act: () => { v3.showCeilings = !v3.showCeilings; store.emit('change'); renderDock(); } },
    { id: 'video', icon: '🎬', label: 'Video', on: false, act: () => void videoMenu() },
    { id: 'mockup', icon: '✏️', label: 'Mockup', on: mockOn, act: () => setMock(!mockOn) },
    { id: 'compare', icon: '🆚', label: PRO.hasOptionA() ? 'Compare B' : 'Compare A/B', on: PRO.hasOptionA(), act: () => { PRO.compareAB(v3, (a, b, meta) => PRO.comparePDF(a, b, store.p.name, { ...meta, client: store.p.client }).then(bl => shareOrDownload(bl, fileBase() + '-options.pdf')), () => renderDock()); renderDock(); } },
    { id: 'paint', icon: '🖌️', label: 'Paint', on: paintMode, act: () => { paintMode = !paintMode; if (!paintMode) document.getElementById('paintbar')?.remove(); renderDock(); toast(paintMode ? 'Paint: tap a wall or floor in 3D' : 'Paint off', 2200); } },
    { id: 'roof', icon: '🛖', label: 'Roof', on: presenter?.on ? (store.p as any).roof?.show !== false : v3.showRoof, act: () => { if (presenter?.on) { const on = (store.p as any).roof?.show !== false; store.mutate(p => { (p as any).roof = { ...((p as any).roof || {}), show: !on }; }); renderDock(); return; } v3.showRoof = !v3.showRoof; store.emit('change'); renderDock(); if (v3.showRoof && !(store.p as any).roof) toast('Automatic roof from the walls. Menu → Roof to pick hip/gable and pitch.', 4000); } },
  ];
  else if (view === 'walk') btns = [
    { id: 'eye', icon: '🚶', label: 'Start in a room', act: () => { const r = store.p.rooms.find(r => !r.outdoor) || store.p.rooms[0]; if (r) { const c = centroid(roomOutline(r)); v3.glideTo(c.x, c.y); } } },
    { id: 'tour', icon: '🎥', label: 'Interior tour', act: () => { const pts = SC.tourPoints(store.p); if (pts.length < 2) toast('Add doors between rooms for a tour'); else v3.startTour(pts); } },
    { id: 'tourvid', icon: '🎞️', label: 'Tour video', act: () => { scx.v3 = v3; void SC.tourClip(scx); } },
    { id: 'orbit', icon: '🔄', label: 'Back to 3D', act: () => setView('3d') },
  ];
  else btns = [
    { id: 'pnew', icon: '📷', label: 'New photo', act: () => {} },
    { id: 'psel', icon: '👆', label: 'Select', on: photo.tool === 'select', act: () => { photo.tool = 'select'; photo.draft = []; renderDock(); updateHint(); photo.draw(); } },
    { id: 'pplant', icon: '🌴', label: 'Plants & items', on: photo.tool === 'sprite', act: () => photoSpritePicker() },
    { id: 'parea', icon: '🟫', label: 'Material area', on: photo.tool === 'area', act: () => photoMatPicker() },
    { id: 'pcurb', icon: '〰️', label: 'Curbing', on: photo.tool === 'curb', act: () => { photo.tool = 'curb'; photo.draft = []; renderDock(); updateHint(); } },
    { id: 'pmeas', icon: '📏', label: 'Measure', on: photo.tool === 'refrect' || photo.tool === 'pmeasure', act: () => photoMeasure() },
    { id: 'phz', icon: '🌅', label: 'Horizon', on: photo.tool === 'horizon', act: () => { photo.tool = photo.tool === 'horizon' ? 'select' : 'horizon'; renderDock(); updateHint(); photo.draw(); } },
    { id: 'pbefore', icon: '👁️', label: 'Hold: before', act: () => {} },
  ];
  for (const b of btns) {
    if (b.id === 'pnew') { d.append(fileBtn('tool', 'image/*', [h('span', { class: 'ti' }, b.icon), h('span', { class: 'tl' }, b.label)], fs => newPhotoDesign(fs[0]), { id: 'tool-pnew' })); continue; }
    const key = DOCK_KEYS[b.id]; const el = h('button', { class: 'tool' + (b.on ? ' on' : ''), id: 'tool-' + b.id, onclick: b.act, title: key ? `${b.label} (${key})` : b.label }, h('span', { class: 'ti' }, b.icon), h('span', { class: 'tl' }, b.label), key ? h('kbd', {}, key) : null);
    if (b.id === 'pbefore') { const on = () => { photo.before = true; photo.draw(); }, off = () => { photo.before = false; photo.draw(); }; el.addEventListener('pointerdown', on); el.addEventListener('pointerup', off); el.addEventListener('pointerleave', off); el.addEventListener('pointercancel', off); }
    d.append(el);
  }
  if (view === 'photo' && photo.selId) d.append(h('button', { class: 'tool', onclick: () => photo.scaleSel(1.2) }, h('span', { class: 'ti' }, '➕'), h('span', { class: 'tl' }, 'Bigger')), h('button', { class: 'tool', onclick: () => photo.scaleSel(1 / 1.2) }, h('span', { class: 'ti' }, '➖'), h('span', { class: 'tl' }, 'Smaller')), h('button', { class: 'tool', onclick: () => photo.flipSel() }, h('span', { class: 'ti' }, '↔️'), h('span', { class: 'tl' }, 'Flip')), h('button', { class: 'tool danger', onclick: () => photo.deleteSel() }, h('span', { class: 'ti' }, '🗑️'), h('span', { class: 'tl' }, 'Delete')));
  if (view === 'photo' && (photo.tool === 'area' || photo.tool === 'curb') && photo.draft.length) d.append(h('button', { class: 'tool primary', onclick: () => { photo.finishDraft(); renderDock(); updateHint(); } }, h('span', { class: 'ti' }, '✅'), h('span', { class: 'tl' }, 'Done')));
  requestAnimationFrame(syncDockFade);
}
/** Floating panel: how strong the aerial / traced image shows (lines stay), and where it appears. Saved with the project. */
function syncDockFade() { const d = document.getElementById('dock'); if (!d) return; d.classList.toggle('more-r', !document.body.classList.contains('desk') && d.scrollWidth - d.scrollLeft - d.clientWidth > 6); }
document.getElementById('dock')?.addEventListener('scroll', syncDockFade, { passive: true });
window.addEventListener('resize', syncDockFade);
function aerialPanel() {
  const old = document.getElementById('aerpanel'); if (old) { old.remove(); renderDock(); return; } const bg = store.p.background; if (!bg) return;
  const pct = h('b', {}, Math.round(bg.opacity * 100) + '%');
  const sl = h('input', { type: 'range', min: '0', max: '100', step: '5', value: String(Math.round(bg.opacity * 100)), 'aria-label': 'Aerial strength' }) as HTMLInputElement;
  sl.addEventListener('input', () => { const b = store.p.background; if (!b) return; b.opacity = +sl.value / 100; pct.textContent = sl.value + '%'; plan.redraw(); });
  sl.addEventListener('change', () => { const v = +sl.value / 100; store.mutate(p => { if (p.background) p.background.opacity = v; }); });
  const cb = (label: string, get: () => boolean, set: (v: boolean) => void) => { const i = h('input', { type: 'checkbox' }) as HTMLInputElement; i.checked = get(); i.addEventListener('change', () => { store.mutate(() => set(i.checked)); plan.redraw(); }); return h('label', { class: 'apchk' }, i, ' ', label); };
  const yr = bg.year ? ` · photo from ${bg.year}` : '';
  const el = h('div', { id: 'aerpanel' }, h('div', { class: 'aphead' }, h('span', {}, (store.p.geo ? 'Aerial' : 'Image') + ' strength ', pct), h('button', { class: 'btn', onclick: () => { el.remove(); renderDock(); } }, '✕')),
    sl, h('div', { class: 'aprow' }, cb('On the 3D ground', () => store.p.background?.in3d !== false, v => { if (store.p.background) store.p.background.in3d = v; }), cb('In the PDF', () => store.p.background?.inPdf !== false, v => { if (store.p.background) store.p.background.inPdf = v; })),
    h('small', { class: 'muted' }, (bg.name || '') + yr + ' · your traced lines always stay'));
  $('#stage').append(el); renderDock();
}
let fitPb: () => void = () => {};
/** Customer view: real sky, shadows, textures, pool water, day → night. */
const MOOD_SL: Record<string, number> = { day: 0.12, golden: 0.5, evening: 0.86, night: 1 };
async function togglePresent(force?: boolean) {
  const want = force ?? !presenter?.on; document.getElementById('presbar')?.remove();
  if (!want) { presenter?.disable(); v3.dollhouse = false; v3.presenting = false; setViewSkin(null); tierPick = -1; v3.needsBuild = true; plan.redraw(); renderDock(); return; }
  if (!presenter) { const { Presenter } = await import('./present'); presenter = new Presenter(v3); }
  v3.presenting = true; v3.needsBuild = true; await presenter.enable(); renderDock();
  const sl = h('input', { type: 'range', min: '0', max: '100', value: String(Math.round(presenter.time * 100)), 'aria-label': 'Time of day' }) as HTMLInputElement;
  const timeLbl = h('span', { class: 'ptime' }, presenter.solarLabel || '') as HTMLElement;
  const seasons: Season[] = ['summer', 'equinox', 'winter'];
  const seasonBtn = h('button', { class: 'chip pseason', 'aria-label': 'Sun path season', title: 'Switch sun-path season (Cape Coral 26.56°N)', onclick: () => { const nx = seasons[(seasons.indexOf(presenter!.season) + 1) % seasons.length]; presenter!.setSeason(nx); seasonBtn.textContent = SEASON_LABEL[nx]; timeLbl.textContent = presenter!.solarLabel; } }, SEASON_LABEL[presenter.season]) as HTMLButtonElement;
  sl.addEventListener('input', () => { const t = +sl.value / 100; presenter!.setTime(t); timeLbl.textContent = presenter!.solarLabel; const m = t < 0.31 ? 'day' : t < 0.68 ? 'golden' : t < 0.95 ? 'evening' : 'night'; if (m !== presenter!.mood) { presenter!.mood = m; document.getElementById('moods')?.replaceWith(SC.moodChips(scx, m, x => { sl.value = String(Math.round(MOOD_SL[x] * 100)); timeLbl.textContent = presenter!.solarLabel; })); } });
  scx.v3 = v3; const st: any = (store.p as any).style; if (st?.mood) presenter.setMood(st.mood);
  timeLbl.textContent = presenter.solarLabel;
  const acts = h('div', { class: 'pchips pacts' }, ...([['🎨', 'Style', () => SC.stylePicker(scx)], ['🏡', 'Dollhouse', async () => { await SC.dollhouse(scx, !v3.dollhouse); renderDock(); }], ['🎬', 'Reveal clip', () => SC.revealClip(scx)], ['📸', 'Snapshot', () => SC.snapshot(scx)], ['🔖', 'Views', () => SC.viewsMenu(scx)]] as [string, string, () => any][]).map(([i, l, f]) => h('button', { class: 'chip', 'aria-label': l, title: l, onclick: f }, i + ' ' + l)));
  const colBtn = h('button', { class: 'btn pcol', 'aria-label': 'Collapse realistic controls', title: 'Hide controls to see full 3D view', onclick: () => { const p = $('#presbar'); const c = p.classList.toggle('collapsed'); colBtn.textContent = c ? '✨ Controls ▴' : '▾'; colBtn.setAttribute('aria-label', c ? 'Show realistic controls' : 'Collapse realistic controls'); fitPb(); } }, '▾') as HTMLButtonElement;
  $('#stage').append(h('div', { id: 'presbar' },
    h('div', { class: 'prow' }, SC.moodChips(scx, presenter.mood, m => { sl.value = String(Math.round(MOOD_SL[m] * 100)); timeLbl.textContent = presenter!.solarLabel; }), h('span', { class: 'psun' }, '☀️'), sl, h('span', { class: 'psun' }, '🌙'), timeLbl, seasonBtn, h('button', { class: 'btn pmore', 'aria-label': 'More options', title: 'More options', onclick: () => { $('#presbar').classList.toggle('open'); fitPb(); } }, '⋯'), colBtn, h('button', { class: 'btn pclose', 'aria-label': 'Close presentation', onclick: () => togglePresent(false) }, '✕')),
    h('div', { class: 'prow prow2' }, acts, tierChips(store.p))));
  const pb = $('#presbar'); fitPb = () => setTimeout(fit, 0); const fit = () => document.documentElement.style.setProperty('--presh', (pb.offsetHeight + 14) + 'px'); fit(); setTimeout(fit, 300);
}
/** Augmented reality: real size (walk around it in the yard) or tabletop size. */
async function arMenu() {
  const sz = await modal('See it in AR', h('div', {}, h('p', { class: 'muted' }, 'Opens the design in augmented reality with the phone camera. Real size: stand in the yard and walk through it. Tabletop: a small model on a table (1/4" = 1\'-0").')), [{ label: 'Tabletop', value: 1 / 48 }, { label: 'Real size', primary: true, value: 1 }]);
  if (!sz) return; const ar = await import('./ar'); toast('Making the AR model…', 2500); v3.build(); const g = ar.arScene(v3.model, sz);
  try {
    if (ar.isIOS()) { const blob = await ar.toUSDZ(g); const url = URL.createObjectURL(blob);
      const a = h('a', { rel: 'ar', href: url, class: 'btn primary arbtn' }, h('img', { alt: '', src: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', style: 'width:1px;height:1px' }), '📱 Open in AR');
      modal('AR ready', h('div', {}, h('p', {}, 'Tap the button, then point the camera at the ground (or a table) and move the phone slowly.'), a, h('p', { class: 'muted' }, `Model: ${(blob.size / 1e6).toFixed(1)} MB, made on this phone.`)), [{ label: 'Close', value: null }]); return; }
    const blob = await ar.toGLB(g); await ar.loadModelViewer(); const url = URL.createObjectURL(blob);
    const mv = document.createElement('model-viewer') as any; mv.setAttribute('src', url); mv.setAttribute('ar', ''); mv.setAttribute('ar-modes', 'webxr scene-viewer quick-look'); mv.setAttribute('camera-controls', ''); mv.setAttribute('shadow-intensity', '1'); mv.setAttribute('ar-scale', 'fixed'); mv.style.cssText = 'width:100%;height:55vh;background:#eef2f5;border-radius:12px';
    const btn = h('button', { slot: 'ar-button', class: 'btn primary arbtn' }, '📱 View in your space'); mv.appendChild(btn);
    modal('AR', h('div', {}, mv, h('p', { class: 'muted' }, 'On Android phones with AR: tap “View in your space”. On a computer you can spin the model; open this on a phone for AR.')), [{ label: 'Close', value: null }], { wide: true });
  } catch (e: any) { console.error(e); toast('Could not make the AR model: ' + (e.message || e), 6000); }
}
/** Measure on a yard photo: tap the 4 corners of a flat rectangle you know (paver, slab, mat), then tap two ground points. */
async function photoMeasure(reset = false) {
  const d = photo.design; if (!d) { toast('Open a photo first'); return; }
  if (photo.tool === 'pmeasure' || photo.tool === 'refrect') { photo.tool = 'select'; photo.draft = []; renderDock(); updateHint(); photo.draw(); return; }
  if (d.ref && !reset) { const r = await modal('Measure on the photo', h('p', {}, `Reference: ${fmtLen(d.ref.w, { short: true })} × ${fmtLen(d.ref.h, { short: true })} rectangle. Tap two points on the ground to measure between them.`), [{ label: 'New reference', value: 'new' }, { label: 'Clear measurements', value: 'clear' }, { label: 'Measure', primary: true, value: 'go' }]);
    if (r === 'new') return photoMeasure(true); if (r === 'clear') { store.mutate(() => { d.meas = []; }); photo.draw(); return; } if (r !== 'go') return; photo.tool = 'pmeasure'; photo.draft = []; renderDock(); updateHint(); return; }
  const ok = await modal('Measure on the photo', h('div', {}, h('p', {}, 'Find something flat and rectangular on the ground that you know the size of — a paver, a 2×2 ft tile, a concrete slab joint, a door mat, or two tape marks.'), h('p', {}, 'Tap its 4 corners in order going around it. Then type its two side lengths.'), h('p', { class: 'muted' }, 'Measures flat ground only (not walls or roofs). Expect about ±5% — use the biggest reference you can (a whole slab beats one paver) and measure on site before ordering.')), [{ label: 'Cancel', value: null }, { label: 'Tap 4 corners', primary: true, value: true }]);
  if (!ok) return; photo.tool = 'refrect'; photo.draft = []; renderDock(); updateHint();
  photo.onRefDone = async pts => {
    const a = await prompt('Reference size', 'Length of the 1st side (corner 1 → 2):', '', 'e.g. 2  ·  16"  ·  12 6'); const w = a ? parseLen(a.includes("'") || a.includes('"') || /m$/.test(a) ? a : a + "'") : 0;
    const b = w ? await prompt('Reference size', 'Length of the 2nd side (corner 2 → 3):', a || '', 'e.g. 2  ·  16"') : null; const hh = b ? parseLen(b.includes("'") || b.includes('"') || /m$/.test(b) ? b : b + "'") : 0;
    photo.draft = []; if (!w || !hh) { photo.tool = 'select'; renderDock(); updateHint(); photo.draw(); toast('Measuring cancelled'); return; }
    store.mutate(() => { d.ref = { pts, w, h: hh }; }); photo.tool = 'pmeasure'; renderDock(); updateHint(); photo.draw(); toast('Now tap two points on the ground to measure', 4000);
  };
}
function setTool(t: Tool) { if (view !== 'plan') setView('plan'); if (t !== 'select' && store.sel) store.select(null); if (t !== 'room') plan.roomPreset = null; plan.eraser = false; plan.fenceKind = null; plan.setTool(t); renderDock(); updateHint(); }

// ---------- ✏️ Sketch: settings strip, the "was that right?" chip, and the exact-length editor ----------
function syncSketchBar() {
  const on = view === 'plan' && plan.tool === 'sketch'; let bar = document.getElementById('sketchbar'); if (!on) { bar?.remove(); return; } if (bar) return;
  const o = plan.sketchOpts; const seg = (opts: [string, string][], cur: () => string, set: (v: string) => void, title: string) => { const w = h('div', { class: 'pchips', role: 'group', 'aria-label': title }); const draw = () => { w.innerHTML = ''; for (const [v, l] of opts) w.append(h('button', { class: 'chip' + (cur() === v ? ' on' : ''), 'aria-label': title + ' ' + l, onclick: () => { set(v); draw(); } }, l)); }; draw(); return w; };
  bar = h('div', { id: 'sketchbar' }, h('span', { class: 'pt' }, '✏️ Sketch'),
    seg([['90', '90°'], ['45', '45°'], ['0', 'Free']], () => String(o.snap), v => { o.snap = +v as any; }, 'Angle snap'),
    seg([['1', '⤾ Close'], ['0', 'Open']], () => (o.close ? '1' : '0'), v => { o.close = v === '1'; }, 'Auto-close'),
    seg([['wall', '🧱 Wall'], ['retaining', '🪨 Retaining'], ['fence', '🚧 Fence']], () => plan.sketchAs, v => { plan.sketchAs = v as any; }, 'Sketch as'),
    h('button', { class: 'btn', 'aria-label': 'Done sketching', onclick: () => setTool('select') }, '✓ Done'),
    h('button', { class: 'chip' + (plan.sketchMove ? ' on' : ''), id: 'sketchpan', 'aria-pressed': String(plan.sketchMove), title: 'Move / zoom the view with one finger instead of drawing', onclick: (ev: Event) => { plan.sketchMove = !plan.sketchMove; const b = ev.currentTarget as HTMLElement; b.classList.toggle('on', plan.sketchMove); b.setAttribute('aria-pressed', String(plan.sketchMove)); b.textContent = plan.sketchMove ? '✋ Moving' : '✋ Move'; } }, plan.sketchMove ? '✋ Moving' : '✋ Move'));
  $('#stage').append(bar);
}
let chipT: any = 0;
function sketchChip(res: { walls: string[]; objects: string[]; room?: string }, kind: string) {
  document.getElementById('sketchchip')?.remove(); clearTimeout(chipT); const ids = res.walls; const curved = store.p.walls.some(w => ids.includes(w.id) && w.curve);
  const what = kind.startsWith('poly') ? `${ids.length || res.objects.length} sides${res.room ? ' · room added' : ''}` : kind === 'curve' ? 'curved wall' : 'straight wall';
  const chip = h('div', { id: 'sketchchip' }, h('span', {}, '✨ ' + what),
    ...(ids.length ? [curved ? h('button', { class: 'chip', onclick: () => { store.mutate(P => SK.flipCurve(P, ids, false)); chip.remove(); } }, '📏 Straighten') : h('button', { class: 'chip', onclick: () => { store.mutate(P => SK.flipCurve(P, ids, true)); chip.remove(); } }, '⌒ Make curve')] : []),
    h('button', { class: 'chip', onclick: () => { store.undo(); chip.remove(); } }, '↶ Undo'));
  $('#stage').append(chip); chipT = setTimeout(() => chip.remove(), 6000);
}
/** "12", "12'", "12'6\"", "12 6", "12ft 6in", "150\"", "3.5m" → meters (a bare number = feet). */
function parseSize(t: string): number | null { let s = t.trim().toLowerCase().replace(/\s*(feet|foot|ft)\b\.?/g, "'").replace(/\s*(inches|inch|in)\b\.?/g, '"'); if (/^\d+(\.\d+)?$/.test(s)) s += "'"; const v = parseLen(s); return v && v > 0 ? v : null; }
/** Inline exact-length editor next to a wall's dimension (or from the selection bar). Corners stay joined; one undo step. */
function lengthEditor(id: string, sx?: number, sy?: number) {
  document.getElementById('leneditor')?.remove(); const w = store.wall(id); if (!w || store.readOnly) return; store.select({ kind: 'wall', id });
  let anchor: 'auto' | 'a' | 'center' | 'b' = 'auto';
  const inp = h('input', { class: 'inp', value: fmtLen(SK.wallLenOf(w)), 'aria-label': 'Wall length', inputmode: 'decimal', autocomplete: 'off', enterkeyhint: 'done' }) as HTMLInputElement;
  const anc = h('div', { class: 'pchips', role: 'group', 'aria-label': 'Keep fixed' }); const drawA = () => { anc.innerHTML = ''; for (const [v, l] of [['auto', 'Auto'], ['a', 'Start'], ['center', 'Center'], ['b', 'End']] as const) anc.append(h('button', { class: 'chip' + (anchor === v ? ' on' : ''), 'aria-label': 'Keep ' + l + ' fixed', onclick: () => { anchor = v; drawA(); } }, l)); }; drawA();
  const kpBtn = h('button', { type: 'button', class: 'btn sq', title: 'Feet/inches keypad', 'aria-label': 'Open keypad', onclick: () => openNumpad({ title: 'Wall length', value: inp.value, onApply: val => { inp.value = val; apply(); } }) }, '⌨️');
  const box = h('div', { id: 'leneditor', role: 'dialog', 'aria-label': 'Set wall length' }, h('b', {}, w.curve ? '⌒ Curved wall length' : '📏 Wall length'), h('div', { class: 'row' }, inp, kpBtn), h('small', { class: 'muted' }, 'Keep fixed:'), anc,
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { closeNumpad(); box.remove(); } }, 'Cancel'), h('button', { class: 'btn primary', onclick: () => apply() }, 'Set')));
  const apply = () => { const v = parseSize(inp.value); if (!v) { inp.classList.add('bad'); toast('Try 12\' 6" · 12 6 · 150" · 3.5m'); return; } let ok = false; store.mutate(P => { ok = SK.setWallLength(P, id, v, anchor); }); closeNumpad(); box.remove(); if (ok) toast(`Wall set to ${fmtLen(v)} · corners kept joined · Undo to go back`); };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') apply(); if (e.key === 'Escape') { closeNumpad(); box.remove(); } });
  const st = $('#stage'); st.append(box); const r = st.getBoundingClientRect(); const pr = $('#plan').getBoundingClientRect();
  if (sx != null && sy != null) { box.style.left = Math.max(8, Math.min(r.width - box.offsetWidth - 8, pr.left - r.left + sx - box.offsetWidth / 2)) + 'px'; box.style.top = Math.max(8, Math.min(r.height - box.offsetHeight - 8, pr.top - r.top + sy + 18)) + 'px'; } else box.classList.add('center');
  setTimeout(() => { inp.focus(); inp.select(); }, 30);
}
const HINTS: Record<string, string> = {
  sketch: 'Draw with your mouse, finger or pencil: a line, a curve, or a whole room in one stroke. It straightens and joins the lines for you. Tap a length label later to set the exact size.',
  select: 'Tap anything to select it. Drag to move. Drag the round handles to resize. Pinch to zoom, drag empty space to pan.',
  wall: 'Tap where the wall starts, then tap each corner. Type an exact length below. Tap the first point or ✓ Done to finish.',
  room: 'Drag a rectangle, or tap the corners of the floor/area (tap the first corner to close it). Or tap “Fill inside walls”.',
  door: 'Tap on a wall to place it. Drag it along the wall after.', window: 'Tap on a wall to place it.', slider: 'Tap on a wall to place it.', opening: 'Tap on a wall to place it.',
  measure: 'Tap two points to measure between them.', calibrate: 'Tap both ends of something with a known length on the blueprint (like a dimension line), then type the real length.',
  object: 'Tap where to place it.',
};
function updateHint() {
  app.classList.toggle('calib', (view === 'plan' && plan.tool === 'calibrate') || (view === '3d' && (v3.tool === 'calScan' || v3.tool === 'floorScan')));
  const el = $('#hint'); let t = '';
  if (view === 'plan') { t = HINTS[plan.tool] || ''; if (plan.tool === 'wall' && plan.wallStart) t = 'Tap the next corner, or type the length below and press Add.'; if (plan.tool === 'calibrate' && plan.calA) t = 'Now tap the other end of the known length.'; if (plan.tool === 'room' && plan.roomPreset) t = `${plan.roomPreset.name}: drag a rectangle, or tap each corner (tap the first corner or ✅ Done to finish). Snaps to lot lines and the house.`; if (plan.tool === 'wall' && plan.fenceKind) t = 'Fence: tap where it starts, then each corner. ✅ Done to finish.'; if (plan.eraser) t = 'Eraser: tap anything to delete it, one at a time. Tap 🧽 again to stop.'; if (!store.p.walls.length && plan.tool === 'select' && store.p.scan) t = 'The dark lines are a slice through your scan. Use 📏 Draw walls to trace over them (Scan settings: ☰ menu).'; else if (!store.p.walls.length && !store.p.rooms.length && plan.tool === 'select' && !store.p.background) t = 'Start with ⬛ Quick room (type the size) or 📏 Draw walls. Tip: ☰ menu has blueprint, scan and templates.'; }
  else if (view === 'photo' && photo.tool === 'refrect') t = `Tap corner ${photo.draft.length + 1} of 4 of the known rectangle, going around it.`;
  else if (view === 'photo' && photo.tool === 'pmeasure') t = 'Tap two points on the ground to measure. Tap 📏 again to stop.';
  else if (view === '3d') t = v3.tool === 'measure' ? 'Tap two points on the model or scan to measure.' : v3.tool === 'calScan' ? 'Tap two points on the scan whose real distance you know.' : v3.tool === 'floorScan' ? 'Tap a spot on the scan floor.' : 'One finger: orbit · two fingers: zoom/pan · tap to select, drag a selected item to move it.';
  else if (view === 'walk') t = 'Left pad: walk · drag on screen: look around. Keyboard: W A S D + mouse.';
  else t = photo.tool === 'area' ? 'Tap around the area to fill. Tap the first point or ✅ Done to finish.' : photo.tool === 'curb' ? 'Tap along the curb line, then ✅ Done.' : photo.tool === 'horizon' ? 'Drag to where the ground meets the horizon (sets perspective).' : photo.tool === 'sprite' ? 'Tap on the photo to place it.' : 'Tap an item to select · drag to move · pinch to resize. Hold 👁️ to see the before photo.';
  t = deskWords(t);
  if (el.textContent !== t) { el.textContent = t; el.classList.remove('fade'); clearTimeout(hintT); hintT = setTimeout(() => el.classList.add('fade'), 9000); } el.style.display = t ? '' : 'none';
}
let hintT: any;

// ---------- wall draft bar (exact lengths) ----------
function updateDraftBar() {
  const bar = $('#draftbar');
  if (view === 'plan' && plan.tool === 'calibrate') { bar.innerHTML = ''; bar.dataset.built = ''; bar.style.display = ''; bar.append(h('span', { class: 'calt' }, plan.calA ? '📏 Now tap the other end' : '📏 Tap both ends of a known length'), h('button', { class: 'btn', onclick: () => setTool('select') }, 'Cancel')); return; }
  if (view !== 'plan' || plan.tool !== 'wall' || !plan.wallStart) { bar.style.display = 'none'; return; }
  if (bar.style.display !== 'none' && bar.dataset.built) { const inp = bar.querySelector('input') as HTMLInputElement; if (document.activeElement !== inp && plan.cursor) inp.placeholder = fmtLen(dist(plan.wallStart, plan.cursor)); return; }
  bar.innerHTML = ''; bar.dataset.built = '1'; bar.style.display = '';
  const inp = h('input', { class: 'inp', placeholder: '12 6 or 12\'6"', autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'done' }) as HTMLInputElement;
  const add = (ang?: number) => { const L = parseLen(inp.value); if (!L) { toast('Type a length first, e.g. 12 6 or 12\' 6"'); inp.focus(); return; } plan.addWallExact(L, ang ?? plan.lastDir); inp.value = ''; };
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') add(); });
  const npb = h('button', { type: 'button', class: 'btn sq', title: 'Feet/inches keypad', 'aria-label': 'Open keypad', onclick: () => openNumpad({ title: 'Wall length', value: inp.value, onApply: val => { inp.value = val; } }) }, '⌨️');
  bar.append(inp, npb,
    h('button', { class: 'btn sq', title: 'Right', onclick: () => add(0) }, '→'), h('button', { class: 'btn sq', title: 'Down', onclick: () => add(Math.PI / 2) }, '↓'),
    h('button', { class: 'btn sq', title: 'Left', onclick: () => add(Math.PI) }, '←'), h('button', { class: 'btn sq', title: 'Up', onclick: () => add(-Math.PI / 2) }, '↑'),
    h('button', { class: 'btn primary', onclick: () => { plan.finishWall(); } }, '✓ Done'));
}
store.on(() => { if (plan.tool !== 'wall' && plan.tool !== 'calibrate') { $('#draftbar').style.display = 'none'; ($('#draftbar') as any).dataset.built = ''; } });

// ---------- selection: context toolbar + properties sheet ----------
store.on(w => { if (w === 'select' || w === 'change' || w === 'load') { renderCtx(); if (sheetOpen === 'props') renderProps(); } if (w !== 'select') { renderTotals(); if (w !== 'live') scheduleAutosave(); } if (w !== 'live') updateHint(); renderTop(); });
function renderCtx() {
  const c = $('#ctxbar'); c.innerHTML = ''; const s = store.sel; const it = s && findSel(store.p, s);
  if (!s || !it || view === 'photo' || view === 'walk') { c.style.display = 'none'; return; } c.style.display = '';
  const name = s.kind === 'wall' ? `Wall ${fmtLen(SK.wallLenOf(it))}` : s.kind === 'room' ? `${it.name} · ${fmtArea(netArea(store.p, it.id) ?? polyArea(roomOutline(it)))}` : s.kind === 'object' ? it.name : s.kind === 'opening' ? (OPENINGS.find(o => o.style === it.style && o.kind === it.kind)?.name.replace(/\s*\d.*$/, '') || it.kind) + ' ' + fmtLen(it.width, { short: true }) : s.kind === 'measure' ? 'Measure ' + fmtLen(Math.hypot(it.b.x - it.a.x, it.b.y - it.a.y, it.b.z - it.a.z)) : s.kind === 'background' ? 'Blueprint' : 'Scan';
  c.append(h('span', { class: 'cname', onclick: () => openSheet('props') }, name));
  const B = (icon: string, label: string, fn: () => void, cls = '') => c.append(h('button', { class: 'cbtn ' + cls, title: label, 'aria-label': label, onclick: fn }, h('span', {}, icon), h('small', {}, label)));
  B('✏️', 'Edit', () => openSheet('props'));
  const layerBtns = () => { B('⬆️', 'To front', () => store.mutate(p => { setLayer(p, it.id, 'front'); })); B('⬇️', 'To back', () => store.mutate(p => { setLayer(p, it.id, 'back'); })); };
  if (s.kind === 'object') { B('📏', 'Size', () => sizeDialog(it)); B('⟳', 'Rotate', () => store.mutate(() => { it.rot = (it.rot + Math.PI / 2) % (Math.PI * 2); })); B('⧉', 'Copy', () => duplicate()); B('🎨', 'Color', () => openSheet('props', 'color')); if (isSurfaceObj(it)) layerBtns(); }
  if (s.kind === 'room') { B('↔', 'W×L', () => PRO.resizeRoom(it as Room, prompt)); B('⧉', 'Copy', () => duplicate()); B('🎨', 'Material', () => openSheet('props', 'mat')); B('🏗️', (it as any).cage ? 'Cage ✓' : 'Cage', () => cageMenu(it.id)); if (isSurfaceRoom(it)) layerBtns(); }
  if (s.kind === 'opening') { B('⇋', 'Flip', () => store.mutate(() => { it.flip = !it.flip; })); B('⇆', 'Hinge', () => store.mutate(() => { it.hingeRight = !it.hingeRight; })); }
  if (s.kind === 'wall') { B('📏', 'Length', () => lengthEditor(it.id)); B('📐', 'Elevation', () => PRO.openElevation(it.id)); B('🎨', 'Paint', () => openSheet('props', 'color')); B('➗', 'Split', () => splitWall(it)); B('🔗', 'Join', () => { let k = 0; store.mutate(p => { k = mergeCollinearWalls(p); }); store.select(null); toast(k ? `Joined ${k} straight wall piece${k > 1 ? 's' : ''} that met end to end.` : 'Nothing to join — no straight walls meet end to end without a crossing wall.'); }); }
  if (s.kind !== 'background' && s.kind !== 'scan') B('🗑️', 'Delete', () => deleteSel(), 'danger');
  B('✕', 'Done', () => store.select(null));
  const syncCtxFade = () => c.classList.toggle('more-r', c.scrollWidth - c.clientWidth - c.scrollLeft > 8);
  c.onscroll = syncCtxFade; requestAnimationFrame(syncCtxFade);
}
/** Break a cabinet run into separate standard boxes (each one can then be resized, recolored or deleted). */
const RUN_SHAPES = ['cabRun', 'cabRunSink', 'cabRunRange', 'upperRun'];
function splitRun(o: Obj) {
  const sh = CAT_BY_KEY[o.kind]?.shape || ''; if (!RUN_SHAPES.includes(sh)) return; const upper = sh === 'upperRun';
  const fill = (len: number): number[] => { const out: number[] = []; let r = Math.round(len / IN); for (const w of [36, 33, 30, 27, 24, 21, 18, 15, 12, 9]) while (r >= w) { out.push(w); r -= w; } if (r > 0 && out.length) out[out.length - 1] += r; else if (r > 0) out.push(r); return out; };
  const W = o.w; let parts: { w: number; kind: string }[] = [];
  const mid = sh === 'cabRunSink' ? { w: 36 * IN, kind: 'sinkbase' } : sh === 'cabRunRange' ? { w: 30 * IN, kind: 'range' } : null;
  if (mid && W > mid.w) { const side = (W - mid.w) / 2; parts = [...fill(side).map(w => ({ w: w * IN, kind: 'base' })), mid, ...fill(side).reverse().map(w => ({ w: w * IN, kind: 'base' }))]; }
  else parts = fill(W).map(w => ({ w: w * IN, kind: upper ? 'upper' : 'base' }));
  const c = Math.cos(o.rot), sn = Math.sin(o.rot); let at = -W / 2; const made: Obj[] = [];
  for (const p of parts) { const lx = at + p.w / 2; at += p.w; const ci = CAT_BY_KEY[p.kind]; const isApp = p.kind === 'range';
    made.push({ id: uid(), kind: p.kind, name: isApp ? ci.name : `${upper ? 'Upper' : p.kind === 'sinkbase' ? 'Sink base' : 'Base'} cabinet ${Math.round(p.w / IN)}"`, x: o.x + lx * c, y: o.y + lx * sn, w: p.w, d: isApp ? ci.d : o.d, h: isApp ? ci.h : o.h, elev: o.elev, rot: o.rot, color: isApp ? ci.color : o.color, finish: isApp ? ci.finish : o.finish, ...(isApp ? {} : { mat: o.mat }) } as Obj); }
  store.mutate(P => { P.objects = P.objects.filter(q => q.id !== o.id); P.objects.push(...made); }); store.select({ kind: 'object', id: made[0].id }); toast(`Split into ${made.length} pieces — tap any one to change it.`);
}
function duplicate() {
  const s = store.sel; if (!s) return; const it = findSel(store.p, s); const off = 2 * FT;
  if (s.kind === 'object') { const o = { ...it, id: uid(), x: it.x + off, y: it.y + off }; store.mutate(p => p.objects.push(o)); store.select({ kind: 'object', id: o.id }); }
  if (s.kind === 'room') { const r = { ...it, id: uid(), name: it.name + ' copy', pts: it.pts.map((q: Pt) => ({ x: q.x + off, y: q.y + off })) }; store.mutate(p => p.rooms.push(r)); store.select({ kind: 'room', id: r.id }); }
}
function itemName(kind: string, id: string): string {
  const P = store.p; if (kind === 'wall') { const w = P.walls.find(x => x.id === id); return w ? `Wall ${fmtLen(wallLen(w), { short: true })}` : 'Wall'; }
  if (kind === 'opening') { const o = P.openings.find(x => x.id === id); return o ? `${o.kind === 'window' ? 'Window' : o.kind === 'slider' ? 'Slider' : o.kind === 'opening' ? 'Opening' : 'Door'} ${fmtLen(o.width, { short: true })}` : 'Door'; }
  if (kind === 'room') { const r = P.rooms.find(x => x.id === id); return r ? `${r.name} ${fmtArea(netArea(P, r.id) ?? polyArea(r.pts))}` : 'Area'; }
  if (kind === 'object') return P.objects.find(x => x.id === id)?.name || 'Item'; if (kind === 'measure') return 'Measurement'; return kind;
}
/** Delete exactly one thing (a real delete, not an undo step back). */
function deleteItem(kind: string, id: string) {
  store.mutate(p => {
    if (kind === 'wall') { p.walls = p.walls.filter(w => w.id !== id); p.openings = p.openings.filter(o => o.wallId !== id); }
    if (kind === 'opening') p.openings = p.openings.filter(o => o.id !== id);
    if (kind === 'room') p.rooms = p.rooms.filter(o => o.id !== id);
    if (kind === 'object') p.objects = p.objects.filter(o => o.id !== id);
    if (kind === 'measure') p.measures = p.measures.filter(o => o.id !== id);
  });
  if (store.sel?.id === id) store.select(null);
}
plan.onErase = s => { const n = itemName(s.kind, s.id); deleteItem(s.kind, s.id); toast(`Erased: ${n}`, 1800); };
/** Everything in the design, grouped, with hide/show and delete per item. */
function objectsList() {
  const P = store.p; const body = h('div', { class: 'objlist' });
  const groups: [string, string, { id: string; hidden?: boolean }[]][] = [['room', 'Floors & site areas', P.rooms], ['object', 'Items', P.objects], ['opening', 'Doors & windows', P.openings], ['wall', 'Walls', P.walls], ['measure', 'Measurements', P.measures as any]];
  const render = () => { body.innerHTML = ''; for (const [kind, title, list] of groups) { const L = (store.p as any)[kind === 'room' ? 'rooms' : kind === 'object' ? 'objects' : kind === 'opening' ? 'openings' : kind === 'wall' ? 'walls' : 'measures'] as { id: string; hidden?: boolean }[]; if (!L.length) continue;
    body.append(h('h4', {}, `${title} (${L.length})`));
    for (const it of L) { const row = h('div', { class: 'objrow' + (it.hidden ? ' off' : '') },
      h('button', { class: 'oname', onclick: () => { closeModal(); setView('plan'); if (!it.hidden) store.select({ kind: kind as any, id: it.id }); } }, itemName(kind, it.id)),
      kind !== 'measure' ? h('button', { class: 'btn', title: it.hidden ? 'Show' : 'Hide', 'aria-label': it.hidden ? 'Show' : 'Hide', onclick: () => { store.mutate(p => { const x = ((p as any)[kind === 'room' ? 'rooms' : kind === 'object' ? 'objects' : kind === 'opening' ? 'openings' : 'walls'] as any[]).find(q => q.id === it.id); if (x) x.hidden = !x.hidden; }); if (store.sel?.id === it.id) store.select(null); render(); } }, it.hidden ? '🙈' : '👁️') : null,
      h('button', { class: 'btn danger', title: 'Delete', 'aria-label': 'Delete', onclick: () => { deleteItem(kind, it.id); render(); } }, '🗑️'));
      body.append(row); } }
    if (!body.childElementCount) body.append(h('p', { class: 'muted' }, 'Nothing drawn yet.')); };
  render(); modal('Objects', h('div', {}, h('p', { class: 'muted' }, '👁️ hide/show · 🗑️ delete one item · tap a name to select it.'), body), [{ label: 'Done', primary: true, value: true }], { wide: true });
}
function deleteSel() {
  const s = store.sel; if (!s) return;
  store.mutate(p => {
    if (s.kind === 'wall') { p.walls = p.walls.filter(w => w.id !== s.id); p.openings = p.openings.filter(o => o.wallId !== s.id); }
    if (s.kind === 'opening') p.openings = p.openings.filter(o => o.id !== s.id);
    if (s.kind === 'room') p.rooms = p.rooms.filter(o => o.id !== s.id);
    if (s.kind === 'object') p.objects = p.objects.filter(o => o.id !== s.id);
    if (s.kind === 'measure') p.measures = p.measures.filter(o => o.id !== s.id);
  });
  store.select(null); toast('Deleted. Tap ↶ Undo to bring it back.');
}
function splitWall(w: Wall) {
  const L = wallLen(w); const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 }; const w2: Wall = { ...w, id: uid(), a: { ...m }, b: { ...w.b } };
  store.mutate(p => { const ww = p.walls.find(x => x.id === w.id)!; ww.b = { ...m }; p.walls.push(w2); for (const o of p.openings) if (o.wallId === w.id && o.t > L / 2) { o.wallId = w2.id; o.t -= L / 2; } });
  toast('Wall split in two');
}

// ---------- sheet ----------
let sheetOpen: string | null = null; let sheetFocus = '';
function openSheet(kind: string, focus = '') { sheetOpen = kind; sheetFocus = focus; $('#sheet').classList.add('open'); if (kind === 'props') renderProps(); }
function closeSheet() { sheetOpen = null; $('#sheet').classList.remove('open'); }
function sheetShell(title: string, ...kids: (Node | null)[]) { const s = $('#sheet'); s.innerHTML = ''; s.append(h('div', { class: 'shead' }, h('div', { class: 'grab' }), h('h3', {}, title), h('button', { class: 'x', onclick: closeSheet, 'aria-label': 'Close' }, '✕')), h('div', { class: 'sbody' }, ...kids)); }

function lenField(label: string, val: number, set: (v: number) => void, min = 0) {
  const inp = h('input', { class: 'inp', value: fmtLen(val), autocomplete: 'off', autocapitalize: 'off', enterkeyhint: 'done' }) as HTMLInputElement;
  const commit = () => { const v = parseLen(inp.value); if (v == null || v < min) { inp.value = fmtLen(val); if (inp.value !== '') toast('Could not read that. Try 12 6 or 12\' 6"'); return; } if (Math.abs(v - val) > 1e-6) set(v); };
  inp.addEventListener('change', commit); inp.addEventListener('keydown', e => { if (e.key === 'Enter') inp.blur(); }); inp.addEventListener('focus', () => setTimeout(() => inp.select(), 30));
  return h('label', { class: 'field' }, h('span', {}, label), inp);
}
function numField(label: string, val: number, set: (v: number) => void, suffix = '') {
  const inp = h('input', { class: 'inp', value: String(Math.round(val * 10) / 10), inputmode: 'decimal' }) as HTMLInputElement;
  inp.addEventListener('change', () => { const v = parseFloat(inp.value); if (isFinite(v)) set(v); }); inp.addEventListener('focus', () => setTimeout(() => inp.select(), 30));
  return h('label', { class: 'field' }, h('span', {}, label + (suffix ? ` (${suffix})` : '')), inp);
}
function txtField(label: string, val: string, set: (v: string) => void) { const inp = h('input', { class: 'inp', value: val }) as HTMLInputElement; inp.addEventListener('change', () => set(inp.value)); return h('label', { class: 'field' }, h('span', {}, label), inp); }
function toggle(label: string, on: boolean, set: (v: boolean) => void) { const b = h('button', { class: 'chip' + (on ? ' on' : ''), onclick: () => set(!on) }, (on ? '✓ ' : '') + label); return b; }
function swatches(cur: string, set: (c: string) => void) {
  const wrap = h('div', { class: 'swatches' });
  for (const p of PAINTS) wrap.append(h('button', { class: 'sw' + (p.hex.toLowerCase() === (cur || '').toLowerCase() ? ' on' : ''), style: `background:${p.hex}`, title: p.name, 'aria-label': p.name, onclick: () => set(p.hex) }));
  const ci = h('input', { type: 'color', value: cur || '#ffffff', class: 'swc', title: 'Custom color' }) as HTMLInputElement; ci.addEventListener('change', () => set(ci.value)); wrap.append(ci); return wrap;
}
const row = (...k: (Node | null)[]) => h('div', { class: 'row' }, ...k);
const sec = (t: string) => h('div', { class: 'sec' }, t);

const isBlock = (w: Wall) => w.thickness >= 0.17;
/** Header over a door / window: none, auto by span (wood or LVL in frame walls, precast lintel in 8" block walls), or a size you pick. */
function headerRow(o: any, w: Wall, M: (fn: () => void) => void) {
  const auto = autoHeader(o.width, isBlock(w));
  const sel = h('select', { class: 'inp', 'aria-label': 'Header', onchange: (e: any) => M(() => { const v = e.target.value; o.header = v === 'auto' ? auto : v || undefined; }) },
    h('option', { value: '', selected: !o.header }, 'No header'), h('option', { value: 'auto' }, `Auto → ${HEADER_BY_KEY[auto].name}`),
    ...HEADERS.map(x => h('option', { value: x.key, selected: o.header === x.key }, `${x.name}${x.mat === 'lintel' || x.mat === 'steel' ? '' : ''} · up to ${x.max} ft`)));
  const warn = o.header && HEADER_BY_KEY[o.header] && o.width / FT > HEADER_BY_KEY[o.header].max ? h('small', { class: 'warn' }, `⚠ ${fmtLen(o.width, { short: true })} is over this header's ${HEADER_BY_KEY[o.header].max} ft span — go bigger.`) : null;
  return h('div', {}, sec('Header'), row(h('label', { class: 'field' }, h('span', {}, 'Header over opening'), sel),
    h('div', { class: 'field' }, h('span', {}, 'Every opening'), h('button', { class: 'btn', onclick: () => addAllHeaders() }, 'Add headers to all (auto)'))), warn,
    h('small', { class: 'muted' }, 'Sizes are typical starting points — confirm with your engineer / FL code tables.'));
}
function addAllHeaders() { let n = 0; store.mutate(() => { for (const o of store.p.openings) { const w = store.wall(o.wallId); if (!w || o.header) continue; o.header = autoHeader(o.width, isBlock(w)); n++; } }); toast(n ? `Added ${n} header${n > 1 ? 's' : ''} (auto by span).` : 'Every opening already has a header.'); }
/** Good / Better / Best material chips for catalog items that have a material set. */
function matChips(o: Obj, M: (fn: () => void) => void) {
  const set = MATS[CAT_BY_KEY[o.kind]?.mset || '']; if (!set) return null; const cur = o.mat ?? -1; const tiers = ['Good', 'Better', 'Best'];
  return h('div', {}, sec('Material (Good / Better / Best)'), h('div', { class: 'mats' }, ...set.map((m, k) => h('button', { class: 'mat' + (cur === k ? ' on' : ''), title: m.name, onclick: () => M(() => { o.mat = k; o.color = m.color; if (m.finish) o.finish = m.finish; }) }, h('i', { style: `background:${m.color}` }), h('b', {}, tiers[k] || ''), ' ' + m.name))),
    h('small', { class: 'muted' }, 'In the customer Good / Better / Best view this item upgrades to at least that tier.'));
}
function renderProps() {
  const s = store.sel; const it = s && findSel(store.p, s); if (!s || !it) { if (sheetOpen === 'props') closeSheet(); return; }
  const M = (fn: () => void) => store.mutate(fn);
  if (s.kind === 'wall') {
    const w = it as Wall; const L = wallLen(w);
    sheetShell('Wall',
      row(lenField('Length', L, v => M(() => { const d = wallDir(w); const nb = { x: w.a.x + d.x * v, y: w.a.y + d.y * v }; const old = { ...w.b }; for (const o of store.p.walls) { if (dist(o.a, old) < 1e-4) o.a = { ...nb }; if (dist(o.b, old) < 1e-4) o.b = { ...nb }; } }), 0.05),
        lenField('Height', w.height, v => M(() => { w.height = v; }), 0.1), lenField('Thickness', w.thickness, v => M(() => { w.thickness = v; }), 0.01)),
      row(numField('Angle', ((wallAngle(w) * 180 / Math.PI) + 360) % 360, v => M(() => { const a = v * Math.PI / 180; w.b = { x: w.a.x + Math.cos(a) * L, y: w.a.y + Math.sin(a) * L }; }), '°'),
        h('div', { class: 'field' }, h('span', {}, 'All walls'), h('button', { class: 'btn', onclick: () => M(() => { store.p.walls.forEach(x => { x.height = w.height; x.thickness = w.thickness; }); }) }, 'Use this height & thickness'))),
      sec('Paint color'), swatches(w.color, c => M(() => { w.color = c; })),
      row(h('button', { class: 'btn', onclick: () => M(() => { store.p.walls.forEach(x => x.color = w.color); }) }, 'Paint all walls this color'), h('button', { class: 'btn', onclick: () => splitWall(w) }, 'Split in half'), h('button', { class: 'btn danger', onclick: deleteSel }, 'Delete wall')));
  } else if (s.kind === 'opening') {
    const o = it; const w = store.wall(o.wallId)!; const opts = OPENINGS.filter(x => (o.kind === 'window') === (x.kind === 'window'));
    const sel = h('select', { class: 'inp', onchange: (e: any) => { const x = OPENINGS.find(q => q.key === e.target.value)!; M(() => { o.kind = x.kind; o.style = x.style; o.width = x.width; o.height = x.height; o.sill = x.sill; }); } }, ...opts.map(x => h('option', { value: x.key, selected: x.style === o.style && x.kind === o.kind && Math.abs(x.width - o.width) < 0.01 }, x.name)));
    sheetShell(o.kind === 'window' ? 'Window' : 'Door / opening', h('label', { class: 'field' }, h('span', {}, 'Type'), sel),
      row(lenField('Width', o.width, v => M(() => { o.width = Math.min(v, wallLen(w)); }), 0.1), lenField('Height', o.height, v => M(() => { o.height = v; }), 0.1), o.kind === 'window' ? lenField('Sill height', o.sill, v => M(() => { o.sill = v; })) : null),
      row(lenField('From wall start to edge', o.t - o.width / 2, v => M(() => { o.t = Math.max(o.width / 2, Math.min(wallLen(w) - o.width / 2, v + o.width / 2)); })), lenField('From wall end to edge', wallLen(w) - o.t - o.width / 2, v => M(() => { o.t = Math.max(o.width / 2, Math.min(wallLen(w) - o.width / 2, wallLen(w) - v - o.width / 2)); }))),
      headerRow(o, w, M),
      row(h('button', { class: 'btn', onclick: () => M(() => { o.t = wallLen(w) / 2; }) }, 'Center on wall'), toggle('Swing other side', o.flip, v => M(() => { o.flip = v; })), toggle('Hinge right', o.hingeRight, v => M(() => { o.hingeRight = v; })), h('button', { class: 'btn danger', onclick: deleteSel }, 'Delete')));
  } else if (s.kind === 'room') {
    const r = it as Room; const ol = roomOutline(r);
    const fsel = h('div', { class: 'mats' }, ...Object.entries(FLOORS).map(([k, f]) => h('button', { class: 'mat' + (r.floor === k ? ' on' : ''), onclick: () => M(() => { r.floor = k; }) }, h('i', { style: `background:${f.color}` }), f.label)));
    sheetShell(r.outdoor ? 'Outdoor area' : 'Room',
      row(txtField('Name', r.name, v => M(() => { r.name = v; })), r.outdoor ? null : lenField('Ceiling height', r.ceilingHeight, v => M(() => { r.ceilingHeight = v; }), 0.5)),
      h('p', { class: 'muted' }, `Area ${fmtArea(netArea(store.p, r.id) ?? polyArea(ol))}${netOf(store.p).get(r.id)?.cut ? ' (net — higher layers cut out of ' + fmtArea(polyArea(ol)) + ')' : ''} · Perimeter ${fmtLen(polyPerimeter(ol), { short: true })}`),
      sec('Floor / surface material'), fsel,
      row(toggle('Outdoor', !!r.outdoor, v => M(() => { r.outdoor = v; })), toggle('Curved edges', !!r.smooth, v => M(() => { r.smooth = v; })), toggle('Concrete curbing', !!r.curb, v => M(() => { r.curb = v; })), r.outdoor ? null : toggle('Ceiling', r.showCeiling, v => M(() => { r.showCeiling = v; }))),
      h('p', { class: 'muted' }, 'Drag the white dots to move corners. Drag a small blue dot to add a corner. Curved edges makes smooth beds, paths and pool shapes.'),
      row(h('button', { class: 'btn', onclick: () => wallsAroundRoom(r) }, 'Build walls around it'), r.outdoor || !store.p.walls.length ? h('button', { class: 'btn', onclick: () => { M(() => { store.p.lot = r.pts.map(q => ({ ...q })); store.p.rooms = store.p.rooms.filter(x => x.id !== r.id); }); store.select(null); toast('Lot lines set — setbacks show in orange.'); } }, '📐 Use as lot lines') : null, h('button', { class: 'btn', onclick: () => duplicate() }, 'Duplicate'), r.pts.length > 3 ? h('button', { class: 'btn', onclick: () => M(() => { r.pts.pop(); }) }, 'Remove last corner') : null, h('button', { class: 'btn danger', onclick: deleteSel }, 'Delete')));
  } else if (s.kind === 'object') {
    const o = it as Obj; const cat = CAT_BY_KEY[o.kind];
    const fin = h('select', { class: 'inp', onchange: (e: any) => M(() => { o.finish = e.target.value; }) }, ...Object.entries(FINISHES).map(([k, f]) => h('option', { value: k, selected: (o.finish || cat?.finish || 'satin') === k }, f.label)));
    sheetShell(o.name,
      row(txtField('Name', o.name, v => M(() => { o.name = v; }))),
      row(lenField('Width', o.w, v => M(() => { o.w = v; syncSizeName(o); }), 0.01), lenField('Depth', o.d, v => M(() => { o.d = v; syncSizeName(o); }), 0.005), lenField('Height', o.h, v => M(() => { o.h = v; }), 0.005)),
      row(lenField('Off the floor', o.elev, v => M(() => { o.elev = v; })), numField('Rotation', ((o.rot * 180 / Math.PI) % 360 + 360) % 360, v => M(() => { o.rot = v * Math.PI / 180; }), '°'), h('label', { class: 'field' }, h('span', {}, 'Finish'), fin)),
      CAT_BY_KEY[o.kind]?.shape === 'pool' ? poolFields(o, M) : null,
      matChips(o, M),
      sec('Color'), swatches(o.color, c => M(() => { o.color = c; })),
      RUN_SHAPES.includes(cat?.shape || '') ? row(h('button', { class: 'btn', onclick: () => splitRun(o) }, '✂️ Split into separate cabinets')) : null,
      row(h('button', { class: 'btn', onclick: () => cat && M(() => { o.w = cat.w; o.d = cat.d; o.h = cat.h; }) }, 'Reset size'), h('button', { class: 'btn', onclick: () => M(() => { o.elev = 0; }) }, 'Drop to floor'), h('button', { class: 'btn', onclick: duplicate }, 'Duplicate'), h('button', { class: 'btn danger', onclick: deleteSel }, 'Delete')));
  } else if (s.kind === 'measure') {
    const L = Math.hypot(it.b.x - it.a.x, it.b.y - it.a.y, it.b.z - it.a.z);
    sheetShell('Measurement', h('p', { class: 'big' }, fmtLen(L)), row(h('button', { class: 'btn danger', onclick: deleteSel }, 'Delete')));
  } else if (s.kind === 'background') renderBgPanel(); else if (s.kind === 'scan') renderScanPanel();
  if (sheetFocus) { const el = $('#sheet').querySelector(sheetFocus === 'color' ? '.swatches' : '.mats'); el?.scrollIntoView({ block: 'center' }); sheetFocus = ''; }
}
function wallsAroundRoom(r: Room) {
  const D = store.p.defaults; const pts = r.pts;
  store.mutate(p => { for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; if (!p.walls.some(w => (dist(w.a, a) < 0.01 && dist(w.b, b) < 0.01) || (dist(w.a, b) < 0.01 && dist(w.b, a) < 0.01))) p.walls.push({ id: uid(), a: { ...a }, b: { ...b }, thickness: D.wallThickness, height: D.wallHeight, color: '#f4f1ea' }); } });
  toast('Walls added');
}

// ---------- totals ----------
function renderTotals() {
  const t = takeoff(); const P = store.p; const parts: string[] = [];
  if (t.wallLf) parts.push(`Walls ${Math.round(t.wallLf)} lf`); if (t.floorSf) parts.push(`Floor ${Math.round(t.floorSf)} sq ft`); if (t.outdoorSf) parts.push(`Outdoor ${Math.round(t.outdoorSf)} sq ft`); if (t.curbLf) parts.push(`Curb ${Math.round(t.curbLf)} lf`);
  const items = P.objects.length + P.openings.length; if (items) parts.push(`${items} items`);
  const el = $('#totals'); el.innerHTML = ''; el.append(h('span', {}, parts.join(' · ') || 'Nothing drawn yet'), h('button', { class: 'tot', onclick: () => openTakeoff() }, t.total ? money(t.total) : '$ Set prices'));
}
/** Price book: your material + labor $ per unit for every takeoff line, saved on this device and used on every job (a job's own prices override it). */
async function priceBookMenu() {
  const book = priceBook(); const t = takeoff(); const keys = [...new Set([...t.lines.map(l => l.key), ...Object.keys(book)])];
  const info = (k: string) => { const l = t.lines.find(x => x.key === k); return { label: l?.label || book[k]?.label || k, unit: l?.unit || book[k]?.unit || '' }; };
  const inp = (k: string, f: 'mat' | 'labor') => { const i = h('input', { class: 'inp sm', inputmode: 'decimal', 'aria-label': `${info(k).label} ${f}`, value: book[k]?.[f] ? String(book[k][f]) : '', placeholder: '$' }) as HTMLInputElement;
    i.addEventListener('change', () => { const v = parseFloat(i.value.replace(/[$,]/g, '')) || 0; const e = (book[k] ||= {}); e[f] = v; const nf = info(k); e.label = nf.label; e.unit = nf.unit; savePriceBook(book); store.emit('change'); }); return i; };
  const tbl = h('table', { class: 'tk cards pbook' }, h('tr', { class: 'hd' }, h('th', {}, 'Item'), h('th', {}, 'Unit'), h('th', {}, 'Material $/unit'), h('th', {}, 'Labor $/unit')));
  for (const k of keys) { const nf = info(k); tbl.append(h('tr', { 'data-k': k }, h('td', { class: 'it' }, nf.label), h('td', { 'data-l': 'Unit' }, nf.unit), h('td', { 'data-l': 'Material' }, inp(k, 'mat')), h('td', { 'data-l': 'Labor' }, inp(k, 'labor')))); }
  const body = h('div', {}, h('p', { class: 'muted' }, 'Your own rates, kept on this device and filled in on every job. Prices typed on a job override the book for that job. Labor is not marked up for waste.'),
    keys.length ? h('div', { class: 'tkwrap' }, tbl) : h('p', {}, 'Draw something first: the lines of the takeoff show up here to price.'));
  const r = await modal('📒 Price book', body, [{ label: 'Close', value: null }, { label: 'Copy this job’s prices into the book', value: 'copy' }, { label: 'Back to estimate', primary: true, value: 'tk' }], { wide: true });
  if (r === 'copy') { const P = store.p; for (const l of t.lines) { const e = (book[l.key] ||= {}); if (+P.prices[l.key]) e.mat = +P.prices[l.key]; if ((P.labor?.[l.key] || 0) > 0) e.labor = P.labor![l.key]; e.label = l.label; e.unit = l.unit; } savePriceBook(book); toast('Saved to your price book'); return priceBookMenu(); }
  if (r === 'tk') openTakeoff();
}
async function openTakeoff() {
  const t = takeoff(); const P = store.p; const lc = () => (P.lineCfg ||= {});
  const num = (v: number | string, set: (n: number) => void, ph = '', cls = 'inp sm') => { const i = h('input', { class: cls, inputmode: 'decimal', value: v === '' || v == null ? '' : String(v), placeholder: ph }) as HTMLInputElement; i.addEventListener('change', () => { store.mutate(() => set(parseFloat(i.value) || 0)); openTakeoff(); }); return i; };
  const tbl = h('table', { class: 'tk cards' }, h('tr', { class: 'hd' }, h('th', {}, 'Item'), h('th', {}, 'Qty'), h('th', {}, 'Material $/unit'), h('th', {}, 'Labor $/unit'), h('th', {}, 'Waste %'), h('th', {}, 'Markup %'), h('th', {}, 'Total')));
  for (const l of t.lines) {
    tbl.append(h('tr', {}, h('td', { class: 'it' }, l.label, l.note ? h('div', { class: 'tnote' }, l.note) : null), h('td', { class: 'nw', 'data-l': 'Qty' }, `${l.qty} ${l.unit}`),
      h('td', { 'data-l': 'Material $/unit' }, num(+P.prices[l.key] || '', v => { P.prices[l.key] = v; }, l.from === 'book' && l.mat ? `${l.mat} (book)` : '$')),
      h('td', { 'data-l': 'Labor $/unit' }, num((P.labor?.[l.key] || 0) > 0 ? P.labor![l.key] : '', v => { (P.labor ||= {})[l.key] = v; }, l.from === 'book' && l.labor ? `${l.labor} (book)` : '$')), h('td', { 'data-l': 'Waste %' }, num(l.waste, v => { (lc()[l.key] ||= {}).waste = v; })), h('td', { 'data-l': 'Markup %' }, num(l.markup, v => { (lc()[l.key] ||= {}).markup = v; })),
      h('td', { class: 'nw tot', 'data-l': 'Total' }, l.price ? money(l.total) : '—')));
  }
  const C = cfg(P); const setC = (k: keyof typeof C) => (v: number) => { P.tcfg = { ...(P.tcfg || {}), [k]: v }; };
  const settings = h('details', { class: 'tset' }, h('summary', {}, '⚙️ Material settings (depths, pallet size)'), h('div', { class: 'row wrap' },
    ...([['palletSf', 'Sod sq ft / pallet'], ['baseIn', 'Paver base depth (in)'], ['baseTonsPerYd', 'Base tons per cu yd'], ['sandIn', 'Bedding sand (in)'], ['slabIn', 'Concrete slab (in)'], ['mulchIn', 'Mulch depth (in)'], ['rockIn', 'Rock depth (in)'], ['soilIn', 'Topsoil depth (in)']] as const)
      .map(([k, l]) => h('label', { class: 'field sm' }, h('span', {}, l), num(C[k], setC(k))))));
  // price lists
  const lists = priceLists(); const sel = h('select', { class: 'inp' }, h('option', { value: '' }, 'Load a saved price list…'), ...Object.keys(lists).map(n => h('option', { value: n }, n))) as HTMLSelectElement;
  sel.addEventListener('change', () => { const L = lists[sel.value]; if (!L) return; store.mutate(p => { p.prices = { ...L.prices }; p.lineCfg = { ...L.lineCfg }; p.markup = L.markup; }); toast('Prices loaded: ' + sel.value); openTakeoff(); });
  const plRow = h('div', { class: 'row wrap' }, h('button', { class: 'btn', onclick: () => { closeModal(); void priceBookMenu(); } }, '📒 Price book (material + labor)'), sel, h('button', { class: 'btn', onclick: async () => { const n = await prompt('Save price list', 'Name for this price list (e.g. “2027 pavers”)', ''); if (n) { savePriceList(n, store.p); toast('Saved. Use it on any project.'); } openTakeoff(); } }, '💾 Save prices as list'));
  // good / better / best
  const opts = options(P).map(o => ({ ...o })); const saveOpts = () => store.mutate(p => { p.options = opts; });
  const otbl = h('table', { class: 'tk' }, h('tr', {}, h('th', {}, 'Option'), h('th', {}, 'What is included'), h('th', {}, '× estimate'), h('th', {}, 'Fixed price'), h('th', {}, 'Price')));
  opts.forEach(o => { const nm = h('input', { class: 'inp sm', value: o.name }) as HTMLInputElement; nm.onchange = () => { o.name = nm.value; saveOpts(); }; const ds = h('input', { class: 'inp', value: o.desc }) as HTMLInputElement; ds.onchange = () => { o.desc = ds.value; saveOpts(); };
    otbl.append(h('tr', {}, h('td', {}, nm), h('td', {}, ds), h('td', {}, num(o.factor, v => { o.factor = v || 1; P.options = opts; })), h('td', {}, num(o.price || '', v => { o.price = v || null; P.options = opts; }, 'auto')), h('td', { class: 'nw' }, money2(optionPrice(o, t.total))))); });
  const body = h('div', {}, t.lines.length ? h('div', { class: 'tkwrap' }, tbl) : h('p', {}, 'Draw rooms, areas, walls or add items and the quantities show up here automatically.'),
    h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, 'Default markup % (new lines)'), num(P.markup || 0, v => { P.markup = v; })), h('div', { class: 'field' }, h('span', {}, 'Estimated total'), h('b', { class: 'big' }, money(t.total)), t.laborTotal ? h('small', { class: 'muted' }, `Materials ${money(t.matTotal)} · Labor ${money(t.laborTotal)}`) : null)),
    plRow, settings, h('h4', {}, 'Proposal options (good / better / best)'), h('div', { class: 'tkwrap' }, otbl),
    h('p', { class: 'muted' }, 'Prices are yours: type installed prices per unit once, save them as a price list, reuse on every job. Quantities come from the drawing — check them on site.'));
  const r = await modal('Takeoff & estimate', body, [{ label: 'Close', value: null }, { label: '🔗 Customer link', value: 'link' }, { label: '📄 Proposal PDF', primary: true, value: 'pdf' }], { wide: true });
  if (r === 'pdf') doExportPDF(); if (r === 'link') shareLink();
}

// ---------- top bar ----------
function renderTop() {
  $('#pname').textContent = store.p.name || 'Untitled';
  ($('#undo') as HTMLButtonElement).disabled = !store.canUndo(); ($('#redo') as HTMLButtonElement).disabled = !store.canRedo();
}
$('#undo').addEventListener('click', () => store.undo()); $('#redo').addEventListener('click', () => store.redo());
$('#pname').addEventListener('click', () => projectInfo());
$('#menuBtn').addEventListener('click', () => openMenu());
$('#shareBtn').addEventListener('click', () => shareMenu());
$('#helpBtn').addEventListener('click', () => help());
window.addEventListener('keydown', e => {
  const typing = !!(e.target as any)?.closest?.('input,textarea,select,[contenteditable="true"]');
  const mod = e.ctrlKey || e.metaKey; const k = e.key.toLowerCase(); const modalOpen = $('#modal').classList.contains('open');
  if (e.key === 'Escape') { if (modalOpen) { closeModal(); return; } if (typing) { (e.target as HTMLElement).blur(); return; } escapeAll(); return; }
  if (typing) return;
  if (k === ' ' && view === 'plan' && !modalOpen) { if (!plan.spaceDown) { plan.spaceDown = true; plan.updateCursor(); } e.preventDefault(); return; }
  if (modalOpen) return;
  if (mod && k === 'z') { e.preventDefault(); e.shiftKey ? store.redo() : store.undo(); }
  else if (mod && k === 'y') { e.preventDefault(); store.redo(); }
  else if (mod && k === 's') { e.preventDefault(); saveNow(); toast('Saved'); }
  else if (mod && k === 'd') { e.preventDefault(); duplicate(); }
  else if (mod && k === 'o') { e.preventDefault(); openMenu(); }
  else if (mod && k === 'p') { e.preventDefault(); shareMenu(); }
  else if (e.key === 'Delete' || e.key === 'Backspace') { if (store.sel && !store.readOnly) { e.preventDefault(); deleteSel(); } }
  else if (!mod && !e.altKey && (e.key === '+' || e.key === '=' || e.key === '-' || e.key === '_')) { const f = e.key === '-' || e.key === '_' ? 1 / 1.25 : 1.25; if (view === 'plan') plan.zoomAt(plan.w / 2, plan.h / 2, f); else if (view === '3d') v3.dolly(f); }
  else if (!mod && !e.altKey && e.key.length === 1 && !store.readOnly) {
    const views: Record<string, View> = { '1': 'plan', '2': '3d', '3': 'walk', '4': 'photo' };
    if (views[k]) setView(views[k]);
    else if (view === 'plan' && k === 'v') setTool('select'); else if (view === 'plan' && k === 'w') setTool('wall'); else if (view === 'plan' && k === 'r') setTool('room'); else if (view === 'plan' && k === 'm') setTool('measure');
    else if (view === 'plan' && k === 'e') document.getElementById('tool-erase')?.click(); else if (view === 'plan' && k === 'l') objectsList(); else if (view === 'plan' && k === 'a') document.getElementById('tool-aer')?.click();
    else if (view === '3d' && k === 'v') document.getElementById('tool-sel3')?.click(); else if (view === '3d' && k === 'm') document.getElementById('tool-meas3')?.click();
    else if (view === 'photo' && k === 'v') document.getElementById('tool-psel')?.click();
    else if (k === 'd') openCatalog('Doors'); else if (k === 'i') openCatalog(); else if (k === 'q') quickRoom(); else if (k === '?' || k === '/') help(); else if (k === 'f') { plan.fit(); v3.fitView(); }
  }
  else if (e.key.startsWith('Arrow') && store.sel?.kind === 'object') { e.preventDefault(); const st = e.shiftKey ? FT : IN; const dx = e.key === 'ArrowLeft' ? -st : e.key === 'ArrowRight' ? st : 0, dy = e.key === 'ArrowUp' ? -st : e.key === 'ArrowDown' ? st : 0; const o = findSel(store.p, store.sel); store.mutate(() => { o.x += dx; o.y += dy; }); }
  else if (e.key === 'Enter' && view === 'plan') { if (plan.tool === 'wall' && plan.wallStart) plan.finishWall(); else if (plan.tool === 'room' && plan.roomPts.length) plan.finishRoom(); }
});
window.addEventListener('keyup', e => { if (e.key === ' ' && plan.spaceDown) { plan.spaceDown = false; plan.updateCursor(); } });
window.addEventListener('blur', () => { if (plan.spaceDown) { plan.spaceDown = false; plan.updateCursor(); } });
/** Esc: finish/cancel whatever is in progress, then clear tool and selection. */
function escapeAll() {
  if (presenter?.on && view === '3d') { /* leave Present with its own ✕ */ }
  if (view === 'plan') {
    if (plan.place) return;
    if (plan.tool === 'wall' && plan.wallStart) { plan.finishWall(); return; }
    if (plan.tool === 'room' && plan.roomPts.length) { plan.finishRoom(); return; }
    document.getElementById('aerpanel')?.remove();
    if (plan.tool !== 'select' || plan.eraser || plan.fenceKind) { setTool('select'); return; }
    if (store.sel) store.select(null);
  } else if (view === '3d') { if (v3.tool !== 'select') { v3.setTool('select'); renderDock(); updateHint(); } else if (store.sel) store.select(null); }
  else if (view === 'photo') { if (photo.tool !== 'select') { photo.tool = 'select'; photo.draft = []; renderDock(); updateHint(); photo.draw(); } else { photo.selId = null; photo.draw(); renderDock(); } }
}

async function projectInfo() {
  const P = store.p; const f = (k: 'name' | 'client' | 'address' | 'notes', l: string, ta = false) => { const i = (ta ? h('textarea', { class: 'inp', rows: 3 }) : h('input', { class: 'inp' })) as HTMLInputElement; i.value = P[k] || ''; i.dataset.k = k; return h('label', { class: 'field' }, h('span', {}, l), i); };
  const body = h('div', {}, f('name', 'Project name'), f('client', 'Client'), f('address', 'Job address'), f('notes', 'Notes (show on proposal)', true));
  const r = await modal('Project info', body, [{ label: 'Cancel', value: null }, { label: 'Save', primary: true, value: 'ok' }], {});
  if (r !== 'ok') return; const vals: any = {}; body.querySelectorAll('[data-k]').forEach((i: any) => vals[i.dataset.k] = i.value);
  store.mutate(p => Object.assign(p, vals));
}

// ---------- menus ----------
async function openMenu() {
  const I = (i: string, l: string, fn: () => void) => h('button', { class: 'mi', onclick: () => { closeModal(); fn(); } }, h('span', { class: 'mii' }, i), l);
  const F = (i: string, l: string, accept: string, fn: (f: File[]) => void, multiple = false) => fileBtn('mi', accept, [h('span', { class: 'mii' }, i), l], fn, { multiple });
  const list = h('div', { class: 'menu' },
    I('🆕', 'New project', () => startWizard(true)), I('📂', 'My projects', () => projectsList()), I('🧬', 'Save a copy (design option B)', () => saveVariant()),
    F('⬆️', 'Upload plan or photos (auto-convert to 3D)', 'image/*,application/pdf,.pdf,video/*,.glb,.gltf,.obj,.ply,.stl,.usdz,.json,.heic', fs => uploadFiles(fs), true),
    I('📍', 'Start from address (lot lines + aerial)', () => startFromAddress()), I('📐', 'Lot lines & setbacks', () => lotPanel()), I('📶', 'Make plan reading work offline (~33 MB, once)', async () => { toast('Downloading the text reader…', 4000); const ok = await warmOcr(); if (ok) localStorage.setItem('p3d-ocr-warm', '1'); toast(ok ? 'Done — plan text reading now works without internet.' : 'Download failed — try again on Wi-Fi.', 5000); }),
    F('🗺️', 'Trace a blueprint / aerial by hand (no auto-convert)', 'image/*,application/pdf,.pdf,.heic', fs => importBlueprint(fs[0])),
    I('📱', 'Scan coach: scan a room or yard with free apps', () => lidarHelp()), F('🧊', 'Import 3D scan file (GLB, OBJ, PLY, USDZ, RoomPlan)', '', fs => importScan(fs[0])),
    I('🏊', 'Add pool + deck + cage + equipment pad', () => poolPreset()), I('🧰', 'Templates', () => templatesMenu()),
    F('📥', 'Open project file (.json)', '.json,application/json', fs => importJSON(fs[0])), I('💾', 'Save project file (.json backup)', () => exportJSON()),
    I('📏', `Units: ${getUnits() === 'imperial' ? 'feet & inches' : 'metric'} (tap to switch)`, () => { const u = getUnits() === 'imperial' ? 'metric' : 'imperial'; setUnits(u); store.mutate(p => { p.units = u; }); }),
    I('📒', 'Price book: your material + labor rates', () => priceBookMenu()), I('🏢', 'Business info (proposals & customer links)', () => bizMenu()), I('📄', 'Contract terms: payment schedule + Florida notices', () => contractMenu()), I('🛖', 'Roof: hip / gable, pitch, overhang', () => roofMenu()), I('🎬', 'Flythrough video (MP4)', () => videoMenu()), I('☀️', 'Display: sunlight mode & text size', () => displayMenu()),
    I('⚙️', 'Default wall height & thickness', () => defaultsMenu()), I('💲', 'Takeoff, prices & options', () => openTakeoff()), I('🎬', 'Driveway Present (homeowner handoff)', () => toggleDriveway(true)), I('❓', 'Help & tips', () => help()));
  if (!standalone()) list.append(I('⬇️', document.body.classList.contains('desk') ? 'Install as an app on this computer' : 'Install app on this phone', () => installApp()));
  if (store.p.background) list.prepend(I('🖼️', 'Blueprint settings (scale, opacity, lock)', () => { store.select({ kind: 'background', id: 'bg' }); openSheet('props'); }));
  if (store.p.scan) list.prepend(I('🧊', 'Scan settings (scale, floor, walls)', () => { store.select({ kind: 'scan', id: 'scan' }); openSheet('props'); }));
  modal('Menu', list, []);
}
async function shareMenu() {
  const r = await modal('Share / export', h('div', { class: 'menu' },
    ...([['link', '🔗', 'Customer link (view in 3D + approve, no login)'], ['pdf', '📄', 'Proposal PDF (plan, estimate, options, 3D view)'], ['matorder', '📋', 'Material Order PDF (No prices — for supplier/crew)'], ['deposit', '💵', 'Deposit Invoice PDF (Milestone #1)'], ['permit', '🏛️', 'Permit sheets PDF (site plan, pool plan, barrier)'], ['png', '🖼️', 'Floor plan image (PNG)'], ['shot', '📸', '3D view screenshot'], ['photo', '🌴', 'Photo design image'], ['sketch', '✍️', 'Dimensioned sketch sheet PDF'], ['elev', '📐', 'Wall elevations (view + flip through walls)'], ['csv', '📊', 'Spreadsheet CSV (rooms, openings, takeoff)'], ['glb', '🧊', '3D model GLB (SketchUp / Blender / AR)'], ['obj', '🧱', '3D model OBJ'], ['dxf', '📐', 'CAD file (DXF)'], ['json', '💾', 'Project file (backup / send to another device)']] as const)
      .map(([v, i, l]) => h('button', { class: 'mi', onclick: () => closeModal(v) }, h('span', { class: 'mii' }, i), l))), []);
  if (r === 'link') shareLink(); if (r === 'permit') { toast('Building permit sheets…'); exportPermitPDF().then(b => shareOrDownload(b, fileBase() + '-permit.pdf')); }
  if (r === 'sketch') { toast('Building sketch sheet…'); PRO.sketchSheetPDF((W, H, ss) => renderPlanCanvas(W, H, { withBackground: false, underlay: null, ss, margin: 70 })).then(b => shareOrDownload(b, fileBase() + '-sketch.pdf')); }
  if (r === 'elev') { if (view !== 'plan') setView('plan'); PRO.openElevation(store.sel?.kind === 'wall' ? store.sel.id : undefined); }
  if (r === 'csv') shareOrDownload(new Blob([PRO.projectCSV(store.p, takeoff().lines as any)], { type: 'text/csv;charset=utf-8' }), fileBase() + '.csv');
  if (r === 'glb' || r === 'obj') { toast('Building 3D model…'); PRO.export3D(v3, r).then(b => shareOrDownload(b, fileBase() + '.' + r)); }
  if (r === 'pdf') doExportPDF(); if (r === 'matorder') { toast('Building Material Order PDF (no prices)…'); exportMaterialOrderPDF().then(b => shareOrDownload(b, fileBase() + '-material-order.pdf')); } if (r === 'deposit') { toast('Building Deposit Invoice PDF…'); exportDepositInvoicePDF().then(b => shareOrDownload(b, fileBase() + '-deposit-invoice.pdf')); } if (r === 'png') doExportPNG(); if (r === 'shot') doShot(); if (r === 'dxf') shareOrDownload(exportDXF(store.p), fileBase() + '.dxf'); if (r === 'json') exportJSON();
  if (r === 'photo') { if (view !== 'photo') setView('photo'); const b = await photo.exportBlob(); if (b) shareOrDownload(b, fileBase() + '-photo-design.jpg'); else toast('Make a photo design first'); }
}
const fileBase = () => (store.p.name || 'primus3d').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '-') || 'primus3d';
async function doExportPNG() { toast('Making image…'); const b = await exportPNG(underlay, true); shareOrDownload(b, fileBase() + '-plan.png'); }
async function doShot() { const was = view; if (view !== '3d' && view !== 'walk') { setView('3d'); await new Promise(r => setTimeout(r, 400)); } const b = await v3.snapshot(1.5); shareOrDownload(b, fileBase() + '-3d.png'); if (was !== view && was === 'plan') setView('plan'); }
async function doExportPDF() {
  if (getContract().on && !getBiz().license) toast('⚠️ Your License # is blank — Florida requires it on every proposal. Add it in Menu → Business info.', 6000);
  else toast(takeoff().total ? 'Building proposal PDF…' : 'Building proposal PDF… No unit prices are set yet, so it says “price on request” (tap $ Set prices to add them).', takeoff().total ? 4000 : 7000); const was = view;
  let shot: string | undefined; try { if (store.p.walls.length || store.p.objects.length) { if (view !== '3d') { setView('3d'); await new Promise(r => setTimeout(r, 500)); } v3.fitView(); await new Promise(r => setTimeout(r, 300)); shot = await v3.snapshotDataURL(2, 'image/jpeg', 0.85); } } catch { /* ignore */ }
  if (was !== view) setView(was);
  const b = await exportPDF(underlay, true, shot); shareOrDownload(b, fileBase() + '-proposal.pdf');
}
async function exportJSON() { const b = await exportProjectJSON(store.p); shareOrDownload(b, fileBase() + '.primus3d.json'); }
async function importJSON(f: File) { if (!f) return; try { const p = await importProjectJSON(await f.text()); p.id = uid(); store.load(p); afterLoad(); toast('Project opened'); } catch (e: any) { toast('Could not open: ' + e.message); } }
async function saveVariant() { await saveNow(); const p = JSON.parse(JSON.stringify(store.p)) as Project; p.id = uid(); p.name = (p.name || 'Project') + ' – option B'; p.created = p.updated = Date.now(); store.load(p); await saveNow(); toast('Copy made. You are now editing the copy; the original is in My projects.'); }
async function defaultsMenu() {
  const D = store.p.defaults; const body = h('div', {},
    lenField('Wall height', D.wallHeight, v => store.mutate(() => { D.wallHeight = v; })), lenField('Wall thickness', D.wallThickness, v => store.mutate(() => { D.wallThickness = v; })),
    lenField('Ceiling height (new rooms)', D.ceiling, v => store.mutate(() => { D.ceiling = v; })),
    row(toggle('Snap to grid & corners', plan.snap, v => { plan.snap = v; toast(v ? 'Snapping on' : 'Snapping off'); }), toggle('Exterior chain dimensions', (store.p as any).chainDims !== false, v => { store.mutate(p => { (p as any).chainDims = v; }); }), toggle('Dimensions on walls', plan.showDims, v => { plan.showDims = v; v3.showDims = v; store.mutate(p => { (p as any).wallDims = v; }); })),
    h('p', { class: 'muted' }, 'Typical: 2x4 wall with drywall = 4½", 2x6 = 6½", 8" CMU block + stucco = 9". Ceiling 8\', 9\' or 10\'.'));
  modal('Defaults', body, [{ label: 'Done', primary: true }]);
}

// ---------- catalog ----------
const RECENT_KEY = 'p3d-recent', FAV_KEY = 'p3d-fav';
const getList = (k: string): string[] => { try { return JSON.parse(localStorage.getItem(k) || '[]'); } catch { return []; } };
type CatEntry = { key: string; cat: string; name: string; icon: string; op: boolean; words: string; size: string };
let catEntries: CatEntry[] | null = null;
function catAll(): CatEntry[] {
  if (catEntries) return catEntries;
  const ops = OPENINGS.map(o => ({ key: o.key, cat: o.cat, name: o.name, icon: o.icon, op: true, words: '', size: `${fmtLen(o.width, { short: true })} × ${fmtLen(o.height, { short: true })}` }));
  const objs = CATALOG.map(c => ({ key: c.key, cat: c.cat, name: c.name, icon: c.icon, op: false, words: '', size: `${fmtLen(c.w, { short: true })} × ${fmtLen(c.d, { short: true })}` }));
  catEntries = [...ops, ...objs].map(x => ({ ...x, group: groupOf(x.cat).toLowerCase(), words: (x.name + ' ' + x.cat + ' ' + ((CAT_BY_KEY[x.key] as any)?.tags || (OPENINGS.find(o => o.key === x.key) as any)?.tags || '') + ' ' + x.key.replace(/-/g, ' ')).toLowerCase() }));
  for (const e of catEntries as any[]) { e.tokens = e.words.split(/[^a-z0-9#½¼¾]+/).filter(Boolean); for (const j of e.words.match(/[a-z0-9]+(?:[-\/][a-z0-9]+)+/g) || []) e.tokens.push(j.replace(/[-\/]/g, '')); }
  return catEntries;
}
let thumbsMod: typeof import('./thumbs') | null = null;
/** The catalog: search, Indoor / Outdoor, category chips, cards with 3D thumbnails. Tap / click places; on a computer you can also drag a card onto the plan. */
/** Quick-inspect before adding: big 3D thumbnail, size, category. */
async function previewItem(x: any) {
  const it = CAT_BY_KEY[x.key]; const op = OPENINGS.find(o => o.key === x.key); let url = '';
  try { const T = await import('./thumbs'); url = T.drawBig(x.key, 480); } catch { /* icon only */ }
  const sz = it ? `${fmtLen(it.w, { short: true })} W × ${fmtLen(it.d, { short: true })} D × ${fmtLen(it.h, { short: true })} H` : op ? `${fmtLen(op.width, { short: true })} × ${fmtLen(op.height, { short: true })}` : x.size;
  const body = h('div', { class: 'peekbody' }, url ? h('img', { src: url, alt: x.name, class: 'peekimg' }) : h('div', { class: 'peekimg ci' }, x.icon), h('div', {}, h('b', {}, x.name), h('p', { class: 'muted' }, (it?.cat || op?.kind || '') + (it ? ' · ' + groupOf(it.cat) : '')), h('p', {}, sz), h('p', { class: 'muted' }, 'Size can be changed after adding (drag the handles or type it).')));
  const r = await modal('Preview', body, [{ label: 'Back', value: null }, { label: '＋ Add', primary: true, value: 'add' }]); if (r === 'add') pickItem(x.key, x.op);
}
function catalogBody(cat: string, docked: boolean) {
  const rec0 = getList(RECENT_KEY);
  let q = ''; let group: string = cat ? groupOf(cat) : rec0.length ? 'Recent' : 'Indoor'; let curCat = cat;
  const seg = h('div', { class: 'catseg', role: 'tablist' }); const chips = h('div', { class: 'tabs catchips' }); const grid = h('div', { class: 'grid catgrid' });
  const search = h('input', { class: 'inp catq', type: 'search', placeholder: '🔍 Search 500+ items — door, header, cabinet, pool, palm, fence…', autocomplete: 'off', 'aria-label': 'Search the catalog' }) as HTMLInputElement;
  const count = h('small', { class: 'muted catcount' });
  const draw = () => {
    const all = catAll(); const fav = getList(FAV_KEY), rec = getList(RECENT_KEY);
    seg.innerHTML = ''; for (const [g, l] of [['Indoor', '🏠 Indoor'], ['Outdoor', '🌴 Outdoor'], ['Recent', '🕘 Recent'], ['Favorites', '★ Saved']]) seg.append(h('button', { class: 'segb' + (group === g && !q ? ' on' : ''), role: 'tab', onclick: () => { group = g; curCat = ''; q = ''; search.value = ''; draw(); } }, l));
    chips.innerHTML = ''; const cats = (CAT_GROUPS as any)[group] as string[] | undefined;
    if (cats && !q) { chips.append(h('button', { class: 'tab' + (!curCat ? ' on' : ''), onclick: () => { curCat = ''; draw(); } }, 'All')); for (const c of cats) { const n = all.filter(x => x.cat === c).length; if (n) chips.append(h('button', { class: 'tab' + (c === curCat ? ' on' : ''), onclick: () => { curCat = c; draw(); } }, c, h('span', { class: 'n' }, String(n)))); } }
    chips.style.display = cats && !q ? '' : 'none';
    let list: CatEntry[];
    if (q) { const ws = q.toLowerCase().split(/\s+/).filter(Boolean); const sing = (w: string) => w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w; const hit = (x: any, w: string) => { const j = sing(w.replace(/[-\/]/g, ''));
 if (/[-\/]/.test(w) && j.length <= 3) return x.tokens.includes(j); if (x.tokens.some((t: string) => t.startsWith(j))) return true; const parts = w.split(/[-\/]+/).filter(Boolean); return parts.length > 1 && parts.every(p => p.length > 1) && parts.every(p => x.tokens.some((t: string) => t.startsWith(sing(p)))); }; const ql = q.trim().toLowerCase();
      const score = (x: any) => { const n = x.name.toLowerCase(); if (n === ql || n.startsWith(ql)) return 0; if (n.includes(ql)) return 1; const nt = n.split(/[^a-z0-9#½¼¾]+/).filter(Boolean); if (ws.every(w => nt.some((t: string) => t.startsWith(sing(w.replace(/[-\/]/g, '')))))) return 2; if (ws.some(w => n.includes(sing(w)))) return 3; return 4; };
      list = all.filter((x: any) => ws.every(w => w === x.group || hit(x, w))).map((x, idx) => ({ x, s: score(x), idx })).sort((a, b) => a.s - b.s || a.idx - b.idx).map(z => z.x); }
    else if (group === 'Recent') list = rec.map(k => all.find(x => x.key === k)!).filter(Boolean);
    else if (group === 'Favorites') list = fav.map(k => all.find(x => x.key === k)!).filter(Boolean);
    else list = all.filter(x => curCat ? x.cat === curCat : cats?.includes(x.cat)).sort((a, b) => (cats?.indexOf(a.cat) ?? 0) - (cats?.indexOf(b.cat) ?? 0));
    count.textContent = q ? `${list.length} found` : curCat ? `${list.length} in ${curCat}` : `${list.length} items`;
    grid.innerHTML = '';
    if (!list.length) grid.append(h('p', { class: 'muted' }, group === 'Favorites' && !q ? 'Tap ☆ on any item to keep it here.' : group === 'Recent' && !q ? 'Items you add show up here.' : 'Nothing matches — try another word.'));
    let lastCat = '';
    for (const x of list) {
      if (!curCat && !q && cats && x.cat !== lastCat) { lastCat = x.cat; grid.append(h('div', { class: 'cathd' }, x.cat)); }
      const isFav = fav.includes(x.key);
      const img = h('img', { class: 'th', alt: '', draggable: 'false' }) as HTMLImageElement;
      const card = h('div', { class: 'card' }, h('button', { class: 'cardb', title: x.name, 'data-key': x.key, onclick: () => { pickItem(x.key, x.op); } }, h('span', { class: 'thw' }, h('span', { class: 'ci' }, x.icon), img), h('span', { class: 'cn' }, x.name), h('span', { class: 'cd' }, x.size)),
        h('button', { class: 'peek', 'aria-label': 'Preview ' + x.name, title: 'Preview', onclick: () => previewItem(x) }, 'ⓘ'),
        h('button', { class: 'fav', 'aria-label': (isFav ? 'Unsave ' : 'Save ') + x.name, onclick: () => { const f = getList(FAV_KEY); localStorage.setItem(FAV_KEY, JSON.stringify(isFav ? f.filter(k => k !== x.key) : [x.key, ...f])); draw(); } }, isFav ? '★' : '☆'));
      if (document.body.classList.contains('desk')) { card.draggable = true; card.addEventListener('dragstart', e => { e.dataTransfer!.setData('application/x-primus', x.key); e.dataTransfer!.setData('text/plain', x.name); e.dataTransfer!.effectAllowed = 'copy'; }); }
      grid.append(card);
      if (thumbsMod) thumbsMod.observeThumb(img, x.key); else (img as any)._k = x.key;
    }
    if (!thumbsMod) import('./thumbs').then(m => { thumbsMod = m; grid.querySelectorAll('img.th').forEach((im: any) => im._k && m.observeThumb(im, im._k)); });
    if (!docked) grid.scrollTop = 0;
  };
  search.addEventListener('input', () => { q = search.value.trim(); draw(); });
  draw();
  const ask = h('button', { class: 'chip asksize' + (askSize() ? ' on' : ''), title: 'When on, you type the exact width × depth × height each time you add an item', onclick: () => { localStorage.setItem('p3d-asksize', askSize() ? '0' : '1'); ask.classList.toggle('on', askSize()); ask.textContent = (askSize() ? '✓ ' : '') + '📏 Type the size when adding'; } }, (askSize() ? '✓ ' : '') + '📏 Type the size when adding');
  return h('div', { class: 'catalog' + (docked ? ' docked' : '') }, search, seg, chips, h('div', { class: 'row catrow', style: 'align-items:center;justify-content:space-between' }, count, ask), grid);
}
let catDock: HTMLElement | null = null;
function closeCatDock() { catDock?.remove(); catDock = null; renderDock(); }
function openCatalog(cat = '') {
  if (document.body.classList.contains('desk')) {
    catDock?.remove();
    catDock = h('aside', { id: 'catdock', 'aria-label': 'Catalog' }, h('div', { class: 'cdhead' }, h('b', {}, 'Add to design'), h('small', { class: 'muted' }, 'Click to add · drag onto the plan'), h('button', { class: 'x', 'aria-label': 'Close catalog', onclick: closeCatDock }, '✕')), catalogBody(cat, true));
    catDock.addEventListener('keydown', e => { if (e.key === 'Escape') { e.stopPropagation(); closeCatDock(); } });
    $('#stage').append(catDock); setTimeout(() => (catDock?.querySelector('.catq') as HTMLInputElement | null)?.focus(), 30); return;
  }
  modal('Add to design', catalogBody(cat, false), [], { wide: true });
}
/** Desktop: drop a catalog card on the plan (or the 3D view) to place it right there. */
{ const st = $('#stage');
  st.addEventListener('dragover', e => { if ([...(e.dataTransfer?.types || [])].includes('application/x-primus')) { e.preventDefault(); e.dataTransfer!.dropEffect = 'copy'; } });
  st.addEventListener('drop', e => { const key = e.dataTransfer?.getData('application/x-primus'); if (!key) return; e.preventDefault(); e.stopPropagation(); dropItem(key, e.clientX, e.clientY); });
}
function dropItem(key: string, cx: number, cy: number) {
  const op = OPENINGS.find(o => o.key === key); const pc = plan.canvas.getBoundingClientRect(); const onPlan = view !== '3d' && cx >= pc.left && cx <= pc.right && cy >= pc.top && cy <= pc.bottom && pc.width > 0;
  const r = getList(RECENT_KEY).filter(k => k !== key); r.unshift(key); localStorage.setItem(RECENT_KEY, JSON.stringify(r.slice(0, 16)));
  let p: Pt | null = onPlan ? plan.toWorld(cx - pc.left, cy - pc.top) : null;
  if (!p) { const vc = v3.renderer.domElement.getBoundingClientRect(); if (vc.width && cx >= vc.left && cx <= vc.right && cy >= vc.top && cy <= vc.bottom) p = v3.groundAt(cx - vc.left, cy - vc.top); } // 3D: where the cursor ray hits the ground
  if (!p) { pickItem(key, !!op); return; }
  if (op) { plan.openingPreset = key; plan.placeOpening(op.kind, p); }
  else { const g = IN; const o = plan.placeObject(key, { x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g }); autoDeck(o); afterAdd(o); }
  renderDock();
}
function pickItem(key: string, isOpening: boolean) {
  if (!catDock) closeModal(); const r = getList(RECENT_KEY).filter(k => k !== key); r.unshift(key); localStorage.setItem(RECENT_KEY, JSON.stringify(r.slice(0, 16)));
  if (isOpening) { const o = OPENINGS.find(x => x.key === key)!; setView('plan'); plan.openingPreset = key; plan.setTool(o.kind); renderDock(); updateHint(); toast('Tap on a wall to place: ' + o.name); return; }
  // place at the center of the current plan view (or 3D target)
  let p: Pt = view === '3d' ? { x: v3.controls.target.x, y: v3.controls.target.z } : { x: plan.v.cx, y: plan.v.cy };
  const it = CAT_BY_KEY[key]; const P = store.p;
  // outdoor things (pools, decks, pavers…) dropped in the middle of the house go just outside it instead
  if (it && groupOf(it.cat) === 'Outdoor' && P.walls.length && !it.lotAlign) { const xs = P.walls.flatMap(w => [w.a.x, w.b.x]), ys = P.walls.flatMap(w => [w.a.y, w.b.y]); const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (p.x > x0 && p.x < x1 && p.y > y0 && p.y < y1) p = { x: (x0 + x1) / 2, y: y1 + it.d / 2 + (it.shape === 'pool' ? 8 * FT : 2 * FT) }; } // pools: room for coping + a 4' deck + a gap
  // wall items (cabinets, vanities, appliances…) go against the nearest wall instead of floating mid-room
  const wallItem = !!(it && (it as any).wallAlign); let wInfo: { tx: number; ty: number; rot: number; u0: number; u1: number; ax: number; ay: number } | null = null;
  if (wallItem && P.walls.length) { let bw: any = null, bd = Infinity, bq: Pt = p; for (const w of P.walls) { const dx = w.b.x - w.a.x, dy = w.b.y - w.a.y, L2 = dx * dx + dy * dy || 1; const u = Math.max(0, Math.min(1, ((p.x - w.a.x) * dx + (p.y - w.a.y) * dy) / L2)); const q = { x: w.a.x + dx * u, y: w.a.y + dy * u }; const d = Math.hypot(p.x - q.x, p.y - q.y); if (d < bd) { bd = d; bw = w; bq = q; } }
    if (bw) { const L = Math.hypot(bw.b.x - bw.a.x, bw.b.y - bw.a.y) || 1; let nx = -(bw.b.y - bw.a.y) / L, ny = (bw.b.x - bw.a.x) / L; if ((p.x - bq.x) * nx + (p.y - bq.y) * ny < 0) { nx = -nx; ny = -ny; } p = { x: bq.x + nx * (bw.thickness / 2 + (it?.d || 0.6) / 2), y: bq.y + ny * (bw.thickness / 2 + (it?.d || 0.6) / 2) }; const tx = (bw.b.x - bw.a.x) / L, ty = (bw.b.y - bw.a.y) / L; wInfo = { tx, ty, rot: Math.atan2(nx, -ny) + Math.PI, u0: bw.thickness / 2, u1: L - bw.thickness / 2, ax: bw.a.x, ay: bw.a.y }; } }
  // never on top of something already there: real rotated footprints (SAT) must not overlap; wall items slide along the wall to sit flush against the existing run
  const fw = it?.w || 0.6, fd = it?.d || 0.6; const rot0 = wInfo ? wInfo.rot : 0;
  const hit = (a: { x: number; y: number; w: number; d: number; rot: number }, b: { x: number; y: number; w: number; d: number; rot: number }) => { const ca = Math.cos(a.rot), sa = Math.sin(a.rot), cb = Math.cos(b.rot), sb = Math.sin(b.rot);
    const axes = [[ca, sa], [-sa, ca], [cb, sb], [-sb, cb]]; for (const [ux, uy] of axes) { const ra = Math.abs(ca * ux + sa * uy) * a.w / 2 + Math.abs(-sa * ux + ca * uy) * a.d / 2, rb = Math.abs(cb * ux + sb * uy) * b.w / 2 + Math.abs(-sb * ux + cb * uy) * b.d / 2; if (Math.abs((b.x - a.x) * ux + (b.y - a.y) * uy) >= ra + rb - 0.004) return false; } return true; };
  const busy = (q: Pt) => P.objects.some(o => !o.hidden && o.elev < 1.2 && hit({ x: q.x, y: q.y, w: fw, d: fd, rot: rot0 }, o));
  if (wInfo) p = { x: Math.round(p.x / IN) * IN, y: Math.round(p.y / IN) * IN };
  if (busy(p)) { let found: Pt | null = null;
    if (wInfo) { const w0 = wInfo; for (let k = 1; k <= 2400 && !found; k++) for (const sg of [1, -1]) { const q = { x: p.x + w0.tx * sg * k * 0.0254, y: p.y + w0.ty * sg * k * 0.0254 }; const u = (q.x - w0.ax) * w0.tx + (q.y - w0.ay) * w0.ty; if (u - fw / 2 < w0.u0 - 0.001 || u + fw / 2 > w0.u1 + 0.001) continue; if (!busy(q)) { found = q; break; } } }
    if (!found) { const st = Math.max(FT, Math.min(fw, fd) / 2); for (let k = 1; k < 30 && !found; k++) for (const [ax, ay] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]]) { const q = { x: p.x + ax * st * k, y: p.y + ay * st * k }; if (!busy(q)) { found = q; break; } } }
    if (found) p = found; }
  const g = IN; p = { x: Math.round(p.x / g) * g, y: Math.round(p.y / g) * g };
  const o = plan.placeObject(key, p); autoDeck(o); revealItem(o); renderDock(); openSheetLite(); afterAdd(o);
}
/** After adding, make sure the item is on screen: pan/fit the plan, or recentre the 3D view, when it landed outside. */
function revealItem(o: Obj) {
  try { if (view === '3d') { const q = new THREE.Vector3(o.x, o.elev + o.h / 2, o.y).project(v3.camera); if (Math.abs(q.x) > 0.85 || Math.abs(q.y) > 0.8 || q.z > 1) { v3.fitView(); } return; }
    if (view !== 'plan') return; const m = plan.toScreen({ x: o.x, y: o.y }), r = plan.toScreen({ x: o.x + o.w / 2, y: o.y + o.d / 2 }); const mx = Math.abs(r.x - m.x), my = Math.abs(r.y - m.y);
    if (m.x - mx < 8 || m.y - my < 8 || m.x + mx > plan.w - 8 || m.y + my > plan.h - 150) plan.fit(); } catch { /* best effort */ }
}
const askSize = () => localStorage.getItem('p3d-asksize') === '1';
function afterAdd(o: Obj) { if (!o) return; if (askSize()) sizeDialog(o, true); else if (!document.body.classList.contains('desk')) toast(`${o.name} added (${fmtLen(o.w, { short: true })} × ${fmtLen(o.d, { short: true })})`, 2500); else toast(`${o.name} added · ${fmtLen(o.w, { short: true })} × ${fmtLen(o.d, { short: true })} × ${fmtLen(o.h, { short: true })} — tap 📏 Size to type exact dimensions, or drag the blue handles.`, 4500); }
/** "3'6\" x 24\" x 36\"" → [w, d, h] in meters (any part may be blank). */
export function parseSize3(t: string): (number | null)[] { const parts = t.split(/\s*(?:[x×*]|by)\s*/i).map(x => x.trim()); return [0, 1, 2].map(i => parts[i] ? parseLen(parts[i]) : null); }
/** Type an exact width × depth × height for any placed item. It renders at exactly that size and the takeoff uses it. */
async function sizeDialog(o: Obj, adding = false) {
  const F = (v: number) => fmtLen(v, { short: true }); const mk = (v: number, l: string) => { const i = h('input', { class: 'inp big', value: F(v), inputmode: 'text', autocomplete: 'off', 'aria-label': l }) as HTMLInputElement; return i; };
  const wI = mk(o.w, 'Width'), dI = mk(o.d, 'Depth'), hI = mk(o.h, 'Height'); const all = h('input', { class: 'inp', placeholder: `or type all three: 3'6" x 24" x 36"`, autocomplete: 'off', 'aria-label': 'Width x depth x height' }) as HTMLInputElement;
  all.oninput = () => { const [a, b, c] = parseSize3(all.value); if (a) wI.value = F(a); if (b) dI.value = F(b); if (c) hI.value = F(c); };
  const body = h('div', {}, h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, 'Width (side to side)'), wI), h('label', { class: 'field' }, h('span', {}, 'Depth (front to back)'), dI), h('label', { class: 'field' }, h('span', {}, 'Height'), hI)), all,
    h('p', { class: 'muted' }, 'Feet and inches work any way: 3\'6", 42", 3.5\', 3 6, or 1.07 m. The item is drawn at exactly this size in 2D and 3D, and the takeoff and prices use it.'));
  const r = await modal(`${adding ? 'Size for ' : 'Exact size — '}${o.name}`, body, [{ label: adding ? 'Keep default' : 'Cancel', value: null }, { label: 'Set size', primary: true, value: 'ok' }], { onOpen: () => setTimeout(() => { wI.focus(); wI.select(); }, 80) });
  if (r !== 'ok') return; const ex = parseSize3(all.value); const w = ex[0] || parseLen(wI.value), d = ex[1] || parseLen(dI.value), hh = ex[2] || parseLen(hI.value); // exact typed values (the boxes show them rounded)
  if (!w || !d || !hh || w <= 0 || d <= 0 || hh <= 0) { toast('Could not read one of the sizes — try like 3\'6" or 42"'); return; }
  const ftn = (v: number) => { const n = v / FT; return Math.abs(n - Math.round(n)) < 0.01 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, ''); };
  store.mutate(p => { const x = p.objects.find(q => q.id === o.id); if (x) { x.w = w; x.d = d; x.h = hh; if (syncSizeName(x)) { /* renamed from the catalog pattern */ } else if (!CAT_BY_KEY[x.kind] && /\b\d+(\.\d+)?x\d+(\.\d+)?$/.test(x.name)) x.name = x.name.replace(/\b\d+(\.\d+)?x\d+(\.\d+)?$/, `${ftn(Math.min(w, d))}x${ftn(Math.max(w, d))}`); } }); toast(`${o.name}: ${F(w)} × ${F(d)} × ${F(hh)}`);
}
/** A pool placed on the lawn gets a 4' paver deck around it (not when it already sits in a patio / deck / outdoor area). */
function autoDeck(o: Obj) { if (!o || CAT_BY_KEY[o.kind]?.shape !== 'pool') return; const P = store.p;
  const inPoly = (q: Pt, L: Pt[]) => { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const a = L[i], b = L[j]; if ((a.y > q.y) !== (b.y > q.y) && q.x < (b.x - a.x) * (q.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
  const onSurface = P.rooms.some(r => r.outdoor && inPoly(o, r.pts)) || P.objects.some(n => n !== o && /Patios|Decks/.test(CAT_BY_KEY[n.kind]?.cat || '') && n.h < 0.3 && inPoly(o, objCornersM(n)));
  if (!onSurface) store.mutate(() => { (o as any).deck = 4 * FT; }); }
function openSheetLite() { /* keep the canvas visible: just the context toolbar shows; Edit opens full sheet */ }

// ---------- quick room / areas ----------
async function quickRoom() {
  const wI = h('input', { class: 'inp big', placeholder: "e.g. 12' or 12 6", autocomplete: 'off' }) as HTMLInputElement; const lI = h('input', { class: 'inp big', placeholder: "e.g. 14'", autocomplete: 'off' }) as HTMLInputElement;
  const nI = h('input', { class: 'inp', value: `Room ${store.p.rooms.length + 1}` }) as HTMLInputElement;
  const kind = { v: 'room' };
  const kinds = h('div', { class: 'row' }, ...([['room', '🏠 Room with walls'], ['floor', '🔷 Floor only'], ['outdoor', '🌳 Outdoor area']] as const).map(([k, l]) => { const b = h('button', { class: 'chip' + (k === 'room' ? ' on' : ''), onclick: () => { kind.v = k; kinds.querySelectorAll('.chip').forEach(c => c.classList.remove('on')); b.classList.add('on'); } }, l); return b; }));
  const presets = h('div', { class: 'row wrap' }, ...[[10, 10], [10, 12], [12, 12], [12, 14], [14, 16], [5, 8], [20, 20], [24, 24]].map(([a, b]) => h('button', { class: 'chip', onclick: () => { wI.value = `${a}'`; lI.value = `${b}'`; } }, `${a}×${b}`)));
  const body = h('div', {}, kinds, h('div', { class: 'row' }, h('label', { class: 'field' }, h('span', {}, 'Width'), wI), h('label', { class: 'field' }, h('span', {}, 'Length'), lI)), presets, h('label', { class: 'field' }, h('span', {}, 'Name'), nI),
    h('p', { class: 'muted' }, 'Inside dimensions. It is placed next to what you already drew; drag it anywhere after.'));
  const r = await modal('Quick room', body, [{ label: 'Cancel', value: null }, { label: 'Add', primary: true, value: 'ok' }], { onOpen: () => setTimeout(() => wI.focus(), 80) });
  if (r !== 'ok') return; const W = parseLen(wI.value), L = parseLen(lI.value); if (!W || !L) { toast('Enter both sizes, like 12 and 14'); return; }
  addRect(W, L, nI.value || 'Room', kind.v as any);
}
function addRect(W: number, L: number, name: string, kind: 'room' | 'floor' | 'outdoor', at?: Pt) {
  const P = store.p; const T = P.defaults.wallThickness; let x0 = 0, y0 = 0;
  if (at) { x0 = at.x; y0 = at.y; } else if (P.walls.length || P.rooms.length) { let mx = -Infinity, my = Infinity; P.walls.forEach(w => { mx = Math.max(mx, w.a.x, w.b.x); my = Math.min(my, w.a.y, w.b.y); }); P.rooms.forEach(r => r.pts.forEach(q => { mx = Math.max(mx, q.x); my = Math.min(my, q.y); })); x0 = mx + (kind === 'room' ? 0 : 1); y0 = my; if (kind === 'room') x0 += 0; }
  // rooms are given by inside size: walls on centerline offset by T/2
  const o = kind === 'room' ? T / 2 : 0; const pts = [{ x: x0, y: y0 }, { x: x0 + W + 2 * o, y: y0 }, { x: x0 + W + 2 * o, y: y0 + L + 2 * o }, { x: x0, y: y0 + L + 2 * o }];
  const shared = (a: Pt, b: Pt) => P.walls.find(w => (dist(w.a, a) < 0.02 && dist(w.b, b) < 0.02) || (dist(w.a, b) < 0.02 && dist(w.b, a) < 0.02));
  const room: Room = { id: uid(), name, pts: kind === 'room' ? pts.map((q, i) => ({ x: q.x + (i === 0 || i === 3 ? o : -o), y: q.y + (i < 2 ? o : -o) })) : pts, floor: kind === 'outdoor' ? 'pavers' : 'tile', ceilingHeight: P.defaults.ceiling, showCeiling: kind !== 'outdoor', outdoor: kind === 'outdoor' };
  store.mutate(p => {
    if (kind === 'room') for (let i = 0; i < 4; i++) { const a = pts[i], b = pts[(i + 1) % 4]; if (!shared(a, b)) p.walls.push({ id: uid(), a: { ...a }, b: { ...b }, thickness: T, height: p.defaults.wallHeight, color: '#f4f1ea' }); }
    p.rooms.push(room);
  });
  store.select({ kind: 'room', id: room.id }); if (view !== 'plan') setView('plan'); plan.fit();
  toast(`${name}: ${fmtArea(W * L)}. Add doors with 🚪.`);
  return room;
}
const SITE_PRESETS: [string, string, string][] = [['Fence line', 'fence', '🚧'], ['Aluminum fence', 'fence', '⛓️'], ['Driveway', 'concrete', '🚗'], ['Walkway', 'pavers', '🚶'], ['Patio', 'pavers', '🪑'], ['Pool deck', 'travertine', '🏊'], ['Lawn / sod', 'grass', '🌱'], ['Planting bed', 'mulch', '🌺'], ['Mulch', 'mulch', '🟫'], ['Gravel', 'rock', '🪨'], ['Concrete pad', 'concrete', '⬜']];
async function siteMenu() {
  const r = await modal('Site area', h('div', {}, h('p', { class: 'muted' }, 'Pick what it is, then tap its corners on the aerial (tap the first corner or ✅ Done to finish). Corners snap to lot lines and the house.'),
    h('div', { class: 'menu' }, ...SITE_PRESETS.map(([n, f, i]) => h('button', { class: 'mi', onclick: () => closeModal(n) }, h('span', { class: 'mii' }, i), n)))), []);
  if (r === 'Fence line' || r === 'Aluminum fence') { setTool('wall'); plan.fenceKind = r === 'Fence line' ? 'fence' : 'fence-alum'; renderDock(); updateHint(); return; }
  const pr = SITE_PRESETS.find(x => x[0] === r); if (!pr) return;
  plan.roomPreset = { name: pr[0], floor: pr[1], outdoor: true }; setTool('room'); renderDock(); updateHint();
}
async function areaMenu() {
  plan.roomPreset = null;
  const r = await modal('Floor / area', h('div', { class: 'menu' },
    h('button', { class: 'mi', onclick: () => closeModal('fill') }, h('span', { class: 'mii' }, '🪣'), 'Fill inside walls (tap inside a room)'),
    h('button', { class: 'mi', onclick: () => closeModal('draw') }, h('span', { class: 'mii' }, '✏️'), 'Draw corners (rooms, patios, beds, driveways)'),
    h('button', { class: 'mi', onclick: () => closeModal('rect') }, h('span', { class: 'mii' }, '⬛'), 'Type a size (W × L)')), []);
  if (r === 'draw') setTool('room'); if (r === 'rect') quickRoom();
  if (r === 'fill') { setTool('select'); fillMode = true; $('#hint').textContent = 'Tap inside the walls of a room to fill its floor.'; $('#hint').style.display = ''; }
}
let fillMode = false;
$('#plan').addEventListener('pointerup', e => {
  if (!fillMode) return; fillMode = false; const r = (e.target as HTMLElement).getBoundingClientRect(); const p = plan.toWorld(e.clientX - r.left, e.clientY - r.top);
  if (!plan.autoRoomAt(p)) toast('No closed walls found there. Use “Draw corners” instead.'); else toast('Floor added'); updateHint();
}, true);

// ---------- blueprint ----------
async function importBlueprint(f: File) {
  if (!f) return; f = await heicFix(f);
  toast('Loading…'); try {
    let page = 1; let res = await blueprintToImageBlob(f, page);
    if (res.pages && res.pages > 1) { const s = await prompt('Which page?', `This PDF has ${res.pages} pages. Which page is the floor plan?`, '1'); page = parseInt(s || '1') || 1; if (page !== 1) res = await blueprintToImageBlob(f, page); }
    const id = uid(); store.assets.set(id, res.blob);
    // guess: 100 px per foot until calibrated; position to the view
    const mpp = (40 * FT) / res.w; /* temporary until the 2-point scale below is set */ store.mutate(p => { p.background = { assetId: id, x: plan.v.cx - res.w * mpp / 2, y: plan.v.cy - res.h * mpp / 2, mpp, rot: 0, opacity: 0.6, wpx: res.w, hpx: res.h, locked: false, visible: true, name: f.name }; });
    setView('plan'); plan.fit(); setTool('calibrate');
    modal('Set the scale', '<p><b>Step 1:</b> tap both ends of a dimension you know (e.g. a wall marked 12\'-0", or a lot line on a survey).</p><p><b>Step 2:</b> type the real length.</p><p>Then trace walls with 📏 Draw walls. Tip: zoom in for accurate taps.</p>', [{ label: 'Got it', primary: true }]);
  } catch (e: any) { toast('Could not load: ' + e.message, 5000); }
}
function renderBgPanel() {
  const bg = store.p.background; if (!bg) { closeSheet(); return; } const M = (fn: () => void) => store.mutate(fn);
  const op = h('input', { type: 'range', min: '0.1', max: '1', step: '0.05', value: String(bg.opacity), class: 'range' }) as HTMLInputElement; op.addEventListener('input', () => { bg.opacity = +op.value; plan.redraw(); }); op.addEventListener('change', () => M(() => {}));
  sheetShell('Blueprint / image', h('label', { class: 'field' }, h('span', {}, 'See-through'), op),
    h('p', { class: 'muted' }, `Scale: 1 image pixel = ${fmtLen(bg.mpp)}. ${bg.locked ? 'Locked.' : 'Unlocked: drag the image to move it.'}`),
    row(h('button', { class: 'btn primary', onclick: () => { closeSheet(); setTool('calibrate'); } }, '📏 Set scale (2 points)'), toggle('Locked', bg.locked, v => M(() => { bg.locked = v; })), toggle('Visible', bg.visible, v => M(() => { bg.visible = v; })),
      h('button', { class: 'btn danger', onclick: () => { M(() => { store.p.background = null; }); store.select(null); } }, 'Remove image')));
}

// ---------- scans ----------
async function importScan(f: File) {
  if (!f) return; const fmt = scanFormat(f.name);
  if (!fmt) { toast('Use a GLB, GLTF, OBJ, PLY, STL, USDZ or RoomPlan JSON file', 5000); return; }
  if (fmt === 'gltf') toast('Tip: .gltf files with separate textures may not load; export GLB instead.', 5000);
  toast('Loading scan…', 8000);
  try {
    if (fmt === 'json') { const j = JSON.parse(await f.text()); const r = parseRoomPlanJSON(j); if (!r) { toast('That JSON is not a RoomPlan room'); return; } applyArch(r); setView('plan'); plan.fit(); toast(`RoomPlan: ${r.walls.length} walls, ${r.openings.length} doors/windows, ${r.objects.length} objects`, 5000); return; }
    const id = uid(); store.assets.set(id, f);
    const obj = await loadScanObject(f, fmt); // validate + detect
    const arch = detectArchFromScene(obj);
    const THREE = await import('three'); const box = new THREE.Box3().setFromObject(obj); const size = box.getSize(new THREE.Vector3());
    const upZ = false; // most phone scan apps export Y-up; user can flip in Scan settings
    const floorY = arch ? arch.floorY : upZ ? box.min.z : box.min.y;
    let photoScan = false; obj.traverse((n: any) => { if (/primus_photo_scan/i.test(n.name || '')) photoScan = true; });
    const sc: ScanRef = { assetId: id, name: f.name, format: fmt, scale: 1, x: 0, y: -floorY, z: 0, rotY: 0, visible: true, opacity: 1, cutHeight: 1.2, showInPlan: true, calibrated: !photoScan, upZ, source: arch ? arch.source : 'mesh' };
    store.mutate(p => { p.scan = sc; });
    let msg = `Scan loaded (${fmtLen(size.x, { short: true })} × ${fmtLen(upZ ? size.y : size.z, { short: true })}). LiDAR scans are already real size.`;
    if (photoScan) msg = 'Photo/video scan loaded. Its size is not real yet: tap “Set scale” and tap both ends of something you measured (a door is 6\' 8").';
    if (arch) { applyArch(arch); msg = `RoomPlan detected: ${arch.walls.length} walls, ${arch.openings.length} doors/windows added — all editable.`; }
    setView('3d'); setTimeout(() => v3.fitView(), 400); toast(msg, 6000);
    store.select({ kind: 'scan', id: 'scan' });
    if (!arch) setTimeout(() => scanCheck(size, photoScan), 1200);
  } catch (e: any) { console.error(e); toast('Could not load scan: ' + (e.message || e), 6000); }
}
function renderScanPanel() {
  const sc = store.p.scan; if (!sc) { closeSheet(); return; } const M = (fn: () => void) => store.mutate(fn);
  const rng = (label: string, min: number, max: number, step: number, val: number, set: (v: number) => void) => { const r = h('input', { type: 'range', min, max, step, value: val, class: 'range' }) as HTMLInputElement; r.addEventListener('input', () => { set(+r.value); v3.applyScanXf(); }); r.addEventListener('change', () => M(() => {})); return h('label', { class: 'field' }, h('span', {}, label), r); };
  sheetShell('3D scan: ' + sc.name,
    h('p', { class: 'muted' }, sc.calibrated ? 'Using real-world scale (iPhone LiDAR / RoomPlan scans are in meters). For photo-only scans set the scale with 2 points.' : 'Scale not set yet: tap “Set scale”.'),
    row(h('button', { class: 'btn primary', onclick: () => { closeSheet(); setView('3d'); v3.setTool('calScan'); updateHint(); } }, '📏 Set scale (2 points)'), h('button', { class: 'btn', onclick: () => { closeSheet(); setView('3d'); v3.setTool('floorScan'); updateHint(); } }, '⬇️ Tap the floor'), h('button', { class: 'btn', onclick: () => { closeSheet(); setView('3d'); v3.setTool('measure'); renderDock(); updateHint(); } }, '📐 Measure on scan')),
    rng('Turn', -180, 180, 1, sc.rotY * 180 / Math.PI, v => { sc.rotY = v * Math.PI / 180; }),
    rng('See-through', 0.15, 1, 0.05, sc.opacity, v => { sc.opacity = v; }),
    rng(`Plan slice height (${fmtLen(sc.cutHeight, { short: true })})`, 0.3, 2.4, 0.05, sc.cutHeight, v => { sc.cutHeight = v; }),
    row(toggle('Visible', sc.visible, v => M(() => { sc.visible = v; })), toggle('Show in plan for tracing', sc.showInPlan, v => M(() => { sc.showInPlan = v; })), toggle('Cut off ceiling in 3D', v3.cutScan, v => { v3.cutScan = v; v3.applyScanXf(); renderScanPanel(); }), toggle('Z-up file (lying on its side)', sc.upZ, v => M(() => { sc.upZ = v; }))),
    row(lenField('Scale factor ×1000', sc.scale * 1000, v => M(() => { sc.scale = v / 1000; })), h('button', { class: 'btn danger', onclick: () => { M(() => { store.p.scan = null; }); store.select(null); } }, 'Remove scan')));
  // lenField isn't right for a pure number; replace last row field with a numeric one
  const last = $('#sheet').querySelector('.row:last-child .field'); if (last) last.replaceWith(numField('Scale', sc.scale, v => M(() => { sc.scale = v; }), '×'));
}
function videoHelp() {
  modal('Photos or video → 3D model', `<p><b>Best (free) on iPhone Pro / iPad Pro with LiDAR:</b> scan with a free app such as <b>3D Scanner App</b> or <b>Polycam</b> (free export), export <b>GLB</b> or <b>OBJ</b> (or RoomPlan USDZ/JSON), then ☰ → Import 3D scan. Real size, no calibration.</p>
  <p><b>Android / any phone:</b> record a slow video walking around the area (or take 30–80 overlapping photos) and send it to your Grok Bot. It runs a free photogrammetry pipeline (COLMAP + OpenMVS) and sends back a <b>.glb</b> file to import here. It takes several minutes.</p>
  <p><b>Important:</b> photos alone don't know real size. After importing, use <b>Set scale (2 points)</b> on something you measured with a tape (a door is 80" tall, a garage door 16' wide).</p>
  <p>Tips: good light, move slowly, overlap each shot ~70%, avoid plain white walls and mirrors/glass.</p>`, [{ label: 'OK', primary: true }]);
}

// ---------- photo design ----------
async function newPhotoDesign(f: File) {
  if (!f) return; f = await heicFix(f); if (view !== 'photo') setView('photo');
  try { const { blob, w, h: hh } = await blueprintToImageBlob(f); const id = uid(); store.assets.set(id, blob);
    const d = { id: uid(), assetId: id, name: f.name, wpx: w, hpx: hh, horizon: 0.42, items: [] as any[] }; store.mutate(p => { p.photos.push(d); }); renderPhotoEmpty(); await photo.open(d);
    photo.tool = 'horizon'; renderDock(); updateHint(); toast('Drag the yellow line to where the ground meets the horizon, then add plants & materials.', 6000);
  } catch (e: any) { toast(e.message, 5000); }
}
function photoSpritePicker() {
  modal('Add to photo', h('div', { class: 'grid' }, ...Object.entries(PHOTO_SPRITES).map(([k, s]) => h('div', { class: 'card' }, h('button', { class: 'cardb', onclick: () => { closeModal(); photo.sprite = k; photo.tool = 'sprite'; renderDock(); updateHint(); } }, h('span', { class: 'ci' }, ({ palm: '🌴', tree: '🌳', shrub: '🌿', flowers: '🌺', grass: '🌾', boulder: '🪨', pot: '🪴', light: '🏮', person: '🧍' } as any)[k] || '•'), h('span', { class: 'cn' }, s.label))))), [], { wide: true });
}
function photoMatPicker() {
  modal('Material area', h('div', { class: 'grid' }, ...Object.entries(PHOTO_MATS).map(([k, m]) => { const cv = document.createElement('canvas'); cv.width = cv.height = 64; m.draw(cv.getContext('2d')!, 64); cv.className = 'matprev'; return h('div', { class: 'card' }, h('button', { class: 'cardb', onclick: () => { closeModal(); photo.mat = k; photo.tool = 'area'; photo.draft = []; renderDock(); updateHint(); } }, cv, h('span', { class: 'cn' }, m.label))); })), [], { wide: true });
}
($('#photo') as HTMLElement).addEventListener('pointerup', () => setTimeout(() => { renderDock(); updateHint(); }, 0));

// ---------- 3D helpers ----------
function topView() { v3.fitView(); const t = v3.controls.target; const d = v3.camera.position.distanceTo(t); v3.camera.position.set(t.x, t.y + d, t.z + 0.01); v3.controls.update(); }
function centroid(pts: Pt[]) { return { x: pts.reduce((s, p) => s + p.x, 0) / pts.length, y: pts.reduce((s, p) => s + p.y, 0) / pts.length }; }
// walk joystick
(() => { const joy = $('#joy'), knob = joy.querySelector('i') as HTMLElement; let id: number | null = null; let c = { x: 0, y: 0 };
  joy.addEventListener('pointerdown', e => { id = e.pointerId; joy.setPointerCapture(id); const r = joy.getBoundingClientRect(); c = { x: r.left + r.width / 2, y: r.top + r.height / 2 }; move(e); });
  const move = (e: PointerEvent) => { if (e.pointerId !== id) return; let dx = e.clientX - c.x, dy = e.clientY - c.y; const L = Math.hypot(dx, dy), R = 45; if (L > R) { dx *= R / L; dy *= R / L; } knob.style.transform = `translate(${dx}px,${dy}px)`; v3.setJoy(dx / R, dy / R); };
  joy.addEventListener('pointermove', move); const end = () => { id = null; knob.style.transform = ''; v3.setJoy(0, 0); }; joy.addEventListener('pointerup', end); joy.addEventListener('pointercancel', end); })();

// ---------- projects ----------
async function saveNow() { if (store.readOnly) return; try { const thumb = renderPlanCanvas(320, 220, { withBackground: false, underlay: null }).canvas.toDataURL('image/jpeg', 0.6); await saveProject(store.p, thumb); $('#saved').textContent = 'Saved'; } catch (e) { console.warn(e); $('#saved').textContent = 'Not saved!'; } }
let saveT: any; function scheduleAutosave() { if (store.readOnly) return; $('#saved').textContent = '…'; clearTimeout(saveT); saveT = setTimeout(saveNow, 1200); }
async function projectsList() {
  const list = await listProjects(); const wrap = h('div', { class: 'plist' });
  for (const m of list) wrap.append(h('div', { class: 'pcard' + (m.id === store.p.id ? ' on' : '') }, h('button', { class: 'pmain', onclick: async () => { closeModal(); await saveNow(); const p = await loadProject(m.id); if (p) { store.load(p); afterLoad(); } } }, m.thumb ? h('img', { src: m.thumb, alt: '' }) : h('div', { class: 'nothumb' }, '🏠'), h('b', {}, m.name), h('small', {}, new Date(m.updated).toLocaleString())),
    h('button', { class: 'pdel', 'aria-label': 'Delete project', onclick: async (e: Event) => { e.stopPropagation(); const ok = await modal('Delete project?', `Delete “${m.name}”? This can't be undone.`, [{ label: 'Cancel', value: false }, { label: 'Delete', danger: true, value: true }]); if (ok) { await deleteProject(m.id); if (m.id === store.p.id) { store.load(newProject()); afterLoad(); } } projectsList(); } }, '🗑️')));
  if (!list.length) wrap.append(h('p', { class: 'muted' }, 'No saved projects yet. Projects save automatically on this device.'));
  modal('My projects', h('div', {}, h('button', { class: 'btn primary', onclick: () => { closeModal(); startWizard(true); } }, '＋ New project'), wrap), [], { wide: true });
}
function templatesMenu() {
  modal('Templates', h('div', { class: 'menu' }, ...TEMPLATES.map(t => h('button', { class: 'mi', onclick: async () => { closeModal(); await saveNow(); const p = migrate(t.make()); p.id = uid(); store.load(p); afterLoad(); fitDirty = true; toast(t.name + ' loaded — tap anything to change it'); } }, h('span', { class: 'mii' }, t.icon), h('span', {}, h('b', {}, t.name), h('br'), h('small', { class: 'muted' }, t.desc))))), []);
}
async function startWizard(isNew: boolean) {
  const fresh = async () => { if (isNew) { await saveNow(); store.load(newProject()); afterLoad(); } };
  const big = (i: string, t: string, d: string) => [h('span', { class: 'wi' }, i), h('b', {}, t), h('small', {}, d)];
  const more = h('div', { class: 'wiz more', hidden: true },
    ...([['draw', '📏', 'Draw walls', 'Tap corners, type exact lengths.'], ['tpl', '🧰', 'Template', 'Bedroom, kitchen, bath, 3/2 house, pool.'], ['pool', '🏊', 'Pool + deck + cage', 'One tap, with equipment pad.'], ['lidar', '📱', 'iPhone/iPad LiDAR scan', 'Free apps, real size.'], ['yard', '🌴', 'Yard photo design', 'Before / after on a real photo.']] as const)
      .map(([v, i, t, d]) => h('button', { class: 'wizb sm', onclick: () => closeModal(v) }, ...big(i, t, d))),
    fileBtn('wizb sm', '.json,application/json', big('📥', 'Open a project file', '.json backup from another device'), async fs => { await fresh(); importJSON(fs[0]); }));
  const body = h('div', {}, isNew ? null : h('p', { class: 'muted' }, 'Design homes and yards to exact size and show customers in 3D. Free, works offline, saves on this device.'),
    h('div', { class: 'wiz three' },
      fileBtn('wizb big', 'image/*,application/pdf,.pdf,video/*,.glb,.obj,.ply,.usdz,.json,.heic', big('⬆️', 'Upload plan or photo', 'PDF or picture of a plan → 3D walls, doors, rooms. Yard photo → design on it.'), async fs => { await fresh(); uploadFiles(fs); }, { multiple: true, id: 'wiz-upload' }),
      h('button', { class: 'wizb big', onclick: () => closeModal('addr') }, ...big('📍', 'Start from address', 'Lot lines + aerial, then add house, pool, pavers.')),
      h('button', { class: 'wizb big', onclick: () => closeModal('quick') }, ...big('⬛', 'Quick room', 'Type width × length. Fastest start.'))),
    h('button', { class: 'linkbtn', onclick: (e: Event) => { more.hidden = !more.hidden; (e.target as HTMLElement).textContent = more.hidden ? 'More ways to start ▾' : 'Less ▴'; } }, 'More ways to start ▾'), more,
    h('p', { class: 'free' }, '✓ Auto-convert is free — no subscription, nothing uploaded.'));
  const r = await modal(isNew ? 'New project' : 'Welcome to Primus 3D', body, [], { wide: true });
  if (!r) return; await fresh();
  if (r === 'quick') quickRoom(); if (r === 'draw') setTool('wall'); if (r === 'addr') startFromAddress(); if (r === 'lidar') lidarHelp(); if (r === 'yard') setView('photo'); if (r === 'tpl') templatesMenu(); if (r === 'pool') poolPreset();
}
function help() {
  modal('How to use Primus 3D', `<ol class="help">
  <li><b>⬛ Quick room</b>: type a size like <code>12 x 14</code>. Use <code>12 6</code> for 12'6", or <code>150"</code>, or <code>3.5m</code>.</li>
  <li><b>📏 Draw walls</b>: tap corner to corner. Type an exact length in the bar and press an arrow for the direction.</li>
  <li><b>Tap anything</b> to select it. Then: drag to move, ✏️ Edit to type exact sizes, 🗑️ to delete. ↶ Undo always works.</li>
  <li><b>🚪 Doors/windows</b>: pick one, tap a wall. <b>🛋️ Add item</b>: kitchen, bath, furniture, pool, cage, pavers, palms… then drag it.</li>
  <li><b>🔷 Floor / area</b>: rooms, patios, beds, driveways. Turn on <i>Curved edges</i> for beds and <i>Curbing</i> to count linear feet.</li>
  <li><b>3D</b>: one finger turns, two fingers zoom/move (mouse: drag turns, right-drag moves, scroll zooms). <b>Walk</b>: walk through at eye level.</li>
  <li><b>Photo</b>: design right on a picture of the customer's yard. Hold 👁️ for before/after.</li>
  <li><b>$ total</b> (bottom right): quantities are automatic; type your prices once to get an estimate and a <b>Proposal PDF</b>.</li>
  <li>Saves automatically on this device. Use ☰ → Save project file to back up or move to another device.</li></ol>
  <p class="muted">Accuracy: the drawing is exactly what you type. Scans and blueprints are only as good as their scale — always check one known length.</p>
  <h4 class="deskonly">On a computer</h4>
  <table class="keys deskonly">
  <tr><td><kbd>Scroll</kbd></td><td>Zoom at the pointer</td><td><kbd>Right-drag</kbd> / <kbd>Middle-drag</kbd> / <kbd>Space</kbd>+drag</td><td>Pan (2D and 3D)</td></tr>
  <tr><td><kbd>V</kbd> <kbd>W</kbd> <kbd>R</kbd> <kbd>M</kbd> <kbd>E</kbd></td><td>Select · Walls · Area · Measure · Eraser</td><td><kbd>D</kbd> <kbd>I</kbd> <kbd>Q</kbd> <kbd>L</kbd> <kbd>A</kbd></td><td>Door/window · Item · Quick room · Objects · Aerial</td></tr>
  <tr><td><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> <kbd>4</kbd></td><td>2D · 3D · Walk · Photo</td><td><kbd>F</kbd> / <kbd>+</kbd> <kbd>−</kbd></td><td>Fit to screen / zoom</td></tr>
  <tr><td><kbd>Delete</kbd></td><td>Delete the selected item</td><td><kbd>Esc</kbd></td><td>Finish or cancel the tool, then deselect</td></tr>
  <tr><td><kbd>Ctrl</kbd>+<kbd>Z</kbd></td><td>Undo</td><td><kbd>Ctrl</kbd>+<kbd>Y</kbd> / <kbd>Ctrl</kbd>+<kbd>Shift</kbd>+<kbd>Z</kbd></td><td>Redo</td></tr>
  <tr><td><kbd>Ctrl</kbd>+<kbd>S</kbd> / <kbd>D</kbd></td><td>Save / Duplicate</td><td><kbd>Ctrl</kbd>+<kbd>O</kbd> / <kbd>P</kbd></td><td>Menu / Share &amp; print</td></tr>
  <tr><td><kbd>Arrows</kbd></td><td>Nudge an item 1″ (<kbd>Shift</kbd> = 1′)</td><td><kbd>Enter</kbd></td><td>Finish the wall or area you are drawing</td></tr>
  </table>
  <p class="muted deskonly">You can also drag a plan, PDF, photo or 3D scan from a folder straight onto the window.</p>`, [{ label: 'Got it', primary: true }], { wide: true });
}

// =====================================================================
// Upload → auto-convert (plans) / yard photo (photos) / LiDAR / Creator
// =====================================================================
async function heicFix(f: File): Promise<File> {
  if (!/\.hei[cf]$/i.test(f.name) && !/hei[cf]/i.test(f.type)) return f;
  const ok = await new Promise<boolean>(r => { const im = new Image(); im.onload = () => r(true); im.onerror = () => r(false); im.src = URL.createObjectURL(f); });
  if (ok) return f; // Safari decodes HEIC itself
  toast('Converting iPhone photo (HEIC)…', 8000);
  const heic2any: any = (await import('heic2any')).default; const out = await heic2any({ blob: f, toType: 'image/jpeg', quality: 0.9 });
  return new File([Array.isArray(out) ? out[0] : out], f.name.replace(/\.\w+$/, '.jpg'), { type: 'image/jpeg' });
}
const isVideo = (f: File) => f.type.startsWith('video/') || /\.(mov|mp4|m4v|webm|avi)$/i.test(f.name);
const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
async function uploadFiles(fs: File[]) {
  if (!fs.length) return; let f = fs[0]; const name = f.name.toLowerCase();
  if (isVideo(f)) { creatorHelp(); return; }
  if (/\.json$/.test(name)) { try { const j = JSON.parse(await f.text()); if (parseRoomPlanJSON(j)) importScan(f); else importJSON(f); } catch { toast('That JSON file could not be read'); } return; }
  if (scanFormat(name) && !/\.json$/.test(name)) { importScan(f); return; }
  if (isPdf(f)) { autoConvert(f); return; }
  try { f = await heicFix(f); } catch (e: any) { toast('Could not read that photo: ' + e.message, 6000); return; }
  if (fs.length > 1) { photosChoice(fs); return; }
  try { const { blob } = await blueprintToImageBlob(f); const cv = await blobToCanvas(blob); const k = looksLikePlan(cv); if (k.plan) autoConvert(f); else photosChoice([f]); }
  catch (e: any) { toast(e.message, 6000); }
}
async function photosChoice(fs: File[]) {
  const r = await modal('What is this photo?', h('div', { class: 'menu' },
    h('button', { class: 'mi primary', onclick: () => closeModal('yard') }, h('span', { class: 'mii' }, '🌴'), h('span', {}, h('b', {}, 'Design on this yard photo'), h('br'), h('small', {}, 'Drop in pavers, sod, mulch, curbing, palms. Hold 👁️ for before / after.'))),
    h('button', { class: 'mi', onclick: () => closeModal('plan') }, h('span', { class: 'mii' }, '🗺️'), h('span', {}, h('b', {}, 'It is a floor plan or survey'), h('br'), h('small', {}, 'Auto-convert it to walls, doors and rooms in 3D.'))),
    h('button', { class: 'mi', onclick: () => closeModal('lidar') }, h('span', { class: 'mii' }, '📱'), h('span', {}, h('b', {}, 'Scan with iPhone / iPad LiDAR instead'), h('br'), h('small', {}, 'Free apps give an exact-size 3D room or yard.'))),
    h('p', { class: 'muted' }, 'Other photos or a video of a house or yard (no LiDAR)? Send them to Creator in chat — Creator turns them into a 3D model (.glb) for you to import here. It takes a few minutes.')), []);
  if (r === 'yard') newPhotoDesign(fs[0]); if (r === 'plan') autoConvert(fs[0]); if (r === 'lidar') lidarHelp();
}
function creatorHelp() {
  modal('Video → 3D model', h('div', {}, h('p', {}, h('b', {}, 'Videos are converted by Creator. '), 'Send this video to Creator in chat. Creator runs a free 3D reconstruction and sends back a ', h('b', {}, '.glb'), ' file (a few minutes).'),
    h('p', {}, 'Then tap below and pick that .glb file. Photo/video models have no real size until you set the scale on one measured length (a door is 6\' 8").'),
    h('p', { class: 'muted' }, 'Tips: walk slowly around the area, keep everything in view, good light, avoid mirrors and glass. iPhone/iPad Pro? A LiDAR scan is faster and already real size.'),
    fileBtn('btn primary', '', ['🧊 Import the .glb from Creator'], fs => importScan(fs[0]))), [{ label: 'Close' }]);
}
/** After a scan import: level the floor and confirm the size (the two things that go wrong most). */
async function scanCheck(size: { x: number; y: number; z: number }, photoScan: boolean) {
  const r = await modal('Check your scan', h('div', {}, h('p', {}, `It measures ${fmtLen(size.x, { short: true })} × ${fmtLen(size.z, { short: true })}, ${fmtLen(size.y, { short: true })} tall.`),
    h('ol', { class: 'help' }, h('li', {}, h('b', {}, 'Level: '), 'tap “Set floor”, then tap a spot on the scan floor or ground.'), h('li', {}, h('b', {}, 'Size: '), photoScan ? 'this photo scan is not real size yet — tap “Set scale” and tap both ends of something you measured.' : 'LiDAR scans are real size. If a door does not look 6\' 8", tap “Set scale”.'))),
    [{ label: 'Set floor', value: 'floor' }, { label: 'Set scale', primary: photoScan, value: 'scale' }, { label: 'Looks right', primary: !photoScan, value: 'ok' }]);
  if (r === 'floor') { v3.setTool('floorScan'); updateHint(); toast('Tap the floor of the scan', 4000); }
  if (r === 'scale') { v3.setTool('calScan'); updateHint(); toast('Tap both ends of something you know the length of', 5000); }
}
function lidarHelp() {
  const A = (href: string, t: string) => h('a', { href, target: '_blank', rel: 'noopener' }, t);
  modal('Scan coach', h('div', {},
    h('p', {}, 'Free apps, no account needed for the basics. LiDAR phones (iPhone 12 Pro and newer Pro, iPad Pro) give real size; other phones need one known measurement.'),
    h('h4', {}, '1 · Pick an app'),
    h('ul', { class: 'help' },
      h('li', {}, A('https://scaniverse.com/', 'Scaniverse'), ' (free, iPhone + Android): best for yards, pools and outside of the house.'),
      h('li', {}, A('https://poly.cam/', 'Polycam'), ' (free tier): ', h('b', {}, 'Room'), ' mode gives walls, doors and windows that become editable here.'),
      h('li', {}, A('https://apps.apple.com/us/app/3d-scanner-app/id1419913995', '3D Scanner App'), ' (free, iPhone LiDAR): RoomPlan rooms and LiDAR meshes.')),
    h('h4', {}, '2 · Scan it right'),
    h('ul', { class: 'help' },
      h('li', {}, '☀️ Even light. Avoid low sun, glare on water and glass.'),
      h('li', {}, '🐢 Walk slowly, phone at chest height, 1–2 m (3–6 ft) from walls. Overlap each pass.'),
      h('li', {}, '🔁 Finish where you started (close the loop) so the corners line up.'),
      h('li', {}, '📏 Include something you can measure: a door (6\' 8"), a tape on the ground, a paver row. You will tap its two ends to set the scale.'),
      h('li', {}, '🏠 Rooms: one room per scan works best. Yard: scan the area, not the sky.')),
    h('h4', {}, '3 · Export'),
    h('ul', { class: 'help' },
      h('li', {}, 'Share / Export as ', h('b', {}, 'GLB'), ' (best), ', h('b', {}, 'USDZ'), ', OBJ or RoomPlan JSON. Save to Files, then import below.'),
      h('li', {}, 'After import we ask you to check the floor is level and the size is right.')),
    fileBtn('btn primary', '', ['📥 Import the scan file'], fs => importScan(fs[0]))), [{ label: 'Close' }], { wide: true });
}
let progressEl: HTMLElement | null = null;
function progress(title: string) { progressEl = h('p', { class: 'prog' }, 'Starting…'); modal(title, h('div', {}, h('div', { class: 'spinner' }), progressEl, h('p', { class: 'muted' }, 'Runs on this device. Free — no upload, no subscription.')), []); return (s: string) => { if (progressEl) progressEl.textContent = s; }; }
let lastDetCv: HTMLCanvasElement | null = null; let lastPpi = 0; let lastPdf: File | null = null; let lastUpload: File | null = null;
/** 4 draggable corners over the picture: crop to the plan and straighten a photo taken at an angle. */
async function cropQuadUI(cv: HTMLCanvasElement, q0: Quad | null): Promise<Quad | null | 'whole'> {
  const W = cv.width, H = cv.height; const box = Math.min(window.innerWidth - 60, 560), sc = Math.min(box / W, (window.innerHeight * 0.55) / H); const dw = Math.round(W * sc), dh = Math.round(H * sc);
  const q: Quad = (q0 || [{ x: W * 0.03, y: H * 0.03 }, { x: W * 0.97, y: H * 0.03 }, { x: W * 0.97, y: H * 0.97 }, { x: W * 0.03, y: H * 0.97 }]).map(p => ({ ...p })) as Quad;
  const img = h('img', { src: cv.toDataURL('image/jpeg', 0.8), style: `width:${dw}px;height:${dh}px;display:block` });
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('width', String(dw)); svg.setAttribute('height', String(dh)); svg.setAttribute('class', 'cqsvg');
  const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon'); svg.append(poly);
  const wrap = h('div', { class: 'cqwrap', style: `width:${dw}px;height:${dh}px` }, img, svg);
  const hs = q.map((p, i) => { const d = h('div', { class: 'cqh', 'data-i': String(i) }); wrap.append(d); return d; });
  const draw = () => { poly.setAttribute('points', q.map(p => `${p.x * sc},${p.y * sc}`).join(' ')); hs.forEach((d, i) => { d.style.left = q[i].x * sc + 'px'; d.style.top = q[i].y * sc + 'px'; }); }; draw();
  hs.forEach((d, i) => d.addEventListener('pointerdown', e => { e.preventDefault(); d.setPointerCapture(e.pointerId); const r = wrap.getBoundingClientRect();
    const mv = (ev: PointerEvent) => { q[i] = { x: Math.max(0, Math.min(W, (ev.clientX - r.left) / sc)), y: Math.max(0, Math.min(H, (ev.clientY - r.top) / sc)) }; draw(); };
    const up = () => { d.removeEventListener('pointermove', mv); d.removeEventListener('pointerup', up); }; d.addEventListener('pointermove', mv); d.addEventListener('pointerup', up); }));
  const r = await modal('Crop & straighten', h('div', {}, h('p', { class: 'muted' }, 'Drag the 4 orange corners onto the corners of the floor plan (leave out titles, notes and tables). A photo taken at an angle gets straightened.'), wrap),
    [{ label: 'Use whole picture', value: 'whole' }, { label: '✓ Use this area', primary: true, value: 'ok' }], { wide: true });
  return r === 'ok' ? q : r === 'whole' ? 'whole' : null;
}
/** PDF text-layer items (rendered-page pixels) → words in the cropped, straightened drawing's pixels. */
function mapPdfText(texts: PdfText[], off: { x: number; y: number } | undefined, box: { x: number; y: number; w: number; h: number } | null, sc: number, deg: number, cw: number, ch: number, W: number, H: number): OcrWord[] {
  const out: OcrWord[] = []; const a = -deg * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a);
  const map = (x: number, y: number) => { x -= off?.x || 0; y -= off?.y || 0; if (box) { x = (x - box.x) * sc; y = (y - box.y) * sc; } if (deg) { const dx = x - cw / 2, dy = y - ch / 2; x = dx * ca - dy * sa + cw / 2; y = dx * sa + dy * ca + ch / 2; } return { x, y }; };
  texts.forEach((t, li) => { const p0 = map(t.x0, t.y0), p1 = map(t.x1, t.y1); const x0 = Math.min(p0.x, p1.x), x1 = Math.max(p0.x, p1.x), y0 = Math.min(p0.y, p1.y), y1 = Math.max(p0.y, p1.y);
    if (x1 < 0 || y1 < 0 || x0 > W || y0 > H) return;
    if (t.vert) { out.push({ text: t.str, x0, y0, x1, y1, line: li, conf: 99, vert: true }); return; }
    const parts = t.str.split(/\s+/); const n = t.str.length || 1; let c = 0; for (const w of parts) { const i0 = t.str.indexOf(w, c); c = i0 + w.length; out.push({ text: w, x0: x0 + (x1 - x0) * i0 / n, x1: x0 + (x1 - x0) * c / n, y0, y1, line: li, conf: 99 }); } });
  return out;
}
async function autoConvert(f: File, forcePage = 0, forceCrop = false) {
  lastUpload = f; const say = progress('Converting your plan to 3D'); await new Promise(r => setTimeout(r, 30));
  try {
    let page = 1, pages = 1;
    if (isPdf(f)) { lastPdf = f; if (forcePage) page = forcePage; else { say('Finding the floor plan page…'); const { pages: n, scores } = await pdfPageScores(f, lineDensity); pages = n; page = 1 + scores.indexOf(Math.max(...scores)); } }
    say('Reading the drawing…'); const res = await blueprintToImageBlob(f, page); pages = res.pages || pages;
    let raw0 = await blobToCanvas(res.blob);
    const paper = isPdf(f) ? null : isPhotoOfPaper(raw0);
    if (paper || forceCrop) { closeModal(); const qq = await cropQuadUI(raw0, paper); if (!qq) return; if (qq !== 'whole') raw0 = warpQuad(raw0, qq); progress('Converting your plan to 3D'); }
    say('Cleaning up the picture…'); await new Promise(r => setTimeout(r, 0));
    const pg = cropPage(raw0); const pre = prepare(pg.cv); const cr = cropToDrawing(pre.cv, 2400, pg.notes.length > 0); const notes = [...pg.notes, ...pre.notes, ...cr.notes];
    const { cv, deg } = deskew(cr.cv);
    const pdfWords = mapPdfText(res.texts || [], pg.off, cr.box, cr.sc || 1, deg, cr.cv.width, cr.cv.height, cv.width, cv.height); if (pdfWords.length >= 3) notes.push('text read from the PDF itself (exact)');
    lastDetCv = cv; const det = await analyze(cv, { onProgress: say, pdfWords }); (det as any).notes = notes;
    // vector PDF with a printed drawing scale ("SCALE: 1/4" = 1'-0"") and no readable dimensions: use the sheet scale
    const ppi = res.pdfScale ? 72 * res.pdfScale * (cr.sc || 1) : 0; lastPpi = ppi;
    if (det.scaleFrom === 'guess' && ppi && res.texts?.length) { const sm = /SCALE\s*:?\s*(\d+)\s*\/\s*(\d+)\s*["”″]?\s*=\s*1\s*['’′]/i.exec(res.texts.map(t => t.str).join(' ')); if (sm) { const sIn = +sm[1] / +sm[2]; if (sIn > 0.05 && sIn <= 1) { det.mpp = FT / (sIn * ppi); det.scaleFrom = 'area'; det.scaleNote = `from the sheet's scale note (${sm[1]}/${sm[2]}" = 1') — please check one wall`; } } }
    if (det.walls.length) { // read the BUILDING AREA table: cross-check, and size the house from it when no dimension was readable
      try { say('Reading the area table…'); const T = await readAreaTable(pre.cv, cr.box, say); (det as any).areaTable = T; if (det.scaleFrom !== 'guess') throw 0; const target = T ? (T.ac && T.garage ? T.ac + T.garage + (T.entry || 0) : T.underRoof ? T.underRoof - (T.lanai || 0) : 0) : 0; const px = footprintPx(det);
        if (T && target > 300 && px > 0) { const m = Math.sqrt(target * FT * FT / px); if (m / det.mpp > 0.5 && m / det.mpp < 2) { det.mpp = m; det.scaleFrom = 'area'; det.scaleNote = `from the plan's area table (${T.text} sq ft) — please check one wall`; } } } catch (e) { if (e) console.warn(e); }
    }
    const blob: Blob = cv !== raw0 ? await new Promise(r => cv.toBlob(b => r(b!), 'image/jpeg', 0.9)) : res.blob;
    closeModal();
    if (!det.walls.length) { toast('No walls found automatically. Trace it by hand: set the scale, then 📏 Draw walls.', 7000); importBlueprintBlob(blob, cv.width, cv.height, f.name); return; }
    applyDetection(det, blob, cv.width, cv.height, f.name, { page, pages, deg });
  } catch (e: any) { closeModal(); console.error(e); toast('Could not convert: ' + (e.message || e), 7000); }
}
let review: null | { keepBg: any; ids: { walls: Set<string>; rooms: Set<string>; objects: Set<string> }; det: Detection; page: number; pages: number; needScale: boolean; scaleWall: boolean } = null;
const snapIn = (v: number) => Math.round(v / IN) * IN;
function applyDetection(det: Detection, blob: Blob, w: number, hh: number, name: string, meta: { page: number; pages: number; deg: number }) {
  const id = uid(); store.assets.set(id, blob); const m = det.mpp; const P2 = (q: Pt) => ({ x: snapIn(q.x * m), y: snapIn(q.y * m) });
  const keepBg = store.p.lot && store.p.background && store.p.geo ? { ...store.p.background } : null; const ids = { walls: new Set<string>(), rooms: new Set<string>(), objects: new Set<string>() };
  const nW0 = store.p.walls.length, nR0 = store.p.rooms.length;
  store.mutate(p => {
    p.background = { assetId: id, x: 0, y: 0, mpp: m, rot: 0, opacity: 0.45, wpx: w, hpx: hh, locked: true, visible: true, name };
    const wallH = det.ceiling || p.defaults.wallHeight; const walls = det.walls.map(dw => { const wl: Wall = { id: uid(), a: P2(dw.a), b: P2(dw.b), thickness: Math.max(3.5 * IN, Math.min(16 * IN, Math.round(dw.t * m / (IN / 2)) * IN / 2)), height: wallH, color: '#f4f1ea' }; p.walls.push(wl); return wl; });
    for (const o of det.openings) { const wl = walls[o.wall]; const L = wallLen(wl); const width = Math.min(L, snapIn(o.w * m)); const t = Math.min(L - width / 2, Math.max(width / 2, snapIn(o.at * m))); const win = o.kind === 'window';
      p.openings.push({ id: uid(), kind: o.kind, style: o.style, wallId: wl.id, t, width, height: win ? p.defaults.winH : o.style === 'garage' ? 7 * FT : p.defaults.doorH, sill: win ? p.defaults.sill : 0, flip: o.flip, hingeRight: o.hingeRight }); }
    for (const r of det.rooms) { const nm = r.name || `Room ${p.rooms.length + 1}`; const out = /lanai|patio|porch|deck|pool/i.test(nm);
      p.rooms.push({ id: uid(), name: nm, pts: r.pts.map(P2), floor: /garage/i.test(nm) ? 'concrete' : out ? 'pavers' : /\bbed|master|\bbr\b|bdrm/i.test(nm) ? 'carpet' : /bath|\bba\b|laund|util|w\.?i\.?c/i.test(nm) ? 'graytile' : 'tile', ceilingHeight: det.ceiling || p.defaults.ceiling, showCeiling: !out, outdoor: out }); }
    if (!p.name || p.name === 'Untitled project') p.name = name.replace(/\.[^.]+$/, '');
    // wide openings: on the garage = garage (roll-up) door; other exterior walls = sliding glass door; inside = cased opening
    const garages = p.rooms.slice(nR0).filter(r => /garage/i.test(r.name));
    const nearGarage = (w: Wall, t?: number) => garages.some(r => { const xs = r.pts.map(q => q.x), ys = r.pts.map(q => q.y); const L0 = wallLen(w) || 1, f = t == null ? 0.5 : t / L0; const mx = w.a.x + (w.b.x - w.a.x) * f, my = w.a.y + (w.b.y - w.a.y) * f, e = 0.6; return mx > Math.min(...xs) - e && mx < Math.max(...xs) + e && my > Math.min(...ys) - e && my < Math.max(...ys) + e; });
    for (const o of p.openings) { const wi = walls.findIndex(w => w.id === o.wallId); if (wi < 0 || o.kind !== 'door' || o.width < 6.6 * FT) continue; const ext = !!(det.walls[wi] as any)?.ext; const w = walls[wi];
      if (o.width >= 7.5 * FT && (nearGarage(w, o.t) || (ext && !garages.length && o.width >= 14 * FT))) { o.style = 'garage'; o.height = 7 * FT; }
      else if (ext) { o.kind = 'slider'; o.style = 'slider'; o.height = Math.max(p.defaults.doorH, 80 * IN); }
      else { o.kind = 'opening'; o.style = 'opening'; } }
    mergeCollinearWalls(p, new Set(walls.map(w => w.id))); // over-split runs → one wall each
    p.walls.slice(nW0).forEach(w => ids.walls.add(w.id)); p.rooms.slice(nR0).forEach(r => ids.rooms.add(r.id));
  });
  review = { keepBg, ids, det, page: meta.page, pages: meta.pages, needScale: det.scaleFrom === 'guess', scaleWall: det.scaleFrom !== 'ocr' };
  plan.review = true; fitDirty = true; setView('plan'); setTimeout(() => plan.fit(), 50); renderReviewBar();
}
// ---------- place an uploaded plan on the lot ----------
function setPts(ids: { walls: Set<string>; rooms: Set<string>; objects: Set<string> }, p: Project) { const out: Pt[] = []; for (const w of p.walls) if (ids.walls.has(w.id)) out.push(w.a, w.b); for (const r of p.rooms) if (ids.rooms.has(r.id)) out.push(...r.pts); for (const o of p.objects) if (ids.objects.has(o.id)) out.push(...objCornersM(o)); return out; }
function objCornersM(o: Obj): Pt[] { const c = Math.cos(o.rot), s2 = Math.sin(o.rot); return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => ({ x: o.x + (a * o.w / 2) * c - (b * o.d / 2) * s2, y: o.y + (a * o.w / 2) * s2 + (b * o.d / 2) * c })); }
function rotateSet(ids: { walls: Set<string>; rooms: Set<string>; objects: Set<string> }, th: number, c?: Pt) {
  store.mutate(p => { const pts = setPts(ids, p); if (!pts.length) return; const xs = pts.map(q => q.x), ys = pts.map(q => q.y); const cc = c || { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
    const C = Math.cos(th), S = Math.sin(th); const rt = (q: Pt) => { const x = q.x - cc.x, y = q.y - cc.y; q.x = cc.x + C * x - S * y; q.y = cc.y + S * x + C * y; };
    for (const w of p.walls) if (ids.walls.has(w.id)) { rt(w.a); rt(w.b); } for (const r of p.rooms) if (ids.rooms.has(r.id)) r.pts.forEach(rt); for (const o of p.objects) if (ids.objects.has(o.id)) { rt(o); o.rot += th; } });
}
function moveSet(ids: { walls: Set<string>; rooms: Set<string>; objects: Set<string> }, dx: number, dy: number) {
  store.mutate(p => { const mv = (q: Pt) => { q.x += dx; q.y += dy; }; for (const w of p.walls) if (ids.walls.has(w.id)) { mv(w.a); mv(w.b); } for (const r of p.rooms) if (ids.rooms.has(r.id)) r.pts.forEach(mv); for (const o of p.objects) if (ids.objects.has(o.id)) mv(o); });
}
/** Lot frame coordinates of a point: t along the street, d = depth from the front line. */
function lf(q: Pt) { const F = lotFrame(store.p); const x = q.x - F.m.x, y = q.y - F.m.y; return { t: x * F.u.x + y * F.u.y, d: x * F.v.x + y * F.v.y }; }
function fromLf(t: number, d: number) { const F = lotFrame(store.p); return { x: F.m.x + F.u.x * t + F.v.x * d, y: F.m.y + F.u.y * t + F.v.y * d }; }
function extentLf(pts: Pt[]) { const a = pts.map(lf); return { t0: Math.min(...a.map(q => q.t)), t1: Math.max(...a.map(q => q.t)), d0: Math.min(...a.map(q => q.d)), d1: Math.max(...a.map(q => q.d)) }; }
async function startPlace(ids: { walls: Set<string>; rooms: Set<string>; objects: Set<string> }) {
  const P = store.p; const old = P.rooms.find(r => /^Existing house/.test(r.name) && !ids.rooms.has(r.id)); let anchor: Pt | null = null;
  if (old) {
    const r = await modal('Existing house on this lot', h('p', {}, 'The county records show a house here. Is your plan a new house that replaces it, or an addition/remodel?'), [{ label: 'Keep it (addition)', value: 'keep' }, { label: 'Replace it', primary: true, value: 'rep' }]);
    if (r === 'rep') { const xs = old.pts.map(q => q.x), ys = old.pts.map(q => q.y); const e = 0.5, x0 = Math.min(...xs) - e, x1 = Math.max(...xs) + e, y0 = Math.min(...ys) - e, y1 = Math.max(...ys) + e; const inB = (q: Pt) => q.x > x0 && q.x < x1 && q.y > y0 && q.y < y1;
      anchor = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
      store.mutate(p => { const gone = new Set(p.walls.filter(w => !ids.walls.has(w.id) && inB(w.a) && inB(w.b)).map(w => w.id)); p.walls = p.walls.filter(w => !gone.has(w.id)); p.openings = p.openings.filter(o => !gone.has(o.wallId)); p.rooms = p.rooms.filter(x => x.id !== old.id); }); }
  }
  // the bottom of the drawing is usually the front of the house: turn it to face the street
  const F = lotFrame(store.p); rotateSet(ids, Math.atan2(-F.out.x, F.out.y));
  const pts = setPts(ids, store.p); const S = { ...SETBACK_DEFAULTS, ...(store.p.setbacks || {}) };
  if (anchor) { const xs = pts.map(q => q.x), ys = pts.map(q => q.y); moveSet(ids, anchor.x - (Math.min(...xs) + Math.max(...xs)) / 2, anchor.y - (Math.min(...ys) + Math.max(...ys)) / 2); }
  else { const E = extentLf(pts), Lx = extentLf(store.p.lot!); const tc = (Lx.t0 + Lx.t1) / 2 - (E.t0 + E.t1) / 2, dd = S.front + 1 * FT - E.d0; const tgt = fromLf(tc, dd), o = fromLf(0, 0); moveSet(ids, tgt.x - o.x, tgt.y - o.y); }
  plan.place = ids; setTool('select'); setView('plan'); fitDirty = true; setTimeout(() => plan.fit(), 60); renderPlaceBar();
}
function renderPlaceBar() {
  let bar = document.getElementById('placebar'); const ids = plan.place; if (!ids) { bar?.remove(); return; }
  if (!bar) { bar = h('div', { id: 'placebar' }); $('#stage').append(bar); } bar.innerHTML = '';
  const iss = setbackIssues(store.p);
  bar.append(h('div', { class: 'pbt' }, h('b', {}, '📍 Place the plan on the lot'), h('div', {}, 'Drag with one finger to move it. Turn it with the buttons. Pinch to zoom.'),
    iss.length ? h('div', { class: 'warn' }, '⚠️ ' + iss.slice(0, 3).join(' · ')) : h('div', { class: 'ok' }, '✓ Inside the lot and the setbacks')),
    h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => rotateSet(ids, -Math.PI / 2) }, '↺ 90°'), h('button', { class: 'btn', onclick: () => rotateSet(ids, -Math.PI / 180) }, '↺ 1°'), h('button', { class: 'btn', onclick: () => rotateSet(ids, Math.PI / 180) }, '↻ 1°'), h('button', { class: 'btn', onclick: () => rotateSet(ids, Math.PI / 2) }, '↻ 90°'),
      h('button', { class: 'btn primary', onclick: () => { plan.place = null; renderPlaceBar(); const n = setbackIssues(store.p); toast(n.length ? '⚠️ Placed, but check: ' + n.join(' · ') : 'Placed. Everything is inside the setbacks.', 7000); if (window.innerWidth >= 900 && !split) { split = true; $('#splitBtn').classList.add('on'); } setView('3d'); setTimeout(() => { plan.resize(); v3.resize(); v3.fitView(); }, 120); } }, '✓ Done')));
}
store.on(w => { if (plan.place && (w === 'change' || w === 'live')) { const b = document.getElementById('placebar'); if (b) { const t = b.querySelector('.pbt > div:last-child'); const iss = setbackIssues(store.p); if (t) { t.className = iss.length ? 'warn' : 'ok'; t.textContent = iss.length ? '⚠️ ' + iss.slice(0, 3).join(' · ') : '✓ Inside the lot and the setbacks'; } } } });
function importBlueprintBlob(blob: Blob, w: number, hh: number, name: string) {
  const id = uid(); store.assets.set(id, blob); const mpp = (40 * FT) / w;
  store.mutate(p => { p.background = { assetId: id, x: 0, y: 0, mpp, rot: 0, opacity: 0.6, wpx: w, hpx: hh, locked: false, visible: true, name }; });
  setView('plan'); plan.fit(); setTool('calibrate');
}
function renderReviewBar() {
  let bar = document.getElementById('reviewbar'); if (!review) { bar?.remove(); plan.review = false; plan.redraw(); return; }
  if (!bar) { bar = h('div', { id: 'reviewbar' }); $('#stage').append(bar); } bar.innerHTML = '';
  const P = store.p; const nd = P.openings.filter(o => o.kind !== 'window').length, nw = P.openings.filter(o => o.kind === 'window').length; const area = P.rooms.filter(r => !r.outdoor).reduce((s, r) => s + polyArea(r.pts), 0);
  const d = review.det; const longest = d.longestDim;
  if (!bar.dataset.init) { bar.dataset.init = '1'; if (window.innerWidth < 560) bar.classList.add('mini'); }
  bar.append(h('div', { class: 'rbtxt' }, h('b', { onclick: () => bar!.classList.toggle('mini') }, `Found ${P.walls.length} walls · ${nd} doors · ${nw} windows · ${P.rooms.length} rooms${area ? ' (' + fmtArea(area) + ')' : ''}`),
    review.needScale && d.askDim && d.askDim.px ? h('div', { class: 'askdim' }, dimCrop(d.askDim) ? h('img', { src: dimCrop(d.askDim, 220), alt: d.askDim.text }) : null, h('div', {}, h('strong', {}, `Is this ${fmtLen(d.askDim.m)}?`), h('div', { class: 'row' },
      h('button', { class: 'btn primary', onclick: () => scaleFromDim(d.askDim!.m, d.askDim!.px, `${d.askDim!.text}, confirmed by you`) }, '✓ Yes'),
      h('button', { class: 'btn', onclick: async () => { const s = await prompt('Dimension', 'What does it say?', d.askDim!.text, 'Examples: 52\' 0"  ·  52-0'); const v = s ? parseLen(s) : 0; if (v) scaleFromDim(v, d.askDim!.px, `${fmtLen(v)}, typed by you`); } }, '✏️ Fix number'),
      h('button', { class: 'btn', onclick: () => pickDimUI() }, 'Other')))) : null,
    review.needScale ? h('div', { class: 'warn' }, `⚠️ Scale not confirmed (${d.scaleNote.replace(/ — please.*$/, '')}). Tap a wall and type its real length${longest && d.dims.length >= 2 && longest.m < 25 ? ` (longest dimension read: ${longest.text})` : ' — e.g. the overall width written on the plan'}.`) : h('div', { class: 'ok' }, `✓ Scale ${d.scaleNote}`),
    (d as any).areaTable ? (() => { const T = (d as any).areaTable; const now = Math.round(footprintPx(d) * d.mpp * d.mpp / (FT * FT)); const tgt0 = T.ac && T.garage ? T.ac + T.garage + (T.entry || 0) : T.underRoof ? T.underRoof - (T.lanai || 0) : 0; const ur = T.underRoof || (tgt0 && T.lanai ? tgt0 + T.lanai : 0); const useUr = !!ur && Math.abs(now / ur - 1) < Math.abs(now / (tgt0 || 1) - 1); const tgt = useUr ? ur : tgt0; const off = tgt ? now / tgt - 1 : 0;
      return h('small', { class: Math.abs(off) > 0.15 ? 'warn' : '' }, `Plan's area table: ${T.text} sq ft · closed-in area of the walls now: ${now.toLocaleString()} sq ft${tgt ? (Math.abs(off) > 0.15 ? ` — ${Math.round(off * 100)}% off the table's ${tgt.toLocaleString()} (${useUr ? 'under roof, incl. lanai' : 'A/C + garage' + (T.entry ? ' + entry' : '')}), check the scale or close the gaps in the outside walls` : ` ✓ matches the table's ${tgt.toLocaleString()} (${useUr ? 'under roof, incl. lanai' : 'A/C + garage' + (T.entry ? ' + entry' : '')}) within ${Math.max(1, Math.round(Math.abs(off) * 100))}%`) : ''}`); })() : null,
    d.walls.length > 120 ? h('div', { class: 'warn' }, `⚠️ ${d.walls.length} wall pieces — this drawing is busy (scan, hatching or notes). Tip: screenshot only the floor plan and upload that, or tap Undo and trace it: 📏 set the scale, then Draw walls over it.`) : null,
    d.elevations ? h('div', { class: 'warn' }, P.rooms.length < 8 && (d.elevations || 0) >= 2 ? '⚠️ This looks like an elevation sheet (side views of the house: roof slopes, siding, windows from outside). Walls read from it will be wrong — tap ↺ Undo and upload the FLOOR PLAN page. The wall height read here is still useful.' : '⚠️ This page also has elevation drawings (side views). Only floor-plan lines become walls — for best results upload the floor plan page by itself.') : null,
    d.ceiling ? h('small', {}, `Walls set to ${fmtLen(d.ceiling, { short: true })} (ceiling height read from the plan)`) : null,
    h('small', {}, 'Red = walls · blue = doors · green = windows. Tap a wall to fix or delete it.')),
    h('div', { class: 'rbbtns' },
      h('button', { class: 'btn primary', onclick: () => finishReview() }, '✓ Looks right'),
      h('button', { class: 'btn', onclick: () => pickDimUI() }, '📏 Scale'),
      lastUpload ? h('button', { class: 'btn', onclick: () => { const f = lastUpload!; store.undo(); review = null; renderReviewBar(); autoConvert(f, 0, true); } }, '✂️ Crop') : null,
      review.pages > 1 && lastPdf ? h('button', { class: 'btn', onclick: async () => { const n = await pickPdfPage(lastPdf!, review!.page); if (n && n !== review!.page) { store.undo(); review = null; renderReviewBar(); autoConvert(lastPdf!, n); } } }, `📄 Page ${review.page}/${review.pages}`) : null,
      h('button', { class: 'btn', onclick: () => { store.undo(); review = null; renderReviewBar(); toast('Conversion removed'); } }, '↺ Undo')));
}
function finishReview() {
  const rv = review; review = null; renderReviewBar(); store.select(null); fitDirty = true;
  if (rv?.keepBg && store.p.lot) { store.mutate(p => { p.background = rv.keepBg; }); startPlace(rv.ids); return; }
  if (store.p.background) store.mutate(p => { p.background!.opacity = 0.3; });
  if (window.innerWidth >= 900 && !split) { split = true; $('#splitBtn').classList.add('on'); }
  setView('3d'); setTimeout(() => { plan.resize(); v3.resize(); v3.fitView(); }, 120);
  toast('Done! Tap anything to change it. (Auto-convert is free here — other apps charge for it.)', 6000);
}
store.on(async w => {
  if (w !== 'select' || !review?.scaleWall || store.sel?.kind !== 'wall') return;
  const wl = store.wall(store.sel.id); if (!wl) return; review.scaleWall = false;
  const L = wallLen(wl); const ld = review.det.longestDim; const s = await prompt('How long is this wall?', `It measures ${fmtLen(L)} now. Type its real length (outside to outside is fine):`, ld ? fmtLen(ld.m) : '', 'Examples: 40\' 6"  ·  40 6  ·  12.5m');
  if (s == null) { review.scaleWall = review.needScale; return; } const v = parseLen(s); if (!v) { toast('Could not read that length'); return; }
  rescaleAll(v / L); review.needScale = false; review.det.scaleNote = `set from a wall you typed (${fmtLen(v)})`; review.det.scaleFrom = 'ocr'; renderReviewBar(); toast('Scale set — everything resized.');
});
/** Picture of one dimension label from the analyzed plan, with its surroundings and an orange box around the text. */
function dimCrop(b: { x0: number; y0: number; x1: number; y1: number; v?: boolean }, maxW = 260): string {
  const src = lastDetCv; if (!src) return ''; const bw = b.x1 - b.x0, bh = b.y1 - b.y0; const v = !!b.v; const padA = (v ? bh : bw) * 0.6 + 20, padC = (v ? bw : bh) * 2 + 10;
  const sx = Math.max(0, b.x0 - (v ? padC : padA)), sy = Math.max(0, b.y0 - (v ? padA : padC)), sw = Math.min(src.width - sx, bw + 2 * (v ? padC : padA)), sh = Math.min(src.height - sy, bh + 2 * (v ? padA : padC));
  const rw = v ? sh : sw, rh = v ? sw : sh; const s = Math.min(3, maxW / rw); const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(rw * s)); c.height = Math.max(1, Math.round(rh * s)); const x = c.getContext('2d')!;
  x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.translate(c.width / 2, c.height / 2); if (v) x.rotate(-Math.PI / 2); x.scale(s, s); x.translate(-sx - sw / 2, -sy - sh / 2); x.drawImage(src, 0, 0);
  x.strokeStyle = '#f97316'; x.lineWidth = 2 / s; x.strokeRect(b.x0 - 3, b.y0 - 3, bw + 6, bh + 6); return c.toDataURL('image/png');
}
/** Set the whole conversion's scale from one dimension: its real length m (meters) spans px pixels of the analyzed picture. */
function scaleFromDim(m: number, px: number, label: string) { if (px) setMpp(m / px, label); }
function setMpp(newMpp: number, label: string) {
  if (!review) return; const f = newMpp / review.det.mpp; if (!isFinite(f) || f <= 0) return;
  rescaleAll(f); review.det.mpp = newMpp; review.needScale = false; review.scaleWall = false; review.det.scaleFrom = 'ocr'; review.det.scaleNote = `set from ${label}`; review.det.askDim = null; renderReviewBar(); toast('Scale set — everything resized.');
}
async function pickPdfPage(f: File, cur: number): Promise<number | null> {
  toast('Loading pages…', 1500); const th = await pdfThumbs(f).catch(() => [] as string[]); if (!th.length) { const s = await prompt('Use another page', 'Page number:', String(cur)); return parseInt(s || '') || null; }
  let pick = 0; const grid = h('div', { class: 'pgrid' }, ...th.map((u, i) => h('button', { class: 'pthumb' + (i + 1 === cur ? ' on' : ''), onclick: () => { pick = i + 1; closeModal('ok'); } }, h('img', { src: u, alt: `Page ${i + 1}` }), h('span', {}, `Page ${i + 1}${i + 1 === cur ? ' (now)' : ''}`))));
  await modal('Which page is the floor plan?', grid, [{ label: 'Cancel', value: null }], { wide: true }); return pick || null;
}
async function pickDimUI() {
  const d = review?.det; const cands = (d?.cands || []).filter(c => c.px > 0).slice(0, 12); if (!d) return;
  if (!cands.length && !lastPpi) { review!.scaleWall = true; toast('Tap a wall whose length you know'); return; }
  const grid = h('div', { class: 'dimgrid' }); let pick: any = null;
  for (const c of cands) { const img = dimCrop(c, 150); grid.append(h('button', { class: 'dimcand', onclick: () => { pick = c; closeModal('pick'); } }, img ? h('img', { src: img, alt: c.text || 'dimension' }) : null, h('span', {}, c.text || '?'))); }
  const chips = lastPpi ? h('div', { class: 'chips' }, h('small', { class: 'muted' }, 'Or the drawing scale printed on the sheet:'), ...[[1, 8], [3, 16], [1, 4], [3, 8], [1, 2]].map(([a, b]) => h('button', { class: 'btn', onclick: () => { closeModal(null); setMpp(FT / ((a / b) * lastPpi), `the drawing scale ${a}/${b}" = 1'`); } }, `${a}/${b}" = 1'`))) : null;
  const r = await modal('Which number do you know?', h('div', {}, h('p', { class: 'muted' }, 'Tap a dimension written on the plan (best: the longest overall one). You can fix the number next.'), grid, chips), [{ label: 'Tap a wall instead', value: 'wall' }, { label: 'Cancel', value: null }], { wide: true });
  if (r === 'wall') { review!.scaleWall = true; toast('Tap a wall whose length you know'); return; }
  if (!pick) return; const s = await prompt('Dimension', 'What does this dimension say?', pick.text || '', 'Examples: 52\' 0"  ·  52-0  ·  15.8m'); if (s == null) return; const v = parseLen(s); if (!v) { toast('Could not read that length'); return; }
  scaleFromDim(v, pick.px, `a dimension you picked (${fmtLen(v)})`);
}
function rescaleAll(f: number) {
  const S = (q: Pt) => ({ x: snapIn(q.x * f), y: snapIn(q.y * f) });
  store.mutate(p => {
    for (const w of p.walls) { w.a = S(w.a); w.b = S(w.b); w.thickness = Math.max(3.5 * IN, Math.min(16 * IN, w.thickness * f)); }
    for (const o of p.openings) { o.t = snapIn(o.t * f); o.width = snapIn(o.width * f); }
    for (const r of p.rooms) r.pts = r.pts.map(S); for (const o of p.objects) { o.x *= f; o.y *= f; }
    if (p.lot) p.lot = p.lot.map(S); if (p.background) { p.background.mpp *= f; p.background.x *= f; p.background.y *= f; }
  });
  plan.fit();
}
store.on(() => { if (view === 'photo') renderPhotoEmpty(); });
function renderPhotoEmpty() {
  let el = document.getElementById('photoEmpty'); const show = view === 'photo' && !store.p.photos.length;
  if (!show) { el?.remove(); return; } if (el) return;
  el = h('div', { id: 'photoEmpty' }, h('div', { class: 'pe' }, h('div', { class: 'pei' }, '🌴'), h('h3', {}, 'Design on a photo of the yard'), h('p', { class: 'muted' }, 'Stand back, hold the phone level, include the ground and the house.'),
    fileBtn('btn primary big', 'image/*', ['📷 Take or pick a photo'], fs => newPhotoDesign(fs[0]))));
  $('#stage').append(el);
}

// ---------- start from address ----------
async function startFromAddress() {
  const inp = h('input', { class: 'inp big', value: store.p.address || '', placeholder: '123 SE 1st Ter, Cape Coral, FL', autocomplete: 'street-address', enterkeyhint: 'go', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter') closeModal('go'); } }) as HTMLInputElement;
  const r = await modal('Start from address', h('div', {}, h('label', { class: 'lbl' }, 'Job address'), inp,
    h('p', { class: 'muted' }, 'One tap gets: a sharp aerial at true scale, the lot lines, lot size and dimensions, and (Lee County) the existing house as editable 3D walls with setbacks. All free public sources.')),
    [{ label: 'Cancel', value: null }, { label: '📍 Go', primary: true, value: 'go' }], { onOpen: () => setTimeout(() => inp.focus(), 80) });
  if (r !== 'go' || !inp.value.trim()) return; const q = inp.value.trim();
  const say = progress('Finding the lot'); try {
    say('Looking up the address…'); const g = await geocodeExact(q); if (!g) { closeModal(); toast('Address not found. Try adding the city and FL.', 6000); return; }
    say('Getting lot lines…'); let lot: Pt[] | null = null; let parcel = ''; let o = { lat: g.lat, lon: g.lon };
    try { const strap = await leeStrapByAddress(q).catch(() => null); const pr = (strap && await leeParcelByStrap(strap).catch(() => null)) || await leeParcel(g.lat, g.lon); if (pr) { const ring = pr.ring.slice(0, -1); const la = ring.map(p => p[1]), lo = ring.map(p => p[0]); const c = { lat: (Math.min(...la) + Math.max(...la)) / 2, lon: (Math.min(...lo) + Math.max(...lo)) / 2 }; o = c; lot = ring.map(([lon, lat]) => toLocal(lat, lon, c.lat, c.lon)); lot = simplifyRing(lot); parcel = pr.id; } } catch (e) { console.warn(e); }
    let streets: { name: string; pts: Pt[] }[] = []; try { streets = (await leeStreetLines(o.lat, o.lon, '')).map(s2 => ({ name: s2.name, pts: s2.pts.map(([lon, lat]) => toLocal(lat, lon, o.lat, o.lon)) })); } catch (e) { console.warn(e); }
    const flood = await leeFlood(o.lat, o.lon).catch(() => null);
    say('Finding the existing house…'); let bld: { pts: Pt[]; info: any }[] = [];
    try { bld = (await leeBuildings(parcel, g.lat, g.lon)).map(b => ({ pts: simplifyRing(b.ring.slice(0, -1).map(([lon, lat]) => toLocal(lat, lon, o.lat, o.lon))), info: b.info })).filter(b => b.pts.length >= 3); } catch (e) { console.warn(e); }
    say('Getting the sharp aerial…'); let ext = 60; if (lot) { const xs = lot.map(p => p.x), ys = lot.map(p => p.y); ext = Math.max(45, 1.5 * Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)), 2 * Math.max(...xs.map(Math.abs), ...ys.map(Math.abs)) + 10); }
    let air: Awaited<ReturnType<typeof aerialImage>> | null = null; try { air = await aerialImage(o.lat, o.lon, ext, localStorage.getItem('p3d-aerial') || undefined); } catch (e) { console.warn(e); }
    closeModal();
    const T = 8 * IN;
    store.mutate(p => {
      p.address = q; if (/^Untitled/.test(p.name)) p.name = q.split(',')[0]; p.geo = { lat: o.lat, lon: o.lon, address: g.label, parcel, source: [lot ? 'Lot: Lee County Property Appraiser parcels' : '', bld.length ? 'House: Lee County GIS building footprints' : '', air ? 'Aerial: ' + air.src.label.replace(/ \(.*/, '') : '', 'Address: ' + g.how].filter(Boolean).join(' · ') } as any; p.northDeg = 0; if (flood) (p as any).flood = { ...((p as any).flood || {}), ...flood };
      if (lot) { p.lot = lot.map(q2 => ({ x: snapIn(q2.x), y: snapIn(q2.y) })); const fs = frontFromStreets(p.lot!, streets, leeStreet(q).replace(/^\d+ /, '')); (p as any).lotFront = fs >= 0 ? fs : guessFront(p.lot!); (p as any).frontFrom = fs >= 0 ? 'street' : 'guess'; }
      if (air) { const id = uid(); store.assets.set(id, air.blob); p.background = { assetId: id, x: -ext / 2, y: -ext / 2, mpp: ext / air.px, rot: 0, opacity: 0.9, wpx: air.px, hpx: air.px, locked: true, visible: true, name: air.src.label, year: +(/(\d{4})/.exec(air.src.label)?.[1] || 0) || undefined, source: air.src.id }; (p as any).aerialExt = ext; }
      for (const b of bld) { // existing building → editable walls on the footprint (outside face), plus a floor
        let pts = b.pts.map(q2 => ({ x: snapIn(q2.x), y: snapIn(q2.y) })); if (polySignedArea(pts) < 0) pts = pts.reverse();
        const cl = insetPoly(pts, T / 2); const stories = Math.max(1, +b.info?.MaxStories || 1);
        const ids: string[] = []; for (let i = 0; i < cl.length; i++) { const a = cl[i], c = cl[(i + 1) % cl.length]; if (dist(a, c) < 0.2) continue; const w: Wall = { id: uid(), a: { ...a }, b: { ...c }, thickness: T, height: p.defaults.wallHeight * stories, color: '#f4f1ea' }; p.walls.push(w); ids.push(w.id); }
        const desc = [b.info?.BldgDescription, b.info?.ActualYearBuilt ? 'built ' + b.info.ActualYearBuilt : '', b.info?.ActualArea ? b.info.ActualArea.toLocaleString() + ' sq ft total' : ''].filter(Boolean).join(', ');
        (p as any).existingInfo = desc; p.rooms.push({ id: uid(), name: 'Existing house' + (b.info?.ActualYearBuilt ? ` (${b.info.ActualYearBuilt})` : ''), pts: insetPoly(pts, T), floor: 'tile', ceilingHeight: p.defaults.wallHeight, showCeiling: false });
      }
    });
    fitDirty = true; setView('plan'); plan.fit();
    { const yr = store.p.background?.year; const built = Math.max(0, ...bld.map(b => +b.info?.ActualYearBuilt || 0)); if (yr && built > yr) setTimeout(() => toast(`⚠️ The aerial photo is from ${yr} but the house was built in ${built} — it may not show in the photo. Try another aerial in ☰ menu, or trace from the plan.`, 9000), 6500);
      else if (yr && lot && !bld.length) setTimeout(() => toast(`ℹ️ Aerial photo from ${yr}. The county has no house on this lot yet — if it was built after ${yr} it won't be in the photo.`, 8000), 6500); }
    const L = store.p.lot; const eds = L ? L.map((a, i) => dist(a, L[(i + 1) % L.length])).filter(d => d >= 3) : []; const dims = eds.length && eds.length <= 4 ? eds.map(d => fmtLen(d, { short: true })).join(' × ') : eds.length ? `${eds.length} sides` : '';
    toast((g.exact ? '' : /not in Lee/.test(g.how) ? '⚠️ That house number is not in Lee County records — the lot shown is the nearest match. Check the address. ' : '⚠️ Only the street was found, not the house number — check the lot is right. ') + (lot ? `Lot ${fmtArea(lotArea(L!))}${dims ? ' (' + dims + ')' : ''}${bld.length ? ' · existing house added as walls' + ((store.p as any).existingInfo ? ' (' + (store.p as any).existingInfo + ')' : '') : ''}${air ? ' · aerial: ' + air.src.label : ''}. Setbacks show in orange.` : 'Aerial loaded (no parcel lines here — draw the lot with Floor/area, then “Use as lot lines”).'), 9000);
  } catch (e: any) { closeModal(); toast('Could not load: ' + (e.message || e), 7000); }
}
function polySignedArea(P: Pt[]) { let s = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a.x * b.y - b.x * a.y; } return s / 2; }
/** Move every edge of a polygon (positive area in plan coords) inward by d and re-intersect the corners. */
function insetPoly(P: Pt[], d: number): Pt[] {
  const n = P.length; const s = polySignedArea(P) > 0 ? 1 : -1; const lines = P.map((a, i) => { const b = P[(i + 1) % n]; const L = dist(a, b) || 1; const nx = -(b.y - a.y) / L * s, ny = (b.x - a.x) / L * s; return { a: { x: a.x + nx * d, y: a.y + ny * d }, u: { x: (b.x - a.x) / L, y: (b.y - a.y) / L } }; });
  return P.map((p, i) => { const A = lines[(i - 1 + n) % n], B = lines[i]; const den = A.u.x * B.u.y - A.u.y * B.u.x; if (Math.abs(den) < 1e-6) return B.a; const t = ((B.a.x - A.a.x) * B.u.y - (B.a.y - A.a.y) * B.u.x) / den; return { x: A.a.x + A.u.x * t, y: A.a.y + A.u.y * t }; });
}
async function changeAerial(id: string) {
  const P = store.p; if (!P.geo) { toast('Start from an address first'); return; } localStorage.setItem('p3d-aerial', id);
  const ext = (P as any).aerialExt || 60; const say = progress('Getting the aerial'); say('Downloading…');
  try { const air = await aerialImage(P.geo.lat, P.geo.lon, ext, id); closeModal(); const aid = uid(); store.assets.set(aid, air.blob); store.mutate(p => { p.background = { assetId: aid, x: -ext / 2, y: -ext / 2, mpp: ext / air.px, rot: 0, opacity: p.background?.opacity ?? 0.9, wpx: air.px, hpx: air.px, locked: true, visible: true, name: air.src.label, year: +(/(\d{4})/.exec(air.src.label)?.[1] || 0) || undefined, source: air.src.id, in3d: p.background?.in3d, inPdf: p.background?.inPdf }; }); toast('Aerial: ' + air.src.label + (air.src.id !== id ? ' (that one has no picture here)' : '')); }
  catch (e: any) { closeModal(); toast(e.message, 5000); }
}
function simplifyRing(L: Pt[]) { const out: Pt[] = []; for (let i = 0; i < L.length; i++) { const a = out[out.length - 1] || L[L.length - 1], b = L[i], c = L[(i + 1) % L.length]; const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x); if (dist(a, b) < 0.05) continue; if (Math.abs(cr) / (dist(a, b) * dist(b, c) + 1e-9) < 0.01) continue; out.push(b); } return out.length >= 3 ? out : L; }
function guessFront(L: Pt[]) { let best = 0, by = -Infinity; for (let i = 0; i < L.length; i++) { const a = L[i], b = L[(i + 1) % L.length]; if (dist(a, b) < 3) continue; const m = (a.y + b.y) / 2; if (m > by) { by = m; best = i; } } return best; }
async function lotPanel() {
  const P = store.p; const L = P.lot;
  if (!L || L.length < 3) {
    const r = await modal('Lot lines & setbacks', h('div', {}, h('p', {}, 'No lot lines yet.'), h('p', { class: 'muted' }, 'Get them from the address (Lee County), or draw the lot corners yourself from a survey.')), [{ label: 'Close', value: null }, { label: '✏️ Draw lot corners', value: 'draw' }, { label: '📍 From address', primary: true, value: 'addr' }]);
    if (r === 'addr') startFromAddress(); if (r === 'draw') { lotDraw = true; setTool('room'); toast('Tap each lot corner from the survey, then tap the first corner to close.', 6000); } return;
  }
  const sb = setbacks(P); const S = { ...SETBACK_DEFAULTS, ...(P.setbacks || {}) }; const iss = setbackIssues(P); const fr = (P as any).lotFront ?? 0;
  const setF = (i: number) => { store.mutate(p => { (p as any).lotFront = i; (p as any).frontFrom = 'user'; }); closeModal(); lotPanel(); };
  const num = (k: keyof typeof S, l: string) => { const i = h('input', { class: 'inp sm', type: 'number', step: '0.5', inputmode: 'decimal', value: String(Math.round(S[k] / FT * 10) / 10), onchange: () => { const v = parseFloat(i.value); if (v >= 0) store.mutate(p => { p.setbacks = { ...SETBACK_DEFAULTS, ...(p.setbacks || {}), [k]: v * FT }; }); } }) as HTMLInputElement; return h('label', { class: 'field sbf' }, h('span', {}, l), i); };
  const list = h('div', {}, h('p', {}, `Lot area ${fmtArea(lotArea(L))}${P.geo?.parcel ? ' · parcel ' + P.geo.parcel : ''}`),
    h('p', { class: 'muted' }, (P as any).frontFrom === 'street' ? 'Front = the lot line on the street of the address. Wrong? Tap “Street side” on the right line.' : 'Which side faces the street? Tap “Street side” on that line.'),
    h('table', { class: 'tk' }, h('tr', {}, h('th', {}, 'Lot line'), h('th', {}, 'Length'), h('th', {}, '')), ...L.map((a, i) => { const len = dist(a, L[(i + 1) % L.length]); if (len < 3) return null; return h('tr', {}, h('td', {}, `${i + 1}. ${edgeName(P, i)}`), h('td', {}, fmtLen(len, { short: true })), h('td', {}, i === fr ? '✓ street' : h('button', { class: 'chip', onclick: () => setF(i) }, 'Street side'))); })),
    iss.length ? h('div', { class: 'warnbox' }, h('b', {}, '⚠️ Check these:'), ...iss.map(t => h('div', {}, '• ' + t))) : null,
    h('h4', {}, 'Setbacks (closest distance to each lot line)'), sb.length ? h('table', { class: 'tk' }, ...sb.map(s2 => h('tr', { class: s2.bad ? 'bad' : '' }, h('td', {}, `${s2.what} → ${edgeName(P, s2.edge)}`), h('td', {}, (s2.bad ? '⚠️ ' : '✓ ') + fmtLen(Math.max(0, s2.d), { short: true }) + (s2.need ? ` (min ${fmtLen(s2.need, { short: true })})` : ''))))) : h('p', { class: 'muted' }, 'Draw the house or add a pool to see setbacks.'),
    h('h4', {}, 'Flood'), h('div', { class: 'row wrap' }, ...(['zone', 'bfe', 'ffe'] as const).map(k => { const F = (P as any).flood || {}; const i = h('input', { class: 'inp sm', value: F[k] ?? '', placeholder: k === 'zone' ? 'AE' : 'ft NAVD', onchange: () => store.mutate(p => { (p as any).flood = { ...((p as any).flood || {}), [k]: k === 'zone' ? i.value.toUpperCase() : (i.value === '' ? null : +i.value) }; }) }) as HTMLInputElement; return h('label', { class: 'field sbf' }, h('span', {}, k === 'zone' ? 'Flood zone' : k === 'bfe' ? 'BFE (ft)' : 'Finish floor FFE (ft)'), i); })),
    h('h4', {}, 'Minimum setbacks (ft)'), h('div', { class: 'row wrap' }, num('front', 'Front'), num('side', 'Side'), num('rear', 'Rear'), num('pool', 'Pool/cage rear')),
    h('p', { class: 'muted' }, 'Defaults are typical Cape Coral single-family (R-1). Waterfront, corner and other zones differ — check the zoning for this lot.'),
    P.geo ? h('div', {}, h('h4', {}, 'Aerial picture'), h('div', { class: 'row' }, ...AERIALS.map(a => h('button', { class: 'chip' + (P.background?.name === a.label ? ' on' : ''), onclick: () => { closeModal(); changeAerial(a.id); } }, a.label))),
      h('p', { class: 'muted' }, 'FDOT = Florida DOT statewide photos (public record, about 3–6 in detail, a few years old). NAIP = USDA/USGS (public domain, newer but about 2 ft detail).')) : null,
    h('p', { class: 'muted' }, (P.geo as any)?.source ? 'Sources: ' + (P.geo as any).source + '. ' : '', 'Lot lines from public parcel maps are approximate. Use the survey for permits.'));
  const r = await modal('Lot lines & setbacks', list, [{ label: 'Remove lot lines', danger: true, value: 'del' }, { label: 'Done', primary: true, value: null }], { wide: true });
  if (r === 'del') store.mutate(p => { p.lot = null; });
}
let lotDraw = false;
store.on(w => { if (!lotDraw || w !== 'change') return; const r = store.p.rooms[store.p.rooms.length - 1]; if (!r || plan.tool === 'room') return; lotDraw = false; store.mutate(p => { p.lot = r.pts.map(q => ({ ...q })); p.rooms = p.rooms.filter(x => x.id !== r.id); (p as any).lotFront = guessFront(p.lot); }); store.select(null); toast('Lot lines set. Setbacks show in orange.'); });

// ---------- pool + deck + cage + equipment pad preset ----------
function poolPreset() {
  if (store.p.lot && store.p.lot.length > 2) return poolOnLot();
  const P = store.p; let x0 = 0, x1 = 40 * FT, yb = 0;
  if (P.walls.length) { x0 = Math.min(...P.walls.flatMap(w => [w.a.x, w.b.x])); x1 = Math.max(...P.walls.flatMap(w => [w.a.x, w.b.x])); yb = Math.max(...P.walls.flatMap(w => [w.a.y, w.b.y])); }
  const cx = (x0 + x1) / 2; const deckW = 40 * FT, deckD = 26 * FT; const top = yb + (P.walls.length ? 0 : 0);
  const C = (k: string, x: number, y: number, rot = 0, over: Partial<Obj> = {}): Obj => { const c = CAT_BY_KEY[k]; return { id: uid(), kind: k, name: c.name, x, y, w: c.w, d: c.d, h: c.h, elev: c.elev || 0, rot, color: c.color, finish: c.finish, ...over }; };
  store.mutate(p => {
    p.rooms.push({ id: uid(), name: 'Pool deck', pts: [{ x: cx - deckW / 2, y: top }, { x: cx + deckW / 2, y: top }, { x: cx + deckW / 2, y: top + deckD }, { x: cx - deckW / 2, y: top + deckD }], floor: 'pavers', ceilingHeight: p.defaults.ceiling, showCeiling: false, outdoor: true });
    p.objects.push(C('pool-rect', cx, top + deckD - 6 * FT - 7 * FT, Math.PI / 2, { name: 'Pool 14x28' }));
    p.objects.push(C('cage', cx, top + deckD / 2, 0, { w: deckW, d: deckD, name: 'Screen cage' }));
    p.objects.push(C('pad', cx + deckW / 2 + 4 * FT, top + 4 * FT, 0, { name: 'Pool equipment pad' }));
  });
  fitDirty = true; setView('plan'); plan.fit();
  const mins = new Map<string, number>(); for (const s of setbacks(store.p)) if (/Pool|cage|Equip/.test(s.what)) mins.set(s.what, Math.min(mins.get(s.what) ?? 1e9, s.d));
  toast(mins.size ? 'Pool added. Closest to lot line: ' + [...mins].map(([w, d]) => `${w.replace(' (water edge)', '')} ${fmtLen(d, { short: true })}`).join(' · ') + '. Drag to adjust.' : 'Pool, deck, cage and equipment pad added — drag to place. Add lot lines to check setbacks.', 7000);
}

/** On a lot: deck + pool + cage behind the house (the side away from the street), pad beside the deck. */
function poolOnLot() {
  const P = store.p; const S = { ...SETBACK_DEFAULTS, ...(P.setbacks || {}) }; const F = lotFrame(P); const ang = Math.atan2(F.u.y, F.u.x);
  const house = P.walls.flatMap(w => [w.a, w.b]).concat(P.rooms.filter(r => !r.outdoor).flatMap(r => r.pts)); const Lx = extentLf(P.lot!);
  const E = house.length ? extentLf(house) : { t0: (Lx.t0 + Lx.t1) / 2 - 20 * FT, t1: (Lx.t0 + Lx.t1) / 2 + 20 * FT, d0: S.front, d1: S.front + 45 * FT };
  const deckW = 40 * FT; let deckD = 26 * FT; const room = Lx.d1 - S.pool - E.d1; if (room < deckD && room > 16 * FT) deckD = Math.floor(room / FT) * FT;
  const tc = Math.max(Lx.t0 + S.side + deckW / 2, Math.min(Lx.t1 - S.side - deckW / 2, (E.t0 + E.t1) / 2)); const d0 = E.d1;
  const C = (k: string, q: Pt, rot = 0, over: Partial<Obj> = {}): Obj => { const c = CAT_BY_KEY[k]; return { id: uid(), kind: k, name: c.name, x: q.x, y: q.y, w: c.w, d: c.d, h: c.h, elev: c.elev || 0, rot, color: c.color, finish: c.finish, ...over }; };
  store.mutate(p => {
    p.rooms.push({ id: uid(), name: 'Pool deck', pts: [fromLf(tc - deckW / 2, d0), fromLf(tc + deckW / 2, d0), fromLf(tc + deckW / 2, d0 + deckD), fromLf(tc - deckW / 2, d0 + deckD)], floor: 'pavers', ceilingHeight: p.defaults.ceiling, showCeiling: false, outdoor: true });
    p.objects.push(C('pool-rect', fromLf(tc, d0 + deckD - 6 * FT - 7 * FT), ang + Math.PI / 2, { name: 'Pool 14x28' }));
    p.objects.push(C('cage', fromLf(tc, d0 + deckD / 2), ang, { w: deckW, d: deckD, name: 'Screen cage' }));
    const padSide = tc + deckW / 2 + 4 * FT + 3 * FT < Lx.t1 ? 1 : -1; p.objects.push(C('pad', fromLf(tc + padSide * (deckW / 2 + 4 * FT), d0 + 4 * FT), ang, { name: 'Pool equipment pad' }));
  });
  fitDirty = true; setView('plan'); plan.fit();
  const iss = setbackIssues(store.p); toast(iss.length ? '⚠️ Pool added behind the house, but check: ' + iss.join(' · ') + '. Drag to adjust.' : `Pool added behind the house (${fmtLen(deckD, { short: true })} deck). Inside all setbacks. Drag to adjust.`, 8000);
}

/** Pool details: shape, depths, steps, spa → gallons and excavation (also in the takeoff). */
function poolFields(o: Obj, M: (fn: () => void) => void) {
  const q: any = o; const sh = q.shape || (o.kind === 'pool-rect' ? 'rect' : 'free'); const d1 = q.depth1 ?? 3.5 * FT, d2 = q.depth2 ?? 6 * FT;
  const st = poolStats(o);
  return h('div', {}, sec('Pool details'),
    h('div', { class: 'row wrap' }, ...[['rect', 'Rectangle'], ['free', 'Freeform'], ['L', 'L-shape'], ['kidney', 'Kidney']].map(([k, l]) => h('button', { class: 'chip' + (sh === k ? ' on' : ''), onclick: () => M(() => { q.shape = k; }) }, l))),
    row(lenField('Shallow end', d1, v => M(() => { q.depth1 = v; }), 0.05), lenField('Deep end', d2, v => M(() => { q.depth2 = v; }), 0.05), numField('Steps', q.steps ?? 1, v => M(() => { q.steps = Math.max(0, Math.round(v)); }), 'sets')),
    row(toggle('Attached spa', !!q.spa, v => M(() => { q.spa = v; })), lenField('Paver deck around (0 = none)', q.deck ?? 0, v => M(() => { q.deck = Math.max(0, v); }), 0.3)),
    h('p', { class: 'muted' }, `About ${Math.round(st.gal).toLocaleString()} gallons · water area ${Math.round(st.sf)} sq ft · dig ≈ ${st.cy.toFixed(1)} cu yd (1 ft over-dig around and below)`));
}
export function poolStats(o: Obj) { const q: any = o; const k = q.shape === 'free' || (!q.shape && o.kind !== 'pool-rect') ? 0.85 : q.shape === 'kidney' ? 0.8 : q.shape === 'L' ? 0.75 : 1; const L = o.w / FT, W = o.d / FT; const avg = ((q.depth1 ?? 3.5 * FT) + (q.depth2 ?? 6 * FT)) / 2 / FT; const sf = L * W * k; return { sf, gal: sf * avg * 7.48 + (q.spa ? 600 : 0), cy: ((L + 2) * (W + 2) * k * (avg + 1)) / 27 + (q.spa ? 3 : 0) }; }

// ---------- customer link + view-only mode ----------
async function shareLink() {
  const B0 = getBiz(); if (!B0.phone && !B0.email) { const sk = await modal('Business contact info', h('p', {}, 'Add your business phone or email so customer approvals reach you. You can skip this for now to preview or share a design link (customer approvals require contact info).'), [{ label: 'Skip for now', value: 'skip' }, { label: 'Add contact info', primary: true, value: 'add' }]); if (sk === 'add') { await bizMenu(); } else if (sk !== 'skip') return; }
  if (!takeoff().total) { const r0 = await modal('Prices are $0', h('p', {}, 'No unit prices are set, so the customer will see “price on request”. Send anyway?'), [{ label: '$ Set prices', value: 'prices' }, { label: 'Send anyway', primary: true, value: 'go' }]); if (r0 === 'prices') { openTakeoff(); return; } if (r0 !== 'go') return; }
  let url = await shareUrl(store.p); if (presenter?.on) { url += '&t=' + String(presenter.mood).toLowerCase(); if (v3.dollhouse) url += '&m=dollhouse'; } const inp = h('input', { class: 'inp', value: url, readonly: true }) as HTMLInputElement;
  const nav: any = navigator;
  const r = await modal('Customer link', h('div', {}, h('p', {}, 'Your customer opens this link on any phone — no app, no login. They can turn the 3D model, walk through it, see the options and tap Approve.'), inp,
    h('p', { class: 'muted' }, `The whole design is inside the link (${Math.round(url.length / 1024)} KB). Photos, scans and blueprints stay on your device.`)),
    [{ label: '📋 Copy', value: 'copy' }, ...(nav.share ? [{ label: '📤 Send', primary: true, value: 'share' }] : []), { label: 'Open', value: 'open' }]);
  if (r === 'copy') { try { await navigator.clipboard.writeText(url); toast('Link copied'); } catch { inp.select(); document.execCommand('copy'); toast('Link copied'); } }
  if (r === 'share') { try { await nav.share({ title: store.p.name, text: `${getBiz().name}: your design for ${store.p.name}`, url }); } catch { /* cancelled */ } }
  if (r === 'open') window.open(url, '_blank');
}
async function startViewer(code: string) {
  store.readOnly = true; document.body.classList.add('viewer');
  const p: any = await decodeProject(code); store.load(migrate(p));
  useLinkBiz(p.biz); const B = getBiz(); ($('#pname') as HTMLElement).textContent = `${p.name || 'Design'} — ${B.name || 'Primus'}`;
  const bar = h('div', { id: 'viewerbar' }, tierChips(p), h('button', { class: 'btn primary', onclick: () => approveModal(p, B) }, '✅ See price & approve'));
  scx.v3 = v3; const modes = h('div', { class: 'pchips' }, h('button', { class: 'chip', onclick: () => { setView('3d'); void SC.dollhouse(scx, true); } }, '🏡 Dollhouse'), h('button', { class: 'chip', onclick: () => setView('walk') }, '🚶 Walk'), h('button', { class: 'chip', onclick: () => setView('3d') }, '🔄 3D'));
  bar.prepend(modes); $('#stage').append(bar); const vbh = () => document.documentElement.style.setProperty('--vbh', bar.offsetHeight + 'px'); vbh(); new ResizeObserver(vbh).observe(bar); fitDirty = true; setView('3d'); renderTotals();
  const q = hashParams(); const m = String(q.m || '').toLowerCase(), t = String(q.t || '').toLowerCase() as any;
  if (t && ['day', 'golden', 'evening', 'night'].includes(t)) { await scx.ensurePresent(); presenter!.setMood(t); const sl = document.querySelector('#presbar input[type=range]') as HTMLInputElement | null; const sync = (x: string) => { if (sl) sl.value = String(Math.round(MOOD_SL[x] * 100)); }; sync(t); document.getElementById('moods')?.replaceWith(SC.moodChips(scx, t, sync)); }
  if (m === 'dollhouse') { await SC.dollhouse(scx, true); } else if (m === 'walk' || m === 'tour') { setView('walk'); if (m === 'tour') { if (v3.needsBuild) v3.build(); const pts = SC.tourPoints(store.p); if (pts.length > 1) v3.startTour(pts); } } // after the walk build, not a blind timeout
}
let tierPick = -1;
/** Good / Better / Best chips: tap one to see the design in its materials (3D and plan), with its price. */
function tierChips(p: any) {
  const opts = options(p); const t = takeoff(); const wrap = h('div', { class: 'tiers' });
  const draw = () => { wrap.innerHTML = ''; opts.forEach((o, i) => wrap.append(h('button', { class: 'chip' + (i === tierPick ? ' on' : ''), onclick: () => { tierPick = i; setViewSkin(o.skin || DEFAULT_OPTIONS.find(d => d.name === o.name)?.skin || null, Math.min(i, 2)); v3.needsBuild = true; plan.redraw(); draw(); toast(`${o.name}: ${o.desc}`, 2500); } }, `${o.name}${t.total ? ' ' + money2(optionPrice(o, t.total)) : ''}`))); };
  draw(); return wrap;
}
function approveModal(p: any, B: any) {
  const t = takeoff(); const opts = options(p); let pick = opts[tierPick >= 0 ? tierPick : Math.min(1, opts.length - 1)];
  const nameI = h('input', { class: 'inp', placeholder: 'Your name' }) as HTMLInputElement;
  const rows = h('div', { class: 'menu' }, ...opts.map(o => { const b = h('button', { class: 'mi' + (o === pick ? ' on' : ''), onclick: () => { pick = o; rows.querySelectorAll('.mi').forEach(x => { x.classList.remove('on'); const r = x.querySelector('.mii'); if (r) r.textContent = '○'; }); b.classList.add('on'); b.querySelector('.mii')!.textContent = '●'; } }, h('span', { class: 'mii' }, o === pick ? '●' : '○'), h('span', {}, h('b', {}, `${o.name} — ${t.total ? money2(optionPrice(o, t.total)) : 'price on request'}`), h('br'), h('small', {}, o.desc))); return b; }));
  const agree = h('input', { type: 'checkbox' }) as HTMLInputElement;
  const msg = () => `I approve the ${pick.name} option${t.total ? ' (' + money2(optionPrice(pick, t.total)) + ')' : ''} for "${p.name}"${p.address ? ' at ' + p.address : ''}.\nSigned: ${nameI.value.trim()} — ${new Date().toLocaleString('en-US', { dateStyle: 'medium', timeStyle: 'short' })}`;
  const go = (kind: 'mail' | 'sms') => { if (nameI.value.trim().length < 3) { toast('Type your full name to sign'); nameI.focus(); return; } if (!agree.checked) { toast('Tick “I approve” to sign'); return; } const body = encodeURIComponent(msg()); const href = kind === 'mail' ? `mailto:${B.email || ''}?subject=${encodeURIComponent('Approved: ' + p.name)}&body=${body}` : `sms:${B.phone || ''}${/iPhone|iPad|Mac/.test(navigator.userAgent) ? '&' : '?'}body=${body}`; location.href = href; toast('Send the message to finish approving. Thank you!', 6000); };
  const sigCv = h('canvas', { class: 'sigpad', 'aria-label': 'Signature' }) as HTMLCanvasElement; let pad: any = null;
  const sigWrap = h('div', { class: 'sigwrap' }, sigCv, h('button', { class: 'btn', onclick: () => pad?.clear() }, 'Clear'));
  setTimeout(async () => { const { makePad } = await import('./esign'); pad = await makePad(sigCv); }, 150);
  const CONSENT = 'By signing I agree to sign electronically and that my electronic signature is the legal equivalent of my handwritten signature (U.S. E-SIGN Act, Florida Uniform Electronic Transaction Act). I approve this design and the option and price shown. I may ask the contractor for a paper copy at any time.';
  const signAndSend = async () => {
    if (nameI.value.trim().length < 3) { toast('Type your full name'); nameI.focus(); return; } if (!agree.checked) { toast('Tick “I approve” to sign'); return; } if (!pad || pad.isEmpty()) { toast('Sign in the box with your finger'); return; }
    toast('Making your signed PDF…', 3000);
    try { const { signPdf } = await import('./esign'); const shot = v3.renderer.domElement.toDataURL('image/png'); const prop = await exportPDF(null, true, shot);
      const price = t.total ? money2(optionPrice(pick, t.total)) : ''; const r = await signPdf(prop, { name: nameI.value.trim(), option: pick.name, price, project: p.name || 'Design', address: p.address, contractor: [B.name, B.phone, B.email].filter(Boolean).join(' · '), consentText: CONSENT, signaturePng: pad.toDataURL('image/png'), designJson: JSON.stringify({ ...p, biz: undefined }) });
      const fname = `${(p.name || 'design').replace(/[^\w-]+/g, '-')}-signed.pdf`; const file = new File([r.blob], fname, { type: 'application/pdf' }); const nav: any = navigator;
      if (nav.canShare?.({ files: [file] })) { try { await nav.share({ files: [file], title: 'Signed: ' + (p.name || 'design'), text: `Signed by ${nameI.value.trim()} — ${pick.name}${price ? ' ' + price : ''}. Fingerprint ${r.docHash.slice(0, 16)}` }); toast('Sent — thank you!', 5000); return; } catch { /* cancelled: fall back to download */ } }
      download(r.blob, fname); toast(`Signed PDF saved. Send it to ${B.name || 'your contractor'}${B.email ? ' at ' + B.email : B.phone ? ' at ' + B.phone : ''}.`, 8000);
    } catch (e: any) { console.error(e); toast('Could not sign: ' + (e.message || e), 6000); }
  };
  modal(`${p.name || 'Your design'}`, h('div', {}, h('p', {}, `From ${B.name || 'Primus'}${B.phone ? ' · ' + B.phone : ''}`), rows, h('label', { class: 'field' }, h('span', {}, 'Type your full name to sign'), nameI), h('label', { class: 'row agree' }, agree, h('span', {}, ' I approve this design and price, and agree to sign electronically.')),
    h('label', { class: 'field' }, h('span', {}, 'Sign with your finger'), sigWrap),
    h('div', { class: 'row wrap' }, h('button', { class: 'btn primary', onclick: () => signAndSend() }, '✍️ Sign & send PDF'), B.email ? h('button', { class: 'btn', onclick: () => go('mail') }, '✉️ Approve by email') : null, h('button', { class: 'btn', onclick: () => go('sms') }, '💬 Approve by text')),
    h('p', { class: 'muted' }, '✍️ Sign & send makes a signed PDF (your signature, name, date/time and a tamper fingerprint) and opens Share so you can send it to your contractor. Or approve by text/email. Nothing is stored on a server and no payment is taken here.')), [{ label: 'Close' }], { wide: true });
}

// ---------- automatic roof ----------
async function roofMenu() {
  const c = roofCfg(store.p); const chips = (opts: [string, string][], cur: string, set: (v: string) => void) => { const row = h('div', { class: 'row wrap' }); const draw = (v: string) => { row.innerHTML = ''; for (const [k, l] of opts) row.append(h('button', { class: 'chip' + (k === v ? ' on' : ''), onclick: () => { set(k); draw(k); } }, l)); }; draw(cur); return row; };
  const ov = h('input', { class: 'inp', value: fmtLen(c.overhang, { short: true }), 'aria-label': 'Overhang' }) as HTMLInputElement;
  const body = h('div', {}, sec('Style'), chips([['hip', '⛰️ Hip'], ['gable', '🏠 Gable'], ['flat', '▭ Flat']], c.type, v => { c.type = v as any; }),
    sec('Pitch (rise per 12" run)'), chips([3, 4, 5, 6, 7, 8, 10, 12].map(n => [String(n), `${n}/12`] as [string, string]), String(c.pitch), v => { c.pitch = +v; }),
    sec('Color'), chips([['#7b8691', 'Gray shingle'], ['#5b4a3f', 'Brown shingle'], ['#c06a45', 'Terracotta tile'], ['#e9e4d8', 'White metal'], ['#3d5a73', 'Blue metal']], c.color, v => { c.color = v; }),
    h('label', { class: 'field' }, h('span', {}, 'Overhang (eaves)'), ov),
    h('label', { class: 'row' }, (() => { const cb = h('input', { type: 'checkbox' }) as HTMLInputElement; cb.checked = c.show; cb.onchange = () => { c.show = cb.checked; }; return cb; })(), h('span', {}, ' Show the roof in Present mode and the customer link')),
    h('p', { class: 'muted' }, 'Built automatically over the outside walls (gables at the short ends). It is a design view — the takeoff gives roofing squares, drip edge and soffit; framing still needs the truss drawings.'));
  const r = await modal('Roof', body, [{ label: 'Cancel', value: null }, { label: 'Save', primary: true, value: 'ok' }]); if (r !== 'ok') return;
  const o = parseLen(ov.value); if (o != null && o >= 0) c.overhang = o; store.mutate(p => { (p as any).roof = c; }); v3.showRoof = true; if (view !== '3d') setView('3d'); renderDock(); toast(`Roof: ${c.type}, ${c.pitch}/12`);
}
// ---------- flythrough video (MP4) ----------
async function recordVideo(o: { seconds: number; fps: number; w: number; h: number }, force?: 'recorder') { if (view !== '3d') { setView('3d'); await new Promise(r => setTimeout(r, 600)); } const V = await import('./video'); return V.recordFlythrough(v3, o, force); }
async function videoMenu() {
  let secs = 12, res = 720, kind = 0; const chips = (opts: [number, string][], cur: number, set: (v: number) => void) => { const row = h('div', { class: 'row wrap' }); const draw = (v: number) => { row.innerHTML = ''; for (const [k, l] of opts) row.append(h('button', { class: 'chip' + (k === v ? ' on' : ''), onclick: () => { set(k); draw(k); } }, l)); }; draw(cur); return row; };
  const body = h('div', {}, h('p', { class: 'muted' }, 'A smooth fly-around of the 3D model as an MP4 you can text or post. Turn on Present first for sky, grass and the roof.'),
    sec('Kind'), chips([[0, '🔄 Fly-around'], [1, '🏡 Blueprint reveal'], [2, '🚶 Interior tour']], kind, v => { kind = v; }), sec('Length'), chips([[8, '8 s'], [12, '12 s'], [20, '20 s']], secs, v => { secs = v; }), sec('Size'), chips([[720, '720p'], [1080, '1080p']], res, v => { res = v; }));
  const r = await modal('🎬 Flythrough video', body, [{ label: 'Cancel', value: null }, { label: 'Make video', primary: true, value: 'ok' }]); if (r !== 'ok') return;
  if (kind === 1) { scx.v3 = v3; await SC.revealClip(scx, 6); return; } if (kind === 2) { setView('walk'); scx.v3 = v3; await SC.tourClip(scx); return; }
  const w = res === 1080 ? 1920 : 1280, hh = res === 1080 ? 1080 : 720; toast('Making the video… keep this screen open', 60000);
  try { let last = 0; const out = await recordVideo({ seconds: secs, fps: 30, w, h: hh, onProgress: f => { const p = Math.round(f * 10) * 10; if (p !== last) { last = p; toast(`Making the video… ${p}%`, 60000); } } } as any);
    toast(out.ext === 'mp4' ? 'Video ready (MP4)' : 'Video ready (WebM — this browser cannot make MP4)'); await shareOrDownload(out.blob, fileBase() + '-flythrough.' + out.ext);
  } catch (e: any) { toast('Could not make the video: ' + (e?.message || e)); }
}
// ---------- pool screen cage on a drawn area ----------
async function cageMenu(id: string) {
  const r0 = store.p.rooms.find(r => r.id === id); if (!r0) return; const had = !!(r0 as any).cage; const c: CageCfg = { ...CAGE_DEFAULT, ...((r0 as any).cage || {}) };
  const chips = (opts: [string, string][], cur: string, set: (v: string) => void) => { const row = h('div', { class: 'row wrap' }); const draw = (v: string) => { row.innerHTML = ''; for (const [k, l] of opts) row.append(h('button', { class: 'chip' + (k === v ? ' on' : ''), onclick: () => { set(k); draw(k); } }, l)); }; draw(cur); return row; };
  const fld = (label: string, v: number) => { const i = h('input', { class: 'inp', value: fmtLen(v, { short: true }), 'aria-label': label }) as HTMLInputElement; return [h('label', { class: 'field' }, h('span', {}, label), i), i] as const; };
  const [fh, ih] = fld('Wall height', c.wallH), [fr, ir] = fld('Roof rise above the walls', c.rise), [fb, ib] = fld('Post spacing (max)', c.bay);
  const body = h('div', {}, h('p', { class: 'muted' }, `Builds an aluminum screen enclosure on the outline of “${r0.name}”. Draw the area around the pool and deck first.`),
    sec('Roof style'), chips([['mansard', '⏢ Mansard'], ['gable', '🏠 Gable'], ['dome', '◠ Dome']], c.style, v => { c.style = v as any; }),
    fh, fr, fb, sec('Frame color'), chips([['#f4f4f2', 'White'], ['#5a4636', 'Bronze'], ['#2b2b2b', 'Black']], c.color, v => { c.color = v; }),
    h('p', { class: 'muted' }, 'The takeoff gets footprint, screen mesh, posts, frame lf, kick plate and a door. Design view only — the cage still needs engineered drawings for the permit.'));
  const btns: any[] = [{ label: 'Cancel', value: null }]; if (had) btns.push({ label: 'Remove cage', danger: true, value: 'rm' }); btns.push({ label: had ? 'Save' : 'Build cage', primary: true, value: 'ok' });
  const r = await modal('🏗️ Screen enclosure', body, btns); if (!r) return;
  if (r === 'rm') { store.mutate(p => { const x = p.rooms.find(q => q.id === id); if (x) delete (x as any).cage; }); toast('Cage removed'); return; }
  for (const [inp, k, min] of [[ih, 'wallH', 6], [ir, 'rise', 0.5], [ib, 'bay', 2]] as const) { const v = parseLen(inp.value); if (v != null && v >= min * 0.3048) (c as any)[k] = v; }
  store.mutate(p => { const x = p.rooms.find(q => q.id === id); if (x) (x as any).cage = c; }); if (view !== '3d') setView('3d'); toast(`Screen cage: ${c.style}`);
}
// ---------- contract package (payment schedule + Florida notices on the proposal PDF) ----------
async function contractMenu() {
  const c = getContract(); const B = getBiz();
  const rowsEl = h('div', {}); const issuesEl = h('div', {});
  const refresh = () => { rowsEl.innerHTML = ''; c.schedule.forEach((m, i) => { const n = h('input', { class: 'inp', value: m.name, style: 'flex:1;min-width:0' }) as HTMLInputElement; n.oninput = () => { m.name = n.value; };
      const pc = h('input', { class: 'inp', value: String(m.pct), inputmode: 'decimal', style: 'max-width:5.5em' }) as HTMLInputElement; pc.oninput = () => { m.pct = +pc.value || 0; showIssues(); };
      rowsEl.append(h('div', { class: 'row', style: 'flex-wrap:nowrap;align-items:center;gap:6px;margin-bottom:6px' }, n, pc, h('span', { class: 'muted' }, '%'), h('button', { class: 'btn', title: 'Remove', onclick: () => { c.schedule.splice(i, 1); refresh(); } }, '✕'))); });
    rowsEl.append(h('button', { class: 'btn', onclick: () => { c.schedule.push({ name: 'Milestone', pct: 0 }); refresh(); } }, '+ Add a payment')); showIssues(); };
  const showIssues = () => { const iss = contractIssues(c, B.license || ''); issuesEl.innerHTML = ''; for (const t of iss) issuesEl.append(h('div', { class: 'warn' }, '⚠️ ' + t)); };
  const pay = h('textarea', { class: 'inp', rows: 2, style: 'font:inherit' }, c.payBy) as HTMLTextAreaElement; const terms = h('textarea', { class: 'inp', rows: 3, style: 'font:inherit' }, c.terms) as HTMLTextAreaElement;
  const on = h('input', { type: 'checkbox' }) as HTMLInputElement; on.checked = c.on;
  refresh();
  const body = h('div', {}, h('label', { class: 'row' }, on, h('span', {}, ' Add the agreement page to the proposal PDF')), sec('Payment schedule (% of the contract price)'), rowsEl, issuesEl,
    h('label', { class: 'field' }, h('span', {}, 'How the customer pays'), pay), h('label', { class: 'field' }, h('span', {}, 'Terms'), terms),
    h('p', { class: 'muted' }, 'The page also prints your License # (F.S. 489.119), the Homeowners\' Construction Recovery Fund notice (F.S. 489.1425) and the construction lien law notice in 12-pt bold capitals with owner signature lines (F.S. 713.015). If the deposit is over 10% it adds the F.S. 489.126 permit timing note.'),
    h('p', { class: 'warn' }, '⚖️ This is a template, not legal advice. Have a Florida construction attorney review it before using it as your contract.'));
  const r = await modal('Contract terms', body, [{ label: 'Cancel', value: null }, { label: 'Save', primary: true, value: 'ok' }], { wide: true }); if (r !== 'ok') return;
  c.on = on.checked; c.payBy = pay.value; c.terms = terms.value; store.mutate(p => { (p as any).contract = c; }); const iss = contractIssues(c, B.license || ''); toast(iss.length ? '⚠️ Saved, but: ' + iss.join(' ') : 'Saved. The agreement page is added to the proposal PDF.', iss.length ? 7000 : 3000);
}
// ---------- business info, display ----------
async function bizMenu() {
  const B = getBiz(); let logoVal = B.logo || '';
  const logoField = () => { const prev = h('img', { style: 'max-height:48px;max-width:160px;display:' + (logoVal ? 'block' : 'none'), alt: 'Logo', src: logoVal || '' }) as HTMLImageElement;
    const file = h('input', { type: 'file', accept: 'image/*', 'aria-label': 'Logo' }) as HTMLInputElement;
    file.onchange = async () => { const f = file.files?.[0]; if (!f) return; try { const bm = await createImageBitmap(f); const k = Math.min(1, 220 / Math.max(bm.width, bm.height)); const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(bm.width * k)); cv.height = Math.max(1, Math.round(bm.height * k)); const c = cv.getContext('2d')!; c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.drawImage(bm, 0, 0, cv.width, cv.height); logoVal = cv.toDataURL('image/jpeg', 0.8); prev.src = logoVal; prev.style.display = 'block'; } catch { toast('Could not read that image'); } };
    return h('label', { class: 'field' }, h('span', {}, 'Logo (on proposals and the customer link)'), file, prev, h('button', { class: 'btn', onclick: (e: Event) => { e.preventDefault(); logoVal = ''; prev.style.display = 'none'; } }, 'Remove logo')); }; const f = (k: keyof typeof B, l: string, type = 'text') => { const i = h('input', { class: 'inp', value: B[k], type }) as HTMLInputElement; i.dataset.k = k; return h('label', { class: 'field' }, h('span', {}, l), i); };
  const body = h('div', {}, f('name', 'Company name'), f('tagline', 'Line under the name'), f('phone', 'Phone (customers approve by text)', 'tel'), f('email', 'Email (customers approve by email)', 'email'), f('license', 'License #'), logoField());
  const r = await modal('Business info', body, [{ label: 'Cancel', value: null }, { label: 'Save', primary: true, value: 'ok' }]); if (r !== 'ok') return;
  const nb: any = { ...B }; body.querySelectorAll('[data-k]').forEach((i: any) => nb[i.dataset.k] = i.value); nb.logo = logoVal; setBiz(nb); toast('Saved');
}
/** Text/UI scale: the person's own setting × an automatic boost on big computer screens (1440p / 4K laptops). */
function deskScale() { if (!document.body.classList.contains('desk')) return 1; const w = window.innerWidth; return w >= 2300 ? 1.3 : w >= 1700 ? 1.12 : 1; }
function applyDisplay() { const sun = localStorage.getItem('p3d-sun') === '1'; document.body.classList.toggle('sun', sun); document.documentElement.style.setProperty('--ts', String(+(localStorage.getItem('p3d-ts') || '1') * deskScale())); plan.redraw(); }
window.addEventListener('resize', () => { const k = String(+(localStorage.getItem('p3d-ts') || '1') * deskScale()); if (document.documentElement.style.getPropertyValue('--ts') !== k) applyDisplay(); });
function displayMenu() {
  const sun = localStorage.getItem('p3d-sun') === '1'; const ts = localStorage.getItem('p3d-ts') || '1';
  modal('Display', h('div', {}, h('div', { class: 'row' }, toggle('☀️ Sunlight mode (high contrast)', sun, v => { localStorage.setItem('p3d-sun', v ? '1' : '0'); applyDisplay(); closeModal(); displayMenu(); })),
    h('h4', {}, 'Text size'), h('div', { class: 'row wrap' }, ...[['0.9', 'Small'], ['1', 'Normal'], ['1.15', 'Large'], ['1.3', 'Extra large']].map(([v, l]) => h('button', { class: 'chip' + (ts === v ? ' on' : ''), onclick: () => { localStorage.setItem('p3d-ts', v); applyDisplay(); closeModal(); displayMenu(); } }, l)))), [{ label: 'Done', primary: true }]);
}

/** Share-link hash params in any order (#v=…&m=walk or #m=walk&v=…). Values are taken raw (the design data may contain + and =). */
function hashParams(): Record<string, string> { const out: Record<string, string> = {}; for (const part of location.hash.replace(/^#/, '').split('&')) { const i = part.indexOf('='); if (i > 0) out[part.slice(0, i)] = part.slice(i + 1); } return out; }
// ---------- boot ----------
function afterLoad() { PRO.resetOptionA(); document.getElementById('compare')?.remove(); plan.showDims = v3.showDims = (store.p as any).wallDims !== false; fitDirty = true; review = null; renderReviewBar(); setUnits(store.p.units); v3.scanKey = ''; underlay = null; plan.scanUnderlay = null; photo.open(store.p.photos[store.p.photos.length - 1] || null); setView('plan'); setTimeout(() => { plan.fit(); v3.fitView(); }, 60); renderTotals(); renderTop(); }
async function boot() {
  applyDisplay();
  const hp = hashParams(); if (hp.v) { try { await startViewer(hp.v); return; } catch (e) { console.error(e); store.readOnly = true; document.body.classList.add('viewer'); ($('#pname') as HTMLElement).textContent = 'Primus 3D'; modal('Link damaged', h('p', {}, 'This link is damaged — ask your contractor for a new one.'), [{ label: 'OK', primary: true }]); return; } }
  requestPersist();
  { const c: any = (navigator as any).connection; if (!localStorage.getItem('p3d-ocr-warm') && c && !c.saveData && (c.type === 'wifi' || c.type === 'ethernet')) setTimeout(() => warmOcr().then(ok => ok && localStorage.setItem('p3d-ocr-warm', '1')), 20000); }
  try { const id = await lastProjectId(); const p = id ? await loadProject(id) : null; if (p) store.load(p); } catch (e) { console.warn(e); }
  afterLoad();
  if (location.hash === '#new') { history.replaceState(null, '', location.pathname); store.load(newProject()); afterLoad(); startWizard(true); return; }
  if (location.hash === '#projects') { history.replaceState(null, '', location.pathname); projectsList(); return; }
  if (!store.p.walls.length && !store.p.rooms.length && !store.p.objects.length && !localStorage.getItem('p3d-welcomed')) { localStorage.setItem('p3d-welcomed', '1'); startWizard(false); }
}
// testing hook
// ---------- computer (mouse + keyboard) ----------
const deskMQ = window.matchMedia('(min-width: 900px) and (hover: hover) and (pointer: fine)');
const applyDesk = () => { document.body.classList.toggle('desk', deskMQ.matches || new URLSearchParams(location.search).has('desk')); applyDisplay(); setTimeout(() => { plan.resize(); v3.resize(); }, 60); };
applyDesk(); deskMQ.addEventListener?.('change', applyDesk);
// drag & drop files anywhere on the window
{ const dz = $('#dropzone'); let depth = 0; const hasFiles = (e: DragEvent) => !!e.dataTransfer && [...(e.dataTransfer.types || [])].includes('Files');
  window.addEventListener('dragenter', e => { if (!hasFiles(e)) return; e.preventDefault(); depth++; dz.classList.add('on'); });
  window.addEventListener('dragover', e => { if (!hasFiles(e)) return; e.preventDefault(); if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'; });
  window.addEventListener('dragleave', e => { if (!hasFiles(e)) return; depth = Math.max(0, depth - 1); if (!depth) dz.classList.remove('on'); });
  window.addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); depth = 0; dz.classList.remove('on'); const fs = [...(e.dataTransfer?.files || [])]; if (!fs.length) return; if (store.readOnly) { toast('This is a view-only link'); return; } closeModal(); uploadFiles(fs); }); }
// install as an app (Chrome / Edge on Windows, Mac, Linux, Android)
let installEvt: any = null; const installBtn = $('#installBtn');
const standalone = () => window.matchMedia('(display-mode: standalone)').matches || window.matchMedia('(display-mode: window-controls-overlay)').matches || (navigator as any).standalone === true;
window.addEventListener('beforeinstallprompt', e => { e.preventDefault(); installEvt = e; if (!standalone()) installBtn.hidden = false; });
window.addEventListener('appinstalled', () => { installEvt = null; installBtn.hidden = true; toast(document.body.classList.contains('desk') ? 'Installed — open Primus 3D from your Start menu or desktop' : 'Installed on your home screen'); });

// ---------- 🎬 One-Tap "Driveway Present" Mode (Read-Only Homeowner Handoff) ----------
let drivewayOn = false;
let prevReadOnly = false;
async function toggleDriveway(force?: boolean) {
  const want = force ?? !drivewayOn;
  document.getElementById('driveway')?.remove();
  if (!want) {
    drivewayOn = false;
    store.readOnly = prevReadOnly;
    document.body.classList.remove('driveway');
    renderDock(); renderTop(); return;
  }
  drivewayOn = true;
  prevReadOnly = store.readOnly;
  store.readOnly = true;
  document.body.classList.add('driveway');
  if (view !== '3d' && view !== 'walk') setView('3d');
  if (!presenter?.on) await togglePresent(true);
  const moods: Array<['day' | 'golden' | 'evening' | 'night', string]> = [['day', '☀️ Day'], ['golden', '🌅 Golden'], ['evening', '🌆 Evening'], ['night', '🌙 Night']];
  let mIdx = Math.max(0, moods.findIndex(([k]) => k === presenter?.mood));
  const opts = options(store.p);
  let tIdx = Math.max(0, tierPick);
  const views: Array<['3d' | 'walk' | 'dollhouse', string]> = [['3d', '🔄 3D'], ['walk', '🚶 Walk'], ['dollhouse', '🏡 Dollhouse']];
  let vIdx = v3.dollhouse ? 2 : view === 'walk' ? 1 : 0;

  const moodBtn = h('button', { class: 'dw-pill', 'aria-label': 'Switch mood', onclick: () => { mIdx = (mIdx + 1) % moods.length; presenter?.setMood(moods[mIdx][0]); moodBtn.textContent = moods[mIdx][1]; } }, moods[mIdx][1]) as HTMLButtonElement;
  const tierLabel = () => { const o = opts[tIdx] || opts[0]; const tot = takeoff().total; return `⭐ ${o.name}${tot ? ' · ' + money2(optionPrice(o, tot)) : ''}`; };
  const tierBtn = h('button', { class: 'dw-pill', 'aria-label': 'Switch tier', onclick: () => { tIdx = (tIdx + 1) % opts.length; tierPick = tIdx; const o = opts[tIdx]; setViewSkin(o.skin || DEFAULT_OPTIONS.find(d => d.name === o.name)?.skin || null, Math.min(tIdx, 2)); v3.needsBuild = true; tierBtn.textContent = tierLabel(); } }, tierLabel()) as HTMLButtonElement;
  const viewBtn = h('button', { class: 'dw-pill', 'aria-label': 'Switch view', onclick: async () => {
    vIdx = (vIdx + 1) % views.length; const [k, lbl] = views[vIdx]; viewBtn.textContent = lbl;
    if (k === 'walk') { if (v3.dollhouse) await SC.dollhouse(scx, false, false); setView('walk'); }
    else if (k === 'dollhouse') { if (view !== '3d') setView('3d'); await SC.dollhouse(scx, true, false); }
    else { if (v3.dollhouse) await SC.dollhouse(scx, false, false); setView('3d'); }
  } }, views[vIdx][1]) as HTMLButtonElement;

  const shareBtn = h('button', { class: 'dw-top', 'aria-label': 'Share customer link', onclick: async () => {
    let url = await shareUrl(store.p); if (presenter?.on) { url += '&t=' + String(presenter.mood).toLowerCase(); if (v3.dollhouse) url += '&m=dollhouse'; }
    if ((navigator as any).share) { try { await (navigator as any).share({ title: store.p.name || '3D Design', url }); return; } catch { /* fallback */ } }
    try { await navigator.clipboard.writeText(url); toast('Customer 3D link copied!'); } catch { toast(url, 5000); }
  } }, '🔗 Share');
  const signBtn = h('button', { class: 'dw-top primary', 'aria-label': 'Sign proposal', onclick: async () => {
    approveModal(store.p, getBiz());
    const wantDep = await modal('Deposit Invoice', h('p', {}, 'Download the Milestone #1 Deposit Invoice PDF now?'), [{ label: 'Not now', value: false }, { label: '💵 Deposit Invoice PDF', primary: true, value: true }]);
    if (wantDep) { const dep = await exportDepositInvoicePDF(); await shareOrDownload(dep, fileBase() + '-deposit-invoice.pdf'); }
  } }, '✍️ Sign');
  const exitBtn = h('button', { class: 'dw-top', 'aria-label': 'Exit present mode', onclick: () => toggleDriveway(false) }, '✕ Exit');

  const hud = h('div', { id: 'driveway', role: 'region', 'aria-label': 'Driveway presentation mode' },
    h('div', { class: 'dw-head' }, h('span', { class: 'dw-name' }, store.p.name || 'Design Presentation'), h('div', { class: 'dw-acts' }, shareBtn, signBtn, exitBtn)),
    h('div', { class: 'dw-foot' }, moodBtn, tierBtn, viewBtn));
  document.body.append(hud);
}

// ---------- PWA "Update ready — Reload" banner ----------
function showUpdateBanner(reg?: ServiceWorkerRegistration) {
  if (document.getElementById('updbar')) return;
  const bar = h('div', { id: 'updbar', role: 'status' },
    h('span', {}, '✨ Update ready'),
    h('button', { class: 'btn primary', onclick: () => { reg?.waiting?.postMessage({ type: 'SKIP_WAITING' }); location.reload(); } }, 'Reload'),
    h('button', { class: 'btn', 'aria-label': 'Dismiss update', onclick: () => bar.remove() }, '✕'));
  document.body.append(bar);
}
if ('serviceWorker' in navigator) {
  const hadCtrl = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.getRegistration().then(reg => {
    if (!reg || !hadCtrl) return;
    if (reg.waiting) showUpdateBanner(reg);
    reg.addEventListener('updatefound', () => {
      const nw = reg.installing; if (!nw) return;
      nw.addEventListener('statechange', () => { if (nw.state === 'installed' && hadCtrl) showUpdateBanner(reg); });
    });
  }).catch(() => {});
  navigator.serviceWorker.addEventListener('controllerchange', () => showUpdateBanner());
}

async function installApp() { if (!installEvt) {
  const ua = navigator.userAgent || ''; const isIOS = /iPhone|iPad|iPod/i.test(ua); const isDesk = document.body.classList.contains('desk');
  const steps = isDesk
    ? h('div', {}, h('p', {}, 'In Chrome or Edge: click the ', h('b', {}, 'install icon'), ' at the right end of the address bar — or open the ⋯ menu → ', h('b', {}, 'Apps → Install Primus 3D'), ' (Edge) / ', h('b', {}, 'Cast, save and share → Install page as app'), ' (Chrome).'), h('p', { class: 'muted' }, 'Opens in its own window, works offline for drawing, and keeps your projects on this computer.'))
    : isIOS
      ? h('div', {}, h('p', {}, 'In Safari: tap the ', h('b', {}, 'Share'), ' button (square with up-arrow) → ', h('b', {}, 'Add to Home Screen'), ' → ', h('b', {}, 'Add'), '.'), h('p', { class: 'muted' }, 'Opens full-screen like an app and works offline for drawing.'))
      : h('div', {}, h('p', {}, h('b', {}, 'Android Chrome: '), 'tap ', h('b', {}, '⋮'), ' (top-right) → ', h('b', {}, 'Add to Home screen'), ' → ', h('b', {}, 'Install'), '.'), h('p', {}, h('b', {}, 'Samsung Internet: '), 'tap ', h('b', {}, '≡'), ' (bottom-right) → ', h('b', {}, 'Add page to'), ' → ', h('b', {}, 'Home screen'), '.'), h('p', {}, h('b', {}, 'iPhone Safari: '), 'tap ', h('b', {}, 'Share'), ' → ', h('b', {}, 'Add to Home Screen'), '.'), h('p', { class: 'muted' }, 'Opens full-screen from your Home screen and works offline.'));
  modal('Install Primus 3D', steps, [{ label: 'Got it', primary: true }]); return; } const ev = installEvt; installEvt = null; installBtn.hidden = true; ev.prompt(); try { await ev.userChoice; } catch { /* ignore */ } }
installBtn.addEventListener('click', installApp);
(window as any).__installApp = installApp;

(window as any).__p3d = { sc: SC, scx: () => { scx.v3 = v3; return scx; }, presenter: () => presenter, togglePresent, layers: { netOf, setLayer, netArea, layerOrder }, catalog: { CATALOG, OPENINGS, MATS, HEADERS, groupOf }, openCatalog, addAllHeaders, setViewSkin, tierChips,
  catCheck: async () => { const m = await import('./thumbs'); const bad: string[] = []; let meshes = 0; for (const k of [...OPENINGS.map(o => o.key), ...CATALOG.map(c => c.key)]) { try { const g = m.modelFor(k); if (!g) { bad.push(k + ':none'); continue; } let n = 0; g.traverse((x: any) => { if (x.isMesh) n++; }); meshes += n; const T = await import('three'); const b = new T.Box3().setFromObject(g); const sz = b.getSize(new T.Vector3()); if (!n || b.isEmpty() || !(sz.x > 0 && sz.y >= 0 && sz.z > 0) || ![sz.x, sz.y, sz.z].every(Number.isFinite)) bad.push(k + ':empty'); } catch (e: any) { bad.push(k + ':' + e.message); } } return { n: OPENINGS.length + CATALOG.length, meshes, bad }; },
  proposalPdf: async () => { const b = await exportPDF(null, true); const u8 = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); }, contractMenu, priceBookMenu, cageMenu, videoMenu, recordVideo: async (o: any, force?: any) => { const r = await recordVideo(o, force); const u8 = new Uint8Array(await r.blob.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return { ext: r.ext, how: r.how, size: u8.length, b64: btoa(s) }; }, sizeDialog, parseSize3, roofMenu,
  pro: PRO, sketchSheet: () => PRO.sketchSheetPDF((W, H, ss) => renderPlanCanvas(W, H, { withBackground: false, underlay: null, ss, margin: 70 })), presentToggle: (on?: boolean) => togglePresent(on), shareLinkUrl: async () => { let url = await shareUrl(store.p); if (presenter?.on) { url += '&t=' + String(presenter.mood).toLowerCase(); if (v3.dollhouse) url += '&m=dollhouse'; } return url; }, review: () => review, warmOcr, upload: uploadFiles, poolPreset, setbackIssues, store, plan, v3, photo, addRect, setView, takeoff, setbacks, shareUrl, renderCount: () => v3.renderCount(), drivewayPresent: (on?: boolean) => toggleDriveway(on), openNumpad, materialOrderPdf: async () => { const b = await exportMaterialOrderPDF(); const u8 = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); }, depositInvoicePdf: async () => { const b = await exportDepositInvoicePDF(); const u8 = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s); }, permit: async () => shareOrDownload(await exportPermitPDF(), fileBase() + '-permit.pdf') };
boot();
window.addEventListener('beforeunload', () => { if (store.dirty && !store.readOnly) saveNow(); });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && store.dirty && !store.readOnly) saveNow(); });
// on-screen keyboard (iPhone/iPad): keep sheets and dialogs above it, keep the focused field visible
if (window.visualViewport) { const vv = window.visualViewport; const upd = () => { const kb = Math.max(0, window.innerHeight - vv.height - vv.offsetTop); document.documentElement.style.setProperty('--kb', kb > 80 ? kb + 'px' : '0px'); }; vv.addEventListener('resize', upd); vv.addEventListener('scroll', upd); }
document.addEventListener('focusin', e => { const t = e.target as HTMLElement; if (t.matches?.('input,textarea')) setTimeout(() => t.scrollIntoView({ block: 'center', behavior: 'smooth' }), 300); });
// prevent iOS page zoom/bounce on the canvas areas
document.addEventListener('gesturestart', e => e.preventDefault());

// ---- warn when a pool / spa overlaps the house (walls or an indoor room) ----
{ const warned = new Set<string>();
  const segX = (a: Pt, b: Pt, c: Pt, d: Pt) => { const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)); return o(a, b, c) !== o(a, b, d) && o(c, d, a) !== o(c, d, b); };
  const inPoly = (p: Pt, L: Pt[]) => { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const a = L[i], b = L[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
  const clash = (o: Obj) => { const C = objCornersM(o); const P = store.p;
    for (const w of P.walls) { if (inPoly(w.a, C) || inPoly(w.b, C)) return true; for (let i = 0; i < 4; i++) if (segX(C[i], C[(i + 1) % 4], w.a, w.b)) return true; }
    return P.rooms.some(r => !r.outdoor && inPoly({ x: o.x, y: o.y }, r.pts)); };
  store.on(w => { if (w !== 'change') return; for (const o of store.p.objects) { if (!(CAT_BY_KEY[o.kind]?.shape === 'pool' || /^(pool|spa)/.test(o.kind))) continue; const c = clash(o); if (c && !warned.has(o.id)) { warned.add(o.id); toast('⚠️ The pool overlaps the house walls — drag it clear (keep the pool setback from the house too).', 6000); } else if (!c) warned.delete(o.id); } });
}
