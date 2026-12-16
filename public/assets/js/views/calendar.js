// Calendrier des obligatoires, fiche d'une échéance, crédits.
import { S } from '../store.js';
import { occList, occurrences, scheduleEnd, stats, currentKey, isCredit, addDays, dateIn, keyOf, period, isSpending, isExpenseSc, scCategory, matchedTxIds, isSalarySc, salaryDuplicates, isBackTransfer } from '../calc.js';
import { money, signed, esc, fmtDate, fmtDayLong, todayISO, parseAmount, round2, addMonths, monthOf, monthLabel, capitalize, daysInMonth, sum } from '../utils.js';
import { topbar, seg, chips, bindChoices, choice, options, categoryOptions, toast, confirmBox, bar, catName, accName, fold, bindFolds } from '../ui.js';
import { bindOccButtons, occButtons, doneWord } from '../actions.js';
import { go, back } from '../router.js';
import { toConfirm, confirmCard } from './confirm.js';
import { withdrawalMeta } from './ops.js';

export const SC_TYPES = {
  fixe: { label: 'Charge fixe', color: '#257DE0' },
  abonnement: { label: 'Abonnement', color: '#E8692A' },
  credit: { label: 'Crédit', color: '#6A4CE2' },
  fractionne: { label: 'Paiement fractionné', color: '#D92D73' },
  virement: { label: 'Virement permanent', color: '#00A886' },
  revenu: { label: 'Revenu', color: '#067647' },
};
const EXTRA_COLOR = '#32D583';
export const scType = (sc) => (sc.kind === 'income' ? 'revenu' : sc.kind === 'transfer' ? 'virement' : sc.type || 'fixe');
const FREQ = { monthly: 'mensuelle', yearly: 'annuelle', installments: 'en plusieurs fois' };

function occMeta(o) {
  const sc = o.sc;
  let extra = FREQ[sc.freq] || '';
  if (sc.freq === 'installments') {
    const all = occurrences(sc, '1900-01-01', '2999-12-31');
    extra = `échéance ${all.indexOf(o.date) + 1} sur ${all.length}`;
  } else if (isCredit(sc) && sc.endDate) {
    extra = `crédit · ${occurrences(sc, o.date, sc.endDate).length} échéances restantes`;
  }
  const shownDate = o.tx && o.tx.date !== o.date ? `${fmtDate(o.tx.date)} (prévu le ${fmtDate(o.date)})` : fmtDate(o.date);
  if (sc.kind === 'transfer') return `${shownDate} · ${extra} · virement vers ${esc(accName(sc.toAccountId))}`;
  return `${shownDate} · ${extra} · ${esc(sc.kind === 'income' ? 'revenu' : S.modeLabel(sc.mode || 'prelevement').toLowerCase())}`;
}
function occState(o) {
  if (o.tx) return `<span class="tag" style="background:var(--green-soft);color:var(--green)">${doneWord(o.sc)} ✓</span>`;
  if (o.skipped) return '<span class="tag">pas ce mois-ci</span>';
  if (o.date <= todayISO()) return '<span class="tag" style="background:var(--orange-soft);color:var(--orange-strong)">à confirmer</span>';
  return '';
}

