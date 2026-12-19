// Parametric catalog of standard home items. All geometry is procedural (generated in code),
// so there are no third-party model files or licenses involved. Sizes are common US standards.
const IN = 0.0254, FT = 0.3048;
export type Footprint = 'rect' | 'circle' | 'arc';
export interface CatItem { key: string; cat: string; name: string; w: number; d: number; h: number; elev?: number; color: string; shape: string; fp?: Footprint; finish?: string; wallAlign?: boolean; ceiling?: boolean; icon: string;
  /** material set for Good / Better / Best (MATS key) */ mset?: string; /** extra fields copied onto the placed object (pool shape, …) */ init?: Record<string, any>; /** extra search words */ tags?: string; /** snaps to lot lines (fences, walls) */ lotAlign?: boolean }
/** One material choice. Index 0 = Good (as drawn), 1 = Better, 2 = Best. `top` is the countertop colour for cabinets. */
export interface Mat { name: string; color: string; finish?: string; top?: string; water?: string }
export interface OpeningItem { key: string; cat: string; name: string; kind: 'door' | 'window' | 'opening' | 'slider'; style: string; width: number; height: number; sill: number; icon: string; tags?: string }

const i = (n: number) => n * IN, f = (n: number) => n * FT;
const C = (key: string, cat: string, name: string, w: number, d: number, h: number, color: string, shape: string, icon: string, extra: Partial<CatItem> = {}): CatItem => ({ key, cat, name, w, d, h, color, shape, icon, ...extra });

export const OPENINGS: OpeningItem[] = [
  { key: 'door-int', cat: 'Doors', name: 'Interior door 32"', kind: 'door', style: 'interior', width: i(32), height: i(80), sill: 0, icon: '🚪' },
  { key: 'door-int30', cat: 'Doors', name: 'Interior door 30"', kind: 'door', style: 'interior', width: i(30), height: i(80), sill: 0, icon: '🚪' },
  { key: 'door-ext', cat: 'Doors', name: 'Exterior entry door 36"', kind: 'door', style: 'exterior', width: i(36), height: i(80), sill: 0, icon: '🚪' },
  { key: 'door-french', cat: 'Doors', name: 'French doors 60"', kind: 'door', style: 'french', width: i(60), height: i(80), sill: 0, icon: '🚪' },
  { key: 'door-pocket', cat: 'Doors', name: 'Pocket door 30"', kind: 'door', style: 'pocket', width: i(30), height: i(80), sill: 0, icon: '🚪' },
  { key: 'door-bifold', cat: 'Doors', name: 'Bifold closet 48"', kind: 'door', style: 'bifold', width: i(48), height: i(80), sill: 0, icon: '🚪' },
  { key: 'door-slider6', cat: 'Doors', name: 'Sliding glass door 6\'', kind: 'slider', style: 'slider', width: i(72), height: i(80), sill: 0, icon: '🪟' },
  { key: 'door-slider8', cat: 'Doors', name: 'Sliding glass door 8\'', kind: 'slider', style: 'slider', width: i(96), height: i(96), sill: 0, icon: '🪟' },
  { key: 'door-garage1', cat: 'Doors', name: 'Garage door 9\'x7\'', kind: 'door', style: 'garage', width: f(9), height: f(7), sill: 0, icon: '🚗' },
  { key: 'door-garage2', cat: 'Doors', name: 'Garage door 16\'x7\'', kind: 'door', style: 'garage', width: f(16), height: f(7), sill: 0, icon: '🚗' },
  { key: 'opening', cat: 'Doors', name: 'Cased opening 36"', kind: 'opening', style: 'opening', width: i(36), height: i(80), sill: 0, icon: '▯' },
  { key: 'win-sh', cat: 'Windows', name: 'Single-hung 36x48', kind: 'window', style: 'single-hung', width: i(36), height: i(48), sill: i(36), icon: '🪟' },
  { key: 'win-sh-s', cat: 'Windows', name: 'Single-hung 24x36', kind: 'window', style: 'single-hung', width: i(24), height: i(36), sill: i(44), icon: '🪟' },
  { key: 'win-slide', cat: 'Windows', name: 'Horizontal slider 48x36', kind: 'window', style: 'slider', width: i(48), height: i(36), sill: i(44), icon: '🪟' },
  { key: 'win-pic', cat: 'Windows', name: 'Picture window 72x48', kind: 'window', style: 'picture', width: i(72), height: i(48), sill: i(30), icon: '🖼️' },
  { key: 'win-bay', cat: 'Windows', name: 'Bay window 96x54', kind: 'window', style: 'bay', width: i(96), height: i(54), sill: i(24), icon: '🪟' },
  { key: 'win-bath', cat: 'Windows', name: 'Bathroom (obscure) 24x24', kind: 'window', style: 'picture', width: i(24), height: i(24), sill: i(60), icon: '🪟' },
  ...([[24, 80], [28, 80], [36, 80]] as const).map(([w, hh]) => D(`door-int${w}`, `Interior door ${w}"`, 'door', 'interior', w, hh)),
  D('door-ext32', 'Exterior entry door 32"', 'door', 'exterior', 32, 80), D('door-ext-glass', 'Entry door w/ glass 36"', 'door', 'exterior-glass', 36, 80, 'front door half lite'),
  D('door-dbl-entry', 'Double entry doors 72"', 'door', 'double', 72, 96, 'front door pair 8 ft'), D('door-dbl-int', 'Double interior doors 60"', 'door', 'double', 60, 80, 'pair closet'),
  D('door-french72', 'French doors 72"', 'door', 'french', 72, 80, 'patio pair glass'), D('door-french-ext', 'French patio doors 6\'8"x8\'', 'door', 'french', 72, 96, 'patio impact'),
  D('door-pocket32', 'Pocket door 32"', 'door', 'pocket', 32, 80), D('door-pocket36', 'Pocket door 36"', 'door', 'pocket', 36, 80),
  D('door-barn36', 'Barn door 36"', 'door', 'barn', 36, 84, 'sliding track'), D('door-barn42', 'Barn door 42"', 'door', 'barn', 42, 84, 'sliding track'), D('door-barn-dbl', 'Double barn doors 72"', 'door', 'barn', 72, 84, 'sliding track pair'),
  D('door-bifold36', 'Bifold closet 36"', 'door', 'bifold', 36, 80), D('door-bifold60', 'Bifold closet 60"', 'door', 'bifold', 60, 80), D('door-bifold72', 'Bifold closet 72"', 'door', 'bifold', 72, 80),
  D('door-slider12', 'Sliding glass door 12\' (3 panel)', 'slider', 'slider', 144, 96, 'impact patio'), D('door-slider16', 'Pocketing slider 16\' (4 panel)', 'slider', 'slider', 192, 96, 'impact lanai stacking'),
  D('door-garage8', 'Garage door 8\'x7\'', 'door', 'garage', 96, 84), D('door-garage10', 'Garage door 10\'x8\'', 'door', 'garage', 120, 96), D('door-garage16x8', 'Garage door 16\'x8\'', 'door', 'garage', 192, 96), D('door-garage18', 'Garage door 18\'x7\'', 'door', 'garage', 216, 84),
  D('opening48', 'Cased opening 48"', 'opening', 'opening', 48, 80), D('opening60', 'Cased opening 60"', 'opening', 'opening', 60, 84), D('opening-arch', 'Arched opening 48"', 'opening', 'arch', 48, 96),
  W('win-dh3660', 'Double-hung 36x60', 'double-hung', 36, 60, 24), W('win-dh3254', 'Double-hung 32x54', 'double-hung', 32, 54, 30), W('win-dh2438', 'Double-hung 24x38', 'double-hung', 24, 38, 44),
  W('win-sh3662', 'Single-hung 36x62 (FL impact)', 'single-hung', 36, 62, 24, 'impact hurricane'), W('win-sh5362', 'Single-hung twin 53x62', 'single-hung', 53, 62, 24, 'mulled pair'),
  W('win-cas2448', 'Casement 24x48', 'casement', 24, 48, 36), W('win-cas3060', 'Casement 30x60', 'casement', 30, 60, 24), W('win-cas-pair', 'Casement pair 48x48', 'casement', 48, 48, 36),
  W('win-awn', 'Awning 36x20', 'awning', 36, 20, 60), W('win-pic4848', 'Picture window 48x48', 'picture', 48, 48, 30), W('win-pic9660', 'Picture window 96x60', 'picture', 96, 60, 20),
  W('win-sl3624', 'Horizontal slider 36x24', 'slider', 36, 24, 54), W('win-sl6048', 'Horizontal slider 60x48', 'slider', 60, 48, 36), W('win-sl7248', 'Horizontal slider 72x48', 'slider', 72, 48, 36),
  W('win-transom', 'Transom 36x12', 'picture', 36, 12, 84), W('win-block', 'Glass block 24x24', 'block', 24, 24, 60, 'privacy bathroom'),
];
function D(key: string, name: string, kind: OpeningItem['kind'], style: string, w: number, hh: number, tags = ''): OpeningItem { return { key, cat: 'Doors', name, kind, style, width: i(w), height: i(hh), sill: 0, icon: kind === 'slider' ? '🪟' : style === 'garage' ? '🚗' : kind === 'opening' ? '▯' : '🚪', tags }; }
function W(key: string, name: string, style: string, w: number, hh: number, sill: number, tags = ''): OpeningItem { return { key, cat: 'Windows', name, kind: 'window', style, width: i(w), height: i(hh), sill: i(sill), icon: style === 'picture' ? '🖼️' : '🪟', tags }; }

/** Headers over doors and windows. depth/width in inches; plies = pieces side by side. Typical sizes only — span tables / engineer decide. */
export interface HeaderItem { key: string; name: string; depth: number; width: number; plies: number; mat: 'lumber' | 'lvl' | 'lintel' | 'steel'; max: number }
export const HEADERS: HeaderItem[] = [
  { key: '2-2x6', name: '(2) 2x6', depth: 5.5, width: 1.5, plies: 2, mat: 'lumber', max: 3 }, { key: '2-2x8', name: '(2) 2x8', depth: 7.25, width: 1.5, plies: 2, mat: 'lumber', max: 4 },
  { key: '2-2x10', name: '(2) 2x10', depth: 9.25, width: 1.5, plies: 2, mat: 'lumber', max: 6 }, { key: '2-2x12', name: '(2) 2x12', depth: 11.25, width: 1.5, plies: 2, mat: 'lumber', max: 8 },
  { key: '3-2x12', name: '(3) 2x12', depth: 11.25, width: 1.5, plies: 3, mat: 'lumber', max: 9 },
  { key: 'lvl-2-118', name: '(2) 1¾x11⅞ LVL', depth: 11.875, width: 1.75, plies: 2, mat: 'lvl', max: 12 }, { key: 'lvl-2-14', name: '(2) 1¾x14 LVL', depth: 14, width: 1.75, plies: 2, mat: 'lvl', max: 16 },
  { key: 'lvl-3-16', name: '(3) 1¾x16 LVL', depth: 16, width: 1.75, plies: 3, mat: 'lvl', max: 20 },
  { key: 'lintel-8f8', name: 'Precast lintel 8F8 (block wall)', depth: 8, width: 7.625, plies: 1, mat: 'lintel', max: 6 }, { key: 'lintel-8f12', name: 'Precast lintel 8F12', depth: 12, width: 7.625, plies: 1, mat: 'lintel', max: 12 },
  { key: 'lintel-8f16', name: 'Precast lintel 8F16', depth: 16, width: 7.625, plies: 1, mat: 'lintel', max: 18 }, { key: 'steel-w8', name: 'Steel W8 beam', depth: 8, width: 5.25, plies: 1, mat: 'steel', max: 24 },
];
export const HEADER_BY_KEY: Record<string, HeaderItem> = Object.fromEntries(HEADERS.map(h => [h.key, h]));
/** Typical header for a rough opening (wood frame or CBS block wall). A starting point, not engineering. */
export function autoHeader(widthM: number, block = false): string { const ft = widthM / FT; const list = HEADERS.filter(h => block ? h.mat === 'lintel' || h.mat === 'steel' : h.mat === 'lumber' || h.mat === 'lvl'); return (list.find(h => ft <= h.max) || list[list.length - 1]).key; }
/** Header length = opening + a jack stud (1½") bearing each side; lintels bear 8" each side. */
export function headerLen(widthM: number, key: string) { const h = HEADER_BY_KEY[key]; return widthM + (h?.mat === 'lintel' ? i(16) : i(3)); }

