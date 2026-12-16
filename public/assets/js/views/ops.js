// Ajouter une opération (dépense, recette, virement), mouvements d'un compte, suivi d'un livret.
import { S, guessCategory, FAMILIES } from '../store.js';
import { similarTx, asExpenseAcc, isWithdrawalLabel, withdrawalInfo, accountBalance, accountMoves, livretSplit, goalSaved, currentKey, period, periodName, inPeriod, txEffect, addDays } from '../calc.js';
import { money, signed, esc, fmtDate, fmtDayLong, todayISO, parseAmount, round2, addMonths, sum, normalize, monthLabel } from '../utils.js';
import { topbar, seg, chips, bindChoices, choice, options, categoryOptions, toast, confirmBox, catName, accName, amountClass } from '../ui.js';
import { go, back } from '../router.js';
import { entryTabs } from './multi.js';

/* ---------------- Ajouter / modifier une opération ---------------- */
export function ajout(root, params, query) {
  const editing = query.get('id') ? S.get('tx', query.get('id')) : null;
  const courant = S.courant();
  const accounts = S.accounts();
  if (!accounts.length) {
    root.innerHTML = `<div class="screen">${topbar('Nouvelle opération')}<div class="empty">Ajoutez d'abord un compte dans Réglages › Comptes.</div></div>`;
    return;
  }
  const st = {
    type: editing?.type || query.get('type') || 'expense',
    amount: editing ? String(editing.amount).replace('.', ',') : '',
    label: editing?.label || '',
    categoryId: editing?.categoryId || null,
    catTouched: !!editing,
    mode: editing?.mode || 'carte',
    accountId: editing?.accountId || query.get('from') || courant?.id || accounts[0].id,
    toAccountId: editing?.toAccountId || query.get('to') || null,
    goalId: editing?.goalId ?? query.get('goal') ?? '',
    date: editing?.date || todayISO(),
    note: editing?.note || '',
    splits: (editing?.splits || []).map((x) => ({ ...x, amount: String(x.amount).replace('.', ',') })),
  };
  const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));
  const isRetrait = () => st.type === 'expense' && isWithdrawalLabel(st.label);
  if (st.type === 'transfer' && !st.toAccountId) {
    const other = accounts.find((a) => a.id !== st.accountId && (a.type === 'livret') !== (S.get('account', st.accountId)?.type === 'livret'));
    st.toAccountId = (other || accounts.find((a) => a.id !== st.accountId) || {}).id || null;
  }
  const labels = [...new Set(S.list('tx').sort((a, b) => (a.date < b.date ? 1 : -1)).map((t) => t.label).filter(Boolean))].slice(0, 200);

  function topCategories(type) {
    const count = {};
    for (const t of S.list('tx')) if (t.type === type && t.categoryId) count[t.categoryId] = (count[t.categoryId] || 0) + 1;
    const cats = S.categories(type === 'income' ? 'revenu' : 'spend');
    return cats.sort((a, b) => (count[b.id] || 0) - (count[a.id] || 0) || (a.order || 0) - (b.order || 0)).slice(0, type === 'income' ? 4 : 8);
  }

  function read() {
    const q = (s) => root.querySelector(s);
    if (q('#amount')) st.amount = q('#amount').value;
    if (q('#label')) st.label = q('#label').value;
    if (q('#date')) st.date = q('#date').value;
    if (q('#note')) st.note = q('#note').value;
    if (q('#account')) st.accountId = q('#account').value;
    if (q('#from')) st.accountId = q('#from').value;
    if (q('#to')) st.toAccountId = q('#to').value;
    const m = choice(root, 'mode');
    if (m) st.mode = m;
    const g = choice(root, 'goal');
    if (g !== undefined) st.goalId = g;
    if (q('#splits')) {
      st.splits = [...root.querySelectorAll('[data-split]')].map((r) => ({
        id: r.dataset.split,
        label: r.querySelector('[name="sl"]').value,
        amount: r.querySelector('[name="sa"]').value,
        categoryId: r.querySelector('[name="sc"]').value || null,
      }));
    }
  }

  let firstRender = true;
  function render() {
    const isT = st.type === 'transfer';
    const title = editing ? 'Modifier l\'opération' : isT ? 'Virement entre comptes' : 'Nouvelle opération';
    root.innerHTML = `<div class="screen no-nav">
      <div class="topbar"><button class="link-btn" data-act="cancel">Annuler</button><h1>${title}</h1><div></div></div>
      ${editing ? '' : entryTabs(false)}
      ${seg('type', [['expense', 'Dépense'], ['income', 'Recette'], ['transfer', 'Virement']], st.type)}
      ${isT ? transferFields() : opFields()}
      <div class="form-error" id="err" role="alert"></div>
      <button class="btn block big" data-act="save">${isT ? 'Enregistrer le virement' : 'Enregistrer'}</button>
      ${editing ? '<button class="btn block danger" data-act="delete">Supprimer cette opération</button>' : ''}
      ${!isT && !editing ? '<p class="sub center">Une dépense qui revient chaque mois ? Ajoutez-la plutôt au <a href="#/echeance/new">calendrier</a>.</p>' : ''}
      ${isT && !editing ? '<p class="sub center">Un virement qui revient chaque mois (assurance vie, livret) ? Créez un <a href="#/echeance/new?kind=transfer">virement permanent</a>.</p>' : ''}
      ${editing?.scheduleId ? '<p class="sub center">Cette opération vient d\'une échéance du calendrier.</p>' : ''}
    </div>`;
    bindChoices(root, (name, v) => {
      read();
      if (name === 'type') {
        st.type = v;
        if (!st.catTouched) st.categoryId = guessCategory(st.label, v);
        if (v === 'transfer' && (!st.toAccountId || st.toAccountId === st.accountId)) {
          st.accountId = courant?.id || accounts[0].id;
          st.toAccountId = (S.livrets()[0] || accounts.find((a) => a.id !== st.accountId) || {}).id || null;
        }
        render();
      } else if (name === 'cat') {
        if (v === '_other') {
          root.querySelector('#catAll').hidden = false;
          return;
        }
        st.categoryId = v;
        st.catTouched = true;
        updateFamily();
      } else if (name === 'goal') updatePreview();
    });
    const q = (s) => root.querySelector(s);
    q('[data-act="cancel"]').addEventListener('click', () => back('#/'));
    q('[data-act="save"]').addEventListener('click', save);
    q('[data-act="delete"]')?.addEventListener('click', remove);
    if (!isT) {
      q('#label').addEventListener('input', () => {
        const wasRetrait = !!q('#splits');
        st.label = q('#label').value;
        const g = st.catTouched ? st.categoryId || null : guessCategory(st.label, st.type) || null;
        if (g !== (st.categoryId || null) || wasRetrait !== isRetrait()) {
          st.categoryId = g;
          read();
          render();
          const l = root.querySelector('#label');
          l.focus();
          l.setSelectionRange(l.value.length, l.value.length);
        }
      });
      q('[data-act="addsplit"]')?.addEventListener('click', () => {
        read();
        st.splits.push({ id: newId(), label: '', amount: '', categoryId: null });
        render();
        const rows = root.querySelectorAll('[data-split] [name="sl"]');
        rows[rows.length - 1]?.focus();
      });
      root.querySelectorAll('[data-delsplit]').forEach((b) =>
        b.addEventListener('click', () => {
          read();
          st.splits = st.splits.filter((x) => x.id !== b.dataset.delsplit);
          render();
        }),
      );
      root.querySelectorAll('#splits input, #amount').forEach((i) => i.addEventListener('input', updateSplitSum));
      updateSplitSum();
      q('#catAll select').addEventListener('change', (e) => {
        st.categoryId = e.target.value;
        st.catTouched = true;
        read();
        render();
      });
    } else {
      ['#from', '#to'].forEach((s) =>
        q(s).addEventListener('change', () => {
          read();
          st.goalId = '';
          render();
        }),
      );
      q('[data-act="swap"]').addEventListener('click', () => {
        read();
        [st.accountId, st.toAccountId] = [st.toAccountId, st.accountId];
        st.goalId = '';
        render();
      });
      q('#amount').addEventListener('input', updatePreview);
      updatePreview();
    }
    if (!editing && firstRender) setTimeout(() => q('#amount')?.focus(), 30);
    firstRender = false;
  }

  function updateSplitSum() {
    const box = root.querySelector('#splitSum');
    if (!box) return;
    const total = round2(parseAmount(root.querySelector('#amount').value) || 0);
    const just = round2(sum([...root.querySelectorAll('[data-split] [name="sa"]')], (i) => parseAmount(i.value) || 0));
    const left = round2(total - just);
    box.innerHTML =
      left < -0.004
        ? `<span class="neg">Le détail (${money(just)}) dépasse le retrait de ${money(-left)}.</span>`
        : `Justifié <b>${money(just)}</b> · ${left > 0.004 ? `<b class="neg">${money(left)} non justifiés</b>` : '<b class="pos">tout est justifié ✓</b>'}`;
  }

  function splitsCard() {
    if (!isRetrait()) return '';
    const rows = st.splits
      .map(
        (x) => `<div data-split="${esc(x.id)}" style="display:grid;grid-template-columns:1fr 92px 36px;gap:6px;padding:8px 0;border-top:1px solid var(--line, #eee)">
          <input name="sl" aria-label="Payé quoi" placeholder="ex. marché, coiffeur…" value="${esc(x.label)}">
          <input name="sa" aria-label="Montant" inputmode="decimal" placeholder="0,00" value="${esc(x.amount)}">
          <button type="button" class="icon-btn" data-delsplit="${esc(x.id)}" aria-label="Retirer cette ligne">✕</button>
          <select name="sc" aria-label="Catégorie" style="grid-column:1 / span 3">${options([], '', 'Catégorie : comme le retrait')}${categoryOptions('expense', x.categoryId)}</select>
        </div>`,
      )
      .join('');
    return `<div class="card" id="splits"><h2>Où est parti ce retrait ?</h2>
      <p class="sub">Notez ce que vous avez payé en espèces : chaque ligne compte dans sa catégorie. Le reste non justifié reste signalé sur l'accueil.</p>
      ${rows}
      <button type="button" class="btn secondary block" data-act="addsplit" style="margin-top:8px">+ Ajouter une ligne</button>
      <p class="small" id="splitSum" style="margin-top:8px"></p></div>`;
  }

  function updateFamily() {
    const c = S.get('category', st.categoryId);
    const el = root.querySelector('#family');
    if (el) el.innerHTML = c && c.family !== 'revenu' ? `Famille Kakeibo : <b style="color:${FAMILIES[c.family].color}">${FAMILIES[c.family].label}</b>` : '';
  }

  function opFields() {
    const top = topCategories(st.type);
    const cur = S.get('category', st.categoryId);
    if (cur && !top.some((c) => c.id === cur.id)) top.unshift(cur);
    const fam = cur && cur.family !== 'revenu' ? FAMILIES[cur.family] : null;
    return `<div class="amount-field">Montant<input class="amount-input" id="amount" inputmode="decimal" placeholder="0,00 €" value="${esc(st.amount)}" aria-label="Montant en euros"></div>
      <label class="field">Libellé<input id="label" list="labels" autocomplete="off" placeholder="${st.type === 'income' ? 'ex. Salaire, CAF, remboursement…' : 'ex. Carrefour, Uber Eats…'}" value="${esc(st.label)}"><datalist id="labels">${labels.map((l) => `<option value="${esc(l)}">`).join('')}</datalist></label>
      <div class="field">Catégorie${st.categoryId && !st.catTouched ? ' <span class="hint">· devinée d\'après le libellé</span>' : ''}
        ${chips('cat', [...top.map((c) => [c.id, esc(c.name)]), ['_other', 'Autre…']], st.categoryId)}
        <label id="catAll" class="field" hidden style="margin-top:8px"><span class="sr-only">Toutes les catégories</span><select>${options([], '', 'Choisir une catégorie')}${categoryOptions(st.type, st.categoryId)}</select></label>
        <div class="hint" id="family">${fam ? `Famille Kakeibo : <b style="color:${fam.color}">${fam.label}</b>` : ''}</div></div>
      ${st.type === 'expense' ? `<div class="field">Mode de paiement${chips('mode', S.modes().map((m) => [m.id, esc(m.label)]), st.mode)}</div>` : ''}
      <div class="grid2"><label class="field">Compte<select id="account">${options(accounts.map((a) => [a.id, a.name]), st.accountId)}</select></label>
      <label class="field">Date<input id="date" type="date" value="${st.date}"></label></div>
      <label class="field">Note (facultatif)<input id="note" value="${esc(st.note)}" placeholder="ex. anniversaire de Léa"></label>
      ${splitsCard()}`;
  }

  function goalsFor() {
    const from = S.get('account', st.accountId);
    const to = S.get('account', st.toAccountId);
    const liv = to?.type === 'livret' ? to : from?.type === 'livret' ? from : null;
    if (!liv) return { liv: null, list: [] };
    return { liv, list: livretSplit(liv), into: liv === to };
  }

  function transferFields() {
    const accOpts = accounts.map((a) => [a.id, `${a.name}`]);
    const { liv, list, into } = goalsFor();
    const goalChips = liv
      ? `<div class="field">${into ? 'Mettre sur quel objectif ?' : 'Pris sur quel objectif ?'}${chips('goal', [...list.goals.map((x) => [x.g.id, `${esc(x.g.name)} · ${money(x.saved, true)}`]), ['', `Argent libre · ${money(list.free, true)}`]], st.goalId || '')}</div>`
      : '';
    return `<div class="card" style="display:flex;flex-direction:column;gap:10px">
        <label class="field">De<select id="from">${options(accOpts, st.accountId)}</select><span class="hint">solde ${money(accountBalance(st.accountId))}</span></label>
        <div class="center"><button type="button" class="icon-btn" data-act="swap" aria-label="Inverser les comptes">⇅</button></div>
        <label class="field">Vers<select id="to">${options(accOpts, st.toAccountId)}</select><span class="hint">solde ${money(accountBalance(st.toAccountId))}</span></label>
      </div>
      <div class="amount-field">Montant<input class="amount-input" id="amount" inputmode="decimal" placeholder="0,00 €" value="${esc(st.amount)}" aria-label="Montant en euros"></div>
      ${goalChips}
      <div class="grid2"><label class="field">Motif<input id="label" value="${esc(st.label)}" placeholder="ex. réparation voiture"></label>
      <label class="field">Date<input id="date" type="date" value="${st.date}"></label></div>
      <div class="card" id="preview"></div>`;
  }

  function updatePreview() {
    const box = root.querySelector('#preview');
    if (!box) return;
    const amt = parseAmount(root.querySelector('#amount').value) || 0;
    const prev = editing && editing.type === 'transfer' ? editing : null;
    const base = (id) => accountBalance(id) - (prev ? txEffect(prev, id) : 0);
    const from = S.get('account', st.accountId);
    const to = S.get('account', st.toAccountId);
    if (!from || !to) return (box.innerHTML = '');
    const gid = choice(root, 'goal') ?? st.goalId;
    const g = gid ? S.get('goal', gid) : null;
    let lines = `<div class="item"><span>${esc(from.name)}</span><b>${money(base(from.id), true)} → ${money(base(from.id) - amt, true)}</b></div>`;
    if (g) {
      const gs = goalSaved(g) - (prev && prev.goalId === g.id ? (prev.toAccountId === g.accountId ? prev.amount : -prev.amount) : 0);
      const after = to.id === g.accountId ? gs + amt : gs - amt;
      lines += `<div class="item"><span>Objectif ${esc(g.name)}</span><b>${money(gs, true)} → ${money(after, true)}</b></div>`;
    }
    lines += `<div class="item"><span>${esc(to.name)}</span><b>${money(base(to.id), true)} → ${money(base(to.id) + amt, true)}</b></div>`;
    let msg = '';
    if (from.type === 'courant' && asExpenseAcc(to)) msg = `Ce versement vers ${esc(to.name)} compte comme une dépense : il apparaît dans « Dépenses faites » et diminue votre résultat de ${money(amt, true)}.`;
    else if (asExpenseAcc(from) && to.type === 'courant') msg = `Cet argent qui revient de ${esc(from.name)} compte comme une recette.`;
    else if (from.type === 'courant' && to.type === 'livret') msg = `Un virement n'est ni une dépense ni une recette : vos revenus du mois ne changent pas, mais « Il me reste » diminue de ${money(amt, true)} (mis de côté).`;
    else if (from.type === 'livret' && to.type === 'courant') msg = `Un virement n'est ni une dépense ni une recette : vos revenus du mois ne changent pas, mais « Il me reste » augmente de ${money(amt, true)}.`;
    box.innerHTML = `<h2>Après le virement</h2>${lines}${msg ? `<p class="sub" style="margin-top:8px">${msg}</p>` : ''}${base(from.id) - amt < 0 ? '<p class="neg small" style="margin-top:6px">Attention : le compte de départ passerait sous zéro.</p>' : ''}`;
  }

  async function save(e) {
    read();
    const err = root.querySelector('#err');
    const amount = round2(parseAmount(st.amount));
    if (!Number.isFinite(amount) || amount <= 0) return (err.textContent = 'Indiquez un montant supérieur à 0.');
    if (!st.date) return (err.textContent = 'Indiquez une date.');
    let data;
    if (st.type === 'transfer') {
      if (!st.toAccountId || st.toAccountId === st.accountId) return (err.textContent = 'Choisissez deux comptes différents.');
      const g = st.goalId ? S.get('goal', st.goalId) : null;
      const valid = g && (g.accountId === st.toAccountId || g.accountId === st.accountId);
      data = { type: 'transfer', amount, label: st.label.trim(), accountId: st.accountId, toAccountId: st.toAccountId, goalId: valid ? g.id : null, date: st.date, note: '' };
    } else {
      if (!st.label.trim()) return (err.textContent = 'Indiquez un libellé (ex. Carrefour).');
      data = {
        type: st.type,
        amount,
        label: st.label.trim(),
        categoryId: st.categoryId || null,
        mode: st.type === 'expense' ? st.mode : 'virement',
        accountId: st.accountId,
        date: st.date,
        note: st.note.trim(),
      };
      if (isRetrait()) {
        const splits = [];
        for (const x of st.splits) {
          const a = round2(parseAmount(x.amount));
          if (!x.label.trim() && !(a > 0)) continue;
          if (!(a > 0)) return (err.textContent = `Indiquez le montant de « ${x.label.trim()} » dans le détail du retrait.`);
          splits.push({ id: x.id, label: x.label.trim() || 'Sans libellé', amount: a, categoryId: x.categoryId || null });
        }
        if (sum(splits, (x) => x.amount) > amount + 0.004) return (err.textContent = 'Le détail dépasse le montant du retrait.');
        data.splits = splits;
      } else data.splits = [];
    }
    if (editing) data = { ...editing, ...data };
    else data.createdAt = Date.now();
    if (!editing && data.type !== 'transfer') {
      const same = similarTx(data);
      if (same.length) {
        const t = same[0];
        if (!(await confirmBox('Déjà enregistrée ?', `« ${t.label} » de ${money(t.amount)} est déjà enregistrée (le ${fmtDate(t.date)}). L'enregistrer quand même ?`, 'Enregistrer quand même'))) return;
      }
    }
    e.target.disabled = true;
    try {
      await S.put('tx', data);
      toast(st.type === 'transfer' ? 'Virement enregistré' : st.type === 'income' ? 'Recette enregistrée' : 'Dépense enregistrée');
      back('#/');
    } catch (x) {
      err.textContent = x.message;
      e.target.disabled = false;
    }
  }
  async function remove() {
    if (!(await confirmBox('Supprimer cette opération ?', `${editing.label || 'Virement'} · ${money(editing.amount)} · ${fmtDate(editing.date)}`, 'Supprimer', true))) return;
    try {
      await S.del('tx', editing.id);
      toast('Opération supprimée');
      back('#/mouvements');
    } catch (x) {
      toast(x.message, true);
    }
  }
  render();
}

