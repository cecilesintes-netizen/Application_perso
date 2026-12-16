// Tous les calculs : mois de budget, soldes, échéances, « Il me reste », objectifs…
import { S, SPEND_FAMILIES, dataVersion } from './store.js';
import { isoOf, daysInMonth, addMonths, monthOf, todayISO, sum, round2, monthLabel, capitalize, fmtDate, monthsBetween, normalize } from './utils.js';

/* ---------------- Dates ---------------- */
const dt = (iso) => new Date(iso + 'T12:00:00');
export function addDays(iso, n) {
  const d = dt(iso);
  d.setDate(d.getDate() + n);
  return isoOf(d);
}
export const diffDays = (a, b) => Math.round((dt(b) - dt(a)) / 86400000);
export const dateIn = (month, day) => `${month}-${String(Math.min(Math.max(1, day), daysInMonth(month))).padStart(2, '0')}`;

/* ---------------- Mois de budget ----------------
   Le mois commence le jour où arrive la recette « Salaire » (catégorie Salaire)
   et se termine la veille du salaire suivant. Tant que le prochain salaire n'est pas
   arrivé, le mois continue (date prévue d'après le calendrier). Avant le tout premier
   salaire saisi, on se base sur le jour de paie des réglages. */
export const payDay = () => Math.min(31, Math.max(1, Number(S.settings().payDay) || 1));

const isSalaryCat = (id) => id === 'salaire' || normalize((S.get('category', id) || {}).name || '') === 'salaire';
/** Recette de salaire : libellé contenant « salaire » et catégorie Salaire. */
export const isSalaryTx = (t) => t.type === 'income' && normalize(t.label || '').includes('salaire') && isSalaryCat(t.categoryId);
export const isSalarySc = (sc) => sc.kind === 'income' && normalize(sc.label || '').includes('salaire') && isSalaryCat(sc.categoryId);