export const CATALOG: CatItem[] = [
  // Kitchen
  C('base', 'Cabinets', 'Base cabinet 36"', i(36), i(24), i(36), '#e8e2d6', 'baseCab', '🗄️', { wallAlign: true }),
  C('base24', 'Cabinets', 'Base cabinet 24"', i(24), i(24), i(36), '#e8e2d6', 'baseCab', '🗄️', { wallAlign: true }),
  C('base18', 'Cabinets', 'Base cabinet 18"', i(18), i(24), i(36), '#e8e2d6', 'baseCab', '🗄️', { wallAlign: true }),
  C('sinkbase', 'Cabinets', 'Sink base 36"', i(36), i(24), i(36), '#e8e2d6', 'sinkCab', '🚰', { wallAlign: true }),
  C('upper', 'Cabinets', 'Upper cabinet 30"', i(30), i(12), i(30), '#e8e2d6', 'upperCab', '🗄️', { elev: i(54), wallAlign: true }),
  C('upper36', 'Cabinets', 'Upper cabinet 36"x42"', i(36), i(12), i(42), '#e8e2d6', 'upperCab', '🗄️', { elev: i(54), wallAlign: true }),
  C('tall', 'Cabinets', 'Tall pantry 24"x84"', i(24), i(24), i(84), '#e8e2d6', 'tallCab', '🗄️', { wallAlign: true }),
  C('counter', 'Counters', 'Countertop 8\'', f(8), i(25.5), i(1.5), '#d8d4cc', 'slab', '▬', { elev: i(34.5), finish: 'stone', wallAlign: true }),
  C('island', 'Cabinets', 'Island 6\'x3\'', i(72), i(36), i(36), '#5b6b7a', 'island', '🏝️'),
  C('island8', 'Cabinets', 'Island w/ seating 8\'x4\'', i(96), i(48), i(36), '#5b6b7a', 'island', '🏝️'),
  C('fridge', 'Appliances', 'Refrigerator 36"', i(36), i(30), i(70), '#c9ccd0', 'fridge', '🧊', { finish: 'metal', wallAlign: true }),
  C('range', 'Appliances', 'Range 30"', i(30), i(26), i(36), '#3a3d42', 'range', '🔥', { finish: 'metal', wallAlign: true }),
  C('dishwasher', 'Appliances', 'Dishwasher 24"', i(24), i(24), i(34), '#c9ccd0', 'appliance', '🍽️', { finish: 'metal', wallAlign: true }),
  C('microwave', 'Appliances', 'OTR microwave 30"', i(30), i(16), i(17), '#c9ccd0', 'appliance', '📦', { elev: i(66), finish: 'metal', wallAlign: true }),
  C('hood', 'Appliances', 'Range hood 30"', i(30), i(20), i(10), '#b8bcc2', 'appliance', '🌀', { elev: i(60), finish: 'metal', wallAlign: true }),
  // Laundry & utility
  C('washer', 'Laundry & utility', 'Washer', i(27), i(30), i(39), '#f2f2f2', 'washer', '🫧', { wallAlign: true }),
  C('dryer', 'Laundry & utility', 'Dryer', i(27), i(30), i(39), '#f2f2f2', 'washer', '🫧', { wallAlign: true }),
  C('wh-tank', 'Laundry & utility', 'Water heater 50 gal', i(22), i(22), i(60), '#e9e9e4', 'cylinder', '🛢️', { fp: 'circle' }),
  C('wh-tankless', 'Laundry & utility', 'Tankless water heater', i(18), i(8), i(28), '#f2f2f2', 'appliance', '♨️', { elev: i(48), wallAlign: true }),
  C('ahu', 'Laundry & utility', 'Air handler', i(22), i(22), i(52), '#d8d8d4', 'appliance', '❄️'),
  C('panel', 'Laundry & utility', 'Electric panel', i(14), i(4), i(30), '#9aa0a6', 'appliance', '⚡', { elev: i(48), wallAlign: true }),
  // Bathroom
  C('toilet', 'Bathroom', 'Toilet', i(19), i(28), i(30), '#ffffff', 'toilet', '🚽', { wallAlign: true, finish: 'gloss' }),
  C('vanity30', 'Bathroom', 'Vanity 30"', i(30), i(21), i(34), '#f0ece4', 'vanity', '🚰', { wallAlign: true }),
  C('vanity48', 'Bathroom', 'Vanity 48"', i(48), i(21), i(34), '#f0ece4', 'vanity', '🚰', { wallAlign: true }),
  C('vanity60', 'Bathroom', 'Double vanity 60"', i(60), i(21), i(34), '#f0ece4', 'vanity', '🚰', { wallAlign: true }),
  C('tub', 'Bathroom', 'Bathtub 60x30', i(60), i(30), i(20), '#ffffff', 'tub', '🛁', { wallAlign: true, finish: 'gloss' }),
  C('tub-free', 'Bathroom', 'Freestanding tub', i(66), i(32), i(24), '#ffffff', 'tub', '🛁', { finish: 'gloss' }),
  C('shower', 'Bathroom', 'Shower pan 48x36', i(48), i(36), i(4), '#dfe6ea', 'slab', '🚿', { wallAlign: true }),
  C('shower60', 'Bathroom', 'Walk-in shower 60x36', i(60), i(36), i(4), '#dfe6ea', 'slab', '🚿', { wallAlign: true }),
  C('glass', 'Bathroom', 'Glass shower enclosure', i(48), i(2), i(76), '#bfe0f0', 'glassPanel', '🪟', { finish: 'glass' }),
  C('mirror', 'Bathroom', 'Mirror 36x30', i(36), i(1), i(30), '#cfe3ec', 'glassPanel', '🪞', { elev: i(40), finish: 'glass', wallAlign: true }),
  // Bedroom & living
  C('bed-k', 'Furniture', 'King bed', i(76), i(80), i(24), '#9fb3c8', 'bed', '🛏️', { wallAlign: true }),
  C('bed-q', 'Furniture', 'Queen bed', i(60), i(80), i(24), '#9fb3c8', 'bed', '🛏️', { wallAlign: true }),
  C('bed-f', 'Furniture', 'Full bed', i(54), i(75), i(24), '#9fb3c8', 'bed', '🛏️', { wallAlign: true }),
  C('bed-t', 'Furniture', 'Twin bed', i(38), i(75), i(24), '#9fb3c8', 'bed', '🛏️', { wallAlign: true }),
  C('nightstand', 'Furniture', 'Nightstand', i(22), i(18), i(26), '#8a6a4a', 'dresser', '🗄️', { finish: 'wood' }),
  C('dresser', 'Furniture', 'Dresser', i(60), i(20), i(32), '#8a6a4a', 'dresser', '🗄️', { finish: 'wood', wallAlign: true }),
  C('sofa', 'Furniture', 'Sofa 7\'', i(84), i(36), i(32), '#7d8c7a', 'sofa', '🛋️', { wallAlign: true }),
  C('sectional', 'Furniture', 'Sectional', i(110), i(84), i(32), '#7d8c7a', 'sectional', '🛋️'),
  C('loveseat', 'Furniture', 'Loveseat', i(60), i(36), i(32), '#7d8c7a', 'sofa', '🛋️'),
  C('chair-arm', 'Furniture', 'Armchair', i(34), i(34), i(32), '#7d8c7a', 'sofa', '💺'),
  C('table-din', 'Furniture', 'Dining table 6\'', i(72), i(40), i(30), '#8a6a4a', 'table', '🍽️', { finish: 'wood' }),
  C('table-rnd', 'Furniture', 'Round table 48"', i(48), i(48), i(30), '#8a6a4a', 'roundTable', '⚪', { fp: 'circle', finish: 'wood' }),
  C('chair', 'Furniture', 'Dining chair', i(18), i(20), i(36), '#6b5038', 'chair', '🪑', { finish: 'wood' }),
  C('coffee', 'Furniture', 'Coffee table', i(48), i(24), i(18), '#8a6a4a', 'table', '▭', { finish: 'wood' }),
  C('desk', 'Furniture', 'Desk', i(60), i(30), i(30), '#8a6a4a', 'table', '🖥️', { finish: 'wood' }),
  C('tv', 'Furniture', 'TV 65" + console', i(60), i(18), i(24), '#2b2b2b', 'tvConsole', '📺', { wallAlign: true }),
  // Structure
  C('stairs', 'Stairs & structure', 'Straight stairs 3\'x10\'', i(36), f(10), f(9), '#cfc6b8', 'stairs', '🪜'),
  C('stairs-ext', 'Stairs & structure', 'Entry steps (3)', i(48), i(33), i(21), '#bdbdb6', 'stairs', '🪜', { finish: 'stone' }),
  C('column', 'Stairs & structure', 'Column 12"', i(12), i(12), f(9), '#eeeeee', 'box', '▮'),
  C('column-rnd', 'Stairs & structure', 'Round column 10"', i(10), i(10), f(9), '#eeeeee', 'cylinder', '⚪', { fp: 'circle' }),
  C('beam', 'Headers & beams', 'Beam', f(12), i(6), i(12), '#c8b49a', 'box', '▬', { elev: f(8), finish: 'wood' }),
  C('step', 'Stairs & structure', 'Step / platform', i(48), i(12), i(7), '#cfc6b8', 'box', '▭'),
  C('closet', 'Closets & storage', 'Closet rod + shelf 6\'', f(6), i(14), i(12), '#f2efe8', 'closet', '👔', { elev: i(66), wallAlign: true }),
  C('shelving', 'Closets & storage', 'Shelving unit', i(36), i(16), i(72), '#f2efe8', 'shelving', '📚', { wallAlign: true }),
  C('fireplace', 'Stairs & structure', 'Fireplace', i(60), i(20), i(48), '#8d8a84', 'fireplace', '🔥', { wallAlign: true, finish: 'stone' }),
  C('box', 'Stairs & structure', 'Generic box', i(24), i(24), i(24), '#d0b48c', 'box', '📦'),
  // Lighting
  C('can', 'Lighting', 'Recessed light', i(6), i(6), i(1), '#fffbe6', 'canLight', '💡', { fp: 'circle', ceiling: true }),
  C('fan', 'Lighting', 'Ceiling fan 52"', i(52), i(52), i(12), '#7a5a3a', 'fan', '🌀', { fp: 'circle', ceiling: true }),
  C('pendant', 'Lighting', 'Pendant light', i(14), i(14), i(30), '#222222', 'pendant', '💡', { fp: 'circle', ceiling: true }),
  C('chandelier', 'Lighting', 'Chandelier', i(28), i(28), i(30), '#c9a85a', 'pendant', '✨', { fp: 'circle', ceiling: true, finish: 'metal' }),
  C('sconce', 'Lighting', 'Wall sconce', i(8), i(6), i(12), '#c9a85a', 'appliance', '💡', { elev: i(66), wallAlign: true }),
  // Outdoor - pool
  C('pool-rect', 'Pools & spas', 'Pool 14x28 rectangle', f(14), f(28), i(6), '#3e9fd6', 'poolRect', '🏊'),
  C('pool-12x24', 'Pools & spas', 'Pool 12x24 rectangle', f(12), f(24), i(6), '#3e9fd6', 'poolRect', '🏊'),
  C('pool-oval', 'Pools & spas', 'Pool oval / kidney 15x30', f(15), f(30), i(6), '#3e9fd6', 'poolOval', '🏊', { fp: 'circle' }),
  C('spa', 'Pools & spas', 'Spa 8\' round', f(8), f(8), i(18), '#3e9fd6', 'spa', '♨️', { fp: 'circle' }),
  C('cage', 'Screen & lanai', 'Screen cage 30x40', f(30), f(40), f(12), '#e8e8e8', 'cage', '🏠'),
  C('pavers', 'Patios & paths', 'Paver patio 12x16', f(12), f(16), i(2.5), '#c19a7a', 'slab', '🧱', { finish: 'stone' }),
  C('slab', 'Patios & paths', 'Concrete slab 10x10', f(10), f(10), i(4), '#b7b5ae', 'slab', '⬜', { finish: 'stone' }),
  C('lanai', 'Screen & lanai', 'Covered lanai 12x20', f(20), f(12), f(9), '#f0ede6', 'pergolaSolid', '⛱️'),
  C('pergola', 'Pergolas & gazebos', 'Pergola 12x12', f(12), f(12), f(9), '#9a7b5a', 'pergola', '⛩️', { finish: 'wood' }),
  C('deck', 'Decks & docks', 'Wood deck 12x16', f(16), f(12), i(18), '#9a7350', 'deck', '🪵', { finish: 'wood' }),
  C('okitchen', 'Outdoor kitchen & fire', 'Outdoor kitchen 10\'', f(10), i(30), i(36), '#8d8a84', 'island', '🍖', { finish: 'stone' }),
  C('grill', 'Outdoor kitchen & fire', 'Grill', i(60), i(24), i(46), '#555555', 'grill', '🍖', { finish: 'metal' }),
  C('lounger', 'Patio furniture', 'Pool lounger', i(26), i(76), i(14), '#f5f5f5', 'lounger', '🏖️'),
  C('umbrella', 'Patio furniture', 'Umbrella 9\'', f(9), f(9), f(8), '#e8d8b8', 'umbrella', '⛱️', { fp: 'circle' }),
  // Site
  C('driveway', 'Driveways', 'Driveway 20x24', f(20), f(24), i(4), '#bdbbb4', 'slab', '🚗', { finish: 'stone' }),
  C('walkway', 'Patios & paths', 'Walkway 4x20', f(4), f(20), i(4), '#c9b9a5', 'slab', '🚶', { finish: 'stone' }),
  C('fence', 'Fences & gates', 'Privacy fence 8\' panel', f(8), i(4), f(6), '#f2f2ee', 'fence', '🚧'),
  C('fence-alum', 'Fences & gates', 'Aluminum fence 6\' panel', f(6), i(2), f(4), '#222222', 'fenceRail', '🚧', { finish: 'metal' }),
  C('gate', 'Fences & gates', 'Gate 4\'', f(4), i(4), f(6), '#e8e8e2', 'fence', '🚪'),
  C('dock', 'Decks & docks', 'Dock 6x30', f(6), f(30), i(30), '#9a7350', 'dock', '⚓', { finish: 'wood' }),
  C('seawall', 'Decks & docks', 'Seawall 40\'', f(40), i(12), f(3), '#b5b3ab', 'box', '🌊', { finish: 'stone' }),
  C('shed', 'Sheds & equipment', 'Shed 8x10', f(10), f(8), f(9), '#c8b49a', 'shed', '🛖'),
  C('ac', 'Sheds & equipment', 'AC condenser', i(30), i(30), i(34), '#d9d9d4', 'acUnit', '❄️', { finish: 'metal' }),
  C('generator', 'Sheds & equipment', 'Standby generator', i(48), i(25), i(29), '#c9c9c0', 'appliance', '⚡', { finish: 'metal' }),
  C('pad', 'Sheds & equipment', 'Equipment pad 3x5', f(5), f(3), i(4), '#b7b5ae', 'slab', '⬜'),
  C('mailbox', 'Sheds & equipment', 'Mailbox', i(8), i(20), i(48), '#333333', 'mailbox', '📫'),
  C('postlight', 'Outdoor lighting', 'Post / landscape light', i(8), i(8), f(7), '#222222', 'postLight', '🏮', { fp: 'circle' }),
  C('car', 'Sheds & equipment', 'Car (for scale)', i(72), i(185), i(58), '#8a99a8', 'car', '🚙'),
  // Landscape
  C('palm', 'Palms', 'Palm tree', f(10), f(10), f(18), '#5f8f3e', 'palm', '🌴', { fp: 'circle' }),
  C('palm-s', 'Palms', 'Small palm', f(6), f(6), f(9), '#5f8f3e', 'palm', '🌴', { fp: 'circle' }),
  C('tree', 'Trees & shrubs', 'Shade tree', f(16), f(16), f(22), '#4f7f36', 'tree', '🌳', { fp: 'circle' }),
  C('shrub', 'Trees & shrubs', 'Shrub', f(3), f(3), f(3), '#4f8a3a', 'shrub', '🌿', { fp: 'circle' }),
  C('hedge', 'Trees & shrubs', 'Hedge 10\'', f(10), f(2.5), f(4), '#4f8a3a', 'box', '🌿'),
  C('sod', 'Ground cover', 'Grass / sod 20x20', f(20), f(20), i(1), '#6e9b4f', 'slab', '🟩'),
  C('mulch', 'Ground cover', 'Mulch bed 4x12', f(12), f(4), i(3), '#6b4a32', 'mulchBed', '🟫'),
  C('rock', 'Ground cover', 'Rock bed 4x12', f(12), f(4), i(3), '#c8c3b8', 'slab', '⬜', { finish: 'stone' }),
];

