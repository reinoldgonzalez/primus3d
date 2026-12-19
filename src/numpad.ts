/** Touch-friendly inline feet/inches numpad for mobile dimension entry (avoids OS keyboard covering half the plan). */
import { h } from './ui';

export interface NumpadOpts {
  title?: string;
  value?: string;
  onApply: (v: string) => void;
  onCancel?: () => void;
}

export function closeNumpad() { document.getElementById('numpad')?.remove(); }

export function openNumpad(opts: NumpadOpts) {
  closeNumpad();
  let cur = (opts.value || '').trim();
  const disp = h('div', { class: 'np-disp', 'aria-live': 'polite' }, cur || '0\' 0"') as HTMLElement;
  const sync = () => { disp.textContent = cur || '0\' 0"'; disp.classList.toggle('empty', !cur); };
  const press = (k: string) => {
    if (k === 'Clear') { cur = ''; sync(); return; }
    if (k === '←') { cur = cur.slice(0, -1); sync(); return; }
    if (k === '✓') { const out = cur.trim(); closeNumpad(); if (out) opts.onApply(out); else opts.onCancel?.(); return; }
    if (k === '½') { cur += cur && !cur.endsWith(' ') && !cur.endsWith("'") ? ' 1/2"' : '1/2"'; sync(); return; }
    if (k === "'") { if (!cur.includes("'")) cur += "' "; sync(); return; }
    if (k === '"') { if (!cur.endsWith('"')) cur += '"'; sync(); return; }
    cur += k; sync();
  };
  const rows = [
    ['1', '2', '3', "'"],
    ['4', '5', '6', '"'],
    ['7', '8', '9', '½'],
    ['Clear', '0', '←', '✓'],
  ];
  const grid = h('div', { class: 'np-grid' });
  for (const r of rows) for (const k of r) {
    const cls = 'np-k' + (k === '✓' ? ' ok' : k === 'Clear' || k === '←' ? ' act' : k === "'" || k === '"' || k === '½' ? ' unit' : '');
    grid.append(h('button', { type: 'button', class: cls, 'aria-label': k === '←' ? 'Backspace' : k === '✓' ? 'Apply' : k, onclick: () => press(k) }, k));
  }
  const pad = h('div', { id: 'numpad', role: 'dialog', 'aria-label': opts.title || 'Feet and inches keypad' },
    h('div', { class: 'np-head' },
      h('span', { class: 'np-title' }, opts.title || 'Length (ft / in)'),
      disp,
      h('button', { type: 'button', class: 'btn', 'aria-label': 'Close keypad', onclick: () => { closeNumpad(); opts.onCancel?.(); } }, '✕')),
    grid);
  document.body.append(pad);
  sync();
}
