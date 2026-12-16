// Historique, recherche, analyse (« pourquoi je suis à découvert ») et bilan du mois.
import { S, FAMILIES, SPEND_FAMILIES } from '../store.js';
import { expenseParts, isSpending, isBackTransfer, stats, lastKeys, currentKey, period, periodName, yearTotals, keyOf, dailyBalance, budgetRows, addDays } from '../calc.js';
import { money, signed, esc, fmtDate, addMonths, sum, normalize, parseAmount, monthLabel, round2, todayISO, capitalize } from '../utils.js';
import { columns, lineChart, toast, catName, accName, bar, fold, bindFolds } from '../ui.js';
import { go, refresh } from '../router.js';

const tabs = (cur) =>
  `<div class="seg">${[['mois', 'Mois'], ['annee', 'Année'], ['cat', 'Catégorie'], ['recherche', 'Recherche']].map(([v, l]) => `<a href="#/historique?vue=${v}"${v === cur ? ' aria-current="true"' : ''}>${l}</a>`).join('')}</div>`;

export function historique(root, params, query) {
  const vue = query.get('cat') ? 'cat' : query.get('vue') || 'mois';
  if (vue === 'recherche') return recherche(root, query);
  let body = '';
  if (vue === 'mois') {
    const keys = lastKeys(12);
    const sel = query.get('m') || currentKey();
    const groups = keys.map((k) => {
      const s = stats(k);
      return { label: monthLabel(k, 'short').slice(0, 3), title: periodName(k), values: [s.incomeActual, s.spent] };
    });
    const st = stats(sel);
    const cats = Object.entries(st.byCat).sort((a, b) => b[1] - a[1]);
    const prev = stats(addMonths(sel, -1));
    body = `<div class="card"><div class="row"><h2>Revenus et dépenses</h2><span class="legend"><span><i style="background:#067647"></i>Revenus</span><span><i style="background:#E8692A"></i>Dépenses</span></span></div>
      <div style="margin-top:12px">${columns(groups, ['#067647', '#E8692A'], { selected: keys.indexOf(sel), act: 'month' })}</div>
      <p class="sub" style="margin-top:8px">Touchez un mois pour voir son détail.</p></div>
      <div class="card"><h2>${periodName(sel)}</h2><p class="sub">du ${fmtDate(st.p.start)} au ${fmtDate(st.p.end)}${st.p.salary ? ' · d\'un salaire au suivant' : ''}</p>
        <div class="grid3" style="margin-top:8px"><div class="stat"><span class="label">Revenus</span><b class="pos">${money(st.incomeActual, true)}</b></div><div class="stat"><span class="label">Dépenses</span><b>${money(st.spent, true)}</b></div><div class="stat"><span class="label">Différence</span><b class="${st.incomeActual - st.spent < 0 ? 'neg' : 'pos'}">${signed(st.incomeActual - st.spent, true)}</b></div></div>
        <p class="sub" style="margin-top:6px">Épargne nette : ${signed(st.netSaved, true)} · ${prev.spent ? `dépenses ${st.spent >= prev.spent ? '+' : '−'}${Math.abs(Math.round(((st.spent - prev.spent) / prev.spent) * 100))} % par rapport au mois d'avant` : ''}</p>
        ${cats.map(([cid, v]) => `<a class="item" href="#/historique?cat=${cid}"><span>${esc(catName(cid))}</span><b>${money(v)}</b></a>`).join('') || '<div class="empty">Aucune dépense ce mois-là.</div>'}</div>
      ${(() => {
        const list = st.txs.filter(isSpending).sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : (b.createdAt || 0) - (a.createdAt || 0)));
        return fold('hist-list', `<h2>Toutes les dépenses <span class="sub" style="font-weight:400">(${list.length})</span></h2><b>${signed(-st.spent, true)}</b>`, list.map((t) => `<a class="item" href="#/ajout?id=${t.id}"><div><div>${esc(t.label || 'Versement ' + accName(t.toAccountId))}</div><div class="meta">${fmtDate(t.date)} · ${esc(catName(expenseParts(t)[0]?.categoryId))}</div></div><b>${signed(-t.amount)}</b></a>`).join('') || '<div class="empty" style="padding:14px">Aucune dépense.</div>', false);
      })()}`;
    setTimeout(() => {
      root.querySelectorAll('[data-act="month"]').forEach((b) => b.addEventListener('click', () => go(`#/historique?vue=mois&m=${keys[Number(b.dataset.i)]}`)));
    });
  } else if (vue === 'annee') {
    const year = Number(query.get('y') || currentKey().slice(0, 4));
    const cur = yearTotals(year);
    const prev = yearTotals(year - 1);
    const ids = [...new Set([...Object.keys(cur), ...Object.keys(prev)])].sort((a, b) => (cur[b] || 0) - (cur[a] || 0));
    const tc = sum(Object.values(cur));
    const tp = sum(Object.values(prev));
    const income = sum(S.list('tx').filter((t) => (t.type === 'income' || isBackTransfer(t)) && keyOf(t.date).startsWith(String(year))), (t) => t.amount);
    body = `<div class="period"><a class="icon-btn" href="#/historique?vue=annee&y=${year - 1}">‹</a><div class="label"><b>${year}</b><span>comparé à ${year - 1}</span></div><a class="icon-btn" href="#/historique?vue=annee&y=${year + 1}">›</a></div>
      <div class="grid2"><div class="card stat"><span class="label">Dépenses ${year}</span><b>${money(tc, true)}</b><span class="small muted">${year - 1} : ${money(tp, true)}</span></div><div class="card stat"><span class="label">Revenus ${year}</span><b class="pos">${money(income, true)}</b></div></div>
      <p class="sub" style="margin:0 4px">Chaque mois de budget va d'un salaire reçu au suivant ; l'année ${year} regroupe les mois de budget de janvier à décembre ${year}.</p>
      <div class="card"><h2>Total par catégorie</h2><table class="data"><thead><tr><th>Catégorie</th><th>${year}</th><th>${year - 1}</th><th>Écart</th></tr></thead><tbody>
      ${ids.map((id) => {
        const a = cur[id] || 0;
        const b = prev[id] || 0;
        return `<tr><td><a href="#/historique?cat=${id}">${esc(catName(id))}</a></td><td>${money(a, true)}</td><td>${money(b, true)}</td><td class="${a > b ? 'neg' : 'pos'}">${b ? signed(a - b, true) : '—'}</td></tr>`;
      }).join('') || '<tr><td colspan="4" class="muted">Aucune dépense.</td></tr>'}</tbody></table></div>`;
  } else {
    const cats = S.categories('spend');
    const cid = query.get('cat') || cats[0]?.id;
    const keys = lastKeys(12);
    const vals = keys.map((k) => stats(k).byCat[cid] || 0);
    const avg = sum(vals) / Math.max(1, vals.filter((v, i) => v || i > 0).length);
    body = `<label class="field">Catégorie<select id="cat">${cats.map((c) => `<option value="${c.id}"${c.id === cid ? ' selected' : ''}>${esc(c.name)}</option>`).join('')}</select></label>
      <div class="card"><h2>${esc(catName(cid))} mois par mois</h2><div style="margin-top:12px">${columns(keys.map((k, i) => ({ label: monthLabel(k, 'short').slice(0, 3), values: [vals[i]] })), [FAMILIES[(S.get('category', cid) || {}).family || 'extra'].color])}</div>
        <div class="grid3" style="margin-top:12px"><div class="stat"><span class="label">Ce mois-ci</span><b>${money(vals[11], true)}</b></div><div class="stat"><span class="label">Moyenne</span><b>${money(avg, true)}</b></div><div class="stat"><span class="label">Sur 12 mois</span><b>${money(sum(vals), true)}</b></div></div></div>
      ${(() => {
        const rows = S.list('tx').filter(isSpending).flatMap((t) => expenseParts(t).filter((x) => x.categoryId === cid).map((x) => ({ t, x }))).sort((a, b) => (a.t.date < b.t.date ? 1 : -1)).slice(0, 60);
        if (!rows.length) return '<div class="card empty">Aucune dépense dans cette catégorie.</div>';
        const byKey = [];
        for (const r of rows) {
          const k = keyOf(r.t.date);
          let g = byKey[byKey.length - 1];
          if (!g || g.k !== k) byKey.push((g = { k, rows: [] }));
          g.rows.push(r);
        }
        return byKey.map((g, i) => {
          const p = period(g.k);
          return fold('hist-cat-' + i, `<h2>${periodName(g.k)} <span class="sub" style="font-weight:400">du ${fmtDate(p.start)} au ${fmtDate(p.end)}</span></h2><b>${signed(-sum(g.rows, (r) => r.x.amount), true)}</b>`, g.rows.map(({ t, x }) => `<a class="item" href="#/ajout?id=${t.id}"><div><div>${esc(x.label || t.label || 'Versement ' + accName(t.toAccountId))}</div><div class="meta">${fmtDate(t.date)}${x.label ? ' · payé avec ' + esc(t.label) : ''}</div></div><b>${signed(-x.amount)}</b></a>`).join(''), i < 2);
        }).join('');
      })()}`;
    setTimeout(() => root.querySelector('#cat')?.addEventListener('change', (e) => go('#/historique?cat=' + e.target.value)));
  }
  root.innerHTML = `<div class="screen">${backTop('Historique')}${tabs(vue)}${body}</div>`;
  bindFolds(root);
}
const backTop = (t) => `<div class="topbar"><a class="back" href="#/plus" data-back aria-label="Retour">‹</a><h1>${t}</h1><div></div></div>`;