/** Good / Better / Best material sets. Index 0 is what's drawn; the proposal tiers show 1 and 2. */
export const MATS: Record<string, Mat[]> = {
  cabinet: [{ name: 'White thermofoil · laminate top', color: '#f1efe9', finish: 'satin', top: '#cfc8bb' }, { name: 'Painted shaker · quartz', color: '#e6e3dc', finish: 'satin', top: '#efeeea' }, { name: 'Walnut wood · marble', color: '#6b4a32', finish: 'wood', top: '#f3f1ec' }],
  cabinetDark: [{ name: 'Gray laminate · laminate top', color: '#5b6b7a', finish: 'satin', top: '#cfc8bb' }, { name: 'Navy shaker · quartz', color: '#34435a', finish: 'satin', top: '#efeeea' }, { name: 'Rift oak · quartzite', color: '#a7835c', finish: 'wood', top: '#e9e6e0' }],
  counter: [{ name: 'Laminate', color: '#cfc8bb', finish: 'satin' }, { name: 'Quartz', color: '#efeeea', finish: 'gloss' }, { name: 'Granite / marble', color: '#d9d3c8', finish: 'gloss' }],
  appliance: [{ name: 'White', color: '#f2f2f0', finish: 'gloss' }, { name: 'Stainless', color: '#c9ccd0', finish: 'metal' }, { name: 'Pro stainless / panel-ready', color: '#b4b8bd', finish: 'metal' }],
  fixture: [{ name: 'Standard white', color: '#ffffff', finish: 'gloss' }, { name: 'Comfort / soft-close', color: '#fbfbf8', finish: 'gloss' }, { name: 'Designer', color: '#f6f4ef', finish: 'gloss' }],
  vanity: [{ name: 'White · cultured marble', color: '#f0ece4', finish: 'satin', top: '#efebe4' }, { name: 'Gray shaker · quartz', color: '#9aa1a6', finish: 'satin', top: '#efeeea' }, { name: 'Walnut · marble', color: '#6b4a32', finish: 'wood', top: '#f3f1ec' }],
  woodInt: [{ name: 'Paint-grade MDF', color: '#f2efe8', finish: 'satin' }, { name: 'Oak', color: '#b98a5a', finish: 'wood' }, { name: 'Walnut', color: '#6b4a32', finish: 'wood' }],
  pavers: [{ name: 'Concrete pavers', color: '#c19a7a', finish: 'stone' }, { name: 'Travertine', color: '#e3d5bf', finish: 'stone' }, { name: 'Porcelain pavers', color: '#d6d0c6', finish: 'stone' }],
  concrete: [{ name: 'Broom-finish concrete', color: '#bdbbb4', finish: 'stone' }, { name: 'Stamped / colored', color: '#b59f86', finish: 'stone' }, { name: 'Pavers', color: '#c19a7a', finish: 'stone' }],
  deck: [{ name: 'Pressure-treated pine', color: '#a5835b', finish: 'wood' }, { name: 'Composite (Trex-type)', color: '#8c6a50', finish: 'wood' }, { name: 'Ipe hardwood', color: '#6e4a33', finish: 'wood' }],
  pergola: [{ name: 'Pressure-treated pine', color: '#a5835b', finish: 'wood' }, { name: 'Cedar', color: '#b0703f', finish: 'wood' }, { name: 'Aluminum (white)', color: '#f2f2f0', finish: 'satin' }],
  fenceWood: [{ name: 'PT pine', color: '#b89a6e', finish: 'wood' }, { name: 'Cedar', color: '#b0703f', finish: 'wood' }, { name: 'Composite', color: '#7c6552', finish: 'wood' }],
  fenceVinyl: [{ name: 'Vinyl white', color: '#f4f4f0', finish: 'satin' }, { name: 'Vinyl tan', color: '#d8ccb4', finish: 'satin' }, { name: 'Vinyl wood-grain', color: '#9a7b5a', finish: 'satin' }],
  fenceAlum: [{ name: 'Residential aluminum', color: '#222222', finish: 'metal' }, { name: 'Pool-code heavy', color: '#1d1d1d', finish: 'metal' }, { name: 'Ornamental bronze', color: '#4a3b2c', finish: 'metal' }],
  chainLink: [{ name: 'Galvanized', color: '#a9adb0', finish: 'metal' }, { name: 'Black vinyl-coated', color: '#2a2a2a', finish: 'satin' }, { name: 'Green vinyl-coated', color: '#2f4f2f', finish: 'satin' }],
  screen: [{ name: 'Bronze frame · 18/14 screen', color: '#5a4636', finish: 'metal' }, { name: 'White frame · no-see-um', color: '#f2f2f2', finish: 'metal' }, { name: 'Picture-window super screen', color: '#2b2b2b', finish: 'metal' }],
  poolFinish: [{ name: 'White plaster', color: '#3e9fd6', water: '#58b7e6' }, { name: 'Quartz finish', color: '#2e8fc9', water: '#3aa4dc' }, { name: 'Pebble finish', color: '#1f6f9e', water: '#2a86b8' }],
  wallBlock: [{ name: 'Segmental block', color: '#a39c90', finish: 'stone' }, { name: 'Stucco CMU w/ cap', color: '#e8e2d6', finish: 'stone' }, { name: 'Natural stone', color: '#8f8777', finish: 'stone' }],
  sod: [{ name: 'Bahia', color: '#86a85e', finish: 'matte' }, { name: 'St. Augustine Floratam', color: '#5f9140', finish: 'matte' }, { name: 'Zoysia', color: '#4d8a3a', finish: 'matte' }],
  turf: [{ name: 'Standard turf', color: '#5c9a3e', finish: 'matte' }, { name: 'Premium turf', color: '#4f9138', finish: 'matte' }, { name: 'Pet / putting turf', color: '#3f8a34', finish: 'matte' }],
  mulch: [{ name: 'Pine bark', color: '#6b4a32', finish: 'matte' }, { name: 'Cypress', color: '#8a6a4a', finish: 'matte' }, { name: 'Rubber mulch', color: '#7a2f22', finish: 'matte' }],
  rock: [{ name: 'River rock', color: '#9b948a', finish: 'stone' }, { name: 'White marble chips', color: '#e9e7e2', finish: 'stone' }, { name: 'Mexican beach pebble', color: '#5d5a55', finish: 'stone' }],
  stone: [{ name: 'Stucco / concrete', color: '#d8d2c6', finish: 'stone' }, { name: 'Stacked stone veneer', color: '#a1957f', finish: 'stone' }, { name: 'Natural stone & tile', color: '#8b7d6b', finish: 'stone' }],
  light: [{ name: 'Standard', color: '#222222', finish: 'metal' }, { name: 'LED low-voltage', color: '#3b2f25', finish: 'metal' }, { name: 'Smart LED (app color)', color: '#5a4a38', finish: 'metal' }],
  shed: [{ name: 'Resin / metal', color: '#c8c1b2', finish: 'satin' }, { name: 'Wood T1-11', color: '#b49a74', finish: 'wood' }, { name: 'Hurricane-rated wood', color: '#8e7a62', finish: 'wood' }],
  outFurn: [{ name: 'Resin', color: '#f2f2f0', finish: 'satin' }, { name: 'Aluminum + sling', color: '#8a8f94', finish: 'metal' }, { name: 'Teak', color: '#9b6b43', finish: 'wood' }],
};
const IND = 'Indoor', OUT = 'Outdoor';
/** Category → group, in tab order. */
export const CAT_GROUPS: Record<string, string[]> = {
  [IND]: ['Doors', 'Windows', 'Headers & beams', 'Cabinets', 'Counters', 'Appliances', 'Bathroom', 'Laundry & utility', 'Stairs & structure', 'Closets & storage', 'Furniture', 'Lighting', 'HVAC & mechanical', 'Electrical & safety', 'Garage'],
  [OUT]: ['Pools & spas', 'Patios & paths', 'Driveways', 'Decks & docks', 'Pergolas & gazebos', 'Screen & lanai', 'Fences & gates', 'Walls & edging', 'Ground cover', 'Palms', 'Trees & shrubs', 'Outdoor lighting', 'Outdoor kitchen & fire', 'Patio furniture', 'Sheds & equipment'],
};
export const groupOf = (cat: string) => CAT_GROUPS[OUT].includes(cat) ? OUT : IND;
const X = (key: string, cat: string, name: string, w: number, d: number, h: number, color: string, shape: string, icon: string, extra: Partial<CatItem> = {}) => CATALOG.push(C(key, cat, name, w, d, h, color, shape, icon, extra));
// ---------- Headers & beams (free-standing) ----------
X('beam-lvl', 'Headers & beams', 'LVL beam (2) 1¾x11⅞ · 16\'', f(16), i(3.5), i(11.875), '#d8b878', 'lvl', '▬', { ceiling: true, finish: 'wood', tags: 'header girder' });
X('beam-glulam', 'Headers & beams', 'Glulam beam 5⅛x12 · 20\'', f(20), i(5.125), i(12), '#c99a62', 'glulam', '▬', { ceiling: true, finish: 'wood' });
X('beam-steel', 'Headers & beams', 'Steel W8 beam · 20\'', f(20), i(5.25), i(8), '#6d7378', 'steelBeam', '▬', { ceiling: true, finish: 'metal', tags: 'i-beam' });
X('beam-box', 'Headers & beams', 'Decorative box beam · 14\'', f(14), i(6), i(8), '#8a6a4a', 'box', '▬', { ceiling: true, finish: 'wood', tags: 'faux ceiling', mset: 'woodInt' });
X('beam-flush', 'Headers & beams', 'Flush beam (3) 2x12 · 12\'', f(12), i(4.5), i(11.25), '#d9c08f', 'lvl', '▬', { ceiling: true, finish: 'wood' });
X('post-6x6', 'Headers & beams', 'Post 6x6 (beam support)', i(5.5), i(5.5), f(8), '#c8a26f', 'box', '▮', { finish: 'wood' });
// ---------- Cabinets ----------
for (const ft of [6, 8, 10, 12]) X(`cab-run${ft}`, 'Cabinets', `Base cabinet run ${ft}' + countertop`, f(ft), i(24), i(36), '#f1efe9', 'cabRun', '🗄️', { wallAlign: true, mset: 'cabinet', tags: 'kitchen lower' });
X('cab-run-sink', 'Cabinets', 'Base run 8\' with sink cutout', f(8), i(24), i(36), '#f1efe9', 'cabRunSink', '🚰', { wallAlign: true, mset: 'cabinet', tags: 'kitchen sink faucet' });
X('cab-run-range', 'Cabinets', 'Base run 9\' with 30" range gap', f(9), i(24), i(36), '#f1efe9', 'cabRunRange', '🔥', { wallAlign: true, mset: 'cabinet', tags: 'kitchen stove cooktop' });
for (const ft of [6, 8, 10]) X(`cab-upper${ft}`, 'Cabinets', `Upper cabinet run ${ft}' (30" tall)`, f(ft), i(12), i(30), '#f1efe9', 'upperRun', '🗄️', { elev: i(54), wallAlign: true, mset: 'cabinet', tags: 'wall cabinets kitchen' });
X('cab-upper42', 'Cabinets', 'Upper run 8\' to ceiling (42")', f(8), i(12), i(42), '#f1efe9', 'upperRun', '🗄️', { elev: i(54), wallAlign: true, mset: 'cabinet' });
X('cab-drawer', 'Cabinets', 'Drawer base 18"', i(18), i(24), i(36), '#f1efe9', 'drawerBase', '🗄️', { wallAlign: true, mset: 'cabinet' });
X('cab-corner', 'Cabinets', 'Corner base lazy-susan 36x36', i(36), i(36), i(36), '#f1efe9', 'cornerBase', '🗄️', { wallAlign: true, mset: 'cabinet' });
X('cab-oven', 'Cabinets', 'Wall-oven tall cabinet 30"', i(30), i(24), i(84), '#f1efe9', 'wallOven', '♨️', { wallAlign: true, mset: 'cabinet' });
X('cab-pantry18', 'Cabinets', 'Tall pantry 18"', i(18), i(24), i(84), '#f1efe9', 'tallCab', '🗄️', { wallAlign: true, mset: 'cabinet' });
X('cab-pantry30', 'Cabinets', 'Tall pantry 30"', i(30), i(24), i(90), '#f1efe9', 'tallCab', '🗄️', { wallAlign: true, mset: 'cabinet' });
X('island-sink', 'Cabinets', 'Island with sink 8\'x4\'', f(8), f(4), i(36), '#5b6b7a', 'islandSink', '🏝️', { mset: 'cabinetDark' });
X('island-cook', 'Cabinets', 'Island with cooktop 7\'x3½\'', f(7), i(42), i(36), '#5b6b7a', 'islandCook', '🏝️', { mset: 'cabinetDark' });
X('peninsula', 'Cabinets', 'Peninsula w/ bar 6\'', f(6), i(36), i(36), '#f1efe9', 'island', '🏝️', { mset: 'cabinet', tags: 'breakfast bar' });
X('cab-bar', 'Cabinets', 'Wet bar / coffee bar 5\'', f(5), i(24), i(36), '#5b6b7a', 'cabRunSink', '☕', { wallAlign: true, mset: 'cabinetDark' });
// ---------- Counters ----------
for (const ft of [4, 6, 10, 12]) X(`counter${ft}`, 'Counters', `Countertop ${ft}'`, f(ft), i(25.5), i(1.5), '#cfc8bb', 'slab', '▬', { elev: i(34.5), wallAlign: true, mset: 'counter' });
X('counter-bar', 'Counters', 'Raised bar top 8\'x12"', f(8), i(12), i(1.5), '#cfc8bb', 'slab', '▬', { elev: i(42), mset: 'counter' });
X('counter-island', 'Counters', 'Island top 8\'x4\'', f(8), f(4), i(1.5), '#efeeea', 'slab', '▬', { elev: i(34.5), mset: 'counter' });
X('counter-butcher', 'Counters', 'Butcher-block top 6\'', f(6), i(25.5), i(1.5), '#b98a5a', 'slab', '▬', { elev: i(34.5), finish: 'wood', wallAlign: true });
X('backsplash', 'Counters', 'Tile backsplash 8\'x18"', f(8), i(0.5), i(18), '#e7e3da', 'slab', '▦', { elev: i(36), wallAlign: true, mset: 'counter' });
// ---------- Appliances ----------
X('fridge-fd', 'Appliances', 'French-door refrigerator 36"', i(36), i(30), i(70), '#c9ccd0', 'fridgeFD', '🧊', { wallAlign: true, mset: 'appliance' });
X('fridge-sxs', 'Appliances', 'Side-by-side refrigerator 36"', i(36), i(30), i(70), '#c9ccd0', 'fridge', '🧊', { wallAlign: true, mset: 'appliance' });
X('fridge-30', 'Appliances', 'Top-freezer refrigerator 30"', i(30), i(30), i(66), '#f2f2f0', 'fridge', '🧊', { wallAlign: true, mset: 'appliance' });
X('range36', 'Appliances', 'Range 36" (pro)', i(36), i(27), i(36), '#c9ccd0', 'range', '🔥', { wallAlign: true, mset: 'appliance' });
X('cooktop', 'Appliances', 'Cooktop 30"', i(30), i(21), i(3), '#2b2b2b', 'cooktop', '🔥', { elev: i(36), finish: 'gloss' });
X('wall-oven', 'Appliances', 'Double wall oven 30"', i(30), i(24), i(52), '#c9ccd0', 'appliance', '♨️', { elev: i(16), wallAlign: true, mset: 'appliance' });
X('wine', 'Appliances', 'Wine / beverage fridge 15"', i(15), i(24), i(34), '#2b2b2b', 'appliance', '🍷', { wallAlign: true, finish: 'gloss' });
X('microdrawer', 'Appliances', 'Microwave drawer 24"', i(24), i(24), i(15), '#c9ccd0', 'appliance', '📦', { elev: i(19), wallAlign: true, mset: 'appliance' });
X('hood-island', 'Appliances', 'Island hood 36"', i(36), i(24), i(30), '#c9ccd0', 'hoodChimney', '🌀', { ceiling: true, mset: 'appliance' });
X('disposal', 'Appliances', 'Ice maker 15"', i(15), i(24), i(34), '#c9ccd0', 'appliance', '🧊', { wallAlign: true, mset: 'appliance' });
// ---------- Bathroom ----------
X('vanity24', 'Bathroom', 'Vanity 24"', i(24), i(21), i(34), '#f0ece4', 'vanity', '🚰', { wallAlign: true, mset: 'vanity' });
X('vanity36', 'Bathroom', 'Vanity 36"', i(36), i(21), i(34), '#f0ece4', 'vanity', '🚰', { wallAlign: true, mset: 'vanity' });
X('vanity72', 'Bathroom', 'Double vanity 72"', i(72), i(22), i(36), '#f0ece4', 'vanity', '🚰', { wallAlign: true, mset: 'vanity' });
X('toilet-c', 'Bathroom', 'Toilet (comfort height)', i(20), i(30), i(32), '#ffffff', 'toilet', '🚽', { wallAlign: true, mset: 'fixture' });
X('tub-shower', 'Bathroom', 'Tub / shower combo 60x32', i(60), i(32), i(72), '#ffffff', 'tubShower', '🛁', { wallAlign: true, mset: 'fixture' });
X('tub-soak', 'Bathroom', 'Soaking tub 72x36', i(72), i(36), i(24), '#ffffff', 'tub', '🛁', { mset: 'fixture' });
X('shower-36', 'Bathroom', 'Corner shower 36x36 w/ glass', i(36), i(36), i(76), '#dfe6ea', 'showerBox', '🚿', { wallAlign: true });
X('shower-60', 'Bathroom', 'Walk-in shower 60x32 w/ glass', i(60), i(32), i(76), '#dfe6ea', 'showerBox', '🚿', { wallAlign: true, tags: 'curbless roll-in' });
X('linen', 'Bathroom', 'Linen cabinet 18"', i(18), i(16), i(84), '#f0ece4', 'tallCab', '🗄️', { wallAlign: true, mset: 'vanity' });
X('medcab', 'Bathroom', 'Medicine cabinet 24"', i(24), i(5), i(30), '#cfe3ec', 'glassPanel', '🪞', { elev: i(48), wallAlign: true, finish: 'glass' });
X('grab', 'Bathroom', 'Grab bar 36"', i(36), i(3), i(2), '#cfd3d6', 'box', '➖', { elev: i(34), wallAlign: true, finish: 'metal', tags: 'ada' });
// ---------- Laundry ----------
X('stack-wd', 'Laundry & utility', 'Stacked washer/dryer', i(27), i(32), i(78), '#f2f2f2', 'stackWD', '🫧', { wallAlign: true, mset: 'appliance' });
X('laundry-sink', 'Laundry & utility', 'Utility sink cabinet 24"', i(24), i(22), i(36), '#f2f2f2', 'sinkCab', '🚰', { wallAlign: true });
// ---------- Stairs & structure ----------
X('stairs-l', 'Stairs & structure', 'L-shaped stairs w/ landing', f(7), f(10), f(9), '#cfc6b8', 'stairsL', '🪜', { mset: 'woodInt' });
X('stairs-spiral', 'Stairs & structure', 'Spiral stair 5\'', f(5), f(5), f(9), '#3a3a3a', 'spiral', '🌀', { fp: 'circle', finish: 'metal' });
X('stairs-wide', 'Stairs & structure', 'Straight stairs 4\'x11\'', f(4), f(11), f(10), '#cfc6b8', 'stairs', '🪜', { mset: 'woodInt' });
X('column-taper', 'Stairs & structure', 'Craftsman tapered column', i(12), i(12), f(9), '#f2f2ee', 'columnTaper', '🏛️', { tags: 'porch' });
X('column-steel', 'Stairs & structure', 'Steel lally column 4"', i(4), i(4), f(8), '#6d7378', 'cylinder', '▮', { fp: 'circle', finish: 'metal' });
X('column-tuscan', 'Stairs & structure', 'Round Tuscan column 12"', i(12), i(12), f(10), '#f2f2ee', 'cylinder', '🏛️', { fp: 'circle', tags: 'porch lanai' });
X('half-wall', 'Stairs & structure', 'Half wall / pony wall 6\'', f(6), i(4.5), i(42), '#f4f1ea', 'box', '▭');
X('railing', 'Stairs & structure', 'Stair / balcony railing 8\'', f(8), i(2), i(36), '#3a3a3a', 'fenceRail', '🚧', { finish: 'metal' });
// ---------- Closets ----------
X('closet4', 'Closets & storage', 'Reach-in closet rod + shelf 4\'', f(4), i(14), i(12), '#f2efe8', 'closet', '👔', { elev: i(66), wallAlign: true });
X('closet8', 'Closets & storage', 'Reach-in closet rod + shelf 8\'', f(8), i(14), i(12), '#f2efe8', 'closet', '👔', { elev: i(66), wallAlign: true });
X('closet-dbl', 'Closets & storage', 'Double-hang rods 6\'', f(6), i(14), i(84), '#f2efe8', 'closetDouble', '👔', { wallAlign: true, mset: 'woodInt' });
X('closet-tower', 'Closets & storage', 'Closet shoe / drawer tower 24"', i(24), i(16), i(84), '#f2efe8', 'shelving', '👟', { wallAlign: true, mset: 'woodInt' });
X('pantry-shelf', 'Closets & storage', 'Pantry wrap shelving 6\'', f(6), i(16), i(84), '#f2efe8', 'shelving', '🥫', { wallAlign: true });
X('garage-cab', 'Closets & storage', 'Garage storage cabinets 8\'', f(8), i(20), i(78), '#9aa0a6', 'tallCab', '🧰', { wallAlign: true });
X('workbench', 'Closets & storage', 'Workbench 6\'', f(6), i(24), i(36), '#b98a5a', 'table', '🛠️', { wallAlign: true, finish: 'wood' });
// ---------- Pools & spas ----------
X('pool-16x32', 'Pools & spas', 'Pool 16x32 rectangle', f(16), f(32), i(6), '#3e9fd6', 'pool', '🏊', { mset: 'poolFinish', init: { shape: 'rect' } });
X('pool-kidney', 'Pools & spas', 'Kidney pool 15x30', f(15), f(30), i(6), '#3e9fd6', 'pool', '🏊', { mset: 'poolFinish', init: { shape: 'kidney' } });
X('pool-free', 'Pools & spas', 'Freeform pool 16x32', f(16), f(32), i(6), '#3e9fd6', 'pool', '🏊', { mset: 'poolFinish', init: { shape: 'free' } });
X('pool-l', 'Pools & spas', 'L-shape pool 18x36', f(18), f(36), i(6), '#3e9fd6', 'pool', '🏊', { mset: 'poolFinish', init: { shape: 'L' } });
X('pool-plunge', 'Pools & spas', 'Plunge / cocktail pool 10x16', f(10), f(16), i(6), '#3e9fd6', 'pool', '🏊', { mset: 'poolFinish', init: { shape: 'rect' }, tags: 'small' });
X('spa-7', 'Pools & spas', 'Round spa 7\' (spillover)', f(7), f(7), i(18), '#3e9fd6', 'spa', '♨️', { fp: 'circle', mset: 'poolFinish' });
X('spa-sq', 'Pools & spas', 'Square spa 8x8', f(8), f(8), i(18), '#3e9fd6', 'spaSq', '♨️', { mset: 'poolFinish' });
X('hot-tub', 'Pools & spas', 'Portable hot tub 7x7', f(7), f(7), i(36), '#6b5a4a', 'spaSq', '♨️', { tags: 'jacuzzi' });
X('sun-shelf', 'Pools & spas', 'Sun shelf / tanning ledge 8x10', f(10), f(8), i(3), '#7fd0ef', 'slab', '☀️', { tags: 'baja' });
X('bubbler', 'Pools & spas', 'Bubbler / deck jet', i(12), i(12), i(6), '#bfe9fb', 'fountain', '⛲', { fp: 'circle' });
X('sheer', 'Pools & spas', 'Sheer-descent water wall 6\'', f(6), i(12), i(36), '#d8d2c6', 'sheer', '🌊', { mset: 'stone' });
X('pool-steps', 'Pools & spas', 'Pool step set 8\'', f(8), i(36), i(4), '#e8e0d0', 'stairs', '🪜', { finish: 'stone' });
X('pool-equip', 'Pools & spas', 'Pool pump/filter equipment', i(60), i(30), i(40), '#7a8288', 'poolEquip', '⚙️', { tags: 'heater pump filter' });
X('pool-heater', 'Pools & spas', 'Pool heat pump', i(34), i(34), i(40), '#d9d9d4', 'acUnit', '♨️', { finish: 'metal' });
// ---------- Patios & paths ----------
for (const [a, b] of [[10, 12], [16, 20], [20, 20], [20, 30]]) X(`pavers${a}x${b}`, 'Patios & paths', `Paver patio ${a}x${b}`, f(a), f(b), i(2.5), '#c19a7a', 'slab', '🧱', { mset: 'pavers', tags: 'deck hardscape' });
X('pooldeck', 'Patios & paths', 'Pool deck pavers 30x40', f(30), f(40), i(2.5), '#e3d5bf', 'slab', '🧱', { mset: 'pavers' });
X('travertine', 'Patios & paths', 'Travertine patio 12x16', f(12), f(16), i(1.25), '#e3d5bf', 'slab', '🧱', { finish: 'stone' });
X('walk3', 'Patios & paths', 'Walkway 3x20', f(3), f(20), i(4), '#c9b9a5', 'slab', '🚶', { mset: 'pavers' });
X('steppers', 'Patios & paths', 'Stepping stones (6)', f(2), f(14), i(2), '#bdb5a8', 'steppers', '🪨', { finish: 'stone' });
X('landing', 'Patios & paths', 'Front landing / stoop 6x5', f(6), f(5), i(14), '#bdbbb4', 'slab', '⬜', { mset: 'concrete' });
X('patio-slab', 'Patios & paths', 'Concrete patio 12x20', f(12), f(20), i(4), '#bdbbb4', 'slab', '⬜', { mset: 'concrete' });
// ---------- Driveways ----------
X('drive-1car', 'Driveways', 'Driveway 1-car 12x24', f(12), f(24), i(4), '#bdbbb4', 'slab', '🚗', { mset: 'concrete' });
X('drive-3car', 'Driveways', 'Driveway 3-car 30x24', f(30), f(24), i(4), '#bdbbb4', 'slab', '🚗', { mset: 'concrete' });
X('drive-paver', 'Driveways', 'Paver driveway 20x30', f(20), f(30), i(3.125), '#b5a28a', 'slab', '🚗', { mset: 'pavers' });
X('apron', 'Driveways', 'Driveway apron / culvert 20x8', f(20), f(8), i(6), '#bdbbb4', 'slab', '🚗', { mset: 'concrete' });
X('ribbon', 'Driveways', 'Ribbon driveway (2 strips) 10x40', f(10), f(40), i(4), '#bdbbb4', 'ribbon', '🚗', { finish: 'stone' });
// ---------- Decks & docks ----------
X('deck-10', 'Decks & docks', 'Deck 10x10 w/ railing', f(10), f(10), i(30), '#a5835b', 'deckRail', '🪵', { mset: 'deck' });
X('deck-16x20', 'Decks & docks', 'Deck 16x20 w/ railing', f(20), f(16), i(30), '#a5835b', 'deckRail', '🪵', { mset: 'deck' });
X('deck-low', 'Decks & docks', 'Ground-level deck 12x12', f(12), f(12), i(10), '#8c6a50', 'deck', '🪵', { mset: 'deck' });
X('dock-8x40', 'Decks & docks', 'Dock 8x40', f(8), f(40), i(30), '#a5835b', 'dock', '⚓', { mset: 'deck' });
X('dock-t', 'Decks & docks', 'T-dock head 8x24', f(24), f(8), i(30), '#a5835b', 'dock', '⚓', { mset: 'deck' });
X('boatlift', 'Decks & docks', 'Boat lift 10k lb', f(10), f(24), f(8), '#a9adb0', 'boatLift', '🛥️', { finish: 'metal' });
X('seawall80', 'Decks & docks', 'Seawall cap 80\'', f(80), i(16), f(3), '#b5b3ab', 'wallCap', '🌊', { finish: 'stone', lotAlign: true });
X('riprap', 'Decks & docks', 'Rip-rap rock 40\'', f(40), f(4), i(18), '#8b857a', 'rocks', '🪨', { finish: 'stone' });
// ---------- Pergolas & gazebos ----------
for (const [a, b] of [[10, 10], [12, 16], [16, 20]]) X(`pergola${a}x${b}`, 'Pergolas & gazebos', `Pergola ${a}x${b}`, f(b), f(a), f(9), '#a5835b', 'pergola', '⛩️', { mset: 'pergola' });
X('pergola-louver', 'Pergolas & gazebos', 'Louvered aluminum pergola 12x16', f(16), f(12), f(9), '#f2f2f0', 'louvered', '⛩️', { finish: 'satin', tags: 'motorized roof' });
X('pergola-att', 'Pergolas & gazebos', 'Attached pergola (on house) 10x20', f(20), f(10), f(9), '#a5835b', 'pergolaAtt', '⛩️', { mset: 'pergola' });
X('gazebo-oct', 'Pergolas & gazebos', 'Gazebo octagon 12\'', f(12), f(12), f(11), '#f2f2ee', 'gazebo', '🛖', { fp: 'circle', mset: 'pergola' });
X('gazebo-sq', 'Pergolas & gazebos', 'Gazebo hip roof 12x12', f(12), f(12), f(11), '#a5835b', 'gazeboSq', '🛖', { mset: 'pergola' });
X('tiki', 'Pergolas & gazebos', 'Tiki hut 12\' (thatch)', f(12), f(12), f(12), '#b59a62', 'tiki', '🛖', { fp: 'circle', tags: 'chickee palm thatch' });
X('shade-sail', 'Pergolas & gazebos', 'Shade sail 16\' triangle', f(16), f(14), f(10), '#e8e0cc', 'sail', '⛵');
// ---------- Screen & lanai ----------
X('cage-20x30', 'Screen & lanai', 'Screen enclosure 20x30', f(20), f(30), f(10), '#5a4636', 'cage', '🏠', { mset: 'screen', tags: 'pool cage' });
X('cage-40x50', 'Screen & lanai', 'Screen enclosure 40x50', f(40), f(50), f(12), '#5a4636', 'cage', '🏠', { mset: 'screen', tags: 'pool cage' });
X('lanai-10x20', 'Screen & lanai', 'Covered lanai 10x20', f(20), f(10), f(9), '#f0ede6', 'pergolaSolid', '⛱️', { mset: 'stone' });
X('lanai-14x30', 'Screen & lanai', 'Covered lanai 14x30', f(30), f(14), f(10), '#f0ede6', 'pergolaSolid', '⛱️', { mset: 'stone' });
X('screen-room', 'Screen & lanai', 'Screen room (solid roof) 12x16', f(16), f(12), f(9), '#f2f2f2', 'screenRoom', '🏠', { mset: 'screen' });
X('hurricane', 'Screen & lanai', 'Hurricane screen / shutter 12\'', f(12), i(3), f(8), '#d9d9d4', 'box', '🌀', { wallAlign: true, finish: 'metal', tags: 'roll-down' });
// ---------- Fences & gates ----------
X('fence-wood6', 'Fences & gates', 'Wood privacy fence 6\' · 8\' panel', f(8), i(4), f(6), '#b89a6e', 'fence', '🚧', { mset: 'fenceWood', lotAlign: true });
X('fence-shadow', 'Fences & gates', 'Shadowbox wood fence 6\' · 8\' panel', f(8), i(5), f(6), '#b89a6e', 'fenceShadow', '🚧', { mset: 'fenceWood', lotAlign: true });
X('fence-vinyl6', 'Fences & gates', 'Vinyl privacy fence 6\' · 8\' panel', f(8), i(5), f(6), '#f4f4f0', 'fenceVinyl', '🚧', { mset: 'fenceVinyl', lotAlign: true });
X('fence-vinyl-picket', 'Fences & gates', 'Vinyl picket fence 4\' · 8\' panel', f(8), i(4), f(4), '#f4f4f0', 'fenceRail', '🚧', { mset: 'fenceVinyl', lotAlign: true });
X('fence-alum5', 'Fences & gates', 'Aluminum pool fence 5\' · 6\' panel', f(6), i(2), f(5), '#222222', 'fenceRail', '🚧', { mset: 'fenceAlum', lotAlign: true, tags: 'pool code' });
X('fence-chain4', 'Fences & gates', 'Chain link fence 4\' · 10\' run', f(10), i(2), f(4), '#a9adb0', 'chainLink', '🚧', { mset: 'chainLink', lotAlign: true });
X('fence-chain6', 'Fences & gates', 'Chain link fence 6\' · 10\' run', f(10), i(2), f(6), '#a9adb0', 'chainLink', '🚧', { mset: 'chainLink', lotAlign: true });
X('gate-wood', 'Fences & gates', 'Wood gate 4\'', f(4), i(4), f(6), '#b89a6e', 'gate', '🚪', { mset: 'fenceWood', lotAlign: true });
X('gate-vinyl', 'Fences & gates', 'Vinyl gate 4\'', f(4), i(5), f(6), '#f4f4f0', 'gate', '🚪', { mset: 'fenceVinyl', lotAlign: true });
X('gate-alum', 'Fences & gates', 'Aluminum self-closing gate 4\'', f(4), i(2), f(5), '#222222', 'gateRail', '🚪', { mset: 'fenceAlum', lotAlign: true, tags: 'pool code' });
X('gate-chain', 'Fences & gates', 'Chain link gate 4\'', f(4), i(2), f(4), '#a9adb0', 'gateRail', '🚪', { mset: 'chainLink', lotAlign: true });
X('gate-drive', 'Fences & gates', 'Double drive gate 12\'', f(12), i(4), f(6), '#b89a6e', 'gateDouble', '🚪', { mset: 'fenceWood', lotAlign: true });
X('gate-drive-alum', 'Fences & gates', 'Aluminum double drive gate 12\'', f(12), i(2), f(5), '#222222', 'gateRailDouble', '🚪', { mset: 'fenceAlum', lotAlign: true });
// ---------- Walls & edging ----------
X('ret-wall', 'Walls & edging', 'Retaining wall 2\' · 10\'', f(10), i(12), f(2), '#a39c90', 'retBlock', '🧱', { mset: 'wallBlock', lotAlign: true });
X('ret-wall3', 'Walls & edging', 'Retaining wall 3\' · 20\'', f(20), i(14), f(3), '#a39c90', 'retBlock', '🧱', { mset: 'wallBlock', lotAlign: true });
X('seat-wall', 'Walls & edging', 'Seat wall 18" · 10\'', f(10), i(14), i(18), '#e8e2d6', 'wallCap', '🪑', { mset: 'wallBlock' });
X('garden-wall', 'Walls & edging', 'Garden / privacy wall 6\' · 16\'', f(16), i(8), f(6), '#e8e2d6', 'wallCap', '🧱', { mset: 'wallBlock', lotAlign: true, tags: 'cbs stucco' });
X('column-pier', 'Walls & edging', 'Entry pier / column 2x2', f(2), f(2), f(5), '#e8e2d6', 'pier', '🏛️', { mset: 'wallBlock' });
X('edging', 'Walls & edging', 'Concrete curb edging 20\'', f(20), i(6), i(4), '#cfc9bd', 'box', '〰️', { finish: 'stone' });
X('raised-bed', 'Walls & edging', 'Raised garden bed 4x8', f(8), f(4), i(18), '#8a6a4a', 'raisedBed', '🥬', { finish: 'wood' });
// ---------- Ground cover ----------
X('sod40', 'Ground cover', 'Sod 40x40 (St. Augustine)', f(40), f(40), i(1), '#5f9140', 'slab', '🟩', { mset: 'sod' });
X('turf', 'Ground cover', 'Artificial turf 15x20', f(20), f(15), i(1.5), '#5c9a3e', 'slab', '🟩', { mset: 'turf' });
X('putting', 'Ground cover', 'Putting green 10x20', f(20), f(10), i(1.5), '#3f8a34', 'slab', '⛳', { finish: 'matte' });
X('mulch-bed', 'Ground cover', 'Mulch bed 6x20', f(20), f(6), i(3), '#6b4a32', 'mulchBed', '🟫', { mset: 'mulch' });
X('rock-bed', 'Ground cover', 'River rock bed 4x20', f(20), f(4), i(3), '#9b948a', 'rocks', '🪨', { mset: 'rock' });
X('pine-straw', 'Ground cover', 'Pine straw bed 6x12', f(12), f(6), i(3), '#a0703c', 'slab', '🟫');
X('shell', 'Ground cover', 'Crushed shell / gravel 10x20', f(20), f(10), i(3), '#e4dccb', 'slab', '⬜', { finish: 'stone', tags: 'parking' });
// ---------- Palms (Florida) ----------
X('palm-royal', 'Palms', 'Royal palm 30\'', f(14), f(14), f(30), '#5f8f3e', 'palmRoyal', '🌴', { fp: 'circle' });
X('palm-queen', 'Palms', 'Queen palm 20\'', f(12), f(12), f(20), '#5f8f3e', 'palm', '🌴', { fp: 'circle' });
X('palm-sabal', 'Palms', 'Sabal / cabbage palm 16\'', f(10), f(10), f(16), '#56803a', 'palmFan', '🌴', { fp: 'circle', tags: 'florida state' });
X('palm-foxtail', 'Palms', 'Foxtail palm 16\'', f(10), f(10), f(16), '#6a9a42', 'palmRoyal', '🌴', { fp: 'circle' });
X('palm-bismarck', 'Palms', 'Bismarck palm 15\'', f(14), f(14), f(15), '#9db7b0', 'palmFan', '🌴', { fp: 'circle', tags: 'silver blue' });
X('palm-coconut', 'Palms', 'Coconut palm 25\'', f(14), f(14), f(25), '#5f8f3e', 'palmCoconut', '🥥', { fp: 'circle' });
X('palm-christmas', 'Palms', 'Christmas palm (Adonidia) 10\'', f(7), f(7), f(10), '#5f8f3e', 'palm', '🌴', { fp: 'circle', tags: 'double triple' });
X('palm-pygmy', 'Palms', 'Pygmy date palm 6\'', f(6), f(6), f(6), '#4f7f36', 'palm', '🌴', { fp: 'circle' });
X('palm-areca', 'Palms', 'Areca palm cluster 8\'', f(7), f(7), f(8), '#7aa646', 'palmCluster', '🌴', { fp: 'circle' });
X('palm-sago', 'Palms', 'Sago palm 3\'', f(4), f(4), f(3), '#3f6f2e', 'grassClump', '🌿', { fp: 'circle', tags: 'cycad' });
// ---------- Trees & shrubs ----------
X('oak', 'Trees & shrubs', 'Live oak 30\'', f(30), f(30), f(30), '#4a7432', 'treeOak', '🌳', { fp: 'circle' });
X('crape', 'Trees & shrubs', 'Crape myrtle 14\'', f(10), f(10), f(14), '#d77aa8', 'treeCrape', '🌸', { fp: 'circle' });
X('mahogany', 'Trees & shrubs', 'Mahogany 25\'', f(18), f(18), f(25), '#3f6c2e', 'tree', '🌳', { fp: 'circle' });
X('citrus', 'Trees & shrubs', 'Citrus tree 10\'', f(8), f(8), f(10), '#3f7a2e', 'flowerTree', '🍊', { fp: 'circle', tags: 'orange lemon lime' });
X('seagrape', 'Trees & shrubs', 'Sea grape 8\'', f(8), f(8), f(8), '#5a8a3a', 'shrub', '🌿', { fp: 'circle' });
X('hibiscus', 'Trees & shrubs', 'Hibiscus 4\'', f(4), f(4), f(4), '#3f7a2e', 'flowerShrub', '🌺', { fp: 'circle' });
X('ixora', 'Trees & shrubs', 'Ixora 3\'', f(3), f(3), f(3), '#3f7a2e', 'flowerShrub', '🌸', { fp: 'circle' });
X('croton', 'Trees & shrubs', 'Croton 3\'', f(3), f(3), f(3), '#b86b2a', 'shrub', '🍂', { fp: 'circle' });
X('bougainvillea', 'Trees & shrubs', 'Bougainvillea 6\'', f(6), f(6), f(6), '#3f7a2e', 'flowerShrub', '🌺', { fp: 'circle' });
X('bird-paradise', 'Trees & shrubs', 'Bird of paradise 5\'', f(5), f(5), f(5), '#4f8a3a', 'birdParadise', '🌿', { fp: 'circle' });
X('fakahatchee', 'Trees & shrubs', 'Fakahatchee grass 4\'', f(4), f(4), f(4), '#7d9a52', 'grassClump', '🌾', { fp: 'circle', tags: 'native ornamental' });
X('muhly', 'Trees & shrubs', 'Muhly grass 3\'', f(3), f(3), f(3), '#c88ab0', 'grassClump', '🌾', { fp: 'circle' });
X('podocarpus', 'Trees & shrubs', 'Podocarpus hedge 10\'', f(10), f(2.5), f(6), '#3f6c2e', 'box', '🌿', { tags: 'privacy' });
X('clusia', 'Trees & shrubs', 'Clusia hedge 10\'', f(10), f(3), f(5), '#4f8a3a', 'box', '🌿', { tags: 'privacy' });
X('flower-bed', 'Trees & shrubs', 'Annual flowers 4x8', f(8), f(4), i(10), '#d9534f', 'flowers', '🌼', { tags: 'color bed' });
// ---------- Outdoor lighting ----------
X('path-light', 'Outdoor lighting', 'Path light', i(8), i(8), i(22), '#222222', 'pathLight', '💡', { fp: 'circle', mset: 'light' });
X('uplight', 'Outdoor lighting', 'Uplight / spotlight', i(5), i(5), i(8), '#222222', 'uplight', '🔦', { fp: 'circle', mset: 'light', tags: 'palm tree accent' });
X('bollard', 'Outdoor lighting', 'Bollard light', i(7), i(7), i(36), '#2b2b2b', 'bollard', '💡', { fp: 'circle', mset: 'light' });
X('string-lights', 'Outdoor lighting', 'String lights 30\' (2 posts)', f(30), i(6), f(10), '#2b2b2b', 'stringLights', '✨', { tags: 'cafe bistro' });
X('pool-light', 'Outdoor lighting', 'Pool light (LED)', i(10), i(10), i(2), '#bfe9fb', 'poolLight', '💡', { fp: 'circle' });
X('lantern', 'Outdoor lighting', 'Wall lantern', i(9), i(9), i(18), '#222222', 'appliance', '🏮', { elev: i(66), wallAlign: true, mset: 'light' });
X('flood', 'Outdoor lighting', 'Motion flood light', i(10), i(6), i(6), '#e8e8e2', 'appliance', '🔦', { elev: f(9), wallAlign: true });
// ---------- Outdoor kitchen & fire ----------
X('okitchen-8', 'Outdoor kitchen & fire', 'Outdoor kitchen 8\' w/ grill', f(8), i(30), i(36), '#d8d2c6', 'okitchen', '🍖', { mset: 'stone' });
X('okitchen-12', 'Outdoor kitchen & fire', 'Outdoor kitchen 12\' grill + sink', f(12), i(30), i(36), '#d8d2c6', 'okitchen', '🍖', { mset: 'stone', init: { sink: true } });
X('obar', 'Outdoor kitchen & fire', 'Outdoor bar w/ raised top 10\'', f(10), i(36), i(42), '#d8d2c6', 'island', '🍹', { mset: 'stone' });
X('pizza', 'Outdoor kitchen & fire', 'Pizza oven', i(48), i(48), i(60), '#b4523a', 'pizzaOven', '🍕', { finish: 'stone' });
X('ofridge', 'Outdoor kitchen & fire', 'Outdoor fridge 24"', i(24), i(24), i(34), '#c9ccd0', 'appliance', '🧊', { finish: 'metal' });
X('firepit', 'Outdoor kitchen & fire', 'Fire pit round 44"', i(44), i(44), i(14), '#8d8a84', 'firePit', '🔥', { fp: 'circle', mset: 'stone' });
X('firetable', 'Outdoor kitchen & fire', 'Fire table 60x30', i(60), i(30), i(24), '#5b5b58', 'fireTable', '🔥', { mset: 'stone' });
X('ofireplace', 'Outdoor kitchen & fire', 'Outdoor fireplace', f(6), f(3), f(10), '#a1957f', 'outFireplace', '🔥', { mset: 'stone' });
X('kamado', 'Outdoor kitchen & fire', 'Kamado grill', i(30), i(30), i(46), '#2f5d3a', 'kamado', '🍖', { fp: 'circle' });
// ---------- Patio furniture ----------
X('odining', 'Patio furniture', 'Patio dining set (6)', i(84), i(84), i(30), '#8a8f94', 'diningSet', '🍽️', { mset: 'outFurn' });
X('osofa', 'Patio furniture', 'Outdoor sofa', i(80), i(34), i(30), '#8a8f94', 'sofa', '🛋️', { mset: 'outFurn' });
X('ochair', 'Patio furniture', 'Lounge chair', i(30), i(32), i(30), '#8a8f94', 'sofa', '💺', { mset: 'outFurn' });
X('adirondack', 'Patio furniture', 'Adirondack chair', i(30), i(34), i(38), '#f2f2f0', 'chair', '🪑', { mset: 'outFurn' });
X('barstool', 'Patio furniture', 'Bar stool', i(18), i(18), i(30), '#8a8f94', 'stool', '🪑', { fp: 'circle', mset: 'outFurn' });
X('hammock', 'Patio furniture', 'Hammock w/ stand', f(13), f(4), f(4), '#d9c9a0', 'hammock', '🛌');
X('daybed', 'Patio furniture', 'Pool daybed / cabana', i(80), i(80), f(7), '#f2f2f0', 'cabana', '🏖️');
// ---------- Sheds & equipment ----------
X('shed-10x12', 'Sheds & equipment', 'Shed 10x12', f(12), f(10), f(10), '#c8c1b2', 'shed', '🛖', { mset: 'shed' });
X('shed-12x16', 'Sheds & equipment', 'Shed 12x16', f(16), f(12), f(11), '#c8c1b2', 'shed', '🛖', { mset: 'shed' });
X('carport', 'Sheds & equipment', 'Carport 20x20', f(20), f(20), f(9), '#d9d9d4', 'pergolaSolid', '🚗', { finish: 'metal' });
X('trash-enc', 'Sheds & equipment', 'Trash can enclosure', f(6), f(3), f(5), '#f4f4f0', 'fenceBox', '🗑️', { mset: 'fenceVinyl' });
X('playset', 'Sheds & equipment', 'Play set / swing 12x14', f(14), f(12), f(10), '#a5835b', 'playset', '🛝', { finish: 'wood' });
X('flagpole', 'Sheds & equipment', 'Flagpole 20\'', i(4), i(4), f(20), '#cfd3d6', 'flagpole', '🇺🇸', { fp: 'circle', finish: 'metal' });
X('irrigation', 'Sheds & equipment', 'Well pump / irrigation box', i(24), i(18), i(24), '#2f5d3a', 'box', '💧');
X('ev', 'Sheds & equipment', 'EV charger', i(12), i(6), i(16), '#e8e8e2', 'appliance', '🔌', { elev: i(42), wallAlign: true });
X('propane', 'Sheds & equipment', 'Propane tank 120 gal', i(30), i(30), i(60), '#f2f2f0', 'cylinder', '🛢️', { fp: 'circle' });
// give older items material tiers