/* ---------------- Calendrier ---------------- */
export function calendrier(root, params, query) {
  const month = query.get('m') || monthOf(todayISO());
  const vue = ['out', 'in'].includes(query.get('vue')) ? query.get('vue') : 'all';
  const today = todayISO();
  const sel = query.get('d') || (monthOf(today) === month ? today : `${month}-01`);
  const first = `${month}-01`;
  const last = `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;
  const isIn = (o) => o.sc.kind === 'income';
  const occ = occList(first, last).filter((o) => (vue === 'all' ? true : vue === 'in' ? isIn(o) : !isIn(o)));
  // Recettes saisies à la main (hors revenus réguliers du calendrier)
  const matched = matchedTxIds();
  const extras = vue === 'out' ? [] : S.list('tx').filter((t) => t.type === 'income' && !t.scheduleId && !matched.has(t.id) && t.date >= first && t.date <= last).sort((a, b) => (a.date < b.date ? -1 : 1));
  // Dépenses réellement faites (saisies avec + ou prélèvements confirmés)
  const spent = vue === 'in' ? [] : S.list('tx').filter((t) => isSpending(t) && t.date >= first && t.date <= last).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)));
  const spentByDay = {};
  for (const t of spent) spentByDay[t.date] = (spentByDay[t.date] || 0) + t.amount;
  const byDay = {};
  for (const o of occ) (byDay[o.date] ||= []).push({ o });
  for (const t of extras) (byDay[t.date] ||= []).push({ t });
  // les prélèvements confirmés sont déjà affichés avec leur échéance
  for (const t of spent) if (!t.scheduleId && !matched.has(t.id)) (byDay[t.date] ||= []).push({ e: t });
  const link = (o) => '#/calendrier?' + new URLSearchParams({ m: month, vue, ...(sel ? { d: sel } : {}), ...o }).toString();
  const startDow = (new Date(first + 'T12:00:00').getDay() + 6) % 7;
  const cells = [];
  for (let i = 0; i < startDow; i++) cells.push('<span></span>');
  for (let d = 1; d <= daysInMonth(month); d++) {
    const iso = dateIn(month, d);
    const dots = (byDay[iso] || []).filter((x) => !x.e).slice(0, 3).map(({ o, t }) => (t ? `<i style="background:${EXTRA_COLOR}"></i>` : `<i style="background:${o.skipped ? '#C9CDD4' : SC_TYPES[scType(o.sc)].color};${o.tx ? 'opacity:.45' : ''}"></i>`)).join('');
    const n = (byDay[iso] || []).length;
    const dayTotal = spentByDay[iso];
    cells.push(`<a href="${link({ d: iso })}" class="${iso === today ? 'today' : ''}" aria-pressed="${iso === sel}" aria-label="${fmtDayLong(iso)}${dayTotal ? ', dépensé ' + money(dayTotal) : ''}${n ? ', ' + n + ' élément(s)' : ''}">${d}<span class="dots">${dots}</span><span class="spent">${dayTotal ? '−' + Math.round(dayTotal) : ''}</span></a>`);
  }

  const actionable = [];
  const line = (o, showButtons) => {
    const i = actionable.push(o) - 1;
    return `<div class="item" style="flex-wrap:wrap"><a href="#/echeance/${o.sc.id}" style="color:inherit;flex:1;min-width:0"><div>${esc(o.sc.label)} ${occState(o)}</div><div class="meta">${occMeta(o)}</div></a><b class="${isIn(o) ? 'pos' : ''}">${signed(isIn(o) ? o.amount : -o.amount)}</b>
    ${showButtons && o.pending && o.date <= today ? `<div class="note warn" style="width:100%;margin-top:6px;padding:8px 10px">${occButtons(o, i)}</div>` : ''}
    ${(o.tx || o.skipped) && showButtons ? `<div style="width:100%"><button class="link-btn small" data-act="occ-undo" data-i="${i}">Annuler</button></div>` : ''}</div>`;
  };
  const extraLine = (t) => `<a class="item" href="#/ajout?id=${t.id}"><div><div>${esc(t.label)} <span class="tag" style="background:var(--green-soft);color:var(--green)">reçu ✓</span></div><div class="meta">${fmtDate(t.date)} · recette ponctuelle · ${esc(catName(t.categoryId))}</div></div><b class="pos">${signed(t.amount)}</b></a>`;
  const expenseLine = (t, withDate = false) => {
    if (t.type === 'transfer') return `<a class="item" href="#/ajout?id=${t.id}"><div><div>${esc(t.label || 'Versement ' + accName(t.toAccountId))}</div><div class="meta">${withDate ? fmtDate(t.date) + ' · ' : ''}${esc(catName(scCategory({ kind: 'transfer', toAccountId: t.toAccountId })))} · virement vers ${esc(accName(t.toAccountId))} (compté en dépense)</div></div><b>${signed(-t.amount)}</b></a>`;
    return `<a class="item" href="#/ajout?id=${t.id}"><div><div>${esc(t.label)}</div><div class="meta">${withDate ? fmtDate(t.date) + ' · ' : ''}${esc(catName(t.categoryId))} · ${esc(S.modeLabel(t.mode))}${t.scheduleId ? ' · du calendrier' : ''}${t.note ? ' · ' + esc(t.note) : ''}${withdrawalMeta(t)}</div></div><b>${signed(-t.amount)}</b></a>`;
  };


  // Dépenses du mois de budget (d'un salaire au suivant), jour par jour (liste repliable)
  const sp = period(keyOf(sel));
  const spentP = S.list('tx').filter((t) => isSpending(t) && t.date >= sp.start && t.date <= sp.end).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)));
  const days = [];
  for (const t of spentP) {
    let d = days[days.length - 1];
    if (!d || d.date !== t.date) days.push((d = { date: t.date, list: [] }));
    d.list.push(t);
  }
  const spentCard = vue === 'in' ? '' : fold('cal-spent', `<h2>Dépenses jour par jour <span class="sub" style="font-weight:400;display:block">du ${fmtDate(sp.start)} au ${fmtDate(sp.end)}</span></h2><b>${signed(-sum(spentP, (t) => t.amount), true)}</b>`, `
      ${days.length ? days.map((d) => `<a class="day-head" href="${link({ d: d.date, m: monthOf(d.date) })}" style="padding:12px 0 0"><b>${d.date === today ? 'Aujourd\'hui · ' + fmtDate(d.date) : fmtDayLong(d.date)}</b><span>Dépensé : <b class="neg">${money(sum(d.list, (t) => t.amount))}</b></span></a>${d.list.map((t) => expenseLine(t)).join('')}`).join('') : '<div class="empty" style="padding:14px">Aucune dépense ce mois-ci.</div>'}
      <div style="padding:10px 0"><a class="link-btn" href="#/ajout">+ Ajouter une dépense</a></div>`);

  // À confirmer sur le mois de budget du jour choisi (à la place de la liste jour par jour)
  const cp = period(keyOf(sel));
  const conf = toConfirm(cp);
  const confFilter = (o) => (vue === 'all' ? true : vue === 'in' ? isIn(o) : !isIn(o));
  conf.late = conf.late.filter(confFilter);
  conf.upcoming = conf.upcoming.filter(confFilter);
  const confOffset = actionable.length;
  actionable.push(...conf.late, ...conf.upcoming);
  const confirmHtml = confirmCard(conf, confOffset, cp.key === currentKey() ? 'À confirmer ce mois-ci' : `À confirmer · du ${fmtDate(cp.start)} au ${fmtDate(cp.end)}`) || `<div class="card"><h2>À confirmer ce mois-ci</h2><p class="sub">Tout est confirmé ✓</p></div>`;

  // Recettes du mois de budget (d'un salaire au suivant), comme la carte Résultat
  const bp = period(keyOf(sel));
  // Exactement les mêmes opérations que la carte Résultat : toutes les recettes datées dans la période
  const inPending = occList(bp.start, bp.end).filter((o) => isIn(o) && o.pending && !(bp.salary && isSalarySc(o.sc)));
  const inTx = S.list('tx').filter((t) => (t.type === 'income' || isBackTransfer(t)) && t.date >= bp.start && t.date <= bp.end).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const received = sum(inTx, (t) => t.amount);
  const inToCome = sum(inPending, (o) => o.amount);
  const inLine = (t) => {
    const sc = t.scheduleId ? S.get('schedule', t.scheduleId) : null;
    const how = t.type === 'transfer' ? 'retour de ' + esc(accName(t.accountId)) : sc ? 'revenu régulier' + (t.occurrence && t.occurrence !== t.date ? ` (prévu le ${fmtDate(t.occurrence)})` : '') : matched.has(t.id) ? 'saisi à la main · rattaché au revenu régulier' : 'recette ponctuelle';
    return `<a class="item" href="#/ajout?id=${t.id}"><div><div>${esc(t.label || 'Virement')} <span class="tag" style="background:var(--green-soft);color:var(--green)">reçu ✓</span></div><div class="meta">${fmtDate(t.date)} · ${how}${t.categoryId ? ' · ' + esc(catName(t.categoryId)) : ''}</div></div><b class="pos">${signed(t.amount)}</b></a>`;
  };
  const recettesCard = vue === 'out' ? '' : fold('cal-in', `<h2>Recettes du mois <span class="sub" style="font-weight:400;display:block">du ${fmtDate(bp.start)} au ${fmtDate(bp.end)}</span></h2><b class="pos">${signed(received + inToCome, true)}</b>`, `
      <div class="grid2" style="margin:8px 0"><div class="stat"><span class="label">Déjà reçu</span><b class="pos">${money(received, true)}</b></div><div class="stat"><span class="label">Encore à recevoir</span><b>${money(inToCome, true)}</b></div></div>
      ${inPending.map((o) => line(o, true)).join('')}
      ${inTx.map(inLine).join('')}
      ${!inPending.length && !inTx.length ? '<div class="empty" style="padding:14px">Aucune recette ce mois-ci.</div>' : ''}
      <div class="row" style="padding:10px 0"><a class="link-btn" href="#/ajout?type=income">+ Recette ponctuelle</a><a class="link-btn" href="#/echeance/new?kind=income">+ Revenu régulier</a></div>`);

  const toCome = occ.filter((o) => o.pending && o.date >= today && !isIn(o));
  const hasTransfers = toCome.some((o) => o.sc.kind === 'transfer');
  const depensesCard = vue === 'in' ? '' : fold('cal-tocome', `<h2>${hasTransfers ? 'Dépenses et virements à venir' : 'Dépenses encore à venir'}</h2><b>${signed(-sum(toCome, (o) => o.amount), true)}</b>`, `
      ${toCome.length ? toCome.map((o) => line(o, false)).join('') : '<div class="empty" style="padding:14px">Plus rien à venir ce mois-ci.</div>'}`);

  const legend = Object.entries(SC_TYPES).filter(([k]) => (vue === 'all' ? true : vue === 'in' ? k === 'revenu' : k !== 'revenu')).map(([, t]) => `<span><i style="background:${t.color}"></i>${t.label}</span>`);
  if (vue !== 'out') legend.push(`<span><i style="background:${EXTRA_COLOR}"></i>Recette ponctuelle</span>`);
  if (vue !== 'in') legend.push('<span><b class="neg" style="font-size:11px">−45</b>&nbsp;Dépensé ce jour-là (€)</span>');

  // Résultat de la période de paie (du jour de paie au jour de paie suivant) qui contient le jour choisi
  const rp = period(keyOf(sel));
  const rs = stats(rp.key);
  const isNow = today >= rp.start && today <= rp.end;
  const isPast = today > rp.end;
  const resNow = round2(rs.incomeActual - rs.spent);
  const resEnd = round2(rs.income - rs.spent - rs.mandatoryToCome);
  // Argent pris sur les livrets pour couvrir le compte courant (pas de découvert) et pas encore remis
  const toPutBack = round2(rs.withdrawn - rs.deposited);
  const pLink = (d) => link({ m: monthOf(d), d });
  const dups = salaryDuplicates(rp);
  const resultCard = `<div class="card" id="result">
      ${dups.length ? `<div class="note danger" style="margin-bottom:8px"><b>Salaire enregistré ${dups.length} fois sur cette période :</b> ${dups.map((t) => `<a href="#/ajout?id=${t.id}" style="text-decoration:underline">${esc(t.label)} du ${fmtDate(t.date)} (${money(t.amount)})</a>`).join(', ')}. Si c'est un doublon, ouvrez-en un et supprimez-le : les recettes seront alors justes.</div>` : ''}
      <div class="period"><a class="icon-btn" href="${pLink(addDays(rp.start, -1))}" aria-label="Période de paie précédente">‹</a><div class="label"><b>Résultat</b><span class="sub">du ${fmtDate(rp.start)} au ${fmtDate(rp.end)}</span></div><a class="icon-btn" href="${pLink(addDays(rp.end, 1))}" aria-label="Période de paie suivante">›</a></div>
      <div class="item"><span>Recettes reçues</span><b class="pos">${signed(rs.incomeActual)}</b></div>
      <div class="item"><span>Dépenses faites</span><b>${signed(-rs.spent)}</b></div>
      <div class="item" style="border-bottom:0"><span><b>${isPast ? 'Résultat de la période' : 'Résultat à ce jour'}</b></span><b class="${resNow < 0 ? 'neg' : 'pos'}" style="font-size:20px">${signed(resNow)}</b></div>
      ${rs.incomeToCome || rs.mandatoryToCome ? `<p class="sub" style="margin-top:4px">${isPast ? 'Non confirmé' : 'Encore à venir'} : ${rs.incomeToCome ? `+${money(rs.incomeToCome)} de recettes` : ''}${rs.incomeToCome && rs.mandatoryToCome ? ' et ' : ''}${rs.mandatoryToCome ? `−${money(rs.mandatoryToCome)} de prélèvements` : ''}.<br><b>Résultat prévu fin de période : <span class="${resEnd < 0 ? 'neg' : 'pos'}">${signed(resEnd)}</span></b></p>` : ''}
      ${rs.withdrawn > 0 || rs.deposited > 0 || rs.transfersToCome > 0 ? `<div style="margin-top:10px;padding-top:8px;border-top:1px solid var(--line)">
        <h2 style="font-size:15px">Mouvements avec l'épargne <span class="sub" style="font-weight:400">· hors résultat</span></h2>
        <div class="item"><span>Sorti des livrets</span><b>${money(rs.withdrawn)}</b></div>
        <div class="item"><span>Remis sur les livrets</span><b>${money(rs.deposited)}</b></div>
        ${toPutBack > 0.004
          ? `<div class="item" style="border-bottom:0"><span><b>Reste à remettre</b></span><b class="neg">${money(toPutBack)}</b></div>${rs.transfersToCome > 0 ? `<p class="sub">Virements permanents encore prévus : ${money(rs.transfersToCome)}${rs.transfersToCome >= toPutBack ? ', ils couvriront ce qui manque' : ''}.</p>` : ''}`
          : `<div class="item" style="border-bottom:0"><span><b>${rs.withdrawn > 0 ? 'Tout est remis ✓ · épargné en plus' : 'Épargné'}</b></span><b class="pos">${money(-toPutBack)}</b></div>${rs.transfersToCome > 0 ? `<p class="sub">Encore prévu : ${money(rs.transfersToCome)} de virements permanents.</p>` : ''}`}
      </div>` : ''}
    </div>`;

  root.innerHTML = `<div class="screen">
    <div class="head"><h1>Calendrier</h1><div style="display:flex;gap:6px"><a class="pill-btn" href="#/echeances" style="background:#fff;color:var(--ink-2);border:1px solid var(--field)">Toutes</a><a class="pill-btn" href="#/echeance/new${vue === 'in' ? '?kind=income' : ''}">+ ${vue === 'in' ? 'Revenu' : 'Échéance'}</a></div></div>
    ${resultCard}
    <div class="seg">${[['all', 'Tout'], ['out', 'Dépenses'], ['in', 'Recettes']].map(([v, l]) => `<a href="${link({ vue: v })}"${v === vue ? ' aria-current="true"' : ''}>${l}</a>`).join('')}</div>
    <div class="card">
      <div class="period"><a class="icon-btn" href="${link({ m: addMonths(month, -1), d: '' })}" aria-label="Mois précédent">‹</a><div class="label"><b>${capitalize(monthLabel(month))}</b></div><a class="icon-btn" href="${link({ m: addMonths(month, 1), d: '' })}" aria-label="Mois suivant">›</a></div>
      <div class="cal" style="margin-top:10px">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => `<span class="dow">${d}</span>`).join('')}${cells.join('')}</div>
      <div class="legend" style="margin-top:10px">${legend.join('')}</div>
    </div>
    ${vue === 'in' ? confirmHtml + recettesCard : confirmHtml + spentCard + depensesCard + recettesCard}
    <a class="card row" href="#/credits" style="color:inherit"><b>Mes crédits</b><span class="muted">›</span></a>
  </div>`;
  bindOccButtons(root, actionable);
  bindFolds(root);
}

/* ---------------- Ajouter / modifier une échéance ---------------- */
export function echeance(root, params, query) {
  const isNew = params.id === 'new';
  const sc = isNew ? null : S.get('schedule', params.id);
  if (!isNew && !sc) return go('#/calendrier');
  const presetKind = ['income', 'transfer'].includes(query.get('kind')) ? query.get('kind') : 'expense';
  const st = {
    kind: sc?.kind || presetKind,
    type: sc?.type || (query.get('type') === 'credit' ? 'credit' : 'fixe'),
    freq: sc?.freq || 'monthly',
    tracking: sc?.tracking || 'full',
    from: sc?.accountId || query.get('from') || null,
    to: sc?.toAccountId || query.get('to') || null,
  };
  if (st.kind === 'transfer') {
    st.from ||= S.courant()?.id;
    st.to ||= (S.livrets()[0] || {}).id || null;
  }
  const courant = S.courant();
  const today = todayISO();
  function render() {
    const f = (k, d = '') => esc(sc?.[k] ?? d);
    const income = st.kind === 'income';
    const transfer = st.kind === 'transfer';
    const credit = !income && !transfer && st.type === 'credit';
    const accOpts = S.accounts().map((a) => [a.id, a.name]);
    const toAcc = S.get('account', st.to);
    const fromAcc = S.get('account', st.from);
    const goalAcc = toAcc?.type === 'livret' ? toAcc : fromAcc?.type === 'livret' ? fromAcc : null;
    const goalOpts = goalAcc ? S.goals().filter((g) => g.accountId === goalAcc.id).map((g) => [g.id, g.name]) : [];
    root.innerHTML = `<div class="screen no-nav">
      <div class="topbar"><button class="link-btn" data-act="cancel">Annuler</button><h1>${isNew ? (income ? 'Nouveau revenu' : transfer ? 'Virement permanent' : 'Nouvelle échéance') : 'Modifier'}</h1><div></div></div>
      <p class="sub">${income ? 'Un revenu qui revient : salaire, CAF, pension… Il compte dans les revenus du mois et se confirme d\'un clic.' : transfer ? 'Un virement qui revient tout seul, par exemple vers une assurance vie ou un livret. Ce n\'est pas une dépense : c\'est de l\'épargne, prévue dans « Il me reste » et confirmée d\'un clic.' : 'Une dépense obligatoire qui revient : loyer, abonnement, crédit, paiement en plusieurs fois…'}</p>
      ${seg('kind', [['expense', 'Dépense'], ['income', 'Revenu'], ['transfer', 'Virement']], st.kind)}
      <label class="field">Nom<input id="label" value="${f('label')}" placeholder="${income ? 'ex. Salaire' : transfer ? 'ex. Versement assurance vie' : 'ex. Loyer, Netflix, Fnac TV…'}"></label>
      ${transfer ? `<div class="grid2"><label class="field">De<select id="from">${options(accOpts, st.from)}</select></label><label class="field">Vers<select id="to">${options(accOpts, st.to)}</select></label></div>
        ${goalOpts.length ? `<label class="field">Pour quel objectif ?<select id="goal">${options(goalOpts, sc?.goalId || '', 'Argent libre (sans objectif)')}</select></label>` : ''}
        ${S.livrets().length ? '' : '<p class="small neg">Ajoutez d\'abord votre assurance vie ou votre livret dans Plus › Réglages › Comptes.</p>'}` : ''}
      <label class="field">Montant de chaque ${transfer ? 'virement' : 'échéance'} (€)<input id="amount" inputmode="decimal" value="${sc ? String(sc.amount).replace('.', ',') : ''}" placeholder="0,00"></label>
      ${!income && !transfer ? `<div class="field">Type${chips('type', Object.entries(SC_TYPES).filter(([k]) => k !== 'revenu' && k !== 'virement').map(([k, v]) => [k, v.label]), st.type)}</div>` : ''}
      <div class="field">Fréquence${seg('freq', [['monthly', 'Mensuelle'], ['yearly', 'Annuelle'], ...(income || transfer ? [] : [['installments', 'En plusieurs fois']])], st.freq)}</div>
      ${st.freq === 'installments' ? `<div class="grid2"><label class="field">Nombre d'échéances<input id="count" inputmode="numeric" value="${f('count', 4)}"></label><label class="field">Première échéance<input id="startDate" type="date" value="${f('startDate', today)}"></label></div><div class="sub" id="instInfo"></div>`
      : `<div class="grid2"><label class="field">Jour du mois<input id="day" inputmode="numeric" value="${f('day', income ? S.settings().payDay || 1 : Number(today.slice(8)))}"></label>
        ${st.freq === 'yearly' ? `<label class="field">Mois<select id="month">${options(Array.from({ length: 12 }, (_, i) => [i + 1, capitalize(monthLabel(`2026-${String(i + 1).padStart(2, '0')}`, 'month'))]), sc?.month || Number(today.slice(5, 7)))}</select></label>` : `<label class="field">À partir du<input id="startDate" type="date" value="${f('startDate', today)}"></label>`}</div>
        ${st.freq === 'yearly' ? `<label class="field">À partir du<input id="startDate" type="date" value="${f('startDate', today)}"></label>` : ''}
        <label class="field">${credit ? 'Dernière échéance (fin du crédit)' : 'Jusqu\'au (facultatif)'}<input id="endDate" type="date" value="${f('endDate')}"></label>`}
      ${credit ? `<div class="card"><h2>Suivi du crédit</h2>${seg('tracking', [['full', 'Suivi complet'], ['simple', 'Simple mensualité']], st.tracking)}
        ${st.tracking === 'full' ? `<label class="field" style="margin-top:10px">Montant emprunté (€)<input id="borrowed" inputmode="decimal" value="${f('borrowed')}"></label><p class="sub" style="margin-top:6px">Le capital restant dû est estimé à partir du montant emprunté et des échéances restantes.</p>` : '<p class="sub" style="margin-top:8px">La mensualité apparaît dans le calendrier et compte dans le taux d\'endettement.</p>'}</div>` : ''}
      ${transfer ? '' : `<label class="field">Catégorie<select id="cat">${options([], '', 'Choisir…')}${categoryOptions(income ? 'income' : 'expense', sc?.categoryId || (income ? 'salaire' : credit ? 'credits' : st.type === 'abonnement' ? 'abonnements' : ''))}</select></label>
      <div class="grid2">${!income ? `<label class="field">Paiement<select id="mode">${options(S.modes().map((m) => [m.id, m.label]), sc?.mode || 'prelevement')}</select></label>` : ''}
        <label class="field">Compte<select id="acc">${options(accOpts, sc?.accountId || courant?.id)}</select></label></div>`}
      <div class="form-error" id="err" role="alert"></div>
      <button class="btn block big" data-act="save">${isNew ? 'Ajouter au calendrier' : 'Enregistrer'}</button>
      ${!isNew ? '<button class="btn block danger" data-act="delete">Supprimer cette échéance</button>' : ''}
    </div>`;
    bindChoices(root, (name, v) => {
      keep();
      st[name] = v;
      if (name === 'kind' && v !== 'expense') st.freq = st.freq === 'installments' ? 'monthly' : st.freq;
      if (name === 'kind' && v === 'transfer') {
        st.from ||= S.courant()?.id;
        st.to ||= (S.livrets()[0] || {}).id || null;
      }
      render();
    });
    ['#from', '#to'].forEach((s) =>
      root.querySelector(s)?.addEventListener('change', () => {
        keep();
        st.from = root.querySelector('#from').value;
        st.to = root.querySelector('#to').value;
        delete draft.goal;
        render();
      }),
    );
    const q = (s) => root.querySelector(s);
    q('[data-act="cancel"]').addEventListener('click', () => back('#/calendrier'));
    q('[data-act="save"]').addEventListener('click', save);
    q('[data-act="delete"]')?.addEventListener('click', remove);
    const info = () => {
      const el = q('#instInfo');
      if (!el) return;
      const n = Math.max(1, parseInt(q('#count').value) || 1);
      const s = q('#startDate').value || today;
      const end = scheduleEnd({ freq: 'installments', count: n, startDate: s, day: Number(s.slice(8)) });
      el.textContent = `Dernière échéance : ${fmtDate(end, { day: 'numeric', month: 'long', year: 'numeric' })} · total ${money((parseAmount(q('#amount').value) || 0) * n)}`;
    };
    ['#count', '#startDate', '#amount'].forEach((s) => q(s)?.addEventListener('input', info));
    info();
  }
  // garde les valeurs saisies quand on change d'option
  let draft = {};
  function keep() {
    root.querySelectorAll('input[id],select[id]').forEach((el) => (draft[el.id] = el.value));
  }
  const origRender = render;
  render = function () {
    origRender();
    for (const [id, v] of Object.entries(draft)) {
      const el = root.querySelector('#' + id);
      if (el && v !== '') el.value = v;
    }
  };

  async function save(e) {
    const q = (s) => root.querySelector(s);
    const err = q('#err');
    const label = q('#label').value.trim();
    const amount = round2(parseAmount(q('#amount').value));
    if (!label) return (err.textContent = 'Indiquez un nom.');
    if (!Number.isFinite(amount) || amount <= 0) return (err.textContent = 'Indiquez un montant supérieur à 0.');
    const transfer = st.kind === 'transfer';
    if (transfer && (!q('#from').value || q('#from').value === q('#to').value)) return (err.textContent = 'Choisissez deux comptes différents.');
    const data = {
      ...(sc || {}),
      label,
      amount,
      kind: st.kind,
      type: st.kind === 'income' ? 'revenu' : transfer ? 'virement' : st.type,
      freq: st.freq,
      categoryId: transfer ? null : q('#cat').value || null,
      mode: st.kind === 'expense' ? q('#mode').value : 'virement',
      accountId: transfer ? q('#from').value : q('#acc').value,
      toAccountId: transfer ? q('#to').value : null,
      goalId: transfer ? q('#goal')?.value || null : null,
      skips: sc?.skips || [],
    };
    if (st.freq === 'installments') {
      data.count = Math.max(1, parseInt(q('#count').value) || 1);
      data.startDate = q('#startDate').value || today;
      data.day = Number(data.startDate.slice(8));
      data.endDate = scheduleEnd(data);
    } else {
      const day = parseInt(q('#day').value);
      if (!(day >= 1 && day <= 31)) return (err.textContent = 'Le jour du mois doit être entre 1 et 31.');
      data.day = day;
      data.startDate = q('#startDate').value || today;
      data.endDate = q('#endDate').value || null;
      if (st.freq === 'yearly') data.month = Number(q('#month').value);
      delete data.count;
    }
    if (data.type === 'credit') {
      data.tracking = st.tracking;
      data.borrowed = st.tracking === 'full' ? round2(parseAmount(q('#borrowed')?.value) || 0) : null;
      if (st.tracking === 'full' && !data.endDate) return (err.textContent = 'Indiquez la date de la dernière échéance du crédit.');
    }
    e.target.disabled = true;
    try {
      await S.put('schedule', data);
      toast(isNew ? (transfer ? 'Virement permanent ajouté' : 'Ajouté au calendrier') : 'Échéance enregistrée');
      back('#/calendrier');
    } catch (x) {
      err.textContent = x.message;
      e.target.disabled = false;
    }
  }
  async function remove() {
    if (!(await confirmBox('Supprimer cette échéance ?', 'Les opérations déjà confirmées restent dans l\'historique.', 'Supprimer', true))) return;
    try {
      await S.del('schedule', sc.id);
      toast('Échéance supprimée');
      back('#/calendrier');
    } catch (x) {
      toast(x.message, true);
    }
  }
  render();
}

/* ---------------- Crédits ---------------- */
export function creditInfo(sc) {
  const today = todayISO();
  const start = sc.startDate || today;
  const end = scheduleEnd(sc) || addDays(today, 3650);
  const all = occurrences(sc, start, end);
  const left = occurrences(sc, addDays(today, 1), end).filter((d) => !(sc.skips || []).includes(d)).length;
  const total = all.length;
  const borrowed = Number(sc.borrowed) || 0;
  const remaining = total ? round2((borrowed * left) / total) : 0;
  return { total, left, done: total - left, borrowed, remaining, repaid: round2(borrowed - remaining), ratio: total ? (total - left) / total : 0, end };
}
export function credits(root) {
  const st = stats(currentKey());
  const list = S.list('schedule').filter(isCredit);
  const pctV = Math.round(st.debtRatio * 100);
  root.innerHTML = `<div class="screen">
    ${topbar('Mes crédits', { back: '#/plus' })}
    <div class="card"><div class="row"><h2>Taux d'endettement</h2><b class="${pctV > 35 ? 'neg' : 'pos'}">${pctV} % ${pctV > 35 ? '⚠' : '✓'}</b></div>
      ${bar(st.debtRatio / 0.35, pctV > 35 ? 'var(--red)' : 'var(--violet)')}
      <p class="sub" style="margin-top:6px">${money(st.creditMonthly, true)} de mensualités sur ${money(st.income, true)} de revenus · alerte au-delà de 35 %</p></div>
    ${list.length ? list.map((sc) => {
      const ci = creditInfo(sc);
      const full = sc.tracking !== 'simple' && ci.borrowed > 0;
      return `<a class="card" href="#/echeance/${sc.id}" style="color:inherit">
        <div class="row"><h2>${esc(sc.label)}</h2><span class="tag">${full ? 'suivi complet' : 'simple mensualité'}</span></div>
        <div class="sub">${money(sc.amount, true)}/mois · prélevé le ${sc.day}${sc.endDate ? ' · fin en ' + monthLabel(monthOf(ci.end)) : ''}</div>
        ${full ? `<div class="grid2" style="margin-top:10px"><div class="stat"><span class="label">Remboursé</span><b>${money(ci.repaid, true)}</b></div><div class="stat"><span class="label">Reste dû (estimé)</span><b>${money(ci.remaining, true)}</b></div></div>
          ${bar(ci.ratio, 'var(--violet)')}<div class="sub" style="margin-top:6px">${Math.round(ci.ratio * 100)} % · ${ci.left} échéances restantes sur ${ci.total}</div>`
        : sc.endDate ? `<div class="sub" style="margin-top:6px">${ci.left} échéances restantes</div>` : ''}
      </a>`;
    }).join('') : '<div class="card empty">Aucun crédit enregistré.</div>'}
    <a class="btn block secondary" href="#/echeance/new?type=credit">+ Ajouter un crédit</a>
  </div>`;
}

/* ---------------- Toutes mes échéances ---------------- */
/** Équivalent mensuel d'une échéance (annuelle ÷ 12). */
const perMonth = (sc) => (sc.freq === 'yearly' ? (Number(sc.amount) || 0) / 12 : Number(sc.amount) || 0);
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

function scWhen(sc) {
  if (sc.freq === 'yearly') return `le ${sc.day} ${MONTHS[(Number(sc.month) || 1) - 1]} chaque année`;
  if (sc.freq === 'installments') return `le ${sc.day || Number((sc.startDate || '').slice(8)) || 1} · ${sc.count} fois`;
  return `le ${sc.day} de chaque mois`;
}

export function echeances(root, params, query) {
  const vue = ['out', 'in', 'transfer'].includes(query.get('vue')) ? query.get('vue') : 'all';
  const today = todayISO();
  const far = addDays(today, 3 * 366);
  const all = S.list('schedule').map((sc) => {
    const end = scheduleEnd(sc);
    const next = occurrences(sc, today, far)[0] || null;
    const ended = !next && (!!end && end < today || sc.freq === 'installments');
    const left = sc.freq === 'installments' || (sc.endDate && isCredit(sc)) ? occurrences(sc, today, end || far).length : null;
    return { sc, next, ended, left, type: scType(sc) };
  });
  const isOut = (x) => isExpenseSc(x.sc);
  const active = all.filter((x) => !x.ended);
  const tot = (f) => sum(active.filter(f), (x) => perMonth(x.sc));
  const outM = tot(isOut);
  const inM = tot((x) => x.sc.kind === 'income');
  const trM = tot((x) => x.sc.kind === 'transfer' && !isExpenseSc(x.sc));
  const shown = all.filter((x) => (vue === 'all' ? true : vue === 'in' ? x.sc.kind === 'income' : vue === 'transfer' ? x.sc.kind === 'transfer' : isOut(x)));
  const order = ['fixe', 'abonnement', 'credit', 'fractionne', 'virement', 'revenu'];
  const line = (x) => {
    const sc = x.sc;
    const sign = sc.kind === 'income' ? 'pos' : '';
    const freq = sc.freq === 'yearly' ? ' /an' : sc.freq === 'installments' ? ' /mois' : ' /mois';
    const sub = [
      scWhen(sc),
      sc.kind === 'transfer' ? `${esc(accName(sc.accountId))} → ${esc(accName(sc.toAccountId))}${isExpenseSc(sc) ? ' · compté en dépense' : ''}` : sc.kind === 'income' ? '' : esc(catName(sc.categoryId)),
      x.left != null && !x.ended ? `${x.left} échéance${x.left > 1 ? 's' : ''} restante${x.left > 1 ? 's' : ''}` : '',
    ].filter(Boolean).join(' · ');
    const nxt = x.ended ? `terminée${scheduleEnd(sc) ? ' le ' + fmtDate(scheduleEnd(sc)) : ''}` : x.next ? `prochaine : ${fmtDate(x.next)}` : '';
    return `<a class="item" href="#/echeance/${sc.id}"><div style="min-width:0"><div>${esc(sc.label)}</div><div class="meta">${sub}</div><div class="meta">${nxt}</div></div><b class="${sign}" style="white-space:nowrap">${money(sc.amount)}<span class="sub" style="font-weight:400">${freq}</span></b></a>`;
  };
  const groups = order
    .map((t) => {
      const list = shown.filter((x) => x.type === t && !x.ended).sort((a, b) => ((a.next || '9') < (b.next || '9') ? -1 : 1));
      if (!list.length) return '';
      const m = sum(list, (x) => perMonth(x.sc));
      return fold('ech-' + t, `<h2><i class="dot" style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${SC_TYPES[t].color};margin-right:6px"></i>${SC_TYPES[t].label}${list.length > 1 ? 's' : ''} <span class="sub" style="font-weight:400">(${list.length})</span></h2><b>${money(m, true)}/mois</b>`, list.map(line).join(''));
    })
    .join('');
  const ended = shown.filter((x) => x.ended);
  root.innerHTML = `<div class="screen">
    ${topbar('Mes échéances', { back: '#/plus', right: `<a class="pill-btn" style="white-space:nowrap" href="#/echeance/new${vue === 'in' ? '?kind=income' : vue === 'transfer' ? '?kind=transfer' : ''}">+ Ajouter</a>` })}
    <div class="card">
      <h2>Chaque mois, en moyenne</h2>
      <div class="item"><span>Prélèvements et charges</span><b>${money(outM, true)}</b></div>
      <div class="item"><span>Virements permanents (épargne)</span><b>${money(trM, true)}</b></div>
      <div class="item"><span>Revenus réguliers</span><b class="pos">${money(inM, true)}</b></div>
      <div class="item" style="border-bottom:0"><span><b>Reste après échéances</b></span><b class="${inM - outM - trM < 0 ? 'neg' : 'pos'}">${money(inM - outM - trM, true)}</b></div>
      <p class="sub" style="margin-top:6px">Les échéances annuelles comptent pour 1/12 par mois. Soit ${money(outM * 12, true)} de charges par an.</p>
    </div>
    <div class="seg">${[['all', 'Tout'], ['out', 'Dépenses'], ['transfer', 'Virements'], ['in', 'Revenus']].map(([v, l]) => `<a href="#/echeances?vue=${v}"${v === vue ? ' aria-current="true"' : ''}>${l}</a>`).join('')}</div>
    ${groups || '<div class="card empty">Aucune échéance ici. Ajoutez vos prélèvements, abonnements, crédits ou virements permanents.</div>'}
    ${ended.length ? fold('ech-ended', `<h2>Terminées <span class="sub" style="font-weight:400">(${ended.length})</span></h2>`, ended.map(line).join(''), false) : ''}
    <a class="btn block secondary" href="#/calendrier">Voir dans le calendrier</a>
  </div>`;
  bindFolds(root);
}
