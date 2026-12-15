// Objectifs d'épargne : page visuelle, fiche d'un objectif (photo, batteries, courbe), création.
import { S, GOAL_COLORS } from '../store.js';
import { goalInfo, goalSaved, goalMoves, goalMonthAmount, GOAL_STATUS, keyOf, currentKey, period, stats, livretSplit } from '../calc.js';
import { money, signed, esc, fmtDate, todayISO, addMonths, monthLabel, monthsBetween, sum, parseAmount, round2, capitalize } from '../utils.js';
import { battery, vbattery, sparkline, lineChart, icon, GOAL_ICONS, toast, confirmBox, sheet, resizeImage, goalPhotoStyle, topbar, seg, bindChoices, choice } from '../ui.js';
import { apiPost, api } from '../api.js';
import { go, back, refresh } from '../router.js';

const monthShort = (k) => monthLabel(k, 'short');
const deadlineText = (g) => (g.deadline ? capitalize(monthLabel(keyOf(g.deadline), 'short')) + ' ' + g.deadline.slice(0, 4) : 'Pas de date fixée');
const where = (g) => (g.accountId ? 'sur le ' + esc((S.get('account', g.accountId) || {}).name || 'livret') : 'suivi à part');

/** Montant économisé à la fin de chaque mois de budget (pour les courbes). */
function savedSeries(g, keys) {
  return keys.map((k) => goalSaved(g, period(k).end));
}

/* ---------------- Page des objectifs ---------------- */
export function objectifs(root) {
  const goals = S.goals();
  const nowKey = currentKey();
  const keys = Array.from({ length: 6 }, (_, i) => addMonths(nowKey, i - 5));
  const total = sum(goals, (g) => goalSaved(g));
  const target = sum(goals, (g) => Number(g.target) || 0);
  const totalSeries = keys.map((k) => sum(goals, (g) => goalSaved(g, period(k).end)));
  const thisMonth = sum(goals, (g) => goalMonthAmount(g, nowKey));
  root.innerHTML = `<div class="screen">
    <div class="head"><h1>Mes objectifs</h1><a class="pill-btn" href="#/objectif/nouveau">+ Nouveau</a></div>
    ${goals.length ? `<div class="card"><div class="row"><span class="sub">Total économisé pour mes objectifs</span><span class="small ${thisMonth >= 0 ? 'pos' : 'neg'}">${signed(thisMonth, true)} ce mois-ci</span></div>
      <div class="row" style="align-items:flex-end"><div><span class="big-num" style="font-size:30px">${money(total, true)}</span> <span class="sub">/ ${money(target, true)}</span></div>${sparkline(totalSeries, '#00A886', 110, 36)}</div>
      ${battery(target ? total / target : 0)}</div>` : ''}
    ${goals.map((g) => {
      const gi = goalInfo(g);
      const s = GOAL_STATUS[gi.status];
      return `<a class="goal-card" href="#/objectif/${g.id}">
        <div class="goal-photo" style="${goalPhotoStyle(g)}" role="img" aria-label="Photo : ${esc(g.name)}"><span class="badge" style="background:${g.color}">${icon(g.icon || 'target', 22, '#fff')}</span><span class="status" style="color:${s.color}">${s.label}</span></div>
        <div class="goal-body"><div class="row"><div><b style="font-size:16px">${esc(g.name)}</b><div class="sub">${where(g)} · ${deadlineText(g)}${gi.endKey && gi.status !== 'done' ? ' · ' + money(gi.neededMonthly, true) + '/mois' : ''}</div></div>${sparkline(savedSeries(g, keys), g.color)}</div>
          <div class="row" style="margin-top:8px"><span><b>${money(gi.saved, true)}</b> <span class="sub">/ ${money(gi.target, true)}</span></span><b>${Math.round(gi.ratio * 100)} %</b></div>
          <div style="margin-top:6px">${battery(gi.ratio, g.color)}</div></div></a>`;
    }).join('') || `<div class="card empty">Pas encore d'objectif. Créez-en un : fonds d'urgence, vacances, permis…<br><br><a class="btn" href="#/objectif/nouveau">Créer un objectif</a></div>`}
    ${goals.length ? '<p class="sub center">Touchez un objectif pour voir son évolution ou changer sa photo.</p>' : ''}
  </div>`;
}