// ---------- Dec 1b: everything a normal house has ----------
// HVAC & mechanical
X('ahu-closet', 'HVAC & mechanical', 'Air handler 3 ton (closet)', i(22), i(22), i(54), '#e8e8e2', 'appliance', '🌀', { tags: 'hvac ac air conditioning' });
X('ahu-attic', 'HVAC & mechanical', 'Air handler (attic, horizontal)', i(54), i(22), i(22), '#e8e8e2', 'appliance', '🌀', { ceiling: true, tags: 'hvac ac' });
X('condenser3', 'HVAC & mechanical', 'AC condenser 3 ton', i(30), i(30), i(34), '#d9d7d0', 'acUnit', '❄️', { tags: 'hvac ac outdoor unit heat pump' });
X('minisplit-head', 'HVAC & mechanical', 'Mini-split wall head 12k BTU', i(32), i(9), i(12), '#f6f6f3', 'miniSplit', '❄️', { wallAlign: true, elev: i(84), tags: 'ductless hvac ac' });
X('minisplit-cond', 'HVAC & mechanical', 'Mini-split condenser', i(32), i(12), i(22), '#e9e8e3', 'acUnit', '❄️', { tags: 'ductless hvac outdoor unit' });
X('supply-reg', 'HVAC & mechanical', 'Supply register 10x6 (ceiling)', i(12), i(8), i(1), '#f3f3f0', 'grille', '🔲', { ceiling: true, tags: 'vent duct air' });
X('return-grille', 'HVAC & mechanical', 'Return grille 20x20', i(22), i(1), i(22), '#f3f3f0', 'grille', '🔲', { wallAlign: true, elev: i(60), tags: 'vent duct air filter' });
X('duct-flex', 'HVAC & mechanical', 'Flex duct 8" · 10\' run', f(10), i(8), i(8), '#c9ccd0', 'duct', '〰️', { ceiling: true, tags: 'hvac air' });
X('duct-trunk', 'HVAC & mechanical', 'Trunk duct 14x8 · 10\' run', f(10), i(14), i(8), '#c9ccd0', 'box', '▭', { ceiling: true, tags: 'hvac air plenum' });
X('thermostat', 'HVAC & mechanical', 'Thermostat', i(4), i(1), i(4), '#f6f6f3', 'plate', '🌡️', { wallAlign: true, elev: i(52), tags: 'hvac smart' });
X('dehumid', 'HVAC & mechanical', 'Whole-house dehumidifier', i(24), i(12), i(16), '#e8e8e2', 'appliance', '💧', { tags: 'hvac humidity' });
X('wh-tank40', 'HVAC & mechanical', 'Water heater 40 gal (tank)', i(20), i(20), i(58), '#f2f2f0', 'cylinder', '🔥', { fp: 'circle', tags: 'plumbing hot water' });
X('wh-tank80', 'HVAC & mechanical', 'Heat-pump water heater 80 gal', i(26), i(26), i(72), '#f2f2f0', 'cylinder', '🔥', { fp: 'circle', tags: 'plumbing hot water hybrid' });
X('wh-tankless-wall', 'HVAC & mechanical', 'Tankless water heater (wall)', i(14), i(10), i(28), '#e8e8e2', 'appliance', '🔥', { wallAlign: true, elev: i(48), tags: 'plumbing hot water on demand' });
X('softener', 'HVAC & mechanical', 'Water softener + brine tank', i(30), i(16), i(48), '#d9d7d0', 'softener', '💧', { tags: 'plumbing water treatment' });
X('wh-filter', 'HVAC & mechanical', 'Whole-house water filter', i(12), i(8), i(24), '#3a6ea5', 'cylinder', '💧', { wallAlign: true, tags: 'plumbing' });
X('attic-hatch', 'HVAC & mechanical', 'Attic access hatch 22x30', i(22), i(30), i(1), '#f3f3f0', 'hatch', '⬜', { ceiling: true, tags: 'scuttle' });
X('attic-stairs', 'HVAC & mechanical', 'Attic pull-down stairs 25x54', i(25), i(54), i(6), '#f3f3f0', 'atticStairs', '🪜', { ceiling: true, tags: 'ladder access' });
// Electrical & safety
X('panel-200', 'Electrical & safety', 'Electric panel 200A', i(14), i(4), i(36), '#c9ccd0', 'panelBox', '⚡', { wallAlign: true, elev: i(42), tags: 'breaker box service' });
X('subpanel', 'Electrical & safety', 'Sub-panel 100A', i(14), i(4), i(24), '#c9ccd0', 'panelBox', '⚡', { wallAlign: true, elev: i(48), tags: 'breaker' });
X('meter', 'Electrical & safety', 'Meter base / main disconnect', i(12), i(5), i(18), '#b9bcbf', 'panelBox', '⚡', { wallAlign: true, elev: i(54), tags: 'service electric' });
X('outlet', 'Electrical & safety', 'Outlet (duplex receptacle)', i(3), i(0.5), i(5), '#f6f6f3', 'outlet', '🔌', { wallAlign: true, elev: i(16), tags: 'receptacle plug' });
X('outlet-gfci', 'Electrical & safety', 'GFCI outlet (kitchen/bath)', i(3), i(0.5), i(5), '#f6f6f3', 'outlet', '🔌', { wallAlign: true, elev: i(42), tags: 'receptacle plug' });
X('outlet-240', 'Electrical & safety', '240V outlet (dryer/range)', i(5), i(0.5), i(5), '#f6f6f3', 'outlet', '🔌', { wallAlign: true, elev: i(16), tags: 'receptacle plug' });
X('switch', 'Electrical & safety', 'Light switch', i(3), i(0.5), i(5), '#f6f6f3', 'plate', '💡', { wallAlign: true, elev: i(46), tags: 'toggle dimmer' });
X('switch3', 'Electrical & safety', '3-way switch (2-gang)', i(5), i(0.5), i(5), '#f6f6f3', 'plate', '💡', { wallAlign: true, elev: i(46), tags: 'toggle dimmer' });
X('smoke', 'Electrical & safety', 'Smoke detector', i(6), i(6), i(2), '#f6f6f3', 'disc', '🚨', { fp: 'circle', ceiling: true, tags: 'alarm fire' });
X('co-smoke', 'Electrical & safety', 'Smoke + CO detector', i(6), i(6), i(2), '#f6f6f3', 'disc', '🚨', { fp: 'circle', ceiling: true, tags: 'alarm carbon monoxide' });
X('doorbell', 'Electrical & safety', 'Video doorbell', i(2), i(1), i(5), '#2d2d2d', 'plate', '🔔', { wallAlign: true, elev: i(48), tags: 'ring camera' });
X('camera', 'Electrical & safety', 'Security camera', i(4), i(6), i(4), '#f2f2f0', 'appliance', '📹', { wallAlign: true, elev: i(96), tags: 'cctv' });
X('lowvolt', 'Electrical & safety', 'Low-voltage / network panel', i(14), i(4), i(30), '#e8e8e2', 'panelBox', '📶', { wallAlign: true, elev: i(36), tags: 'wifi structured wiring' });
X('bath-fan', 'Electrical & safety', 'Bath exhaust fan', i(10), i(10), i(1), '#f3f3f0', 'grille', '🌬️', { ceiling: true, tags: 'vent' });
X('fan-60', 'Lighting', 'Ceiling fan 60"', i(60), i(60), i(14), '#8a6a4a', 'fan', '🌀', { fp: 'circle', ceiling: true });
X('fan-44', 'Lighting', 'Ceiling fan 44" w/ light', i(44), i(44), i(12), '#f2f2f0', 'fan', '🌀', { fp: 'circle', ceiling: true });
X('flush-light', 'Lighting', 'Flush-mount ceiling light', i(14), i(14), i(5), '#f2f2f0', 'flush', '💡', { fp: 'circle', ceiling: true });
X('vanity-light', 'Lighting', 'Vanity light bar 36"', i(36), i(5), i(8), '#cfd3d6', 'fixtureBar', '💡', { wallAlign: true, elev: i(78) });
X('track-light', 'Lighting', 'Track light 8\'', f(8), i(3), i(4), '#2d2d2d', 'fixtureBar', '💡', { ceiling: true });
X('undercab', 'Lighting', 'Under-cabinet LED 36"', i(36), i(2), i(1), '#fafafa', 'box', '💡', { wallAlign: true, elev: i(53) });
X('garage-led', 'Lighting', 'Garage LED shop light 4\'', f(4), i(6), i(3), '#f2f2f0', 'fixtureBar', '💡', { ceiling: true });
X('floor-lamp', 'Lighting', 'Floor lamp', i(14), i(14), i(64), '#2d2d2d', 'floorLamp', '🛋️', { fp: 'circle' });
// Garage
X('opener', 'Garage', 'Garage door opener (ceiling)', i(20), f(10), i(12), '#e8e8e2', 'opener', '🚗', { ceiling: true, tags: 'liftmaster chamberlain' });
X('g-workbench8', 'Garage', 'Workbench 8\'', f(8), i(24), i(36), '#a5835b', 'table', '🔨', { wallAlign: true });
X('g-toolchest', 'Garage', 'Rolling tool chest 41"', i(41), i(24), i(40), '#c0392b', 'toolChest', '🧰', { wallAlign: true });
X('g-rack', 'Garage', 'Overhead storage rack 4x8', f(8), f(4), i(30), '#5c5f63', 'overheadRack', '📦', { ceiling: true });
X('g-shelf', 'Garage', 'Metal shelving 48x18', i(48), i(18), i(72), '#9aa0a6', 'shelving', '🗄️', { wallAlign: true });
X('g-cabinets', 'Garage', 'Garage cabinet wall 10\'', f(10), i(24), i(84), '#9aa0a6', 'tallCab', '🗄️', { wallAlign: true });
X('g-fridge', 'Garage', 'Garage refrigerator', i(30), i(30), i(66), '#e6e6e2', 'fridge', '🧊');
X('g-freezer', 'Garage', 'Chest freezer 7 cu ft', i(38), i(22), i(34), '#f2f2f0', 'appliance', '🧊');
X('g-softener', 'Garage', 'Water softener (garage)', i(30), i(16), i(48), '#d9d7d0', 'softener', '💧', { tags: 'plumbing' });
X('g-utility', 'Garage', 'Utility / laundry sink', i(24), i(22), i(34), '#f2f2f0', 'sinkCab', '🚰');
X('g-car2', 'Garage', 'SUV (for scale)', f(16), f(6.5), f(6), '#6d7a86', 'car', '🚙');
X('g-bikes', 'Garage', 'Bike wall rack (3 bikes)', f(5), i(24), i(48), '#2d2d2d', 'shelving', '🚲', { wallAlign: true });
// Kitchen / dining / living / bedroom / office / bath extras
X('k-trash', 'Cabinets', 'Trash pull-out base 18"', i(18), i(24), i(36), '#e8e2d6', 'drawerBase', '🗑️', { wallAlign: true });
X('k-sinkfarm', 'Cabinets', 'Farmhouse sink base 33"', i(33), i(24), i(36), '#e8e2d6', 'baseCab', '🚰', { wallAlign: true, init: { sink: true } as any });
X('k-bev', 'Appliances', 'Kitchen hood insert 30"', i(30), i(20), i(10), '#cfd3d6', 'appliance', '🔥', { wallAlign: true, elev: i(66) });
X('k-disposal', 'Appliances', 'Trash compactor 15"', i(15), i(24), i(34), '#cfd3d6', 'appliance', '🗑️', { wallAlign: true });
X('d-table8', 'Furniture', 'Dining table 8\' (8 seats)', f(8), i(42), i(30), '#8a6a4a', 'table', '🍽️');
X('d-buffet', 'Furniture', 'Buffet / sideboard 6\'', f(6), i(18), i(34), '#8a6a4a', 'dresser', '🍽️', { wallAlign: true });
X('d-china', 'Furniture', 'China cabinet / hutch', i(48), i(18), i(80), '#8a6a4a', 'armoire', '🍽️', { wallAlign: true });
X('d-barstool', 'Furniture', 'Counter stool', i(17), i(17), i(26), '#5a4a3a', 'stool', '🪑');
X('l-recliner', 'Furniture', 'Recliner', i(36), i(38), i(40), '#6b5b4b', 'recliner', '🛋️');
X('l-ottoman', 'Furniture', 'Ottoman', i(30), i(20), i(17), '#6b5b4b', 'box', '🛋️');
X('l-sidetable', 'Furniture', 'Side / end table', i(22), i(22), i(24), '#8a6a4a', 'table', '🛋️');
X('l-bookcase', 'Furniture', 'Bookcase 36"', i(36), i(12), i(72), '#8a6a4a', 'shelving', '📚', { wallAlign: true });
X('l-media', 'Furniture', 'Media console 72"', i(72), i(18), i(24), '#3d3d3d', 'dresser', '📺', { wallAlign: true });
X('l-tv75', 'Furniture', 'TV 75" (wall-mounted)', i(66), i(3), i(38), '#1d1d1d', 'box', '📺', { wallAlign: true, elev: i(42) });
X('l-rug810', 'Furniture', 'Area rug 8x10', f(10), f(8), i(0.5), '#b9a58a', 'rug', '🟫');
X('l-rug57', 'Furniture', 'Area rug 5x7', f(7), f(5), i(0.5), '#9b8a74', 'rug', '🟫');
X('l-piano', 'Furniture', 'Upright piano', i(58), i(25), i(48), '#1d1d1d', 'piano', '🎹', { wallAlign: true });
X('b-king-cal', 'Furniture', 'California king bed', i(72), i(84), i(24), '#f4f1ea', 'bed', '🛏️');
X('b-bunk', 'Furniture', 'Bunk bed (twin)', i(42), i(80), i(64), '#8a6a4a', 'bunk', '🛏️');
X('b-crib', 'Furniture', 'Crib', i(30), i(54), i(36), '#f2f2f0', 'crib', '🍼');
X('b-armoire', 'Furniture', 'Armoire / wardrobe', i(40), i(22), i(76), '#8a6a4a', 'armoire', '🚪', { wallAlign: true });
X('b-chest', 'Furniture', 'Chest of drawers (tall)', i(36), i(18), i(50), '#8a6a4a', 'dresser', '🗄️', { wallAlign: true });
X('b-bench', 'Furniture', 'Bed bench', i(48), i(16), i(18), '#6b5b4b', 'box', '🛏️');
X('o-desk-l', 'Furniture', 'L-desk 60x60', i(60), i(60), i(30), '#8a6a4a', 'table', '💻');
X('o-chair', 'Furniture', 'Office chair', i(26), i(26), i(42), '#2d2d2d', 'officeChair', '🪑');
X('o-file', 'Furniture', 'File cabinet (2 drawer)', i(15), i(22), i(28), '#9aa0a6', 'dresser', '🗄️');
X('ba-bidet', 'Bathroom', 'Bidet', i(15), i(22), i(15), '#fafafa', 'toilet', '🚽');
X('ba-showerhead', 'Bathroom', 'Shower valve + head', i(10), i(10), i(80), '#cfd3d6', 'shower', '🚿', { wallAlign: true });
X('ba-towel', 'Bathroom', 'Towel bar 24"', i(24), i(3), i(2), '#cfd3d6', 'box', '🧺', { wallAlign: true, elev: i(48) });
X('ba-paper', 'Bathroom', 'Toilet paper holder', i(7), i(3), i(3), '#cfd3d6', 'box', '🧻', { wallAlign: true, elev: i(26) });
X('ba-makeup', 'Bathroom', 'Makeup vanity 30" (sit-down)', i(30), i(21), i(30), '#e8e2d6', 'table', '💄', { wallAlign: true });
X('la-fold', 'Laundry & utility', 'Folding counter 6\' (over W/D)', f(6), i(25), i(1.5), '#d8d4cc', 'box', '🧺', { wallAlign: true, elev: i(38) });
X('la-cabinets', 'Laundry & utility', 'Laundry upper cabinets 6\'', f(6), i(12), i(30), '#e8e2d6', 'upperRun', '🗄️', { wallAlign: true, elev: i(54) });
X('la-ironing', 'Laundry & utility', 'Ironing board cabinet (in-wall)', i(16), i(4), i(60), '#e8e2d6', 'tallCab', '🧺', { wallAlign: true, elev: i(12) });
// outdoors around the house
X('hose-bib', 'Sheds & equipment', 'Hose bib (spigot)', i(4), i(3), i(4), '#b9bcbf', 'hose', '🚰', { wallAlign: true, elev: i(18) });
X('irr-controller', 'Sheds & equipment', 'Irrigation controller', i(10), i(4), i(12), '#7a8a6a', 'panelBox', '💦', { wallAlign: true, elev: i(48), tags: 'sprinkler timer' });
X('rain-barrel', 'Sheds & equipment', 'Rain barrel 55 gal', i(24), i(24), i(36), '#3d5f3d', 'cylinder', '🛢️', { fp: 'circle' });
X('hoop', 'Sheds & equipment', 'Basketball hoop', i(48), i(48), i(120), '#2d2d2d', 'hoop', '🏀');
X('gutter', 'Walls & edging', 'Gutter + downspout 20\'', f(20), i(6), i(6), '#f2f2f0', 'box', '〰️', { elev: f(9), tags: 'seamless aluminum' });
for (const c of CATALOG) if (!c.mset) {
  if (['baseCab', 'sinkCab', 'upperCab', 'tallCab'].includes(c.shape)) c.mset = 'cabinet'; else if (c.shape === 'island') c.mset = c.cat === 'Cabinets' ? 'cabinetDark' : 'stone';
  else if (['fridge', 'range', 'appliance', 'washer'].includes(c.shape) && /Appliances|Laundry/.test(c.cat)) c.mset = 'appliance'; else if (c.shape === 'vanity') c.mset = 'vanity'; else if (['toilet', 'tub'].includes(c.shape)) c.mset = 'fixture';
  else if (c.key === 'counter') c.mset = 'counter'; else if (['poolRect', 'poolOval'].includes(c.shape) || c.key === 'spa') { c.mset = 'poolFinish'; if (c.shape === 'poolRect') { c.shape = 'pool'; c.init = { shape: 'rect' }; } if (c.shape === 'poolOval') { c.shape = 'pool'; c.init = { shape: 'kidney' }; delete c.fp; } }
  else if (c.key === 'pavers' || c.key === 'walkway') c.mset = 'pavers'; else if (c.key === 'slab' || c.key === 'driveway') c.mset = 'concrete'; else if (c.key === 'deck' || c.key === 'dock') c.mset = 'deck'; else if (c.key === 'pergola') c.mset = 'pergola';
  else if (c.key === 'fence' || c.key === 'gate') { c.mset = 'fenceVinyl'; c.lotAlign = true; } else if (c.key === 'fence-alum') { c.mset = 'fenceAlum'; c.lotAlign = true; } else if (c.key === 'cage') c.mset = 'screen'; else if (c.key === 'sod') c.mset = 'sod'; else if (c.key === 'mulch') c.mset = 'mulch'; else if (c.key === 'rock') c.mset = 'rock';
  else if (c.key === 'shed') c.mset = 'shed'; else if (c.key === 'okitchen') { c.mset = 'stone'; c.shape = 'okitchen'; } else if (c.key === 'seawall') c.lotAlign = true;
}

