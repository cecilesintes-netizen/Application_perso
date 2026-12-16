// Briques d'interface : icônes, barres, batteries, graphiques, messages, fenêtres.
import { esc, money, round2 } from './utils.js';
import { FAMILIES, S } from './store.js';

/* ---------------- Icônes (traits simples) ---------------- */
const P = {
  home: '<path d="M4 11l8-7 8 7v9a1 1 0 0 1-1 1h-5v-6h-4v6H5a1 1 0 0 1-1-1z"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  budget: '<path d="M5 20V10M12 20V4M19 20v-7"/>',
  more: '<circle cx="6" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="18" cy="12" r="1.6"/>',
  target: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="0.8"/>',
  plane: '<path d="M3 13l18-7-7 18-2-8z"/>',
  car: '<path d="M5 16V11l2-5h10l2 5v5M5 16h14M7 16v2M17 16v2"/><circle cx="8" cy="13" r="1"/><circle cx="16" cy="13" r="1"/>',
  house: '<path d="M4 11l8-7 8 7M6 10v10h12V10"/>',
  shield: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"/>',
  gift: '<rect x="4" y="9" width="16" height="11" rx="1"/><path d="M12 9v11M4 13h16M12 9c-2-4-6-3-5 0M12 9c2-4 6-3 5 0"/>',
  heart: '<path d="M12 20s-7-4.5-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.5-7 10-7 10z"/>',
  school: '<path d="M3 9l9-5 9 5-9 5zM7 11v5c3 2 7 2 10 0v-5"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
};
export const GOAL_ICONS = ['target', 'shield', 'plane', 'car', 'house', 'gift', 'heart', 'school'];
export function icon(name, size = 22, stroke = 'currentColor', width = 2) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${stroke}" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[name] || P.target}</svg>`;
}

/* ---------------- Petits éléments ---------------- */
export const amountClass = (n) => (n < 0 ? 'neg' : '');
export function bar(ratio, color) {
  const w = Math.max(0, Math.min(1, ratio || 0)) * 100;
  const c = color || (ratio >= 1 ? 'var(--red)' : ratio >= 0.8 ? 'var(--orange)' : 'var(--blue)');
  return `<span class="bar"><span style="width:${w.toFixed(1)}%;background:${c}"></span></span>`;
}
export function battery(ratio, color = 'var(--teal)', cells = 10) {
  const n = Math.round(Math.max(0, Math.min(1, ratio || 0)) * cells);
  return `<div class="battery" role="img" aria-label="${Math.round((ratio || 0) * 100)} %"><div class="cells">${Array.from({ length: cells }, (_, i) => `<span${i < n ? ` style="background:${color}"` : ''}></span>`).join('')}</div><div class="tip"></div></div>`;
}
export function battColor(ratio) {
  return ratio >= 1 ? '#00A886' : ratio >= 0.5 ? '#E8692A' : '#D92D20';
}
export function vbattery(label, ratio, future = false, amountText = '') {
  const h = Math.max(0, Math.min(1, ratio || 0)) * 100;
  return `<div class="vbatt${future ? ' future' : ''}"><div class="cap"></div><div class="body">${future ? '' : `<span style="height:calc(${h.toFixed(0)}% - 6px);background:${battColor(ratio)}"></span>`}</div><b>${future ? '—' : Math.round((ratio || 0) * 100) + ' %'}</b><span>${esc(label)}</span>${amountText ? `<span>${esc(amountText)}</span>` : ''}</div>`;
}
export function catDot(cat) {
  const f = FAMILIES[cat?.family] || FAMILIES.extra;
  return `<i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:${f.color};margin-right:6px"></i>`;
}
export const catName = (id) => (S.get('category', id) || {}).name || 'Sans catégorie';
export const accName = (id) => (S.get('account', id) || {}).name || '—';
export function topbar(title, { back = '#/', right = '' } = {}) {
  return `<div class="topbar"><a class="back" href="${back}" data-back aria-label="Retour">‹</a><h1>${esc(title)}</h1><div>${right}</div></div>`;
}
export function seg(name, options, value) {
  return `<div class="seg" role="group" data-seg="${name}">${options
    .map(([v, l]) => `<button type="button" data-v="${esc(v)}" aria-pressed="${String(v) === String(value)}">${esc(l)}</button>`)
    .join('')}</div>`;
}
export function chips(name, options, value) {
  return `<div class="chips" role="group" data-chips="${name}">${options
    .map(([v, l]) => `<button type="button" class="chip" data-v="${esc(v)}" aria-pressed="${String(v) === String(value)}">${l}</button>`)
    .join('')}</div>`;
}
/** Active les groupes de boutons (un seul choisi) et renvoie la valeur choisie via data-value. */
export function bindChoices(root, onChange = () => {}) {
  root.querySelectorAll('[data-seg],[data-chips]').forEach((g) => {
    g.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-v]');
      if (!b) return;
      g.querySelectorAll('button[data-v]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      g.dataset.value = b.dataset.v;
      onChange(g.dataset.seg || g.dataset.chips, b.dataset.v);
    });
    const on = g.querySelector('button[aria-pressed="true"]');
    if (on) g.dataset.value = on.dataset.v;
  });
}
export const choice = (root, name) => {
  const g = root.querySelector(`[data-seg="${name}"],[data-chips="${name}"]`);
  return g ? g.dataset.value : undefined;
};
export function options(list, value, empty = null) {
  return (empty ? `<option value="">${esc(empty)}</option>` : '') + list.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(value) ? ' selected' : ''}>${esc(l)}</option>`).join('');
}
export function categoryOptions(type, value) {
  const fams = type === 'income' ? ['revenu'] : ['survie', 'optionnel', 'culture', 'extra'];
  return fams
    .map((f) => `<optgroup label="${FAMILIES[f].label}">${S.categories(f).map((c) => `<option value="${c.id}"${c.id === value ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</optgroup>`)
    .join('');
}