/* ---------------- Détail d'un retrait (affiché sous la ligne) ---------------- */
export function withdrawalMeta(t) {
  if (t.type !== 'expense' || !isWithdrawalLabel(t.label)) return '';
  const { justified, left } = withdrawalInfo(t);
  const lines = (t.splits || []).map((x) => `<div class="split-line">↳ ${esc(x.label)} · ${esc(catName(x.categoryId || t.categoryId))} <b>${money(x.amount)}</b></div>`).join('');
  return `${lines}<div class="split-line ${left > 0.004 ? 'neg' : 'pos'}">${left > 0.004 ? `${money(left)} non justifiés sur ${money(t.amount)}` : `Retrait justifié (${money(justified)}) ✓`}</div>`;
}

/* ---------------- Ligne d'un mouvement ---------------- */
function moveLine(m, accId) {
  if (m.kind === 'goal') {
    const g = S.get('goal', m.e.goalId);
    return `<a class="item" href="#/objectif/${m.e.goalId}"><div><div>${esc(g ? 'Objectif ' + g.name : 'Objectif')}</div><div class="meta">Épargne · suivi à part</div></div><b>${signed(m.amount)}</b></a>`;
  }
  const t = m.t;
  let title = t.label;
  let meta;
  if (t.type === 'transfer') {
    const other = t.accountId === accId ? t.toAccountId : t.accountId;
    title = (t.accountId === accId ? 'Vers ' : 'Depuis ') + accName(other) + (t.label ? ' · ' + t.label : '');
    const g = t.goalId ? S.get('goal', t.goalId) : null;
    meta = 'Virement interne' + (g ? ' · Objectif : ' + esc(g.name) : '');
  } else {
    meta = `${esc(catName(t.categoryId))}${t.type === 'expense' ? ' · ' + esc(S.modeLabel(t.mode)) : ''}${t.note ? ' · ' + esc(t.note) : ''}`;
    meta += withdrawalMeta(t);
  }
  return `<a class="item" href="#/ajout?id=${t.id}"><div><div>${esc(title)}</div><div class="meta">${meta}</div></div><b class="${m.amount > 0 ? 'pos' : ''}">${signed(m.amount)}</b></a>`;
}