// search synonyms: things people type that aren't in the item names
X('printer', 'Furniture', 'Printer / copier stand', i(24), i(20), i(30), '#d9dbdd', 'box', '🖨️', { tags: 'printer copier office scanner fax' });
X('printer-big', 'Furniture', 'Office copier (floor) 30"', i(30), i(26), i(40), '#c9ccd0', 'box', '🖨️', { tags: 'printer copier office' });
// ---- Dec 11: retaining walls + everyday items that were missing ----
X('ret-block', 'Walls & edging', 'Segmental block retaining wall 3\' · 16\'', f(16), i(12), f(3), '#a39c90', 'retBlock', '🧱', { mset: 'wallBlock', lotAlign: true, tags: 'retaining block wall segmental keystone allan versa-lok' });
X('ret-stone', 'Walls & edging', 'Natural stone retaining wall 2\' · 12\'', f(12), i(18), f(2), '#a59b8a', 'retStone', '🪨', { finish: 'stone', tags: 'retaining stone wall boulder dry stack fieldstone' });
X('ret-timber', 'Walls & edging', 'Timber retaining wall 2\' · 12\'', f(12), i(8), f(2), '#7a5a3c', 'retTimber', '🪵', { finish: 'wood', tags: 'retaining timber wall landscape tie wood sleeper' });
X('ret-tier', 'Walls & edging', 'Tiered garden retaining wall (2 steps) 16\'', f(16), i(36), f(3), '#a39c90', 'retTier', '🧱', { finish: 'stone', tags: 'retaining tiered terrace curved garden wall planter' });
X('ret-curve', 'Walls & edging', 'Curved retaining wall 18" · 10\'', f(10), f(3), i(18), '#b0a898', 'retCurve', '🧱', { fp: 'arc', mset: 'wallBlock', tags: 'retaining curved block wall garden border' });
X('seat-wall-cap', 'Walls & edging', 'Masonry seating wall w/ coping 20" · 12\'', f(12), i(16), i(20), '#e8e2d6', 'wallCap', '🪑', { mset: 'wallBlock', tags: 'seat wall seating masonry coping cap bench wall' });
X('cap-wall', 'Walls & edging', 'Cap / coping wall 30" · 10\'', f(10), i(12), i(30), '#d9d2c4', 'wallCap', '🧱', { mset: 'wallBlock', tags: 'cap coping knee wall pony wall' });
X('planter-bed', 'Walls & edging', 'Masonry planter bed 3x8', f(8), f(3), i(24), '#d9d2c4', 'raisedBed', '🌷', { tags: 'planter bed box flower garden' });
X('boulder', 'Trees & shrubs', 'Landscape boulder 3\'', f(3), f(2.5), f(2), '#8d877c', 'rocks', '🪨', { finish: 'stone', tags: 'boulder rock stone accent' });
X('french-drain', 'Ground cover', 'French drain / gravel swale 2x30', f(30), f(2), i(1), '#b9b2a6', 'slab', '💧', { tags: 'french drain swale gravel drainage ditch' });
X('catch-basin', 'Ground cover', 'Catch basin / drain grate 2x2', f(2), f(2), i(2), '#4a4d50', 'box', '🕳️', { tags: 'catch basin drain grate storm inlet drainage' });
X('solar-array', 'Sheds & equipment', 'Solar panels (roof array) 10x16', f(16), f(10), i(2), '#1f2a3a', 'box', '☀️', { elev: f(10), tags: 'solar panel pv photovoltaic roof array' });
X('out-shower', 'Patio furniture', 'Outdoor shower', i(36), i(36), f(7.5), '#b9c2c9', 'shower', '🚿', { tags: 'outdoor shower rinse beach pool shower' });
X('ac-pad', 'Sheds & equipment', 'AC condenser on pad', i(36), i(36), i(34), '#d9dbdd', 'acUnit', '❄️', { tags: 'ac condenser air conditioner hvac compressor outdoor unit' });
X('curtains', 'Furniture', 'Curtains / drapes 6\' wide', f(6), i(6), f(8), '#e9e3d8', 'box', '🪟', { tags: 'curtain drapes window treatment' });
X('blinds', 'Furniture', 'Blinds / shades 3\' wide', f(3), i(3), f(4), '#f2efe8', 'box', '🪟', { elev: f(3), tags: 'blinds shades window treatment roller' });
X('shower-glass', 'Bathroom', 'Frameless shower glass panel 4\'', f(4), i(1), f(6.5), '#bcd7e6', 'box', '🚿', { finish: 'glass', tags: 'shower glass enclosure door frameless' });
X('shower-niche', 'Bathroom', 'Shower niche 12x24', i(12), i(4), i(24), '#e9e5de', 'box', '🧴', { elev: f(4), tags: 'shower niche shelf recessed' });
X('mantel', 'Furniture', 'Fireplace mantel 6\'', f(6), i(10), i(6), '#6b4a32', 'box', '🔥', { elev: f(4.5), finish: 'wood', tags: 'fireplace mantel mantle shelf' });
X('garage-shelf', 'Garage', 'Garage shelving 6\'', f(6), i(24), f(6), '#8a8f94', 'box', '🗄️', { tags: 'garage shelving shelves storage rack' });
for (const c of CATALOG) { if (c.cat === 'Lighting' || c.cat === 'Outdoor lighting') c.tags = ((c as any).tags || '') + ' light fixture lamp luminaire lighting'; if (c.key === 'l-bookcase') c.tags = ((c as any).tags || '') + ' bookshelf bookshelves shelf shelves library'; }