/* ---------------- Graphiques SVG ---------------- */
function niceMax(v) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
}
/**
 * Courbes : series = [{ points:[{x,y}], color, dash, width, area }]
 * x de 0 à n-1. Renvoie un SVG responsive.
 */
export function lineChart({ series, n, labels = [], height = 170, zero = false, yFormat = (v) => money(v, true), markers = [] }) {
  const W = 340;
  const H = height;
  const L = 8;
  const R = 8;
  const T = 12;
  const B = 22;
  const ys = series.flatMap((s) => s.points.map((p) => p.y));
  let min = Math.min(0, ...ys);
  let max = Math.max(...ys, 1);
  if (!zero) min = Math.min(...ys, 0);
  max = niceMax(max);
  if (min < 0) min = -niceMax(-min);
  const x = (i) => L + ((W - L - R) * i) / Math.max(1, n - 1);
  const y = (v) => T + ((H - T - B) * (max - v)) / (max - min || 1);
  let out = `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img">`;
  // lignes de repère
  for (const v of [max, (max + min) / 2, min]) {
    out += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" stroke="#EEF0F3"/>`;
    out += `<text x="${W - R}" y="${y(v) - 3}" font-size="10" fill="#5B6270" text-anchor="end">${esc(yFormat(v))}</text>`;
  }
  if (min < 0) out += `<line x1="${L}" x2="${W - R}" y1="${y(0)}" y2="${y(0)}" stroke="#D92D20" stroke-dasharray="3 3"/>`;
  for (const s of series) {
    if (!s.points.length) continue;
    const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.x).toFixed(1)},${y(p.y).toFixed(1)}`).join(' ');
    if (s.area) {
      const a = d + ` L${x(s.points[s.points.length - 1].x).toFixed(1)},${y(Math.max(min, 0))} L${x(s.points[0].x).toFixed(1)},${y(Math.max(min, 0))} Z`;
      out += `<path d="${a}" fill="${s.color}" opacity="0.12"/>`;
    }
    out += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${s.width || 2.5}" stroke-linecap="round" stroke-linejoin="round"${s.dash ? ` stroke-dasharray="${s.dash}"` : ''}/>`;
  }
  for (const m of markers) out += `<circle cx="${x(m.x)}" cy="${y(m.y)}" r="4.5" fill="${m.color}" stroke="#fff" stroke-width="2"/>`;
  labels.forEach((l, i) => {
    if (l) out += `<text x="${x(i)}" y="${H - 6}" font-size="10" fill="#5B6270" text-anchor="${i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'}">${esc(l)}</text>`;
  });
  return out + '</svg>';
}
export function sparkline(values, color = '#00A886', w = 90, h = 28) {
  if (values.length < 2) return '';
  const max = Math.max(...values, 1);
  const min = Math.min(...values, 0);
  const pts = values.map((v, i) => `${((w - 4) * i) / (values.length - 1) + 2},${(h - 3 - ((h - 6) * (v - min)) / (max - min || 1)).toFixed(1)}`);
  return `<svg width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts.join(' ')}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}
/** Barres groupées (ex. revenus / dépenses par mois). */
export function columns(groups, colors, { selected = null, act = '' } = {}) {
  const max = niceMax(Math.max(1, ...groups.flatMap((g) => g.values)));
  return `<div class="cols">${groups
    .map(
      (g, i) =>
        `<button type="button" class="col" ${act ? `data-act="${act}" data-i="${i}"` : ''} aria-label="${esc(g.title || g.label)}" style="${selected === i ? 'background:#F1F3F6;border-radius:6px' : ''}">${g.values
          .map((v, j) => `<span style="height:${((Math.max(0, v) / max) * 100).toFixed(1)}%;background:${colors[j]}"></span>`)
          .join('')}</button>`,
    )
    .join('')}</div><div class="cols-labels">${groups.map((g) => `<span>${esc(g.label)}</span>`).join('')}</div>`;
}

/* ---------------- Messages et fenêtres ---------------- */
export function toast(msg, error = false) {
  let box = document.querySelector('.toasts');
  if (!box) {
    box = document.createElement('div');
    box.className = 'toasts';
    box.setAttribute('role', 'status');
    document.body.appendChild(box);
  }
  const t = document.createElement('div');
  t.className = 'toast' + (error ? ' error' : '');
  t.textContent = msg;
  box.appendChild(t);
  setTimeout(() => t.remove(), error ? 5000 : 2600);
}
/** Fenêtre qui monte du bas de l'écran. `build(root, close)` remplit et branche le contenu. */
export function sheet(html, build = () => {}) {
  return new Promise((resolve) => {
    const back = document.createElement('div');
    back.className = 'dialog-back';
    back.innerHTML = `<div class="dialog" role="dialog" aria-modal="true">${html}</div>`;
    document.body.appendChild(back);
    const close = (v) => {
      back.remove();
      resolve(v);
    };
    back.addEventListener('click', (e) => {
      if (e.target === back) close(null);
    });
    back.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => close(null)));
    build(back.querySelector('.dialog'), close);
    const f = back.querySelector('input,select,textarea');
    if (f) setTimeout(() => f.focus(), 50);
  });
}
export function confirmBox(title, text, okLabel = 'Confirmer', danger = false) {
  return sheet(
    `<h2>${esc(title)}</h2><p class="muted">${esc(text)}</p><button class="btn block ${danger ? 'danger' : ''}" data-ok>${esc(okLabel)}</button><button class="btn block secondary" data-close>Annuler</button>`,
    (root, close) => root.querySelector('[data-ok]').addEventListener('click', () => close(true)),
  );
}
export function askAmount(title, text, value) {
  return sheet(
    `<h2>${esc(title)}</h2>${text ? `<p class="muted">${esc(text)}</p>` : ''}<label class="field">Montant (€)<input data-amount inputmode="decimal" value="${esc(String(value ?? '').replace('.', ','))}"></label><button class="btn block" data-ok>Valider</button><button class="btn block secondary" data-close>Annuler</button>`,
    (root, close) => {
      const go = () => {
        const n = Number(String(root.querySelector('[data-amount]').value).replace(/\s/g, '').replace(',', '.'));
        if (Number.isFinite(n) && n >= 0) close(round2(n));
        else toast('Montant invalide', true);
      };
      root.querySelector('[data-ok]').addEventListener('click', go);
      root.querySelector('[data-amount]').addEventListener('keydown', (e) => e.key === 'Enter' && go());
    },
  );
}

/** Réduit une photo sur le téléphone avant de l'envoyer (max 1280 px, JPEG). */
export function resizeImage(file, max = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const r = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * r);
      c.height = Math.round(img.height * r);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Image illisible'));
    };
    img.src = url;
  });
}
export function goalPhotoStyle(g) {
  const c = g.color || '#257DE0';
  return g.photoId ? `background-image:url('/api/photos/${esc(g.photoId)}')` : `background:linear-gradient(135deg, ${c}, ${c}99)`;
}

/* ---------------- Cartes repliables (état mémorisé sur l'appareil) ---------------- */
const FOLD_KEY = 'mbFold';
const foldState = () => {
  try {
    return JSON.parse(localStorage.getItem(FOLD_KEY) || '{}');
  } catch {
    return {};
  }
};
/** Carte dépliable : header = contenu de la ligne de titre, body = la liste. */
export function fold(id, header, body, defaultOpen = true) {
  const s = foldState();
  const open = id in s ? s[id] : defaultOpen;
  return `<details class="card tight fold" data-fold="${esc(id)}"${open ? ' open' : ''}><summary class="row" style="padding:12px 0">${header}<span class="fold-chev" aria-hidden="true">›</span></summary>${body}</details>`;
}
export function bindFolds(root) {
  root.querySelectorAll('details[data-fold]').forEach((d) =>
    d.addEventListener('toggle', () => {
      const s = foldState();
      s[d.dataset.fold] = d.open;
      try {
        localStorage.setItem(FOLD_KEY, JSON.stringify(s));
      } catch {}
    }),
  );
}