/* ---------------- Mouvements d'un compte ---------------- */
export function mouvements(root, params, query) {
  const accounts = S.accounts();
  const accId = query.get('acc') || S.courant()?.id || accounts[0]?.id;
  const key = query.get('mois') || currentKey();
  const filter = query.get('f') || 'all';
  const p = period(key);
  const all = accId ? accountMoves(accId) : [];
  const inP = all.filter((m) => inPeriod(m.date, p));
  const shown = inP.filter((m) =>
    filter === 'all' ? true : filter === 'out' ? m.amount < 0 : filter === 'in' ? m.amount > 0 : m.kind === 'tx' && m.t.type === 'expense' && m.t.mode === filter,
  );
  const ins = sum(inP.filter((m) => m.amount > 0), (m) => m.amount);
  const outs = sum(inP.filter((m) => m.amount < 0), (m) => m.amount);
  const days = [];
  for (const m of shown) {
    let d = days[days.length - 1];
    if (!d || d.date !== m.date) days.push((d = { date: m.date, list: [] }));
    d.list.push(m);
  }
  const link = (o) => {
    const q = new URLSearchParams({ acc: accId, mois: key, f: filter, ...o });
    return '#/mouvements?' + q.toString();
  };
  const today = todayISO();
  root.innerHTML = `<div class="screen">
    <div class="head"><h1>Mouvements</h1><a class="pill-btn" href="#/ajout?type=transfer">⇄ Virement</a></div>
    ${accounts.length > 1 ? `<div class="seg">${accounts.map((a) => `<a href="${link({ acc: a.id })}"${a.id === accId ? ' aria-current="true"' : ''}>${esc(a.name)}</a>`).join('')}</div>` : ''}
    <div class="period"><a class="icon-btn" href="${link({ mois: addMonths(key, -1) })}" aria-label="Mois précédent">‹</a><div class="label"><b>${periodName(key)}</b><span>du ${fmtDate(p.start)} au ${fmtDate(p.end)}</span></div><a class="icon-btn" href="${link({ mois: addMonths(key, 1) })}" aria-label="Mois suivant">›</a></div>
    <div class="grid2"><div class="card stat"><span class="label">Entrées</span><b class="pos">${signed(ins, true)}</b></div><div class="card stat"><span class="label">Sorties</span><b>${signed(outs, true)}</b></div></div>
    <div class="chips" style="margin:0">${[['all', 'Tout'], ['out', 'Dépenses'], ['in', 'Recettes'], ...S.modes().map((m) => [m.id, m.label])].map(([v, l]) => `<a class="chip" href="${link({ f: v })}"${v === filter ? ' aria-current="true"' : ''}>${esc(l)}</a>`).join('')}</div>
    ${days.length ? days.map((d) => `<div class="day-head"><b>${d.date === today ? 'Aujourd\'hui · ' + fmtDate(d.date) : fmtDayLong(d.date)}</b><span>Solde : ${money(accountBalance(accId, d.date))}</span></div><div class="card tight">${d.list.map((m) => moveLine(m, accId)).join('')}</div>`).join('') : '<div class="card empty">Aucun mouvement sur cette période.</div>'}
  </div>`;
}