/* ---------------- Fiche d'un objectif ---------------- */
export function objectif(root, params) {
  const g = S.get('goal', params.id);
  if (!g) return go('#/objectifs');
  const gi = goalInfo(g);
  const nowKey = gi.nowKey;
  // Mois par mois : du début (max 4 mois en arrière) jusqu'à 2 mois après
  const firstKey = monthsBetween(gi.startKey, nowKey) > 3 ? addMonths(nowKey, -3) : gi.startKey;
  const months = [];
  for (let k = firstKey; months.length < 6; k = addMonths(k, 1)) months.push(k);
  const monthly = gi.plannedMonthly || gi.neededMonthly;
  const past = months.filter((k) => k <= nowKey);
  const success = past.filter((k) => k < nowKey && monthly > 0 && goalMonthAmount(g, k) >= monthly - 0.5).length;
  const curAmount = goalMonthAmount(g, nowKey);
  const missing = Math.max(0, monthly - curAmount);

  // Courbe : de la création à la date visée (ou 6 mois après aujourd'hui)
  const endKey = gi.endKey && gi.endKey > nowKey ? gi.endKey : addMonths(nowKey, 6);
  const span = [];
  for (let k = gi.startKey; k <= endKey && span.length < 60; k = addMonths(k, 1)) span.push(k);
  const nowIdx = span.indexOf(nowKey);
  const actual = span.slice(0, nowIdx + 1).map((k, i) => ({ x: i, y: k === nowKey ? gi.saved : goalSaved(g, period(k).end) }));
  const plan = gi.endKey ? span.map((k, i) => ({ x: i, y: Math.min(gi.target, (Number(g.initial) || 0) + gi.plannedMonthly * (i + 1)) })) : [];
  const enoughHistory = monthsBetween(gi.startKey, nowKey) >= 1;
  const proj = enoughHistory && gi.pace > 0 ? span.slice(nowIdx).map((k, i) => ({ x: nowIdx + i, y: Math.min(gi.target * 1.2, gi.saved + gi.pace * i) })) : [];
  const labels = span.map((k, i) => (i === 0 || i === span.length - 1 || i === nowIdx ? monthShort(k) + ' ' + k.slice(2, 4) : ''));
  let projText = '';
  if (gi.status === 'done') projText = 'Objectif atteint, bravo !';
  else if (!enoughHistory) projText = 'La projection à votre rythme apparaîtra après votre premier mois complet.';
  else if (gi.projectedKey) {
    const diff = gi.endKey ? monthsBetween(gi.endKey, gi.projectedKey) : 0;
    projText = `À votre rythme actuel (${money(gi.pace, true)}/mois), vous atteindrez ${money(gi.target, true)} en <b>${monthLabel(gi.projectedKey)}</b>${gi.endKey ? (diff > 0 ? `, ${diff} mois après la date visée.` : diff < 0 ? `, ${-diff} mois avant la date visée.` : ', pile à la date visée.') : '.'}`;
  } else projText = 'Mettez de l\'argent de côté pour voir quand vous atteindrez l\'objectif.';

  // Étapes franchies
  const moves = goalMoves(g);
  let run = 0;
  const reachedAt = {};
  for (const m of moves) {
    run += m.amount;
    for (const s of [0.25, 0.5, 0.75, 1]) if (!reachedAt[s] && gi.target > 0 && run >= gi.target * s - 0.005) reachedAt[s] = m.date;
  }
  for (const s of [0.25, 0.5, 0.75, 1]) if (reachedAt[s] && gi.saved < gi.target * s) delete reachedAt[s];

  root.innerHTML = `<div class="screen">
    ${topbar(g.name, { back: '#/objectifs', right: `<a class="link-btn" href="#/objectif/modifier/${g.id}">Modifier</a>` })}
    <div class="goal-card"><div class="goal-photo tall" style="${goalPhotoStyle(g)}" role="img" aria-label="Photo de l'objectif"><span class="badge" style="background:${g.color}">${icon(g.icon || 'target', 22, '#fff')}</span>
      <label class="photo-btn" style="display:inline-flex;align-items:center;gap:6px;cursor:pointer">${icon('camera', 16)} Changer la photo<input type="file" accept="image/*" id="photo" hidden></label></div>
      <div class="goal-body"><div class="sub">Économisé pour cet objectif</div>
        <div class="row"><span><span class="big-num" style="font-size:30px">${money(gi.saved, true)}</span> <span class="sub">/ ${money(gi.target, true)}</span></span><b style="font-size:20px;color:${g.color}">${Math.round(gi.ratio * 100)} %</b></div>
        <div style="margin-top:6px">${battery(gi.ratio, g.color, 20)}</div>
        <div class="sub" style="margin-top:6px"><span style="color:${GOAL_STATUS[gi.status].color};font-weight:600">${GOAL_STATUS[gi.status].label}</span> · ${g.accountId ? 'rattaché au ' + esc((S.get('account', g.accountId) || {}).name || 'livret') : 'suivi à part'}${g.deadline ? ' · objectif ' + monthLabel(keyOf(g.deadline), 'short') + ' ' + g.deadline.slice(0, 4) : ''}</div>
        <div class="grid2" style="margin-top:12px"><button class="btn green" data-act="add">+ Mettre de côté</button><button class="btn secondary" data-act="remove">Retirer</button></div></div></div>
    <div class="card"><div class="row"><h2>Mois par mois</h2><span class="sub">objectif : ${money(monthly, true)}/mois</span></div>
      <div class="vbatts">${months.map((k) => {
        const a = goalMonthAmount(g, k);
        const future = k > nowKey;
        return vbattery(monthShort(k), monthly > 0 ? a / monthly : a > 0 ? 1 : 0, future, future ? money(monthly, true) : money(a, true));
      }).join('')}</div>
      <div class="legend" style="margin-top:10px"><span><i style="background:#00A886"></i>Mois réussi (100 %)</span><span><i style="background:#E8692A"></i>50 à 99 %</span><span><i style="background:#D92D20"></i>Moins de 50 %</span></div>
      <p class="sub" style="margin-top:8px">${past.length > 1 ? `${success} mois réussi${success > 1 ? 's' : ''} sur ${past.length - 1}. ` : ''}${gi.status === 'done' ? '' : missing > 0 ? `Il manque <b>${money(missing, true)}</b> en ${monthLabel(nowKey, 'month')} pour remplir la batterie.` : `Batterie de ${monthLabel(nowKey, 'month')} remplie ✓`}</p></div>
    <div class="card"><h2>Courbe de progression</h2>
      <div class="legend" style="margin:6px 0"><span><i style="background:${g.color}"></i>Économisé</span>${plan.length ? `<span><i style="background:#9AA1AD"></i>Plan : ${money(gi.plannedMonthly, true)}/mois</span>` : ''}${proj.length ? `<span><i style="background:#E8692A"></i>À votre rythme : ${money(gi.pace, true)}/mois</span>` : ''}</div>
      ${lineChart({ series: [...(plan.length ? [{ points: plan, color: '#9AA1AD', dash: '4 4', width: 2 }] : []), ...(proj.length ? [{ points: proj, color: '#E8692A', dash: '6 4', width: 2 }] : []), { points: actual, color: g.color, area: true, width: 3 }], n: span.length, labels, markers: actual.length ? [{ x: actual.length - 1, y: gi.saved, color: g.color }] : [] })}
      <p class="sub" style="margin-top:6px">${projText}</p></div>
    <div class="card"><h2>Étapes franchies</h2><div class="milestones">${[0.25, 0.5, 0.75, 1].map((s) => `<div><span class="${reachedAt[s] ? 'done' : ''}">${reachedAt[s] ? (s === 1 ? '★' : '✓') : Math.round(s * 100)}</span>${Math.round(s * 100)} %<br>${reachedAt[s] ? fmtDate(reachedAt[s], { month: 'short', year: 'numeric' }) : money(gi.target * s, true)}</div>`).join('')}</div></div>
    <div class="grid3">
      <div class="card stat" style="padding:12px"><span class="label">Il reste</span><b>${money(Math.max(0, gi.target - gi.saved), true)}</b></div>
      <div class="card stat" style="padding:12px"><span class="label">Par mois</span><b>${gi.monthsLeft ? money(gi.neededMonthly, true) : '—'}</b></div>
      <div class="card stat" style="padding:12px"><span class="label">Mois restants</span><b>${gi.monthsLeft ?? '—'}</b></div></div>
    <div class="card tight"><div style="padding-top:12px"><h2>Versements</h2></div>
      ${[...moves].reverse().map((m) => `<div class="item"><div><div>${esc(m.label)}</div><div class="meta">${m.initial ? 'Au départ' : fmtDate(m.date, { day: 'numeric', month: 'short', year: 'numeric' })}${m.tx ? (m.amount >= 0 ? ' · depuis le compte courant' : ' · retrait vers le compte courant') : m.entry ? (m.entry.fromAccountId ? ' · pris sur le compte courant' : g.accountId ? ' · argent libre du livret' : '') : ''}</div></div>
        <span style="display:flex;align-items:center;gap:8px"><b class="${m.amount >= 0 ? 'pos' : ''}">${signed(m.amount, true)}</b>${m.entry ? `<button class="link-btn small" data-del="${m.entry.id}" aria-label="Supprimer">✕</button>` : m.tx ? `<a class="link-btn small" href="#/ajout?id=${m.tx.id}" aria-label="Modifier">›</a>` : ''}</span></div>`).join('') || '<div class="empty">Aucun versement.</div>'}</div>
  </div>`;

  root.querySelector('#photo').addEventListener('change', async (e) => {
    const f = e.target.files[0];
    if (!f) return;
    await setPhoto(g, f);
    refresh();
  });
  root.querySelector('[data-act="add"]').addEventListener('click', () => moneySheet(g, 1));
  root.querySelector('[data-act="remove"]').addEventListener('click', () => moneySheet(g, -1));
  root.querySelectorAll('[data-del]').forEach((b) =>
    b.addEventListener('click', async () => {
      if (!(await confirmBox('Supprimer ce versement ?', '', 'Supprimer', true))) return;
      try {
        await S.del('goalentry', b.dataset.del);
        refresh();
      } catch (x) {
        toast(x.message, true);
      }
    }),
  );
}

