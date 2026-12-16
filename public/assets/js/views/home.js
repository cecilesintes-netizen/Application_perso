// Accueil (« Il me reste ») et début de mois (méthode Kakeibo).
import { S } from '../store.js';
import { stats, notifications, currentKey, period, periodName, goalInfo, addDays, livretSplit, occList, isSalarySc } from '../calc.js';
import { money, signed, esc, fmtDate, fmtDayLong, todayISO, addMonths, monthLabel, round2, parseAmount, sum, capitalize } from '../utils.js';
import { bar, toast, catName, fold, bindFolds } from '../ui.js';
import { occButtons, bindOccButtons } from '../actions.js';
import { go } from '../router.js';

function noteHtml(n, i) {
  switch (n.type) {
    case 'confirm':
      return `<div class="note warn"><b>À confirmer :</b> ${esc(n.o.sc.label)} ${money(n.o.amount)} (${fmtDate(n.o.date)})${occButtons(n.o, i)}</div>`;
    case 'tomorrow':
      return `<div class="note info"><b>Demain :</b> ${esc(n.o.sc.label)} ${money(n.o.amount)} (${n.o.sc.kind === 'income' ? 'revenu' : n.o.sc.kind === 'transfer' ? 'virement permanent' : esc(S.modeLabel(n.o.sc.mode || 'prelevement')).toLowerCase()})</div>`;
    case 'newmonth':
      return `<a class="note info" href="#/debut" style="display:block"><b>Nouveau mois :</b> choisissez d'abord combien mettre de côté ›</a>`;
    case 'negative':
      return `<div class="note danger"><b>Compte à découvert :</b> le solde du compte courant est de ${money(n.value)}.</div>`;
    case 'projected':
      return `<a class="note danger" href="#/analyse" style="display:block"><b>Attention :</b> le solde prévu en fin de mois passe sous zéro (${money(n.value)}). Voir pourquoi ›</a>`;
    case 'budget': {
      const left = n.r.planned - n.r.actual;
      return `<a class="note warn" href="#/budget" style="display:block"><b>${esc(n.r.c.name)} :</b> ${Math.round(n.r.ratio * 100)} % du budget utilisé · ${left >= 0 ? money(left, true) + ' restants' : 'dépassé de ' + money(-left, true)}</a>`;
    }
    case 'withdrawal':
      return `<a class="note warn" href="#/ajout?id=${n.t.id}" style="display:block"><b>Retrait du ${fmtDate(n.t.date)} :</b> ${money(n.left)} sur ${money(n.t.amount)} non détaillés. Où est parti cet argent ? ›</a>`;
    case 'debt':
      return `<a class="note danger" href="#/credits" style="display:block"><b>Crédits :</b> ${Math.round(n.value * 100)} % de vos revenus partent en crédits (alerte au-delà de 35 %).</a>`;
    default:
      return '';
  }
}

