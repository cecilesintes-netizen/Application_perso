// Liste « À confirmer ce mois-ci » : échéances en retard, du jour et à venir jusqu'à la fin du mois de budget.
import { S } from '../store.js';
import { notifications, occList, isSalarySc, addDays, currentKey } from '../calc.js';
import { signed, esc, fmtDayLong, todayISO, sum } from '../utils.js';
import { fold } from '../ui.js';
import { occButtons } from '../actions.js';

/** Éléments à confirmer pour la période p (en retard + à venir si c'est le mois en cours). */
export function toConfirm(p) {
  const today = todayISO();
  const keep = (o) => o.pending && !(p.salary && isSalarySc(o.sc));
  if (p.key === currentKey()) {
    const late = notifications().filter((n) => n.type === 'confirm').map((n) => n.o);
    const upcoming = occList(addDays(today, 1), p.end).filter(keep);
    return { late, upcoming };
  }
  const list = occList(p.start, p.end).filter(keep);
  return { late: list.filter((o) => o.date <= today), upcoming: list.filter((o) => o.date > today) };
}

const sign = (o) => (o.sc.kind === 'income' ? 1 : -1);
const kindWord = (o) => (o.sc.kind === 'income' ? 'revenu' : o.sc.kind === 'transfer' ? 'virement permanent' : S.modeLabel(o.sc.mode || 'prelevement').toLowerCase());

/** Carte repliable ; offset = indice du premier élément dans la liste passée à bindOccButtons. */
export function confirmCard({ late, upcoming }, offset = 0, title = 'À confirmer ce mois-ci') {
  const today = todayISO();
  const occs = [...late, ...upcoming];
  if (!occs.length) return '';
  const line = (o, i) => {
    const tag = o.date < today ? '<span class="tag" style="background:var(--orange-soft);color:var(--orange-strong)">en retard</span>' : o.date === today ? '<span class="tag" style="background:var(--orange-soft);color:var(--orange-strong)">aujourd\'hui</span>' : o.date === addDays(today, 1) ? '<span class="tag">demain</span>' : '';
    return `<div class="item" style="flex-wrap:wrap"><a href="#/echeance/${o.sc.id}" style="color:inherit;flex:1;min-width:0"><div>${esc(o.sc.label)} ${tag}</div><div class="meta">${fmtDayLong(o.date)} · ${esc(kindWord(o))}</div></a><b class="${sign(o) > 0 ? 'pos' : ''}">${signed(sign(o) * o.amount)}</b>
      <div style="width:100%">${occButtons(o, offset + i)}</div></div>`;
  };
  return fold('confirm', `<h2>${title} <span class="sub" style="font-weight:400">(${occs.length}${late.length ? ` · ${late.length} en retard` : ''})</span></h2><b>${signed(sum(occs, (o) => sign(o) * o.amount), true)}</b>`,
    `${late.map((o, i) => line(o, i)).join('')}${upcoming.length && late.length ? '<div class="sub" style="padding:10px 0 0">À venir d\'ici la fin du mois</div>' : ''}${upcoming.map((o, i) => line(o, late.length + i)).join('')}
    <p class="sub" style="padding:8px 0 10px">Confirmez quand c'est passé sur votre compte. Un revenu arrivé en avance peut être confirmé dès maintenant.</p>`);
}
