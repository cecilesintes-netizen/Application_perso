// Actions partagées entre plusieurs écrans (confirmer une échéance, etc.).
import { S } from './store.js';
import { isSalarySc, diffDays } from './calc.js';
import { toast, askAmount } from './ui.js';
import { refresh } from './router.js';
import { money, esc } from './utils.js';
import { todayISO, capitalize } from './utils.js';

export const doneWord = (sc) => (sc.kind === 'income' ? 'reçu' : sc.kind === 'transfer' ? 'viré' : 'prélevé');

/** « Prélevé » : crée l'opération correspondant à l'échéance. */
export async function confirmOccurrence(o, amount = o.amount) {
  const sc = o.sc;
  try {
    const date = o.date > todayISO() ? todayISO() : o.date;
    if (sc.kind === 'transfer') {
      await S.put('tx', { type: 'transfer', amount, label: sc.label, accountId: sc.accountId, toAccountId: sc.toAccountId, goalId: sc.goalId || null, date, scheduleId: sc.id, occurrence: o.date, createdAt: Date.now() });
      toast(`${sc.label} : ${money(amount)} viré`);
      return refresh();
    }
    await S.put('tx', {
      type: sc.kind === 'income' ? 'income' : 'expense',
      amount,
      label: sc.label,
      categoryId: sc.categoryId || null,
      mode: sc.mode || 'prelevement',
      accountId: sc.accountId || S.courant()?.id,
      // le salaire compte le jour où il est vraiment arrivé (il démarre le mois de budget)
      date: o.date > todayISO() || (isSalarySc(sc) && diffDays(o.date, todayISO()) <= 10) ? todayISO() : o.date,
      scheduleId: sc.id,
      occurrence: o.date,
      createdAt: Date.now(),
    });
    toast(`${sc.label} : ${money(amount)} ${doneWord(sc)}`);
  } catch (e) {
    toast(e.message, true);
  }
  refresh();
}
export async function correctOccurrence(o) {
  const v = await askAmount(`Corriger : ${o.sc.label}`, `Montant prévu : ${money(o.sc.amount)}. Saisissez le montant réellement ${doneWord(o.sc)}.`, o.amount);
  if (v == null) return;
  await confirmOccurrence(o, v);
}
export async function skipOccurrence(o) {
  try {
    await S.put('schedule', { ...o.sc, skips: [...(o.sc.skips || []), o.date] });
    toast(`${o.sc.label} : pas ce mois-ci`);
  } catch (e) {
    toast(e.message, true);
  }
  refresh();
}
/** Annule une confirmation ou un « pas ce mois-ci ». */
export async function undoOccurrence(o) {
  try {
    if (o.tx) await S.del('tx', o.tx.id);
    else if (o.skipped) await S.put('schedule', { ...o.sc, skips: (o.sc.skips || []).filter((d) => d !== o.date) });
  } catch (e) {
    toast(e.message, true);
  }
  refresh();
}
export const occButtons = (o, i) => `<div class="actions">
  <button class="primary" data-act="occ-ok" data-i="${i}">${capitalize(doneWord(o.sc))}</button>
  <button data-act="occ-fix" data-i="${i}">Corriger</button>
  <button class="ghost" data-act="occ-skip" data-i="${i}">Pas ce mois-ci</button></div>`;
export function bindOccButtons(root, list) {
  // Écoute sur le contenu de l'écran (remplacé à chaque affichage), pas sur le conteneur
  // permanent : sinon les anciennes listes resteraient branchées et un clic confirmerait autre chose.
  const el = root.firstElementChild || root;
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-act^="occ-"]');
    if (!b) return;
    const o = list[Number(b.dataset.i)];
    if (!o) return;
    b.disabled = true;
    if (b.dataset.act === 'occ-ok') confirmOccurrence(o);
    else if (b.dataset.act === 'occ-fix') correctOccurrence(o).finally(() => (b.disabled = false));
    else if (b.dataset.act === 'occ-skip') skipOccurrence(o);
    else if (b.dataset.act === 'occ-undo') undoOccurrence(o);
  });
}
export const occLabel = (o) => `${esc(o.sc.label)} — ${money(o.amount)}`;
