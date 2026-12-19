import { store, polyArea, polyPerimeter, wallLen, wallTrueLen, roomOutline, FLOORS, Project, TCFG_DEFAULTS, TakeoffCfg, DEFAULT_OPTIONS } from './model';
import { CAT_BY_KEY, OPENINGS, MATS, HEADER_BY_KEY, headerLen } from './catalog';
import { FT, IN } from './units';
import { poolOutline, offsetOutline } from './outline';
import { roofTakeoff } from './roof';
import { cageTakeoff } from './cage';
import { netOf } from './layers';

export type Unit = 'sq ft' | 'lf' | 'ea' | 'cu yd' | 'tons' | 'pallets';
export interface Line { key: string; label: string; qty: number; unit: Unit; price: number; waste: number; markup: number; note: string; total: number; /** material $/unit */ mat: number; /** labor $/unit */ labor: number; matTotal: number; laborTotal: number; /** where the price came from */ from: '' | 'job' | 'book' }
// ---- price book: the contractor's own material + labor rates per takeoff line, kept on this device and used on every job ----
export interface PBEntry { mat?: number; labor?: number; label?: string; unit?: string }
const PB = 'p3d-pricebook';
export function priceBook(): Record<string, PBEntry> { try { return JSON.parse(localStorage.getItem(PB) || '{}'); } catch { return {}; } }
export function savePriceBook(b: Record<string, PBEntry>) { localStorage.setItem(PB, JSON.stringify(b)); }
const SQFT = FT * FT;
const CUYD = 27; // cu ft per cu yd

export function cfg(P: Project = store.p): TakeoffCfg { return { ...TCFG_DEFAULTS, ...(P.tcfg || {}) }; }
const DEFAULT_WASTE: Record<string, number> = { pavers: 5, travertine: 7, tile: 10, graytile: 10, marble: 10, wood: 8, darkwood: 8, lvp: 7, carpet: 10, sod: 5 };