export function home(root) {
  const st = stats();
  const s = S.settings();
  const all = notifications();
  // Tout ce qui reste à confirmer sur le mois de budget : en retard, aujourd'hui et à venir
  const today = todayISO();
  const late = all.filter((n) => n.type === 'confirm').map((n) => n.o);
  const upcoming = st.isCurrent ? occList(addDays(today, 1), st.p.end).filter((o) => o.pending && !(st.p.salary && isSalarySc(o.sc))) : [];
  const occs = [...late, ...upcoming];
  const notes = all.filter((n) => n.type !== 'confirm' && n.type !== 'tomorrow');
  const sign = (o) => (o.sc.kind === 'income' ? 1 : -1);
  const kindWord = (o) => (o.sc.kind === 'income' ? 'revenu' : o.sc.kind === 'transfer' ? 'virement permanent' : S.modeLabel(o.sc.mode || 'prelevement').toLowerCase());
  const confirmLine = (o, i) => {
    const tag = o.date < today ? '<span class="tag" style="background:var(--orange-soft);color:var(--orange-strong)">en retard</span>' : o.date === today ? '<span class="tag" style="background:var(--orange-soft);color:var(--orange-strong)">aujourd\'hui</span>' : o.date === addDays(today, 1) ? '<span class="tag">demain</span>' : '';
    return `<div class="item" style="flex-wrap:wrap"><a href="#/echeance/${o.sc.id}" style="color:inherit;flex:1;min-width:0"><div>${esc(o.sc.label)} ${tag}</div><div class="meta">${fmtDayLong(o.date)} · ${esc(kindWord(o))}</div></a><b class="${sign(o) > 0 ? 'pos' : ''}">${signed(sign(o) * o.amount)}</b>
      <div style="width:100%">${occButtons(o, i)}</div></div>`;
  };
  const confirmCard = occs.length
    ? fold('home-confirm', `<h2>À confirmer ce mois-ci <span class="sub" style="font-weight:400">(${occs.length}${late.length ? ` · ${late.length} en retard` : ''})</span></h2><b>${signed(sum(occs, (o) => sign(o) * o.amount), true)}</b>`,
      `${late.map((o, i) => confirmLine(o, i)).join('')}${upcoming.length && late.length ? '<div class="sub" style="padding:10px 0 0">À venir d\'ici la fin du mois</div>' : ''}${upcoming.map((o, i) => confirmLine(o, late.length + i)).join('')}
      <p class="sub" style="padding:8px 0 10px">Confirmez quand c'est passé sur votre compte. Un revenu arrivé en avance peut être confirmé dès maintenant.</p>`)
    : '';
  const courant = S.courant();
  const w = st.week;
  const target = st.target;
  const livrets = S.livrets();
  const debtPct = Math.round(st.debtRatio * 100);
  root.innerHTML = `<div class="screen">
    <div class="head"><div><div class="kicker">${fmtDayLong(todayISO())}</div><h1>${s.name ? 'Bonjour ' + esc(s.name) : 'Mon budget'}</h1></div>
      <a class="pill-btn" href="#/mouvements">Mouvements</a></div>
    ${courant && courant.openingDate > st.p.start && courant.openingDate <= st.p.end ? `<div class="note info"><b>Premier mois :</b> les dépenses faites entre le ${fmtDate(st.p.start)} et le ${fmtDate(courant.openingDate)} ne sont pas encore connues. Ajoutez-les avec le bouton + pour que « Il me reste » soit juste (elles ne changeront pas le solde du compte).</div>` : ''}
    ${notes.length ? `<div class="notes">${notes.slice(0, 6).map(noteHtml).join('')}</div>` : ''}
    ${confirmCard}
    <section class="hero" aria-label="Il me reste">
      <div class="k">Il me reste à dépenser jusqu'au ${fmtDate(st.p.end)}</div>
      <div class="amount ${st.reste < 0 ? 'neg' : ''}">${money(st.reste, true)}</div>
      <div class="k">${st.daysLeft > 0 ? `soit ${money(Math.max(0, st.perDay), true)} par jour pendant ${st.daysLeft} jour${st.daysLeft > 1 ? 's' : ''}` : 'mois terminé'}</div>
      <div class="lines">
        <div class="row"><span>Revenus du mois${st.incomeToCome ? ` <small>(dont ${money(st.incomeToCome, true)} à venir)</small>` : ''}</span><b>${signed(st.income, true)}</b></div>
        <div class="row"><span>Dépenses déjà faites</span><b>${signed(-st.spent, true)}</b></div>
        <div class="row sep"><span>= Revenus − dépenses faites</span><b>${money(st.income - st.spent, true)}</b></div>
        <div class="row"><span>Obligatoires encore à venir</span><b>${signed(-st.mandatoryToCome, true)}</b></div>
        <div class="row"><span>${target ? 'Épargne prévue ce mois-ci' : 'Épargne du mois'}</span><b>${signed(-(st.netSaved + st.savingsPlannedLeft), true)}</b></div>
      </div>
    </section>
    ${w ? `<a class="card" href="#/budget" style="color:inherit">
      <div class="row"><span class="sub">Semaine du ${fmtDate(w.start, { day: 'numeric' })} au ${fmtDate(w.end)}</span><span class="sub">${money(w.spent, true)} / ${money(w.budget, true)}</span></div>
      <div class="row" style="margin-top:4px"><span>Il reste <b class="big-num ${w.budget - w.spent < 0 ? 'neg' : ''}">${money(w.budget - w.spent, true)}</b> pour cette semaine</span></div>
      ${bar(w.budget ? w.spent / w.budget : 0)}</a>` : ''}
    <a class="card" href="${target ? '#/objectifs' : '#/debut'}" style="color:inherit">
      <div class="row"><b>Épargne de ${monthLabel(st.key, 'month')}</b><span><b>${money(st.netSaved, true)}</b> <span class="sub">/ ${money(target, true)} prévus</span></span></div>
      ${bar(target ? st.netSaved / target : 0, 'var(--teal)')}
      <div class="sub" style="margin-top:6px">${!target ? 'Pas encore d\'objectif d\'épargne ce mois-ci ›' : st.savingsLeft > 0 ? `Encore ${money(st.savingsLeft, true)} à mettre de côté avant le ${fmtDate(st.p.end)}` : 'Objectif d\'épargne du mois atteint ✓'}</div></a>
    <div class="grid2">
      ${courant ? `<a class="card stat" href="#/mouvements?acc=${courant.id}" style="color:inherit"><span class="label">${esc(courant.name)}</span><b class="${st.balance < 0 ? 'neg' : ''}">${money(st.balance, true)}</b><span class="small ${st.projected < 0 ? 'neg' : 'muted'}">prévu au ${fmtDate(st.p.end, { day: 'numeric' })} : ${money(st.projected, true)}</span></a>` : ''}
      ${livrets
        .map((l) => {
          const bal = livretSplit(l).balance;
          const month = sum(st.txs.filter((t) => t.type === 'transfer' && (t.toAccountId === l.id || t.accountId === l.id)), (t) => (t.toAccountId === l.id ? t.amount : -t.amount));
          return `<a class="card stat" href="#/livret/${l.id}" style="color:inherit"><span class="label">${esc(l.name)}</span><b>${money(bal, true)}</b><span class="small muted">${month ? signed(month, true) + ' ce mois-ci' : 'aucun mouvement ce mois-ci'}</span></a>`;
        })
        .join('')}
    </div>
    ${st.creditMonthly > 0 ? `<a class="card" href="#/credits" style="color:inherit"><div class="row"><span>Crédits : <b>${debtPct} %</b> de vos revenus</span><span class="tag" style="${debtPct > 35 ? 'background:var(--red-soft);color:var(--red)' : 'background:var(--green-soft);color:var(--green)'}">${debtPct > 35 ? 'Alerte' : '✓ OK'}</span></div><div class="sub" style="margin-top:4px">${money(st.creditMonthly, true)} par mois · alerte au-delà de 35 %</div></a>` : ''}
    <a class="card row" href="#/analyse" style="color:inherit"><span><b>Pourquoi je finis à découvert ?</b><span class="sub" style="display:block">Analyse du mois et conseils</span></span><span class="muted">›</span></a>
  </div>`;
  bindOccButtons(root, occs);
  bindFolds(root);
}

