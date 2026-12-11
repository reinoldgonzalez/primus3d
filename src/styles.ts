/** One-click style presets (RoomSketcher-style "restyle"): walls, floors, cabinets, furniture accents, roof, pavers and light mood.
 *  Values are written into the model (undoable, saved, shared); the user can still change anything afterwards. */
import { Project } from './model';
import { CAT_BY_KEY } from './catalog';

export interface StylePreset { key: string; name: string; swatch: string[]; wall: string; floor: string; floorTint: Record<string, string>; cabinet: string; textile: string; woodAccent: string; roof: string; paver?: string; mood: 'day' | 'golden' | 'evening'; exposure: number }
export const STYLES: StylePreset[] = [
  { key: 'japandi', name: 'Japandi', swatch: ['#e8e1d6', '#c9a77f', '#2b2724'], wall: '#ece6dc', floor: 'wood', floorTint: { wood: '#efd3ad', lvp: '#e2c9a6' }, cabinet: '#c9a77f', textile: '#d9d2c5', woodAccent: '#5b4332', roof: '#4a4a48', mood: 'day', exposure: 1.02 },
  { key: 'coastal', name: 'Florida Coastal', swatch: ['#fbfaf7', '#e7dcc6', '#9cc9bf'], wall: '#fbfaf7', floor: 'tile', floorTint: { tile: '#efe6d4', travertine: '#f2e8d6', pavers: '#f3e3cf' }, cabinet: '#f4f2ec', textile: '#cfe3dc', woodAccent: '#c8b79a', roof: '#ebe8e1', paver: 'travertine', mood: 'day', exposure: 1.12 },
  { key: 'warm', name: 'Warm Modern', swatch: ['#e3dcd2', '#d8c3a5', '#3a3a3c'], wall: '#e3dcd2', floor: 'wood', floorTint: { wood: '#f2dab6', lvp: '#e6cfae' }, cabinet: '#d4bd9b', textile: '#bfb3a3', woodAccent: '#3a3a3c', roof: '#3c3d40', mood: 'golden', exposure: 1.0 },
  { key: 'farmhouse', name: 'Modern Farmhouse', swatch: ['#f6f2ea', '#9a7350', '#1f1f1f'], wall: '#f6f2ea', floor: 'darkwood', floorTint: { darkwood: '#b08660', wood: '#c79a6c' }, cabinet: '#f2efe8', textile: '#d8d0c2', woodAccent: '#6b4a32', roof: '#2b2b2b', mood: 'day', exposure: 1.05 },
];
export const STYLE_BY_KEY = Object.fromEntries(STYLES.map(s => [s.key, s]));
const INDOOR_FLOOR = new Set(['tile', 'wood', 'lvp', 'darkwood', 'marble', 'graytile', 'carpet']);
/** Apply inside store.mutate. */
export function applyStyle(P: Project, key: string) {
  const S = STYLE_BY_KEY[key]; if (!S) return;
  for (const w of P.walls) w.color = S.wall;
  for (const r of P.rooms) { if (!r.outdoor && INDOOR_FLOOR.has(r.floor) && !/bath|laundry|garage|porch|lanai/i.test(r.name)) r.floor = S.floor; if (r.outdoor && S.paver && (r.floor === 'pavers' || r.floor === 'travertine')) r.floor = S.paver; }
  for (const o of P.objects) { const it = CAT_BY_KEY[o.kind]; if (!it) continue; const sh = it.shape || ''; const nm = (o.name + ' ' + o.kind).toLowerCase();
    if (/cab|island|vanity|pantry/.test(sh + ' ' + nm) && !/sink$|range|fridge|oven|dish/.test(o.kind)) o.color = S.cabinet;
    else if (it.cat === 'Furniture' || /sofa|sectional|chair|bed|ottoman|loveseat/.test(nm)) { if (/sofa|sectional|chair|bed|ottoman|loveseat|rug/.test(nm)) o.color = S.textile; else if (/table|desk|dresser|shelf|bookcase|nightstand|tv|console|bench|cabinet/.test(nm)) o.color = S.woodAccent; } }
  if ((P as any).roof) (P as any).roof.color = S.roof;
  (P as any).style = { key: S.key, mood: S.mood, exposure: S.exposure, roof: S.roof };
}
export function styleTint(P: Project, floor: string): string | undefined { const k = (P as any).style?.key; return k ? STYLE_BY_KEY[k]?.floorTint[floor] : undefined; }