async function setPhoto(g, file) {
  try {
    toast('Envoi de la photo…');
    const dataUrl = await resizeImage(file);
    const { id } = await apiPost('/photos', { dataUrl });
    const old = g.photoId;
    await S.put('goal', { ...S.get('goal', g.id), photoId: id });
    if (old) api('/photos/' + old, { method: 'DELETE' }).catch(() => {});
    toast('Photo mise à jour');
  } catch (e) {
    toast(e.message, true);
  }
}

/** Mettre de côté (+1) ou retirer (−1) pour un objectif. */
function moneySheet(g, sign) {
  const courant = S.courant();
  const liv = g.accountId ? S.get('account', g.accountId) : null;
  if (liv && courant) {
    // Objectif sur un livret : soit un virement avec le compte courant, soit une répartition avec l'argent libre du livret.
    const free = livretSplit(liv).free;
    return sheet(
      `<h2>${sign > 0 ? 'Mettre de côté' : 'Retirer'} · ${esc(g.name)}</h2>
      <a class="btn block" href="#/ajout?type=transfer&from=${sign > 0 ? courant.id : liv.id}&to=${sign > 0 ? liv.id : courant.id}&goal=${g.id}" data-close>${sign > 0 ? `Virement du ${esc(courant.name)} vers le ${esc(liv.name)}` : `Virement du ${esc(liv.name)} vers le ${esc(courant.name)}`}</a>
      <p class="sub center">ou, sans bouger d'argent entre les comptes :</p>
      <label class="field">${sign > 0 ? `Prendre sur l'argent libre du ${esc(liv.name)} (${money(free, true)} disponibles)` : `Rendre à l'argent libre du ${esc(liv.name)}`}<input id="amt" inputmode="decimal" placeholder="Montant en €"></label>
      <button class="btn block secondary" data-ok>Valider</button>`,
      (root, close) => {
        root.querySelector('a.btn').addEventListener('click', () => close(null));
        root.querySelector('[data-ok]').addEventListener('click', async () => {
          const a = round2(parseAmount(root.querySelector('#amt').value));
          if (!(a > 0)) return toast('Montant invalide', true);
          try {
            await S.put('goalentry', { goalId: g.id, amount: sign * a, date: todayISO(), note: sign > 0 ? 'Depuis l\'argent libre' : 'Rendu à l\'argent libre' });
            close(true);
            refresh();
          } catch (e) {
            toast(e.message, true);
          }
        });
      },
    );
  }
  return sheet(
    `<h2>${sign > 0 ? 'Mettre de côté' : 'Retirer'} · ${esc(g.name)}</h2>
    <label class="field">Montant (€)<input id="amt" inputmode="decimal" placeholder="0,00"></label>
    <label class="field">Note (facultatif)<input id="note" placeholder="${sign > 0 ? 'ex. prime, reste du mois' : 'ex. réparation voiture'}"></label>
    ${courant ? `<label class="check"><input type="checkbox" id="fromCourant" checked> ${sign > 0 ? `Pris sur le ${esc(courant.name)}` : `Remis sur le ${esc(courant.name)}`}</label>` : ''}
    <button class="btn block" data-ok>Valider</button><button class="btn block secondary" data-close>Annuler</button>`,
    (root, close) => {
      root.querySelector('[data-ok]').addEventListener('click', async () => {
        const a = round2(parseAmount(root.querySelector('#amt').value));
        if (!(a > 0)) return toast('Montant invalide', true);
        const from = root.querySelector('#fromCourant')?.checked ? courant.id : null;
        try {
          await S.put('goalentry', { goalId: g.id, amount: sign * a, date: todayISO(), note: root.querySelector('#note').value.trim(), fromAccountId: from });
          close(true);
          toast(sign > 0 ? 'Mis de côté ✓' : 'Retrait enregistré');
          refresh();
        } catch (e) {
          toast(e.message, true);
        }
      });
    },
  );
}

