// Petits utilitaires partagés : formatage, dates, montants, échappement HTML.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

const eur = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' });
const eur0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });

/** Formate un montant en euros. `round` = sans centimes. */
export const money = (n, round = false) => (round ? eur0 : eur).format(n || 0);
/** Montant signé (+ / −). */
export const signed = (n, round = false) => (n > 0 ? '+' : n < 0 ? '−' : '') + money(Math.abs(n), round);
export const pct = (ratio) => (Number.isFinite(ratio) ? Math.round(ratio * 100) : 0) + ' %';
export const round2 = (n) => Math.round(n * 100) / 100;
export const sum = (arr, f = (x) => x) => arr.reduce((a, x) => a + f(x), 0);

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export const uid = () => Math.random().toString(36).slice(2, 9) + Date.now().toString(36).slice(-5);

/* ---------- Dates (format ISO YYYY-MM-DD, mois YYYY-MM) ---------- */
const pad = (n) => String(n).padStart(2, '0');
export const isoOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayISO = () => isoOf(new Date());
export const monthOf = (iso) => iso.slice(0, 7);
export const currentMonth = () => monthOf(todayISO());

export function addMonths(m, n) {
  let [y, mo] = m.split('-').map(Number);
  mo += n;
  y += Math.floor((mo - 1) / 12);
  mo = (((mo - 1) % 12) + 12) % 12 + 1;
  return `${y}-${pad(mo)}`;
}
export function monthsBetween(a, b) {
  const [ya, ma] = a.split('-').map(Number);
  const [yb, mb] = b.split('-').map(Number);
  return (yb - ya) * 12 + (mb - ma);
}
export function daysInMonth(m) {
  const [y, mo] = m.split('-').map(Number);
  return new Date(y, mo, 0).getDate();
}
export function monthLabel(m, style = 'long') {
  const [y, mo] = m.split('-').map(Number);
  const d = new Date(y, mo - 1, 1);
  if (style === 'short') return d.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
  if (style === 'month') return d.toLocaleDateString('fr-FR', { month: 'long' });
  return d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
}
export const capitalize = (s) => s.charAt(0).toUpperCase() + s.slice(1);
export function fmtDate(iso, opts = { day: 'numeric', month: 'short' }) {
  return new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', opts);
}
export const fmtDayLong = (iso) => capitalize(fmtDate(iso, { weekday: 'long', day: 'numeric', month: 'long' }));

/* ---------- Montants saisis par l'utilisateur ---------- */
/** Accepte « 12,50 », « 1 234,56 », « 1.234,56 », « 1,234.56 », « -12 € ». */
export function parseAmount(v) {
  if (typeof v === 'number') return v;
  let s = String(v ?? '').trim().replace(/[\s  €]/g, '').replace(/^\+/, '');
  if (!s) return NaN;
  if (s.includes(',') && s.includes('.')) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

/** Interprète une date de relevé bancaire : 31/12/2026, 31-12-26, 2026-12-31, 31.12.2026 */
export function parseDate(v) {
  const s = String(v ?? '').trim();
  let m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
  m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
  if (m) {
    let y = +m[3];
    if (y < 100) y += 2000;
    if (+m[2] > 12 || +m[1] > 31) return null;
    return `${y}-${pad(+m[2])}-${pad(+m[1])}`;
  }
  return null;
}

export function normalize(s) {
  return String(s ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function download(filename, content, type = 'application/json') {
  const blob = new Blob([content], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
}