/* ---------------- Suivi d'un livret ---------------- */
export function livret(root, params) {
  const acc = S.get('account', params.id);
  if (!acc) return go('#/');
  const sp = livretSplit(acc);
  const moves = accountMoves(acc.id);
  const since = moves.length ? moves[moves.length - 1].date : null;
  const dep = sum(moves.filter((m) => m.amount > 0), (m) => m.amount);
  const wd = sum(moves.filter((m) => m.amount < 0), (m) => m.amount);
  const courant = S.courant();
  root.innerHTML = `<div class="screen">
    ${topbar(acc.name, { right: `<a class="link-btn" href="#/reglages/compte/${acc.id}">Modifier</a>` })}
    <div class="card center"><div class="sub">Solde du ${esc(acc.name)}</div><div class="big-num" style="font-size:34px">${money(sp.balance, true)}</div>
      <div class="grid2" style="margin-top:12px">
        <a class="btn green" href="#/ajout?type=transfer&from=${courant?.id || ''}&to=${acc.id}">↓ Mettre de côté</a>
        <a class="btn secondary" href="#/ajout?type=transfer&from=${acc.id}&to=${courant?.id || ''}">↑ Reprendre</a></div>
      ${(() => {
        const perm = S.list('schedule').filter((s) => s.kind === 'transfer' && (s.toAccountId === acc.id || s.accountId === acc.id));
        return `<div style="margin-top:12px;text-align:left">${perm.map((s) => `<a class="item" href="#/echeance/${s.id}"><span>🔁 ${esc(s.label)}<span class="meta" style="display:block">le ${s.day}${s.freq === 'yearly' ? ' (annuel)' : ' de chaque mois'}</span></span><b>${s.toAccountId === acc.id ? '+' : '−'}${money(s.amount, true)}</b></a>`).join('')}
          <a class="link-btn" href="#/echeance/new?kind=transfer&from=${courant?.id || ''}&to=${acc.id}">+ Virement permanent vers ce compte</a></div>`;
      })()}</div>
    <div class="card"><h2>Répartition du livret</h2>
      ${sp.goals.map((x) => `<a class="item" href="#/objectif/${x.g.id}"><span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:${x.g.color};margin-right:8px"></i>${esc(x.g.name)}</span><b>${money(x.saved, true)}</b></a>`).join('')}
      <div class="item"><span class="muted">Argent libre (sans objectif)</span><b class="${sp.free < 0 ? 'neg' : ''}">${money(sp.free, true)}</b></div>
      ${sp.balance > 0 ? `<div style="display:flex;height:12px;border-radius:6px;overflow:hidden;margin-top:10px">${sp.goals.map((x) => `<span style="width:${Math.max(0, (x.saved / sp.balance) * 100)}%;background:${x.g.color}"></span>`).join('')}<span style="flex:1;background:#E6E8EC"></span></div>` : ''}
      ${sp.free < 0 ? '<p class="small neg" style="margin-top:6px">Les objectifs dépassent le solde du livret : vérifiez les montants déjà mis de côté.</p>' : ''}
    </div>
    <div class="grid2"><div class="card stat"><span class="label">Versé${since ? ' depuis ' + fmtDate(since, { month: 'short', year: 'numeric' }) : ''}</span><b class="pos">${signed(dep, true)}</b></div>
      <div class="card stat"><span class="label">Repris${since ? ' depuis ' + fmtDate(since, { month: 'short', year: 'numeric' }) : ''}</span><b>${signed(wd, true)}</b></div></div>
    <div class="card tight"><div style="padding-top:12px"><h2>Mouvements du livret</h2></div>
      ${moves.length ? moves.map((m) => moveLine(m, acc.id).replace('<div class="meta">', `<div class="meta">${fmtDate(m.date)} · `)).join('') : '<div class="empty">Aucun mouvement pour l\'instant.</div>'}</div>
    <p class="sub center">Solde de départ : ${money(acc.opening || 0)} au ${acc.openingDate ? fmtDate(acc.openingDate, { day: 'numeric', month: 'long', year: 'numeric' }) : '—'}</p>
  </div>`;
}