function payDayStart(iso) {
  const P = payDay();
  const m = monthOf(iso);
  const s = dateIn(m, P);
  return iso >= s ? s : dateIn(addMonths(m, -1), P);
}
const natKey = (start) => (Number(start.slice(8)) > 15 ? addMonths(monthOf(start), 1) : monthOf(start));
function payDayPeriod(key) {
  const P = payDay();
  const sm = P > 15 ? addMonths(key, -1) : key;
  const start = dateIn(sm, P);
  return { key, start, end: addDays(dateIn(addMonths(sm, 1), P), -1) };
}
/** Date prévue du prochain salaire après celui du jour « after ». */
function expectedSalary(after) {
  let best = null;
  for (const sc of S.list('schedule')) {
    if (!isSalarySc(sc)) continue;
    for (const d of occurrences(sc, addDays(after, 20), addDays(after, 62))) if (!best || d < best) best = d;
  }
  return best || dateIn(addMonths(monthOf(after), 1), Number(after.slice(8)));
}
/** Les mois de budget réels, d'un salaire au suivant. */
function salaryPeriods() {
  return cached('periods', () => {
    const dates = [...new Set(S.list('tx').filter(isSalaryTx).map((t) => t.date))].sort();
    const starts = [];
    for (const d of dates) if (!starts.length || diffDays(starts[starts.length - 1], d) >= 10) starts.push(d);
    if (!starts.length) return null;
    const today = todayISO();
    const out = [];
    starts.forEach((start, i) => {
      let end;
      if (i < starts.length - 1) end = addDays(starts[i + 1], -1);
      else {
        end = addDays(expectedSalary(start), -1);
        if (end < today) end = today; // le salaire n'est pas encore arrivé : le mois continue
      }
      let key = natKey(start);
      const prev = out[out.length - 1];
      if (prev && key <= prev.key) key = addMonths(prev.key, 1);
      out.push({ key, start, end, salary: true });
    });
    return out;
  });
}
const withDays = (p) => ({ ...p, days: Math.max(0, diffDays(p.start, p.end) + 1) });
export function period(key) {
  const T = salaryPeriods();
  if (!T) return withDays(payDayPeriod(key));
  const first = T[0];
  const last = T[T.length - 1];
  if (key < first.key) {
    const p = payDayPeriod(key);
    if (key === addMonths(first.key, -1) || p.end >= first.start) p.end = addDays(first.start, -1);
    if (p.start > p.end) p.start = p.end;
    return withDays(p);
  }
  const found = T.find((x) => x.key === key);
  if (found) return withDays(found);
  if (key > last.key) {
    const s1 = addDays(last.end, 1);
    const startN = (n) => (n === 1 ? s1 : dateIn(addMonths(monthOf(s1), n - 1), Number(s1.slice(8))));
    const n = monthsBetween(last.key, key);
    return withDays({ key, start: startN(n), end: addDays(startN(n + 1), -1) });
  }
  // mois sauté (pas de salaire ce mois-là) : période vide
  const next = T.find((x) => x.key > key);
  return withDays({ key, start: next.start, end: addDays(next.start, -1) });
}
/** Clé du mois de budget (YYYY-MM) qui contient ce jour. */
export function keyOf(iso) {
  const T = salaryPeriods();
  if (!T) {
    const s = payDayStart(iso);
    return payDay() > 15 ? addMonths(monthOf(s), 1) : monthOf(s);
  }
  if (iso < T[0].start) {
    const s = payDayStart(iso);
    const k = payDay() > 15 ? addMonths(monthOf(s), 1) : monthOf(s);
    const max = addMonths(T[0].key, -1);
    return k > max ? max : k;
  }
  for (const x of T) if (iso >= x.start && iso <= x.end) return x.key;
  let k = T[T.length - 1].key;
  for (let i = 0; i < 1200; i++) {
    k = addMonths(k, 1);
    const p = period(k);
    if (iso >= p.start && iso <= p.end) return k;
  }
  return k;
}
export const currentKey = () => keyOf(todayISO());
export const currentPeriod = () => period(currentKey());
export const inPeriod = (iso, p) => iso >= p.start && iso <= p.end;
export const periodName = (key) => capitalize(monthLabel(key));
export const periodRange = (p) => `du ${fmtDate(p.start)} au ${fmtDate(p.end)}`;

/* ---------------- Cache (recalculé quand les données changent) ---------------- */
let cacheVersion = -1;
let cache = {};
function cached(key, fn) {
  if (cacheVersion !== dataVersion()) {
    cache = {};
    cacheVersion = dataVersion();
  }
  if (!(key in cache)) cache[key] = fn();
  return cache[key];
}
const txByOcc = () =>
  cached('occ', () => {
    const m = new Map();
    for (const t of S.list('tx')) if (t.scheduleId && t.occurrence) m.set(t.scheduleId + '|' + t.occurrence, t);
    return m;
  });
export const txsIn = (p) => cached('tx' + p.start + p.end, () => S.list('tx').filter((t) => inPeriod(t.date, p)));

/* ---------------- Retraits d'espèces : détail de ce qui a été payé avec ---------------- */
export const isWithdrawalLabel = (label) => /\bretrait/.test(normalize(label));
export const isWithdrawal = (t) => !!t && t.type === 'expense' && isWithdrawalLabel(t.label);
export function withdrawalInfo(t) {
  const justified = round2(sum(t.splits || [], (s) => Number(s.amount) || 0));
  return { justified, left: round2(t.amount - justified) };
}
/** Répartition d'une dépense par catégorie : lignes du détail, puis le reste dans la catégorie de l'opération. */
export function expenseParts(t) {
  const cat = t.type === 'transfer' ? (S.get('account', t.toAccountId) || {}).categoryId || null : t.categoryId || null;
  const parts = (t.splits || []).filter((s) => Number(s.amount) > 0).map((s) => ({ categoryId: s.categoryId || cat, amount: Number(s.amount), label: s.label || '' }));
  const left = round2(t.amount - sum(parts, (x) => x.amount));
  if (left > 0.004) parts.push({ categoryId: cat, amount: left, label: null, rest: true });
  return parts;
}