/** Quantities straight from the drawing + the user's own unit prices. No invented prices: everything defaults to $0. */
export function takeoff(P: Project = store.p) {
  const snap = (P as any).tk as Line[] | undefined; if (snap?.length) return fromSnapshot(snap); // customer link: the contractor's exact lines
  return liveTakeoff(P);
}
function finish(lines: Line[]) {
  for (const l of lines) { l.matTotal = l.qty * (1 + l.waste / 100) * l.mat * (1 + l.markup / 100); l.laborTotal = l.qty * l.labor * (1 + l.markup / 100); l.total = l.matTotal + l.laborTotal; l.price = l.mat + l.labor; }
  const total = lines.reduce((s, l) => s + l.total, 0); const matTotal = lines.reduce((s, l) => s + l.matTotal, 0), laborTotal = lines.reduce((s, l) => s + l.laborTotal, 0);
  return { lines, total, matTotal, laborTotal };
}
function fromSnapshot(snap: Line[]) { const f = finish(snap.map(l => ({ ...l }))); return { ...f, wallLf: 0, floorSf: 0, outdoorSf: 0, curbLf: 0, imperviousSf: 0, footprintSf: 0 }; }
/** Compact exact copy of the lines for the customer link (so the customer's PDF matches the contractor's to the cent). */
export function takeoffSnapshot(P: Project): Line[] { return liveTakeoff(P).lines.map(l => ({ key: l.key, label: l.label, qty: l.qty, unit: l.unit, mat: l.mat, labor: l.labor, waste: l.waste, markup: l.markup, note: l.note } as Line)); }
function liveTakeoff(P: Project) {
  const prices = P.prices || {}; const book = priceBook(); const lc = P.lineCfg || {}; const C = cfg(P); const lines: Line[] = []; const gm = +P.markup || 0;
  const add = (key: string, label: string, qty: number, unit: Unit, note = '', waste0 = 0) => {
    if (!(qty > 0)) return; const ex = lines.find(l => l.key === key);
    if (ex) { ex.qty += qty; return ex; }
    const bk = book[key] || {}; const jm = +prices[key] || 0, jl = P.labor?.[key]; const mat = jm || +(bk.mat || 0), labor = jl != null && jl > 0 ? +jl : +(bk.labor || 0);
    const l: Line = { key, label, qty, unit, price: mat + labor, mat, labor, matTotal: 0, laborTotal: 0, from: jm || (jl || 0) > 0 ? 'job' : mat + labor ? 'book' : '', waste: lc[key]?.waste ?? waste0, markup: lc[key]?.markup ?? gm, note, total: 0 }; lines.push(l); return l;
  };
  const cy = (sf: number, inches: number) => sf * inches / 12 / CUYD;
  let wallLf = 0, wallSf = 0;
  for (const w of P.walls) { const L = wallTrueLen(w); wallLf += L / FT; let a = L * w.height; for (const o of P.openings) if (o.wallId === w.id) a -= o.width * o.height; wallSf += a / SQFT; }
  add('walls', 'Wall framing (length)', wallLf, 'lf'); add('drywall', 'Wall surface, both sides (drywall/paint)', wallSf * 2, 'sq ft');
  let floorSf = 0, outdoorSf = 0, curbLf = 0, imperviousSf = 0;
  const hardscape = (mat: string, A: number, perim: number, label: string) => {
    if (mat === 'grass') { add('sod', 'Sod (St. Augustine/Floratam)', A, 'sq ft', '', DEFAULT_WASTE.sod); return; }
    if (mat === 'pavers' || mat === 'travertine') {
      add('area:' + mat, label, A, 'sq ft', '', DEFAULT_WASTE[mat]); imperviousSf += A;
      add('paverbase', `Paver base (${C.baseIn}" compacted)`, cy(A, C.baseIn) * C.baseTonsPerYd, 'tons');
      add('paversand', `Bedding sand (${C.sandIn}")`, cy(A, C.sandIn), 'cu yd');
      add('edge', 'Paver edge restraint', perim, 'lf'); return;
    }
    if (mat === 'concrete' || mat === 'stamped') { add('area:' + mat, label, A, 'sq ft'); add('concrete', `Concrete (${C.slabIn}" slab)`, cy(A, C.slabIn), 'cu yd', '', 5); imperviousSf += A; return; }
    if (mat === 'mulch') { add('mulch', `Mulch (${C.mulchIn}" deep)`, cy(A, C.mulchIn), 'cu yd', '', 5); return; }
    if (mat === 'rock') { add('rock', `Landscape rock (${C.rockIn}" deep)`, cy(A, C.rockIn), 'cu yd', '', 5); return; }
    if (mat === 'soil') { add('soil', `Topsoil / fill (${C.soilIn}" deep)`, cy(A, C.soilIn), 'cu yd', '', 10); return; }
    if (mat === 'pool') { add('area:pool', 'Pool surface area', A, 'sq ft'); imperviousSf += A; return; }
    add('area:' + mat, label, A, 'sq ft', '', DEFAULT_WASTE[mat] || 0); imperviousSf += A;
  };
  // pool, spa and equipment pad sit IN the deck: the deck is bought for what is left
  const inPoly = (p: { x: number; y: number }, L: { x: number; y: number }[]) => { let c = false; for (let i = 0, j = L.length - 1; i < L.length; j = i++) { const a = L[i], b = L[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) c = !c; } return c; };
  const NET = netOf(P); // flat surfaces layered: what a higher item covers is cut out of the lower one
  let wallFoot = 0; for (const w of P.walls) wallFoot += wallTrueLen(w) * w.thickness / SQFT;
  for (const r of P.rooms) {
    const ol = roomOutline(r); let A = polyArea(ol) / SQFT; let per = polyPerimeter(ol) / FT; const nr = r.outdoor ? NET.get(r.id) : undefined; if (nr) { A = nr.area / SQFT; per = nr.perim / FT; } const mat = FLOORS[r.floor]?.label || r.floor;
    if (r.outdoor) { outdoorSf += A; hardscape(r.floor, A, per, `${mat} (outdoor)`); }
    else { floorSf += A; add('floor:' + r.floor, `${mat} flooring`, A, 'sq ft', '', DEFAULT_WASTE[r.floor] || 0); }
    if (r.curb) { curbLf += per; add('curb', 'Concrete curbing', per, 'lf'); }
  }
  for (const o of P.openings) { const it = OPENINGS.find(x => x.style === (o.style || '') && x.kind === o.kind); const nm = (it?.name.replace(/\s*\d.*$/, '') || o.kind) + ` ${Math.round(o.width / IN)}"x${Math.round(o.height / IN)}"`; add('op:' + nm, nm, 1, 'ea');
    if (o.header && HEADER_BY_KEY[o.header]) { const hd = HEADER_BY_KEY[o.header]; const l = add('hdr:' + o.header, `Header ${hd.name}`, headerLen(o.width, o.header) / FT, 'lf'); if (l) { const L: any = l; L.n = (L.n || 0) + 1; l.note = `${L.n} opening${L.n > 1 ? 's' : ''} · cut length incl. bearing`; } } }
  // a pool (or spa) sitting in a paver / concrete / deck object is cut out of that surface
  const pools = P.objects.filter(q => CAT_BY_KEY[q.kind]?.shape === 'pool' || /^spa/.test(q.kind));
  const poolCut = (o: any) => { const it = CAT_BY_KEY[o.kind]; if (!it || !/Patios|Decks|Driveways/.test(it.cat) && !['pavers', 'slab', 'deck', 'walkway', 'pad', 'driveway'].includes(o.kind)) return 0; let cut = 0; const c = Math.cos(o.rot), sn = Math.sin(o.rot);
    for (const q of pools) { if (q === o) continue; const lx = (q.x - o.x) * c + (q.y - o.y) * sn, ly = -(q.x - o.x) * sn + (q.y - o.y) * c; if (Math.abs(lx) > o.w / 2 || Math.abs(ly) > o.d / 2) continue; const sh = (q as any).shape ?? CAT_BY_KEY[q.kind]?.init?.shape; const k = CAT_BY_KEY[q.kind]?.fp === 'circle' ? Math.PI / 4 : sh === 'free' ? 0.85 : sh === 'kidney' ? 0.8 : sh === 'L' ? 0.75 : 1; cut += q.w * q.d * k; }
    return cut / SQFT; };
  for (const o of P.objects) {
    const it = CAT_BY_KEY[o.kind]; const no = NET.get(o.id); const net = no && no.cuttable; const A = net ? no!.area / SQFT : Math.max(0, (o.w * o.d) / SQFT); const per = net && no!.cut ? no!.perim / FT : 2 * (o.w + o.d) / FT;
    if (o.kind === 'sod') hardscape('grass', A, per, 'Sod');
    else if (o.kind === 'pavers' || o.kind === 'walkway') hardscape('pavers', A, per, 'Pavers');
    else if (o.kind === 'slab' || o.kind === 'driveway' || o.kind === 'pad') hardscape('concrete', A, per, 'Concrete flatwork');
    else if (o.kind === 'mulch') hardscape('mulch', A, per, 'Mulch');
    else if (o.kind === 'rock') hardscape('rock', A, per, 'Rock');
    else if (it && ['Ground cover', 'Patios & paths', 'Driveways'].includes(it.cat) && it.fp !== 'circle' && o.h < 0.3 && !/step|light/i.test(o.kind)) { const mn = MATS[it.mset || '']?.[o.mat ?? 0]?.name; const nm = o.name + (mn ? ` — ${mn}` : ''); add('obj:' + o.kind + (o.mat ?? 0), nm, A, 'sq ft'); if (it.cat !== 'Ground cover') imperviousSf += A; }
    else if (it && it.cat === 'Decks & docks' && /deck|dock/.test(o.kind)) { const mn = MATS[it.mset || '']?.[o.mat ?? 0]?.name; add('obj:' + o.kind + (o.mat ?? 0), o.name + (mn ? ` — ${mn}` : ''), A, 'sq ft'); }
    else if (it && ((it.cat === 'Fences & gates' && !/gate/i.test(o.kind)) || it.cat === 'Walls & edging')) { const mn = MATS[it.mset || '']?.[o.mat ?? 0]?.name; add('obj:' + o.kind + (o.mat ?? 0), o.name.replace(/\s*\d+'.*$/, '') + (mn ? ` — ${mn}` : ''), o.w / FT, 'lf'); }
    else if (o.kind === 'cage') { add('cage-lf', 'Screen cage perimeter', per, 'lf'); add('cage-sf', 'Screen cage area (walls + roof)', (per * FT * o.h + o.w * o.d) / SQFT, 'sq ft'); imperviousSf += 0; }
    else if (it && (it.shape === 'slab' || it.shape === 'mulchBed') && o.h < 0.15) { add('obj:' + o.kind, o.name, A, 'sq ft'); imperviousSf += A; }
    else if (it && ['fence', 'fenceRail', 'hedge'].includes(it.shape) || o.kind === 'hedge' || o.kind === 'seawall') add('obj:' + o.kind, o.name.replace(/\s*\d+'.*$/, ''), o.w / FT, 'lf');
    else { add('obj:' + o.name, o.name, 1, 'ea'); if (/^(pool|spa)/.test(o.kind)) imperviousSf += A;
      if (CAT_BY_KEY[o.kind]?.shape === 'pool') { const q: any = o; const k = q.shape === 'free' || (!q.shape && o.kind !== 'pool-rect') ? 0.85 : q.shape === 'kidney' ? 0.8 : q.shape === 'L' ? 0.75 : 1; const Lf = o.w / FT, Wf = o.d / FT; const avg = ((q.depth1 ?? 3.5 * FT) + (q.depth2 ?? 6 * FT)) / 2 / FT; const sf = Lf * Wf * k;
        const ex = add('poolexc', 'Pool excavation (1 ft over-dig)', ((Lf + 2) * (Wf + 2) * k * (avg + 1)) / 27 + (q.spa ? 3 : 0), 'cu yd'); if (ex) ex.note = `≈ ${Math.round(sf * avg * 7.48 + (q.spa ? 600 : 0)).toLocaleString()} gallons`;
        add('poolint', 'Pool interior finish (floor + walls)', sf + 2 * (Lf + Wf) * k * avg, 'sq ft'); add('poolcoping', 'Pool coping', 2 * (Lf + Wf) * Math.sqrt(k), 'lf'); if (q.steps) add('poolsteps', 'Pool step sets', q.steps, 'ea');
        if (q.deck > 0.05) { const ol = poolOutline(q.shape || CAT_BY_KEY[o.kind]?.init?.shape || 'rect', o.w, o.d); const cop = offsetOutline(ol, 12 * IN); const outer = offsetOutline(cop, q.deck); const dsf = Math.max(0, polyArea(outer) - polyArea(cop)) / SQFT; const per = polyPerimeter(outer) / FT; const wft = Math.round(q.deck / FT * 2) / 2;
          const dl = add('pooldeck', `Pool deck pavers (${wft}' around the pool)`, dsf, 'sq ft', '', 5); if (dl) dl.note = 'deck ring only — pool and coping cut out'; add('pooldeckbase', 'Paver base for pool deck (4" compacted)', dsf * (4 / 12) / CUYD, 'cu yd', '', 10); add('pooldecksand', 'Bedding sand for pool deck (1")', dsf * (1 / 12) / CUYD, 'cu yd', '', 10); add('pooldeckedge', 'Paver edge restraint (deck outside edge)', per, 'lf', '', 5); add('pooldeckseal', 'Paver sealer (pool deck)', dsf, 'sq ft'); imperviousSf += dsf; } if (q.spa) add('spa', 'Attached spa', 1, 'ea'); } }
  }
  // roof (once the roof has been set up in Menu → Roof)
  if ((P as any).roof && P.walls.length >= 3) { try { const R = roofTakeoff(P); if (R.plan > 0) { const sf = R.sloped / SQFT; const nm = R.cfg.type === 'flat' ? 'flat' : `${R.cfg.pitch}/12 ${R.cfg.type}`;
    const rl = add('roofing', `Roofing (${nm})`, sf / 100, 'ea', '', 10); if (rl) { rl.label = `Roofing squares (${nm})`; rl.note = `${Math.round(sf)} sq ft sloped area · 1 square = 100 sq ft`; }
    add('dripedge', 'Drip edge / fascia (eaves)', R.eave / FT, 'lf', '', 5); add('underlay', 'Roof underlayment', sf, 'sq ft', '', 10); } } catch (e) { console.warn(e); } }
  // building footprint = rooms + the walls themselves (outside face); with no rooms drawn, the area inside the walls
  let foot = floorSf + wallFoot; if (!floorSf && P.walls.length) foot = wallFoot; imperviousSf += foot;
  // pool screen enclosures
  for (const r of P.rooms) { if (r.hidden) continue; const c = cageTakeoff(r); if (!c) continue; const st = c.cfg.style[0].toUpperCase() + c.cfg.style.slice(1);
    add('cage', `Screen enclosure (${st}) — footprint`, c.footprint / SQFT, 'sq ft', `${Math.round(c.cfg.wallH / FT * 10) / 10}' walls, ${Math.round(c.cfg.rise / FT * 10) / 10}' roof rise`);
    add('cagescreen', 'Screen mesh (walls + roof)', c.screen / SQFT, 'sq ft', '', 10); add('cageposts', 'Cage posts / columns', c.posts, 'ea');
    add('cageframe', 'Aluminum frame members (beams, rails, rafters)', c.frame / FT, 'lf', '', 5); add('cagekick', 'Kick plate', c.kick / FT, 'lf'); add('cagedoor', 'Screen door + closer', 1, 'ea'); }
  // sod is bought by the pallet
  const sod = lines.find(l => l.key === 'sod'); if (sod) { const pallets = Math.ceil(sod.qty * (1 + sod.waste / 100) / C.palletSf); sod.note = `${Math.round(sod.qty)} sq ft + ${sod.waste}% waste ÷ ${C.palletSf} sq ft/pallet`; sod.key = 'sod'; sod.label = 'Sod pallets'; sod.unit = 'pallets'; sod.qty = pallets; sod.waste = 0; }
  for (const l of lines) {
    if (l.unit === 'cu yd' || l.unit === 'tons') l.qty = Math.round(l.qty * 100) / 100; else l.qty = Math.round(l.qty * 10) / 10;
    if (l.waste && !l.note) l.note = `+${l.waste}% waste → ${Math.round(l.qty * (1 + l.waste / 100) * 10) / 10} ${l.unit}`;
    // sod's key/unit changed above: re-read its rates
    if (l.key === 'sod' && l.unit === 'pallets') { const bk = book.sod || {}; l.mat = +prices.sod || +(bk.mat || 0); l.labor = (P.labor?.sod || 0) > 0 ? +P.labor!.sod : +(bk.labor || 0); l.price = l.mat + l.labor; }
    l.matTotal = l.qty * (1 + l.waste / 100) * l.mat * (1 + l.markup / 100); l.laborTotal = l.qty * l.labor * (1 + l.markup / 100); l.total = l.matTotal + l.laborTotal;
  }
  const total = lines.reduce((s, l) => s + l.total, 0); const matTotal = lines.reduce((s, l) => s + l.matTotal, 0), laborTotal = lines.reduce((s, l) => s + l.laborTotal, 0);
  return { lines, total, matTotal, laborTotal, wallLf, floorSf, outdoorSf, curbLf, imperviousSf, footprintSf: foot };
}
export function options(P: Project = store.p) { return (P.options && P.options.length ? P.options : DEFAULT_OPTIONS); }
export function optionPrice(o: { factor: number; price?: number | null }, base: number) { return Math.round((o.price != null && o.price > 0 ? o.price : base * (o.factor || 1)) * 100) / 100; }
/** dollars and cents (option prices, estimate total on the proposal) */
export const money2 = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const money = (n: number) => n.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

// ---- saved price lists (shared across projects on this device) ----
const PL = 'p3d-pricelists';
export function priceLists(): Record<string, { prices: Record<string, number>; lineCfg: Record<string, any>; markup: number }> { try { return JSON.parse(localStorage.getItem(PL) || '{}'); } catch { return {}; } }
export function savePriceList(name: string, P: Project) { const all = priceLists(); all[name] = { prices: { ...P.prices }, lineCfg: { ...(P.lineCfg || {}) }, markup: P.markup }; localStorage.setItem(PL, JSON.stringify(all)); }
export function deletePriceList(name: string) { const all = priceLists(); delete all[name]; localStorage.setItem(PL, JSON.stringify(all)); }