/* ---------------- Créer / modifier un objectif ---------------- */
export function nouvelObjectif(root, params) {
  const g = params.id ? S.get('goal', params.id) : null;
  const livrets = S.livrets();
  const st = { color: g?.color || GOAL_COLORS[S.goals().length % GOAL_COLORS.length], icon: g?.icon || 'target', where: g ? g.accountId || '' : livrets[0]?.id || '', photoFile: null, photoUrl: null };
  root.innerHTML = `<div class="screen no-nav">
    <div class="topbar"><button class="link-btn" data-act="cancel">Annuler</button><h1>${g ? 'Modifier l\'objectif' : 'Nouvel objectif'}</h1><div></div></div>
    <div class="photo-pick" id="pick" style="${g ? goalPhotoStyle(g) : `background:linear-gradient(135deg, ${st.color}, ${st.color}99)`}" role="img" aria-label="Photo de l'objectif">
      <label>${icon('camera', 16)}&nbsp;Prendre une photo<input type="file" accept="image/*" capture="environment" data-photo hidden></label>
      <label>Choisir une image<input type="file" accept="image/*" data-photo hidden></label></div>
    <label class="field">Nom de l'objectif<input id="name" value="${esc(g?.name || '')}" placeholder="ex. Vacances au Portugal"></label>
    <div class="grid2"><label class="field">Montant visé (€)<input id="target" inputmode="decimal" value="${g ? String(g.target).replace('.', ',') : ''}" placeholder="1 200"></label>
      <label class="field">Pour quand ? (facultatif)<input id="deadline" type="month" value="${g?.deadline ? g.deadline.slice(0, 7) : ''}"></label></div>
    <div class="field">Où est rangé l'argent ?${seg('where', [...livrets.map((l) => [l.id, 'Sur le ' + l.name]), ['', 'Suivi à part']], st.where)}</div>
    <div class="field">Couleur<div class="swatches" data-chips="color">${GOAL_COLORS.map((c) => `<button type="button" data-v="${c}" style="background:${c}" aria-label="Couleur ${c}" aria-pressed="${c === st.color}"></button>`).join('')}</div></div>
    <div class="field">Icône<div class="chips" data-chips="icon">${GOAL_ICONS.map((i) => `<button type="button" class="chip" data-v="${i}" aria-pressed="${i === st.icon}" aria-label="${i}" style="width:48px;justify-content:center;display:inline-flex;align-items:center">${icon(i, 20)}</button>`).join('')}</div></div>
    <label class="field">${g ? 'Montant de départ (€)' : 'Déjà mis de côté (facultatif)'}<input id="initial" inputmode="decimal" value="${g?.initial ? String(g.initial).replace('.', ',') : ''}" placeholder="0"><span class="hint" id="initialHint"></span></label>
    <div class="note ok" id="calc"></div>
    <div class="form-error" id="err" role="alert"></div>
    <button class="btn block big" data-act="save">${g ? 'Enregistrer' : 'Créer l\'objectif'}</button>
    ${g ? '<button class="btn block danger" data-act="delete">Supprimer l\'objectif</button>' : ''}
  </div>`;
  const q = (s) => root.querySelector(s);
  bindChoices(root, (name, v) => {
    st[name] = v;
    if (name === 'color' && !st.photoUrl && !g?.photoId) q('#pick').style.background = `linear-gradient(135deg, ${v}, ${v}99)`;
    calc();
  });
  root.querySelectorAll('[data-photo]').forEach((inp) =>
    inp.addEventListener('change', () => {
      const f = inp.files[0];
      if (!f) return;
      st.photoFile = f;
      st.photoUrl = URL.createObjectURL(f);
      q('#pick').style.background = `center / cover no-repeat url('${st.photoUrl}')`;
    }),
  );
  function calc() {
    const target = parseAmount(q('#target').value) || 0;
    const initial = parseAmount(q('#initial').value) || 0;
    const dl = q('#deadline').value;
    const hint = q('#initialHint');
    if (st.where) {
      const liv = S.get('account', st.where);
      const free = livretSplit(liv).free + (g && g.accountId === st.where ? Number(g.initial) || 0 : 0);
      hint.textContent = `Pris sur l'argent libre du ${liv.name} (${money(free, true)} disponibles).`;
    } else hint.textContent = '';
    const box = q('#calc');
    if (!target) return (box.innerHTML = 'Indiquez le montant visé pour voir combien mettre de côté chaque mois.');
    const saved = g ? goalSaved(g) - (Number(g.initial) || 0) + initial : initial;
    if (!dl) return (box.innerHTML = `Pas de date : vous avancez à votre rythme. Il reste <b>${money(Math.max(0, target - saved), true)}</b> à mettre de côté.`);
    const months = Math.max(1, monthsBetween(currentKey(), keyOf(dl + '-15')) + 1);
    box.innerHTML = `Pour y arriver : <b>${money(Math.max(0, target - saved) / months, true)} par mois</b> pendant ${months} mois.`;
  }
  ['#target', '#initial', '#deadline'].forEach((s) => q(s).addEventListener('input', calc));
  calc();
  q('[data-act="cancel"]').addEventListener('click', () => back(g ? '#/objectif/' + g.id : '#/objectifs'));
  q('[data-act="delete"]')?.addEventListener('click', async () => {
    if (!(await confirmBox('Supprimer cet objectif ?', 'Les virements déjà faits restent dans vos comptes ; seul le suivi de l\'objectif disparaît.', 'Supprimer', true))) return;
    try {
      const ops = [{ op: 'delete', kind: 'goal', id: g.id }, ...S.list('goalentry').filter((e) => e.goalId === g.id).map((e) => ({ op: 'delete', kind: 'goalentry', id: e.id }))];
      for (const t of S.list('tx').filter((t) => t.goalId === g.id)) ops.push({ op: 'put', kind: 'tx', data: { ...t, goalId: null } });
      await S.batch(ops);
      if (g.photoId) api('/photos/' + g.photoId, { method: 'DELETE' }).catch(() => {});
      toast('Objectif supprimé');
      go('#/objectifs');
    } catch (e) {
      toast(e.message, true);
    }
  });
  q('[data-act="save"]').addEventListener('click', async (e) => {
    const err = q('#err');
    const name = q('#name').value.trim();
    const target = round2(parseAmount(q('#target').value));
    const initial = round2(parseAmount(q('#initial').value) || 0);
    if (!name) return (err.textContent = 'Donnez un nom à l\'objectif.');
    if (!(target > 0)) return (err.textContent = 'Indiquez le montant visé.');
    if (initial < 0) return (err.textContent = 'Le montant déjà mis de côté ne peut pas être négatif.');
    const dl = q('#deadline').value;
    e.target.disabled = true;
    try {
      let photoId = g?.photoId || null;
      if (st.photoFile) {
        const dataUrl = await resizeImage(st.photoFile);
        photoId = (await apiPost('/photos', { dataUrl })).id;
        if (g?.photoId) api('/photos/' + g.photoId, { method: 'DELETE' }).catch(() => {});
      }
      const data = {
        ...(g || { createdAt: todayISO(), order: S.goals().length }),
        name,
        target,
        initial,
        deadline: dl ? `${dl}-15` : null,
        accountId: st.where || null,
        color: st.color,
        icon: st.icon,
        photoId,
      };
      const saved = await S.put('goal', data);
      toast(g ? 'Objectif enregistré' : 'Objectif créé');
      go('#/objectif/' + saved.id);
    } catch (x) {
      err.textContent = x.message;
      e.target.disabled = false;
    }
  });
}