// ---------- Dec 12: more yard + house items (each has its own 3D builder) ----------
X('agave', 'Trees & shrubs', 'Agave / succulent cluster 3\'', f(3), f(3), f(2.5), '#7fa39a', 'agave', '🌵', { fp: 'circle', tags: 'succulent cactus xeriscape aloe yucca drought' });
X('boxwood-row', 'Trees & shrubs', 'Boxwood hedge row 12\'', f(12), f(2), f(3), '#355e2b', 'hedgeRow', '🌳', { tags: 'privacy hedge row boxwood clipped green wall' });
X('olive', 'Trees & shrubs', 'Olive tree 12\'', f(9), f(9), f(12), '#8a9a6b', 'olive', '🫒', { fp: 'circle', tags: 'fruit tree mediterranean' });
X('lava-bed', 'Ground cover', 'Lava rock bed 4x16', f(16), f(4), i(3), '#7a3b2c', 'rockBed', '🌋', { tags: 'red rock volcanic landscape stone' });
X('dry-creek', 'Ground cover', 'Dry creek bed 24\'', f(24), f(5), i(10), '#9b948a', 'dryCreek', '🏞️', { tags: 'river rock drainage swale boulders' });
X('flagstone', 'Patios & paths', 'Flagstone patio pad 12x12', f(12), f(12), i(3), '#b7a58c', 'flagstone', '🪨', { finish: 'stone', tags: 'natural stone pavers patio' });
X('trav-pad', 'Patios & paths', 'Travertine paver pad 8x8', f(8), f(8), i(2), '#e3d6bf', 'slab', '⬜', { finish: 'stone', tags: 'travertine pavers ivory pad' });
X('obar-stools', 'Outdoor kitchen & fire', 'Outdoor bar island + 4 stools 8\'', f(8), i(48), i(42), '#c9b9a0', 'barIsland', '🍹', { finish: 'stone', tags: 'outdoor bar island stools counter' });
X('smoker', 'Outdoor kitchen & fire', 'Offset smoker station 5\'', f(5), i(30), i(52), '#2b2b2b', 'smoker', '🍖', { finish: 'metal', tags: 'bbq barbecue smoker grill station' });
X('patio-heater', 'Outdoor kitchen & fire', 'Patio heater', i(32), i(32), i(88), '#8a8f94', 'heater', '🔥', { fp: 'circle', finish: 'metal', tags: 'propane mushroom heater' });
X('koi-pond', 'Pools & spas', 'Rock waterfall / koi pond 10x8', f(10), f(8), f(3), '#8b8378', 'koiPond', '🐟', { tags: 'water feature fish pond waterfall boulders' });
X('pergola-lights', 'Pergolas & gazebos', 'Pergola with string lights 12x16', f(16), f(12), f(9), '#9a7b5a', 'pergolaLit', '✨', { finish: 'wood', tags: 'pergola cafe bistro string lights' });
X('cabana-curtain', 'Patio furniture', 'Poolside cabana w/ curtains 9x9', f(9), f(9), f(8), '#e9e3d6', 'cabanaCurtain', '⛱️', { tags: 'cabana daybed curtains resort' });
X('lounge-set', 'Patio furniture', 'Lounger pair + umbrella', f(7), f(8), f(8), '#f5f5f5', 'loungeSet', '🏖️', { tags: 'chaise loungers umbrella pool set' });
X('pilings', 'Decks & docks', 'Dock pilings (8)', f(24), f(8), f(9), '#6d5a45', 'pilings', '🪵', { tags: 'dock piles posts marine seawall' });
X('entry-pillars', 'Fences & gates', 'Entry pillars + iron gate 16\'', f(16), i(24), f(6), '#cfc6b6', 'entryPillars', '🏛️', { finish: 'stone', tags: 'driveway entrance gate columns lights' });
X('apron-sink', 'Cabinets', 'Farmhouse apron sink base 36"', i(36), i(24), i(36), '#f2efe8', 'apronSink', '🚰', { wallAlign: true, mset: 'cabinet', tags: 'farm sink apron front kitchen' });
X('bev-center', 'Cabinets', 'Built-in wine bar / beverage center 6\'', f(6), i(24), i(84), '#3d4a57', 'bevCenter', '🍷', { wallAlign: true, tags: 'wine fridge coffee bar beverage dry bar' });
X('nook', 'Furniture', 'Breakfast nook banquette 6x5', f(6), f(5), i(38), '#e8e2d6', 'nook', '🥐', { wallAlign: true, tags: 'banquette bench booth dining corner' });
X('media-wall', 'Furniture', 'Media wall built-in + 65" TV 10\'', f(10), i(16), f(8), '#e8e2d6', 'mediaWall', '📺', { wallAlign: true, tags: 'entertainment center tv console built in shelves' });
X('bookwall', 'Closets & storage', 'Built-in bookshelf wall 8\'', f(8), i(14), f(8), '#f0ece4', 'bookWall', '📚', { wallAlign: true, tags: 'library shelves bookcase built in' });
X('office-desk', 'Furniture', 'Home office desk setup 5\'', i(60), i(30), i(30), '#8a6a4a', 'officeDesk', '💻', { finish: 'wood', tags: 'office workstation monitor chair' });
X('bunk', 'Furniture', 'Bunk bed twin/twin', i(42), i(80), i(66), '#e8e2d6', 'bunk', '🛏️', { wallAlign: true, tags: 'kids bunk beds ladder' });
X('closet-island', 'Closets & storage', 'Walk-in closet island 4x2', f(4), f(2), i(36), '#f0ece4', 'closetIsland', '👔', { tags: 'closet island drawers dresser' });
X('shower-bench', 'Bathroom', 'Walk-in shower w/ bench + rain head 6x4', f(6), f(4), i(84), '#e8e4dc', 'showerBench', '🚿', { wallAlign: true, tags: 'rain shower head bench curbless tile' });
X('lit-mirror', 'Bathroom', 'Backlit vanity mirror 48x36', i(48), i(1.5), i(36), '#fff1cf', 'litMirror', '🪞', { elev: i(42), wallAlign: true, tags: 'led mirror lighted vanity' });
X('towel-warmer', 'Bathroom', 'Towel warmer', i(20), i(4), i(32), '#cfd3d6', 'towelWarmer', '🧖', { elev: i(18), wallAlign: true, finish: 'metal', tags: 'heated towel rack' });
X('laundry-center', 'Laundry & utility', 'Laundry stack + folding counter 6\'', f(6), i(30), i(84), '#e8e2d6', 'laundryCenter', '🧺', { wallAlign: true, tags: 'folding table hanging rod laundry room' });
X('lockers', 'Closets & storage', 'Mudroom lockers + bench 6\'', f(6), i(18), i(80), '#3f5b6b', 'lockers', '🎒', { wallAlign: true, tags: 'mud room cubbies hooks drop zone bench' });
X('ceil-beams', 'Headers & beams', 'Ceiling wood beams (set) 14x12', f(14), f(12), i(8), '#7a5a3a', 'ceilBeams', '🪵', { ceiling: true, finish: 'wood', tags: 'faux beams exposed rustic ceiling' });
X('shiplap', 'Stairs & structure', 'Shiplap / wainscot accent panel 10\'', f(10), i(0.75), i(42), '#f4f1ea', 'shiplap', '🟫', { wallAlign: true, tags: 'wainscoting board batten accent wall panel' });
X('barn-door', 'Stairs & structure', 'Sliding barn door 36"', i(38), i(4), i(84), '#8a6a4a', 'barnDoor', '🚪', { wallAlign: true, finish: 'wood', tags: 'barn door slider rustic track' });
X('can-grid', 'Lighting', 'Recessed light grid 15x15 (9)', f(15), f(15), i(1), '#fffbe6', 'canGrid', '💡', { ceiling: true, tags: 'can lights pot lights layout grid' });
export const CAT_BY_KEY: Record<string, CatItem> = Object.fromEntries(CATALOG.map(c => [c.key, c]));
export const OPENING_BY_KEY: Record<string, OpeningItem> = Object.fromEntries(OPENINGS.map(c => [c.key, c]));
export const CATEGORIES = [...CAT_GROUPS.Indoor, ...CAT_GROUPS.Outdoor];