function recherche(root, query) {
  const q = query.get('q') || '';
  root.innerHTML = `<div class="screen">${backTop('Historique')}${tabs('recherche')}
    <label class="field"><span class="sr-only">Rechercher</span><input id="q" type="search" placeholder="Commerçant, mot-clé ou montant…" value="${esc(q)}" autocomplete="off"></label>
    <div id="res"></div></div>`;
  const input = root.querySelector('#q');
  const res = root.querySelector('#res');
  function run() {
    const v = input.value.trim();
    history.replaceState(null, '', '#/historique?vue=recherche&q=' + encodeURIComponent(v));
    if (v.length < 2) return (res.innerHTML = '<p class="sub center">Tapez au moins 2 caractères. Exemples : « uber », « 49,99 », « cadeau ».</p>');
    const n = normalize(v);
    const amount = parseAmount(v);
    const found = S.list('tx')
      .filter((t) => normalize(`${t.label} ${t.note || ''} ${catName(t.categoryId)} ${(t.splits || []).map((x) => x.label).join(' ')}`).includes(n) || (Number.isFinite(amount) && Math.abs(t.amount - amount) < 0.005))
      .sort((a, b) => (a.date < b.date ? 1 : -1));
    const total = sum(found.filter((t) => t.type === 'expense'), (t) => t.amount);
    res.innerHTML = found.length
      ? `<div class="card"><div class="row"><span><b>${found.length}</b> opération${found.length > 1 ? 's' : ''}</span><span>Dépensé : <b>${money(total)}</b></span></div></div>
        <div class="card tight" style="margin-top:12px">${found.slice(0, 200).map((t) => `<a class="item" href="#/ajout?id=${t.id}"><div><div>${esc(t.label || 'Virement')}</div><div class="meta">${fmtDate(t.date, { day: 'numeric', month: 'short', year: 'numeric' })} · mois de ${periodName(keyOf(t.date)).toLowerCase()} · ${t.type === 'transfer' ? 'Virement · ' + esc(accName(t.accountId)) + ' → ' + esc(accName(t.toAccountId)) : esc(catName(t.categoryId))}</div></div><b class="${t.type === 'income' ? 'pos' : ''}">${t.type === 'income' ? signed(t.amount) : t.type === 'expense' ? signed(-t.amount) : money(t.amount)}</b></a>`).join('')}</div>`
      : '<div class="card empty">Aucune opération trouvée.</div>';
  }
  input.addEventListener('input', run);
  run();
  input.focus();
}