/* ---------------- Comptes dont les versements comptent comme une dépense (ex. assurance vie) ---------------- */
/** Par défaut : oui pour un compte nommé « assurance vie », sinon c'est de l'épargne. */
export const asExpenseAcc = (a) => !!a && a.type !== 'courant' && (a.asExpense ?? /assurance vie/.test(normalize(a.name || '')));
const accOf = (id) => S.get('account', id);
const isCourantId = (id) => (accOf(id) || {}).type === 'courant';
/** Virement du compte courant vers un compte « dépense » : compté comme une dépense. */
export const isSpendTransfer = (t) => t.type === 'transfer' && isCourantId(t.accountId) && asExpenseAcc(accOf(t.toAccountId));
/** Argent qui revient d'un compte « dépense » vers le compte courant : compté comme une recette. */
export const isBackTransfer = (t) => t.type === 'transfer' && isCourantId(t.toAccountId) && asExpenseAcc(accOf(t.accountId));
export const isSpending = (t) => t.type === 'expense' || isSpendTransfer(t);
const isSpendSc = (sc) => sc.kind === 'transfer' && isCourantId(sc.accountId) && asExpenseAcc(accOf(sc.toAccountId));
/** Catégorie d'une échéance (pour un virement « dépense » : celle du compte destinataire). */
export const scCategory = (sc) => (sc.kind === 'transfer' ? (accOf(sc.toAccountId) || {}).categoryId || null : sc.categoryId || null);

/* ---------------- Échéances (prélèvements, revenus, crédits) ---------------- */
/** Dates des échéances d'une ligne du calendrier entre deux dates. */
export function occurrences(sc, from, to) {
  const out = [];
  if (sc.freq === 'installments') {
    const first = sc.startDate || todayISO();
    for (let i = 0; i < (Number(sc.count) || 1); i++) {
      const d = dateIn(addMonths(monthOf(first), i), Number(sc.day) || Number(first.slice(8)));
      if (d >= from && d <= to) out.push(d);
    }
    return out;
  }
  let m = monthOf(from);
  const last = monthOf(to);
  while (m <= last) {
    if (sc.freq !== 'yearly' || Number(m.slice(5)) === Number(sc.month)) {
      const d = dateIn(m, Number(sc.day) || 1);
      if (d >= from && d <= to && (!sc.startDate || d >= sc.startDate) && (!sc.endDate || d <= sc.endDate)) out.push(d);
    }
    m = addMonths(m, 1);
  }
  return out;
}
export function scheduleEnd(sc) {
  if (sc.freq === 'installments') return dateIn(addMonths(monthOf(sc.startDate || todayISO()), (Number(sc.count) || 1) - 1), Number(sc.day) || 1);
  return sc.endDate || null;
}
/** Toutes les échéances d'une période, avec leur état (confirmée, sautée, à venir). */
/* Opérations saisies à la main (bouton +) qui correspondent à une échéance du calendrier :
   même type, libellé proche (ou salaire ↔ salaire), à 10 jours près. On les rattache à
   l'échéance pour ne pas compter la même recette ou dépense deux fois. */