export const FINISHES: Record<string, { label: string; rough: number; metal: number; opacity?: number }> = {
  matte: { label: 'Matte / paint', rough: 0.9, metal: 0 },
  satin: { label: 'Satin', rough: 0.55, metal: 0 },
  gloss: { label: 'Gloss', rough: 0.2, metal: 0 },
  wood: { label: 'Wood', rough: 0.7, metal: 0 },
  stone: { label: 'Stone / concrete', rough: 0.95, metal: 0 },
  metal: { label: 'Stainless / metal', rough: 0.35, metal: 0.8 },
  glass: { label: 'Glass', rough: 0.05, metal: 0, opacity: 0.35 },
};

/** Common paint colors (generic names; approximate) and cabinet/material colors. */
export const PAINTS: { name: string; hex: string }[] = [
  { name: 'Pure white', hex: '#f4f3ee' }, { name: 'Alabaster', hex: '#ede6d6' }, { name: 'Agreeable gray', hex: '#d1cbc1' }, { name: 'Repose gray', hex: '#c2bdb2' },
  { name: 'Accessible beige', hex: '#d1c7b8' }, { name: 'Sea salt', hex: '#cdd3c7' }, { name: 'Pale oak', hex: '#ddd4c6' }, { name: 'Revere pewter', hex: '#ccc5b6' },
  { name: 'Coastal blue', hex: '#8fb3c9' }, { name: 'Sage green', hex: '#a3ad94' }, { name: 'Hale navy', hex: '#3d4855' }, { name: 'Tricorn black', hex: '#2b2b2b' },
  { name: 'Iron ore', hex: '#434341' }, { name: 'Terracotta', hex: '#c06a4b' }, { name: 'Butter yellow', hex: '#f1dc9b' }, { name: 'Blush', hex: '#e7c9bf' },
  { name: 'Oak', hex: '#b98a5a' }, { name: 'Walnut', hex: '#6b4a32' }, { name: 'Espresso', hex: '#3e2c22' }, { name: 'Stainless', hex: '#c9ccd0' },
];