/* ---------------- Début de mois (Kakeibo) ---------------- */
export function debut(root, params, query) {
  const key = query.get('mois') || currentKey();
  const st = stats(key);
  const p = period(key);
  const plan = S.get('plan', key) || {};
  const goals = S.goals().filter((g) => goalInfo(g).status !== 'done');
  const prevReview = S.get('review', addMonths(key, -1));
  const salaries = st.occ.filter((o) => o.sc.kind === 'income');
  const otherIncome = st.txs.filter((t) => t.type === 'income' && !t.scheduleId);
  const income = st.income;
  const tenPct = Math.round(income * 0.1);
  let target = plan.target != null ? Number(plan.target) : Math.max(tenPct, Math.round(st.transfersPlanned));
  // Répartition proposée : au prorata du montant mensuel nécessaire de chaque objectif
  const need = goals.map((g) => Math.max(1, goalInfo(g).neededMonthly));
  const split = { ...(plan.split || {}) };
  function proposeSplit() {
    const tot = sum(need);
    goals.forEach((g, i) => (split[g.id] = Math.round((target * need[i]) / tot)));
    const diff = target - sum(goals, (g) => split[g.id]);
    if (goals.length) split[goals[0].id] += diff;
  }
  if (!plan.split) proposeSplit();

  root.innerHTML = `<div class="screen">
    <div class="topbar"><a class="back" href="#/" data-back aria-label="Retour">‹</a><h1>Début de mois</h1><div></div></div>
    <div class="center"><div class="sub">Nouveau mois · ${fmtDate(p.start)} → ${fmtDate(p.end)}</div></div>
    <div class="card center">
      <div class="sub">Revenus prévus ce mois-ci</div>
      <div class="big-num pos" style="font-size:30px">${signed(income, true)}</div>
      <div class="sub">${[...salaries.map((o) => `${esc(o.sc.label)} ${money(o.amount, true)} le ${fmtDate(o.date)}${o.tx ? ' ✓' : ''}`), ...otherIncome.map((t) => `${esc(t.label)} ${money(t.amount, true)}`)].join(' · ') || 'Aucun revenu prévu : ajoutez votre salaire dans Réglages › Revenus.'}</div>
    </div>
    <div class="card">
      <div class="sub">La question Kakeibo</div>
      <h2 style="margin-top:2px">Combien voulez-vous mettre de côté ce mois-ci ?</h2>
      <div class="amount-field" style="margin-top:8px"><input class="amount-input" id="target" inputmode="decimal" value="${target}" aria-label="Épargne du mois en euros"></div>
      ${st.transfersPlanned > 0 ? `<p class="sub center">Dont <b>${money(st.transfersPlanned, true)}</b> de virements permanents déjà prévus (assurance vie, livret…).</p>` : ''}
      <div class="chips" style="justify-content:center">${[100, 150, 200].map((v) => `<button type="button" class="chip" data-quick="${v}">${v} €</button>`).join('')}<button type="button" class="chip" data-quick="${tenPct}">10 % : ${tenPct} €</button></div>
    </div>
    ${goals.length ? `<div class="card"><h2>Répartir sur mes objectifs</h2><div id="split">${goals
      .map((g) => `<div class="item"><div><b>${esc(g.name)}</b><div class="meta">${g.accountId ? 'sur ' + esc((S.get('account', g.accountId) || {}).name || 'livret') : 'suivi à part'} · conseillé ${money(goalInfo(g).neededMonthly, true)}/mois</div></div>
        <input data-goal="${g.id}" inputmode="decimal" value="${split[g.id] || 0}" style="width:90px;height:42px;border:1px solid var(--field);border-radius:10px;text-align:right;padding:0 10px;font-size:16px" aria-label="Montant pour ${esc(g.name)}"></div>`)
      .join('')}</div><div class="sub" id="splitInfo" style="margin-top:6px"></div></div>` : ''}
    <div class="card" id="live"></div>
    ${prevReview && (prevReview.improve || prevReview.notes) ? `<div class="note info"><b>Vos résolutions du mois dernier :</b><br>« ${esc(prevReview.improve || prevReview.notes)} »</div>` : ''}
    <button class="btn block big" id="save">Valider et commencer le mois</button>
  </div>`;

  const tInput = root.querySelector('#target');
  function live() {
    const t = parseAmount(tInput.value) || 0;
    const live = income - st.mandatoryPlanned - t;
    const weeks = p.days / 7;
    root.querySelector('#live').innerHTML = `<h2>Ce qu'il vous restera pour vivre</h2>
      <div class="item"><span>Revenus prévus</span><b>${money(income, true)}</b></div>
      <div class="item"><span>Dépenses obligatoires du calendrier</span><b>${signed(-st.mandatoryPlanned, true)}</b></div>
      <div class="item"><span>Épargne choisie</span><b>${signed(-t, true)}</b></div>
      <div class="item"><b>Pour vivre</b><b class="${live < 0 ? 'neg' : ''}">${money(live, true)}</b></div>
      <div class="sub" style="margin-top:6px">Soit <b>${money(live / weeks, true)} par semaine</b> pour les courses, sorties, achats…</div>`;
    const info = root.querySelector('#splitInfo');
    if (info) {
      const tot = sum([...root.querySelectorAll('[data-goal]')], (i) => parseAmount(i.value) || 0);
      info.innerHTML = Math.round(tot) === Math.round(t) ? 'Répartition complète ✓' : `Réparti : ${money(tot, true)} sur ${money(t, true)}`;
    }
  }
  root.querySelectorAll('[data-quick]').forEach((b) =>
    b.addEventListener('click', () => {
      tInput.value = b.dataset.quick;
      target = Number(b.dataset.quick);
      proposeSplit();
      root.querySelectorAll('[data-goal]').forEach((i) => (i.value = split[i.dataset.goal] || 0));
      live();
    }),
  );
  tInput.addEventListener('input', () => {
    target = parseAmount(tInput.value) || 0;
    proposeSplit();
    root.querySelectorAll('[data-goal]').forEach((i) => (i.value = split[i.dataset.goal] || 0));
    live();
  });
  root.querySelectorAll('[data-goal]').forEach((i) => i.addEventListener('input', live));
  live();
  root.querySelector('#save').addEventListener('click', async (e) => {
    const t = parseAmount(tInput.value);
    if (!Number.isFinite(t) || t < 0) return toast('Montant d\'épargne invalide', true);
    const sp = {};
    root.querySelectorAll('[data-goal]').forEach((i) => (sp[i.dataset.goal] = round2(parseAmount(i.value) || 0)));
    e.target.disabled = true;
    try {
      await S.put('plan', { id: key, month: key, target: round2(t), split: sp, createdAt: Date.now() });
      toast('Mois commencé : bonne épargne !');
      go('#/');
    } catch (err) {
      toast(err.message, true);
      e.target.disabled = false;
    }
  });
}