/* ---------------- Analyse ---------------- */
export function analyse(root) {
  const key = currentKey();
  const st = stats(key);
  const pts = dailyBalance(key);
  const prevKeys = [1, 2, 3].map((i) => addMonths(key, -i));
  const prevStats = prevKeys.map((k) => stats(k));
  const hasHistory = prevStats.some((s) => s.spent > 0);
  // Catégories en hausse par rapport à la moyenne des 3 mois précédents (rapportée au nombre de jours écoulés)
  const elapsed = st.isCurrent ? Math.max(1, st.p.days - st.daysLeft + 1) : st.p.days;
  const rising = S.categories('spend')
    .map((c) => {
      const avg = sum(prevStats, (s) => s.byCat[c.id] || 0) / 3;
      const now = st.byCat[c.id] || 0;
      const projected = (now * st.p.days) / elapsed;
      return { c, avg, now, projected };
    })
    .filter((x) => hasHistory && x.avg > 0 && x.projected > x.avg * 1.15 && x.projected - x.avg > 15)
    .sort((a, b) => b.projected - b.avg - (a.projected - a.avg));
  const small = st.txs.filter((t) => t.type === 'expense' && t.amount < 15 && !t.scheduleId);
  const smallTotal = sum(small, (t) => t.amount);
  const rows = budgetRows(key).filter((r) => r.planned > 0 && r.actual > r.planned);
  const mandatoryShare = st.income ? st.mandatoryPlanned / st.income : 0;
  const lowest = pts.reduce((m, p) => (!m || p.value < m.value ? p : m), null);
  const firstNeg = pts.find((p) => p.value < 0);
  const today = todayISO();
  const idxToday = pts.findIndex((p) => p.date === today);
  const hide = !!S.settings().hideAdvice;

  // Raisons et actions
  const reasons = [];
  if (st.income && st.spent + st.mandatoryToCome + st.netSaved > st.income) reasons.push(['Vous dépensez plus que vos revenus', `Dépenses faites + obligatoires à venir : ${money(st.spent + st.mandatoryToCome, true)} pour ${money(st.income, true)} de revenus.`, 'Fixez un budget par semaine et vérifiez « Il me reste » avant chaque achat.']);
  if (mandatoryShare > 0.6) reasons.push(['Les dépenses obligatoires prennent trop de place', `${Math.round(mandatoryShare * 100)} % des revenus partent en prélèvements obligatoires.`, 'Passez en revue les abonnements et contrats (téléphone, assurances, box) pour les renégocier ou les arrêter.']);
  if (st.debtRatio > 0.35) reasons.push(['Trop de crédits', `${Math.round(st.debtRatio * 100)} % des revenus partent en crédits (seuil conseillé : 35 %).`, 'Évitez tout nouveau paiement en plusieurs fois tant qu\'un crédit n\'est pas terminé.']);
  for (const r of rising.slice(0, 2)) reasons.push([`${r.c.name} en hausse`, `Au rythme actuel : ${money(r.projected, true)} ce mois-ci, contre ${money(r.avg, true)} en moyenne.`, `Fixez-vous un plafond de ${money(r.avg, true)} pour ${r.c.name.toLowerCase()} dans le budget.`]);
  if (small.length >= 8) reasons.push(['Beaucoup de petites dépenses', `${small.length} achats de moins de 15 € ce mois-ci, soit ${money(smallTotal, true)}.`, 'Regroupez les courses et limitez les petits achats « plaisir » à un nombre par semaine.']);
  for (const r of rows.slice(0, 2)) reasons.push([`Budget ${r.c.name} dépassé`, `${money(r.actual, true)} dépensés pour ${money(r.planned, true)} prévus.`, 'Ajustez le budget s\'il était irréaliste, sinon ralentissez sur cette catégorie jusqu\'à la fin du mois.']);
  if (st.withdrawn > 0) reasons.push(['Argent repris sur l\'épargne', `${money(st.withdrawn, true)} repris sur les livrets ce mois-ci.`, 'Gardez une petite réserve « imprévus » pour ne plus toucher aux objectifs.']);
  if (firstNeg) reasons.push(['Le compte passe sous zéro', `Le ${fmtDate(firstNeg.date)}, le solde prévu passe sous zéro (${money(firstNeg.value, true)})`, 'Décalez une dépense non urgente après le jour de paie, ou faites un virement depuis le livret avant cette date.']);

  const series = [];
  if (pts.length) {
    const past = pts.filter((p) => !p.future).map((p, i) => ({ x: i, y: p.value }));
    const futureStart = pts.findIndex((p) => p.future);
    series.push({ points: past, color: '#257DE0', area: true });
    if (futureStart >= 0) {
      const fut = pts.slice(Math.max(0, futureStart - 1)).map((p, i) => ({ x: Math.max(0, futureStart - 1) + i, y: i === 0 && futureStart > 0 ? (pts[futureStart - 1].projectedStart ?? pts[futureStart - 1].value) : p.value }));
      series.push({ points: fut, color: '#257DE0', dash: '5 5' });
    }
  }
  const labels = pts.map((p, i) => (i === 0 || i === pts.length - 1 || i === idxToday ? fmtDate(p.date) : ''));

  root.innerHTML = `<div class="screen">
    ${backTop('Analyse du mois')}
    <div class="grid2">
      <div class="card stat"><span class="label">Revenus − dépenses faites</span><b class="${st.income - st.spent < 0 ? 'neg' : ''}">${money(st.income - st.spent, true)}</b></div>
      <div class="card stat"><span class="label">Solde le plus bas prévu</span><b class="${lowest && lowest.value < 0 ? 'neg' : ''}">${lowest ? money(lowest.value, true) : '—'}</b><span class="small muted">${lowest ? 'le ' + fmtDate(lowest.date) : ''}</span></div>
    </div>
    <div class="card"><h2>Solde du compte courant jour après jour</h2><p class="sub">Trait plein : réel · pointillés : prévu avec les échéances du calendrier</p>
      ${pts.length ? lineChart({ series, n: pts.length, labels, markers: idxToday >= 0 ? [{ x: idxToday, y: pts[idxToday].value, color: '#16181D' }] : [] }) : '<div class="empty">Ajoutez un compte courant pour voir la courbe.</div>'}</div>
    <div class="card"><h2>Où part l'argent ce mois-ci</h2>
      ${SPEND_FAMILIES.map((f) => `<div style="margin-top:10px"><div class="row"><span>${FAMILIES[f].label}</span><b>${money(st.byFamily[f], true)}</b></div>${bar(st.spent ? st.byFamily[f] / st.spent : 0, FAMILIES[f].color)}</div>`).join('')}
      <div class="item" style="margin-top:10px"><span>Prélèvements obligatoires (prévus)</span><b>${money(st.mandatoryPlanned, true)}</b></div>
      <div class="item"><span>Petites dépenses (&lt; 15 €)</span><b>${small.length} · ${money(smallTotal, true)}</b></div>
      <div class="item"><span>Crédits</span><b>${money(st.creditMonthly, true)} · ${Math.round(st.debtRatio * 100)} %</b></div></div>
    ${rising.length ? `<div class="card"><h2>Catégories en hausse</h2><p class="sub">Au rythme actuel, comparé à la moyenne des 3 mois précédents</p>${rising.map((r) => `<div class="item"><span>${esc(r.c.name)}</span><b class="neg">${money(r.projected, true)} <span class="sub">vs ${money(r.avg, true)}</span></b></div>`).join('')}</div>` : ''}
    <div class="card"><div class="row"><h2>Pourquoi je suis à découvert</h2><button class="link-btn" data-act="toggle">${hide ? 'Afficher' : 'Masquer'}</button></div>
      ${hide ? '<p class="sub">Section masquée.</p>' : reasons.length ? reasons.map(([t, why, act]) => `<div style="margin-top:12px"><b>${esc(t)}</b><p class="sub" style="margin-top:2px">${esc(why)}</p><div class="note ok" style="margin-top:6px"><b>À faire :</b> ${esc(act)}</div></div>`).join('') : '<p class="sub" style="margin-top:6px">Rien d\'inquiétant détecté ce mois-ci. Continuez à noter vos dépenses : l\'analyse s\'affine avec plusieurs mois d\'historique.</p>'}</div>
  </div>`;
  root.querySelector('[data-act="toggle"]').addEventListener('click', async () => {
    try {
      await S.put('settings', { ...S.settings(), id: 'main', hideAdvice: !hide });
      refresh();
    } catch (e) {
      toast(e.message, true);
    }
  });
}