// ---- names that carry a size ("Pool 14x28 rectangle", 'Base cabinet 36"') follow the item's real size unless the user renamed it ----
const FT_ = 0.3048, IN_ = 0.0254;
const numFmt = (n: number) => (Math.abs(n - Math.round(n)) < 0.01 ? String(Math.round(n)) : n.toFixed(1).replace(/\.0$/, ''));
/** The catalog name with its size tokens rewritten for this size (w, d in meters). Returns the template unchanged when nothing in it is a size. */
export function sizedName(it: { name: string; w: number; d: number }, w: number, d: number): string {
  let n = it.name; const near = (a: number, b: number) => Math.abs(a - b) < 0.6;
  n = n.replace(/(\d+(?:\.\d+)?)\s*x\s*(\d+(?:\.\d+)?)(?!\s*[x\d])/i, (m, a, b) => { const A = +a, B = +b;
    for (const [u, k] of [[FT_, 'ft'], [IN_, 'in']] as const) { if (near(it.w / u, A) && near(it.d / u, B)) return `${numFmt(w / u)}x${numFmt(d / u)}`; if (near(it.d / u, A) && near(it.w / u, B)) return `${numFmt(d / u)}x${numFmt(w / u)}`; void k; }
    return m; });
  n = n.replace(/(\d+(?:\.\d+)?)"/g, (m, a) => (near(it.w / IN_, +a) ? numFmt(w / IN_) + '"' : m));
  n = n.replace(/(\d+(?:\.\d+)?)'(?!\d|\s*x)/g, (m, a) => (near(it.w / FT_, +a) ? numFmt(w / FT_) + "'" : m));
  return n;
}
/** Call after any resize / typed size. Renames only if the current name is still the automatic one. */
export function syncSizeName(o: { kind: string; name: string; w: number; d: number; [k: string]: any }) {
  const it = CAT_BY_KEY[o.kind]; if (!it) return false; const auto = o.name === it.name || (o.autoName && o.name === o.autoName); if (!auto) return false;
  const n = sizedName(it, o.w, o.d); o.autoName = n; if (n === o.name) return false; o.name = n; return true;
}

// search synonyms (Dec 11)
const SYN: [RegExp, string][] = [[/ret-|retain|seat-wall|garden-wall|cap-wall/, 'retaining block wall seat wall'], [/palm/, 'palm tree tropical'], [/shower/, 'shower bath'], [/fan/, 'fan ceiling fan'], [/light|lamp|sconce|pendant|recessed/, 'light lighting'], [/^ac|condenser|hvac|mini-split/, 'ac air conditioner hvac'], [/fence|gate/, 'fence gate privacy'], [/hedge|shrub|bush/, 'hedge shrub bush privacy'], [/tub/, 'tub bathtub bath'], [/vanity/, 'vanity sink bathroom'], [/sofa|couch|sectional|loveseat|settee/, 'sofa couch settee'], [/tv|media/, 'tv stand media console entertainment'], [/grass|sod|lawn|turf/, 'lawn grass sod turf yard'], [/^ac|condenser|mini-split/, 'a/c ac']];
{ const seen = new Set<string>(); for (let i = CATALOG.length - 1; i >= 0; i--) { if (seen.has(CATALOG[i].key)) CATALOG.splice(i, 1); else seen.add(CATALOG[i].key); } } // one entry per key
for (const c of CATALOG) { const k = c.key + ' ' + c.name.toLowerCase(); for (const [re, t] of SYN) if (re.test(k)) c.tags = ((c as any).tags || '') + ' ' + t; }