const labelMatch = (a, b) => {
  const x = normalize(a || '').trim();
  const y = normalize(b || '').trim();
  if (!x || !y) return false;
  if (x === y) return true;
  const [s, l] = x.length <= y.length ? [x, y] : [y, x];
  return s.length >= 3 && (l.startsWith(s + ' ') || l.startsWith(s));
};
function manualMatches() {
  return cached('match', () => {
    const byOcc = txByOcc();
    const map = new Map(); // sc.id|date -> tx
    const used = new Set();
    const scs = S.list('schedule').filter((sc) => sc.kind === 'income' || isExpenseSc(sc));
    const txs = S.list('tx').filter((t) => !t.scheduleId && (t.type === 'income' || t.type === 'expense')).sort((a, b) => (a.date < b.date ? -1 : 1));
    for (const t of txs) {
      let best = null;
      for (const sc of scs) {
        if ((sc.kind === 'income') !== (t.type === 'income') || sc.kind === 'transfer') continue;
        const ok = labelMatch(sc.label, t.label) || (sc.kind === 'income' && isSalarySc(sc) && isSalaryTx(t));
        if (!ok) continue;
        for (const d of occurrences(sc, addDays(t.date, -10), addDays(t.date, 10))) {
          const k = sc.id + '|' + d;
          if (byOcc.has(k) || map.has(k) || (sc.skips || []).includes(d)) continue;
          const dist = Math.abs(diffDays(d, t.date));
          if (!best || dist < best.dist) best = { k, dist };
        }
      }
      if (best) {
        map.set(best.k, t);
        used.add(t.id);
      }
    }
    return { map, used };
  });
}
/** Opérations déjà enregistrées qui ressemblent à celle-ci (même type, libellé proche, même montant, à 10 jours près). */
export function similarTx(data) {
  return S.list('tx').filter(
    (t) =>
      t.id !== data.id &&
      t.type === data.type &&
      Math.abs(diffDays(t.date, data.date)) <= 10 &&
      Math.abs(t.amount - data.amount) <= Math.max(1, data.amount * 0.02) &&
      (labelMatch(t.label, data.label) || (isSalaryTx(t) && isSalaryTx(data))),
  );
}
/** Salaires enregistrés plusieurs fois dans un même mois de budget (doublon probable). */
export function salaryDuplicates(p) {
  const list = S.list('tx').filter((t) => isSalaryTx(t) && t.date >= p.start && t.date <= p.end).sort((a, b) => (a.date < b.date ? -1 : 1));
  return list.length > 1 ? list : [];
}
/** Opérations saisies à la main déjà rattachées à une échéance (à ne pas afficher deux fois). */
export const matchedTxIds = () => manualMatches().used;

export function occList(from, to) {
  return cached('ol' + from + to, () => {
    const byOcc = txByOcc();
    const { map } = manualMatches();
    const out = [];
    for (const sc of S.list('schedule')) {
      for (const date of occurrences(sc, from, to)) {
        const tx = byOcc.get(sc.id + '|' + date) || map.get(sc.id + '|' + date);
        const skipped = (sc.skips || []).includes(date);
        out.push({ sc, date, tx, skipped, pending: !tx && !skipped, amount: tx ? tx.amount : Number(sc.amount) || 0 });
      }
    }
    return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  });
}
export const isCredit = (sc) => sc.type === 'credit';
export const isTransferSc = (sc) => sc.kind === 'transfer';
export const isExpenseSc = (sc) => (sc.kind !== 'income' && sc.kind !== 'transfer') || isSpendSc(sc);
/** Effet d'une échéance sur un compte (+ entrée, − sortie). */
export function occEffect(o, accId) {
  const sc = o.sc;
  const acc = sc.accountId || S.courant()?.id;
  if (sc.kind === 'transfer') return (sc.accountId === accId ? -o.amount : 0) + (sc.toAccountId === accId ? o.amount : 0);
  if (acc !== accId) return 0;
  return sc.kind === 'income' ? o.amount : -o.amount;
}
/** Épargne d'un virement permanent : + vers l'épargne, − quand on reprend sur le compte courant. */
function occSaving(o) {
  if (o.sc.kind !== 'transfer') return 0;
  if (asExpenseAcc(S.get('account', o.sc.toAccountId)) || asExpenseAcc(S.get('account', o.sc.accountId))) return 0;
  const from = (S.get('account', o.sc.accountId) || {}).type;
  const to = (S.get('account', o.sc.toAccountId) || {}).type;
  if (from === 'courant' && to !== 'courant') return o.amount;
  if (from !== 'courant' && to === 'courant') return -o.amount;
  return 0;
}