/* ---------------- Bilan du mois (Kakeibo) ---------------- */
export function bilan(root, params, query) {
  const today = todayISO();
  const cur = currentKey();
  // Par défaut : le mois qui vient de se terminer si on est dans les 7 premiers jours, sinon le mois en cours
  const def = stats(cur).p.start > addDays(today, -7) ? addMonths(cur, -1) : cur;
  const key = query.get('mois') || def;
  const st = stats(key);
  const review = S.get('review', key) || {};
  root.innerHTML = `<div class="screen">
    ${backTop('Bilan du mois')}
    <div class="period"><a class="icon-btn" href="#/bilan?mois=${addMonths(key, -1)}">‹</a><div class="label"><b>${periodName(key)}</b><span>du ${fmtDate(st.p.start)} au ${fmtDate(st.p.end)}</span></div><a class="icon-btn" href="#/bilan?mois=${addMonths(key, 1)}">›</a></div>
    <div class="card"><div class="sub">1. Combien avais-je ?</div><div class="big-num pos">${money(st.income, true)}</div><div class="sub">revenus du mois</div></div>
    <div class="card"><div class="sub">2. Combien voulais-je épargner ?</div><div class="row"><div class="big-num">${money(st.target, true)}</div><div class="${st.netSaved >= st.target ? 'pos' : 'warn-text'}"><b>${money(st.netSaved, true)}</b> épargnés ${st.target ? (st.netSaved >= st.target ? '✓' : '') : ''}</div></div>${bar(st.target ? st.netSaved / st.target : 0, 'var(--teal)')}</div>
    <div class="card"><div class="sub">3. Combien ai-je dépensé ?</div><div class="big-num">${money(st.spent, true)}</div>
      ${SPEND_FAMILIES.map((f) => `<div class="item"><span><i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:${FAMILIES[f].color};margin-right:6px"></i>${FAMILIES[f].label}</span><b>${money(st.byFamily[f], true)}</b></div>`).join('')}</div>
    <div class="card"><div class="sub">4. Comment puis-je m'améliorer ?</div>
      <label class="field" style="margin-top:8px">Mes résolutions pour le mois prochain<textarea id="improve" placeholder="ex. 2 livraisons maximum. Café à la maison en semaine.">${esc(review.improve || '')}</textarea></label>
      <label class="field" style="margin-top:8px">Mes notes sur ce mois<textarea id="notes" placeholder="Ce qui s'est bien passé, ce qui a coincé…">${esc(review.notes || '')}</textarea></label>
      <p class="sub" style="margin-top:6px">Vos résolutions vous seront rappelées au début du mois suivant.</p></div>
    <button class="btn block big" id="save">Enregistrer le bilan</button>
  </div>`;
  root.querySelector('#save').addEventListener('click', async () => {
    try {
      await S.put('review', { id: key, month: key, improve: root.querySelector('#improve').value.trim(), notes: root.querySelector('#notes').value.trim(), updatedAt: Date.now() });
      toast('Bilan enregistré');
    } catch (e) {
      toast(e.message, true);
    }
  });
}