/* ---------------- Soldes des comptes ---------------- */
export function txEffect(t, accId) {
  if (t.type === 'expense') return t.accountId === accId ? -t.amount : 0;
  if (t.type === 'income') return t.accountId === accId ? t.amount : 0;
  let e = 0;
  if (t.accountId === accId) e -= t.amount;
  if (t.toAccountId === accId) e += t.amount;
  return e;
}
export function accountBalance(accId, upTo = null) {
  const a = S.get('account', accId);
  if (!a) return 0;
  const from = a.openingDate || '1900-01-01';
  let b = Number(a.opening) || 0;
  for (const t of S.list('tx')) {
    if (t.date < from || (upTo && t.date > upTo)) continue;
    b += txEffect(t, accId);
  }
  for (const e of S.list('goalentry')) {
    if (e.fromAccountId === accId && e.date >= from && (!upTo || e.date <= upTo)) b -= e.amount;
  }
  return round2(b);
}
/** Mouvements d'un compte (opérations + versements d'objectifs pris sur ce compte), du plus récent au plus ancien. */
export function accountMoves(accId) {
  const moves = [];
  for (const t of S.list('tx')) {
    const eff = txEffect(t, accId);
    if (eff !== 0 || (t.type !== 'transfer' && t.accountId === accId)) moves.push({ kind: 'tx', t, date: t.date, amount: eff });
  }
  for (const e of S.list('goalentry')) {
    if (e.fromAccountId === accId) moves.push({ kind: 'goal', e, date: e.date, amount: -e.amount });
  }
  return moves.sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/* ---------------- Objectifs ---------------- */
export function goalMoves(g) {
  const out = [];
  if (Number(g.initial)) out.push({ date: g.createdAt || '1900-01-01', amount: Number(g.initial), label: 'Déjà mis de côté', initial: true });
  for (const e of S.list('goalentry')) if (e.goalId === g.id) out.push({ date: e.date, amount: e.amount, label: e.note || (e.amount >= 0 ? 'Versement' : 'Retrait'), entry: e });
  for (const t of S.list('tx')) {
    if (t.type !== 'transfer' || t.goalId !== g.id) continue;
    out.push({ date: t.date, amount: t.toAccountId === g.accountId ? t.amount : -t.amount, label: t.label || 'Virement', tx: t });
  }
  return out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}
export function goalSaved(g, upTo = null) {
  return round2(sum(goalMoves(g).filter((m) => !upTo || m.date <= upTo), (m) => m.amount));
}
export function livretSplit(acc) {
  const balance = accountBalance(acc.id);
  const goals = S.goals().filter((g) => g.accountId === acc.id).map((g) => ({ g, saved: goalSaved(g) }));
  const inGoals = sum(goals, (x) => x.saved);
  return { balance, goals, free: round2(balance - inGoals) };
}
/** Nombre de mois de budget de la création à la date visée (au moins 1). */
export function goalInfo(g) {
  const saved = goalSaved(g);
  const target = Number(g.target) || 0;
  const ratio = target > 0 ? saved / target : 0;
  const created = g.createdAt || todayISO();
  const startKey = keyOf(created);
  const nowKey = currentKey();
  const endKey = g.deadline ? keyOf(g.deadline) : null;
  const totalMonths = endKey ? Math.max(1, monthsBetween(startKey, endKey) + 1) : null;
  const monthsLeft = endKey ? Math.max(1, monthsBetween(nowKey, endKey) + 1) : null;
  const initial = Number(g.initial) || 0;
  const plannedMonthly = totalMonths ? Math.max(0, (target - initial) / totalMonths) : Number(g.monthly) || 0;
  const neededMonthly = monthsLeft ? Math.max(0, (target - saved) / monthsLeft) : Number(g.monthly) || 0;
  const elapsed = Math.max(1, monthsBetween(startKey, nowKey) + 1);
  const pace = Math.max(0, (saved - initial) / elapsed);
  let status = 'nodate';
  if (target > 0 && saved >= target) status = 'done';
  else if (endKey) {
    const expectedNow = initial + plannedMonthly * Math.min(elapsed, totalMonths);
    status = saved + 0.5 >= expectedNow - plannedMonthly ? 'ontrack' : 'late';
  }
  let projectedKey = null;
  if (saved < target && pace > 0) projectedKey = addMonths(nowKey, Math.ceil((target - saved) / pace) - 1);
  return { saved, target, ratio, startKey, nowKey, endKey, totalMonths, monthsLeft, plannedMonthly, neededMonthly, pace, status, projectedKey };
}
export const GOAL_STATUS = {
  done: { label: 'Atteint', color: '#067647' },
  ontrack: { label: 'Dans les temps', color: '#067647' },
  late: { label: 'En retard', color: '#B54708' },
  nodate: { label: 'Sans date', color: '#5B6270' },
};
/** Montant mis de côté sur un objectif pendant un mois de budget. */
export function goalMonthAmount(g, key) {
  const p = period(key);
  return round2(sum(goalMoves(g).filter((m) => !m.initial && inPeriod(m.date, p)), (m) => m.amount));
}

/* ---------------- Statistiques d'un mois de budget ---------------- */
export function stats(key = currentKey()) {
  return cached('st' + key, () => computeStats(key));
}
function computeStats(key) {
  const p = period(key);
  const today = todayISO();
  const txs = txsIn(p);
  const courant = S.courant();
  const accType = (id) => (S.get('account', id) || {}).type;

  const incomeActual = sum(txs.filter((t) => t.type === 'income' || isBackTransfer(t)), (t) => t.amount);
  const spent = sum(txs.filter(isSpending), (t) => t.amount);
  // Dans un mois commencé par un salaire reçu, un salaire pas encore reçu appartient au mois suivant.
  const occ = occList(p.start, p.end).filter((o) => !(p.salary && o.pending && isSalarySc(o.sc)));
  const pending = occ.filter((o) => o.pending);
  const incomeToCome = sum(pending.filter((o) => o.sc.kind === 'income'), (o) => o.amount);
  const mandatoryToCome = sum(pending.filter((o) => isExpenseSc(o.sc)), (o) => o.amount);
  const mandatoryPlanned = sum(occ.filter((o) => !o.skipped && isExpenseSc(o.sc)), (o) => o.amount);
  const mandatoryDone = sum(occ.filter((o) => o.tx && isExpenseSc(o.sc)), (o) => o.amount);
  // Virements permanents vers l'épargne (assurance vie, livret…)
  const transfersPlanned = round2(sum(occ.filter((o) => !o.skipped), occSaving));
  const transfersToCome = round2(sum(pending, occSaving));

  let deposited = 0;
  let withdrawn = 0;
  for (const t of txs) {
    if (t.type !== 'transfer') continue;
    if (isSpendTransfer(t) || isBackTransfer(t)) continue;
    const from = accType(t.accountId);
    const to = accType(t.toAccountId);
    if (from === 'courant' && to === 'livret') deposited += t.amount;
    if (from === 'livret' && to === 'courant') withdrawn += t.amount;
  }
  for (const e of S.list('goalentry')) {
    if (e.fromAccountId && inPeriod(e.date, p)) {
      if (e.amount >= 0) deposited += e.amount;
      else withdrawn -= e.amount;
    }
  }
  const netSaved = round2(deposited - withdrawn);
  const plan = S.get('plan', key);
  const target = Number(plan?.target) || 0;
  const income = incomeActual + incomeToCome;
  const savingsLeft = Math.max(0, target - deposited);
  const savingsPlannedLeft = Math.max(savingsLeft, transfersToCome);
  const reste = round2(income - spent - mandatoryToCome - netSaved - savingsPlannedLeft);

  const isCurrent = inPeriod(today, p);
  const daysLeft = isCurrent ? diffDays(today, p.end) + 1 : today < p.start ? p.days : 0;
  const perDay = daysLeft > 0 ? reste / daysLeft : 0;

  // Dépenses par catégorie et par famille
  const byCat = {};
  for (const t of txs) {
    if (!isSpending(t)) continue;
    for (const x of expenseParts(t)) byCat[x.categoryId || '_'] = (byCat[x.categoryId || '_'] || 0) + x.amount;
  }
  const byFamily = Object.fromEntries(SPEND_FAMILIES.map((f) => [f, 0]));
  for (const [cid, v] of Object.entries(byCat)) {
    const f = (S.get('category', cid) || {}).family;
    byFamily[SPEND_FAMILIES.includes(f) ? f : 'extra'] += v;
  }

  // Semaines du lundi au dimanche (la première et la dernière sont coupées par le mois de budget).
  // Semaines passées : part du budget du mois. Semaine en cours et à venir : ce qu'il reste vraiment
  // (« Il me reste » ÷ jours restants), pour que le reste de la semaine suive les dépenses déjà faites.
  const weekBase = Math.max(0, income - mandatoryPlanned - Math.max(target, transfersPlanned));
  const matchedIds = matchedTxIds();
  const weeks = [];
  for (let s = p.start, i = 0; s <= p.end; i++) {
    const dow = (dt(s).getDay() + 6) % 7; // 0 = lundi
    const e = addDays(s, 6 - dow) > p.end ? p.end : addDays(s, 6 - dow);
    const days = diffDays(s, e) + 1;
    // les prélèvements (confirmés ou rattachés à une échéance) sont déjà dans les obligatoires
    const wSpent = round2(sum(txs.filter((t) => isSpending(t) && !t.scheduleId && !matchedIds.has(t.id) && t.date >= s && t.date <= e), (t) => t.amount));
    let budget;
    if (e < today || !isCurrent) budget = round2((weekBase * days) / p.days);
    else if (s <= today) {
      const dl = diffDays(today, e) + 1;
      budget = round2(wSpent + (reste >= 0 ? (reste * dl) / daysLeft : reste));
    } else budget = round2((Math.max(0, reste) * days) / daysLeft);
    weeks.push({ i, start: s, end: e, days, budget, spent: wSpent, current: today >= s && today <= e });
    s = addDays(e, 1);
  }
  const week = weeks.find((w) => w.current) || null;

  // Crédits et taux d'endettement
  const credits = occ.filter((o) => isCredit(o.sc) && !o.skipped);
  const creditMonthly = sum(credits, (o) => o.amount);
  const incomeRef = income || sum(S.list('schedule').filter((sc) => sc.kind === 'income' && sc.freq === 'monthly'), (sc) => Number(sc.amount) || 0);
  const debtRatio = incomeRef > 0 ? creditMonthly / incomeRef : 0;

  // Solde du compte courant et solde prévu en fin de mois
  const balance = courant ? accountBalance(courant.id) : 0;
  const projected = round2(balance + (courant ? sum(pending, (o) => occEffect(o, courant.id)) : 0));

  return {
    p, key, txs, occ, pending, incomeActual, incomeToCome, income, spent, mandatoryToCome, mandatoryPlanned, mandatoryDone,
    deposited: round2(deposited), withdrawn: round2(withdrawn), netSaved, target, savingsLeft, savingsPlannedLeft, transfersPlanned, transfersToCome, reste, isCurrent, daysLeft, perDay,
    byCat, byFamily, weeks, week, weekBase, creditMonthly, debtRatio, balance, projected, plan,
  };
}

/* ---------------- Budget prévisionnel ---------------- */
/** Montant prévu pour une catégorie : ajustement du mois, sinon budget type, sinon ses prélèvements du calendrier. */
export function plannedFor(key, cat) {
  const b = S.get('budget', key);
  if (b && b.amounts && b.amounts[cat.id] != null) return Number(b.amounts[cat.id]) || 0;
  if (Number(cat.budget)) return Number(cat.budget);
  const p = period(key);
  return sum(occList(p.start, p.end).filter((o) => !o.skipped && isExpenseSc(o.sc) && scCategory(o.sc) === cat.id), (o) => o.amount);
}
export function budgetRows(key) {
  const st = stats(key);
  return S.categories('spend').map((c) => {
    const planned = round2(plannedFor(key, c));
    const actual = round2(st.byCat[c.id] || 0);
    return { c, planned, actual, ratio: planned > 0 ? actual / planned : actual > 0 ? Infinity : 0 };
  });
}

/* ---------------- Solde jour par jour (réel puis prévu) ---------------- */
export function dailyBalance(key = currentKey()) {
  const st = stats(key);
  const courant = S.courant();
  if (!courant) return [];
  const today = todayISO();
  const pts = [];
  let projected = null;
  const first = courant.openingDate && courant.openingDate > st.p.start && courant.openingDate <= st.p.end ? courant.openingDate : st.p.start;
  for (let d = first; d <= st.p.end; d = addDays(d, 1)) {
    if (d <= today) {
      pts.push({ date: d, value: accountBalance(courant.id, d), future: false });
    } else {
      if (projected === null) {
        projected = accountBalance(courant.id, today);
        // les échéances en retard non confirmées sont comptées aujourd'hui
        for (const o of st.pending) if (o.date <= today) projected += occEffect(o, courant.id);
        if (pts.length) pts[pts.length - 1].projectedStart = projected;
      }
      for (const o of st.pending) if (o.date === d) projected += occEffect(o, courant.id);
      pts.push({ date: d, value: round2(projected), future: true });
    }
  }
  return pts;
}

/* ---------------- Notifications du bandeau ---------------- */
export function notifications() {
  const out = [];
  const today = todayISO();
  const tomorrow = addDays(today, 1);
  const key = currentKey();
  const st = stats(key);
  // Échéances en retard ou du jour, à confirmer (mois en cours et précédent)
  // Échéances à confirmer : depuis le mois précédent, mais pas avant le mois où le suivi a commencé
  const opening = S.courant()?.openingDate;
  let from = period(addMonths(key, -1)).start;
  if (opening) from = from > period(keyOf(opening)).start ? from : period(keyOf(opening)).start;
  const due = occList(from, today).filter((o) => o.pending && (!o.sc.startDate || o.date >= o.sc.startDate));
  for (const o of due) out.push({ type: 'confirm', o });
  const dups = salaryDuplicates(st.p);
  if (dups.length) out.push({ type: 'dupsalary', list: dups });
  for (const o of occList(tomorrow, tomorrow).filter((x) => x.pending)) out.push({ type: 'tomorrow', o });
  if (!st.plan && st.isCurrent) out.push({ type: 'newmonth' });
  if (S.courant() && st.balance < 0) out.push({ type: 'negative', value: st.balance });
  else if (S.courant() && st.projected < 0) out.push({ type: 'projected', value: st.projected });
  for (const r of budgetRows(key)) if (r.planned > 0 && r.ratio >= 0.8) out.push({ type: 'budget', r });
  if (st.debtRatio > 0.35) out.push({ type: 'debt', value: st.debtRatio });
  for (const t of st.txs) if (isWithdrawal(t) && withdrawalInfo(t).left >= 1) out.push({ type: 'withdrawal', t, left: withdrawalInfo(t).left });
  return out;
}

/* ---------------- Historique ---------------- */
export function lastKeys(n, endKey = currentKey()) {
  return Array.from({ length: n }, (_, i) => addMonths(endKey, i - n + 1));
}
export function yearTotals(year) {
  const res = {};
  for (const t of S.list('tx')) {
    if (!isSpending(t) || keyOf(t.date).slice(0, 4) !== String(year)) continue;
    for (const x of expenseParts(t)) res[x.categoryId || '_'] = (res[x.categoryId || '_'] || 0) + x.amount;
  }
  return res;
}
