// Menu « Plus » et réglages (comptes, revenus et jour de paie, catégories, modes de paiement, sécurité).
import { S, FAMILIES, DEFAULT_MODES, SPEND_FAMILIES } from '../store.js';
import { stats, currentKey, period, isCredit, accountBalance, goalInfo, asExpenseAcc } from '../calc.js';
import { money, esc, todayISO, parseAmount, round2, download, fmtDate } from '../utils.js';
import { topbar, seg, bindChoices, choice, options, categoryOptions, toast, confirmBox, accName } from '../ui.js';
import { apiPost } from '../api.js';
import { go, back, refresh } from '../router.js';

const row = (href, t, s = '') => `<a href="${href}"><span><span class="t">${t}</span>${s ? `<span class="s">${s}</span>` : ''}</span><span class="chev">›</span></a>`;

export function plus(root) {
  const goals = S.goals();
  const active = goals.filter((g) => goalInfo(g).status !== 'done').length;
  const credits = S.list('schedule').filter(isCredit);
  const accounts = S.accounts();
  const incomes = S.list('schedule').filter((s) => s.kind === 'income');
  const s = S.settings();
  root.innerHTML = `<div class="screen">
    <div class="head"><h1>Plus</h1></div>
    <div class="card tight menu">
      ${row('#/bilan', 'Bilan du mois', 'Les 4 questions Kakeibo et mes résolutions')}
      ${row('#/historique', 'Historique', 'Mois, années, catégories, recherche')}
      ${row('#/analyse', 'Analyse', 'Pourquoi je suis à découvert')}
      ${row('#/objectifs', 'Objectifs', goals.length ? `${active} objectif${active > 1 ? 's' : ''} en cours` : 'Créer un objectif d\'épargne')}
      ${row('#/echeances', 'Mes échéances', (() => { const n = S.list('schedule').length; return n ? `${n} échéance${n > 1 ? 's' : ''} : prélèvements, abonnements, crédits, virements, revenus` : 'Aucune échéance'; })())}
      ${row('#/credits', 'Crédits', credits.length ? `${credits.length} crédit${credits.length > 1 ? 's' : ''} · ${money(credits.reduce((a, c) => a + Number(c.amount), 0), true)}/mois` : 'Aucun crédit')}
      ${row('#/mouvements', 'Mouvements des comptes', accounts.map((a) => esc(a.name)).join(', '))}
      ${row('#/debut', 'Début de mois', 'Choisir l\'épargne du mois (Kakeibo)')}
    </div>
    <h2 style="font-size:15px;margin:8px 4px 0">Réglages</h2>
    <div class="card tight menu">
      ${row('#/reglages/comptes', 'Comptes', 'Compte courant, épargne, virements permanents')}
      ${row('#/reglages/revenus', 'Revenus et jour de paie', `Mois d'un salaire au suivant · paie prévue le ${s.payDay || 1}${incomes.length ? ' · ' + incomes.map((i) => esc(i.label)).join(', ') : ''}`)}
      ${row('#/reglages/categories', 'Catégories', `${S.categories().length} catégories · modifier, ajouter`)}
      ${row('#/reglages/modes', 'Modes de paiement', S.modes().map((m) => esc(m.label)).join(', '))}
      ${row('#/reglages/securite', 'Code PIN et mot de passe')}
      ${row('#/reglages/sauvegarde', 'Sauvegarder mes données', 'Télécharger une copie de tout mon budget')}
      <button data-act="lock"><span class="t">Verrouiller</span><span class="chev">›</span></button>
      <button data-act="logout"><span class="t" style="color:var(--red)">Se déconnecter</span><span class="chev">›</span></button>
    </div>
  </div>`;
  root.querySelector('[data-act="lock"]').addEventListener('click', async () => {
    await apiPost('/auth/lock').catch(() => {});
    sessionStorage.removeItem('mbUnlocked');
    location.reload();
  });
  root.querySelector('[data-act="logout"]').addEventListener('click', async () => {
    if (!(await confirmBox('Se déconnecter ?', 'Il faudra de nouveau votre e-mail et votre mot de passe sur cet appareil.', 'Se déconnecter'))) return;
    await apiPost('/auth/logout').catch(() => {});
    sessionStorage.removeItem('mbUnlocked');
    S.clear();
    location.hash = '#/';
    location.reload();
  });
}

export function reglages(root, params) {
  const v = params.section;
  if (v === 'comptes') return comptes(root);
  if (v === 'compte') return compte(root, params.id);
  if (v === 'revenus') return revenus(root);
  if (v === 'categories') return categories(root);
  if (v === 'categorie') return categorie(root, params.id);
  if (v === 'modes') return modes(root);
  if (v === 'securite') return securite(root);
  if (v === 'sauvegarde') return sauvegarde(root);
  go('#/plus');
}

/* ---------------- Comptes ---------------- */
function comptes(root) {
  root.innerHTML = `<div class="screen">${topbar('Comptes', { back: '#/plus' })}
    <div class="card tight menu">${S.accounts().map((a) => row('#/reglages/compte/' + a.id, esc(a.name), `${a.type === 'courant' ? 'Compte courant' : 'Livret'} · solde ${money(accountBalance(a.id))}`)).join('')}</div>
    <a class="btn block secondary" href="#/reglages/compte/new">+ Ajouter un compte d'épargne</a>
    <p class="sub">Un seul compte courant, autant de comptes d'épargne que vous voulez (livret A, LDDS, assurance vie, PEL…). Le solde de départ est celui du jour où vous commencez à suivre le compte.</p>
    <h2 style="font-size:15px;margin:8px 4px 0">Virements permanents</h2>
    <div class="card tight menu">${S.list('schedule').filter((s) => s.kind === 'transfer').map((s) => row('#/echeance/' + s.id, esc(s.label), `${money(s.amount)} · le ${s.day}${s.freq === 'yearly' ? ' (annuel)' : ' de chaque mois'} · ${esc(accName(s.accountId))} → ${esc(accName(s.toAccountId))}`)).join('') || '<div class="empty">Aucun virement permanent.</div>'}</div>
    <a class="btn block secondary" href="#/echeance/new?kind=transfer">+ Ajouter un virement permanent</a></div>`;
}
function compte(root, id) {
  const a = id === 'new' ? null : S.get('account', id);
  const hasCourant = !!S.courant();
  const type = a?.type || (hasCourant ? 'livret' : 'courant');
  root.innerHTML = `<div class="screen no-nav">${topbar(a ? 'Modifier le compte' : 'Nouveau compte', { back: '#/reglages/comptes' })}
    <label class="field">Nom<input id="name" value="${esc(a?.name || (type === 'courant' ? 'Compte courant' : ''))}" placeholder="ex. Livret A, Assurance vie, PEL…"></label>
    <p class="sub">Type : <b>${type === 'courant' ? 'compte courant' : 'compte d\'épargne (livret, assurance vie, PEL…)'}</b></p>
    <div class="grid2"><label class="field">Solde de départ (€)<input id="opening" inputmode="decimal" value="${a ? String(a.opening || 0).replace('.', ',') : ''}" placeholder="0,00"></label>
    <label class="field">À la date du<input id="openingDate" type="date" value="${a?.openingDate || todayISO()}"></label></div>
    <p class="sub">Les opérations datées d'avant cette date ne changent pas le solde.</p>
    ${type !== 'courant' ? `<div class="field">L'argent versé sur ce compte, je le considère comme :${seg('asExp', [['0', 'De l\'épargne'], ['1', 'Une dépense']], asExpenseAcc(a || { type, name: '' }) ? '1' : '0')}</div>
    <div id="expBox"><label class="field">Catégorie de cette dépense<select id="expCat">${options([], '', 'Sans catégorie')}${categoryOptions('expense', a?.categoryId || null)}</select></label>
    <p class="sub">Chaque versement depuis le compte courant compte dans « Dépenses faites », le résultat, le budget et l'historique, et plus dans l'épargne.</p></div>
    <p class="sub" id="savBox">Les versements comptent comme de l'épargne : ils ne sont pas des dépenses.</p>` : ''}
    <div class="form-error" id="err"></div>
    <button class="btn block big" data-act="save">Enregistrer</button>
    ${a && a.type === 'livret' ? '<button class="btn block danger" data-act="delete">Supprimer ce compte</button>' : ''}</div>`;
  let asExp = type !== 'courant' && asExpenseAcc(a || { type, name: '' }) ? '1' : '0';
  const showExp = () => {
    const e = root.querySelector('#expBox');
    if (!e) return;
    e.hidden = asExp !== '1';
    root.querySelector('#savBox').hidden = asExp === '1';
  };
  showExp();
  bindChoices(root, (name, v) => {
    if (name === 'asExp') {
      asExp = v;
      showExp();
    }
  });
  // nouveau compte : proposer « dépense » dès que le nom parle d'assurance vie
  root.querySelector('#name').addEventListener('input', (ev) => {
    if (a || type === 'courant') return;
    const v = asExpenseAcc({ type, name: ev.target.value }) ? '1' : '0';
    if (v !== asExp) {
      asExp = v;
      root.querySelectorAll('[data-seg="asExp"] button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
      showExp();
    }
  });
  root.querySelector('[data-act="save"]').addEventListener('click', async () => {
    const name = root.querySelector('#name').value.trim();
    const opening = round2(parseAmount(root.querySelector('#opening').value || '0'));
    if (!name) return (root.querySelector('#err').textContent = 'Donnez un nom au compte.');
    if (!Number.isFinite(opening)) return (root.querySelector('#err').textContent = 'Solde invalide.');
    try {
      const extra = type !== 'courant' ? { asExpense: asExp === '1', categoryId: asExp === '1' ? root.querySelector('#expCat').value || null : a?.categoryId || null } : {};
      await S.put('account', { ...(a || { type, order: S.accounts().length }), name, opening, openingDate: root.querySelector('#openingDate').value || todayISO(), ...extra });
      toast('Compte enregistré');
      back('#/reglages/comptes');
    } catch (e) {
      toast(e.message, true);
    }
  });
  root.querySelector('[data-act="delete"]')?.addEventListener('click', async () => {
    const used = S.list('tx').some((t) => t.accountId === a.id || t.toAccountId === a.id) || S.goals().some((g) => g.accountId === a.id) || S.list('schedule').some((s) => s.accountId === a.id || s.toAccountId === a.id);
    if (used) return toast('Ce compte a des mouvements, des objectifs ou des virements permanents : il ne peut pas être supprimé.', true);
    if (!(await confirmBox('Supprimer ce livret ?', a.name, 'Supprimer', true))) return;
    try {
      await S.del('account', a.id);
      go('#/reglages/comptes');
    } catch (e) {
      toast(e.message, true);
    }
  });
}

/* ---------------- Revenus et jour de paie ---------------- */
function revenus(root) {
  const s = S.settings();
  const incomes = S.list('schedule').filter((x) => x.kind === 'income');
  root.innerHTML = `<div class="screen">${topbar('Revenus et jour de paie', { back: '#/plus' })}
    <div class="card"><label class="field">Jour où arrive le salaire principal<input id="payDay" type="number" min="1" max="31" inputmode="numeric" value="${s.payDay || 1}"></label>
      <p class="sub" style="margin-top:6px">Votre mois de budget commence <b>le jour où vous recevez la recette « Salaire »</b> (catégorie Salaire) et se termine la veille du salaire suivant. Ce jour de paie sert à prévoir la date du prochain salaire (et le début du mois avant votre premier salaire saisi).</p>
      ${(() => { const p = period(currentKey()); return `<p class="sub">Mois en cours : <b>du ${fmtDate(p.start)} au ${fmtDate(p.end)}</b>${p.salary ? ' (jusqu\'à l\'arrivée du prochain salaire)' : ''}.</p>`; })()}
      <button class="btn block" style="margin-top:10px" data-act="save">Enregistrer le jour de paie</button></div>
    <div class="card tight menu">${incomes.map((i) => row('#/echeance/' + i.id, esc(i.label), `${money(i.amount)} · le ${i.day}${i.freq === 'yearly' ? ' (annuel)' : ' de chaque mois'}`)).join('') || '<div class="empty">Aucun revenu régulier.</div>'}</div>
    <a class="btn block secondary" href="#/echeance/new?kind=income">+ Ajouter un revenu régulier</a>
    <p class="sub">Les revenus réguliers (salaire, CAF…) sont comptés dans « Il me reste » dès le début du mois, et se confirment d'un clic quand ils arrivent. Un revenu ponctuel se saisit avec le bouton +.</p></div>`;
  root.querySelector('[data-act="save"]').addEventListener('click', async () => {
    const d = parseInt(root.querySelector('#payDay').value);
    if (!(d >= 1 && d <= 31)) return toast('Le jour doit être entre 1 et 31', true);
    try {
      await S.put('settings', { ...s, id: 'main', payDay: d });
      toast('Jour de paie enregistré');
    } catch (e) {
      toast(e.message, true);
    }
  });
}

/* ---------------- Catégories ---------------- */
function categories(root) {
  root.innerHTML = `<div class="screen">${topbar('Catégories', { back: '#/plus' })}
    ${[...SPEND_FAMILIES, 'revenu'].map((f) => `<div class="card tight menu"><div style="padding-top:12px"><h2 style="color:${FAMILIES[f].color}">${FAMILIES[f].label}</h2><p class="sub">${FAMILIES[f].hint}</p></div>
      ${S.categories(f).map((c) => row('#/reglages/categorie/' + c.id, esc(c.name), Number(c.budget) ? 'budget type : ' + money(c.budget, true) : '')).join('')}</div>`).join('')}
    <a class="btn block secondary" href="#/reglages/categorie/new">+ Ajouter une catégorie</a></div>`;
}
function categorie(root, id) {
  const c = id === 'new' ? null : S.get('category', id);
  root.innerHTML = `<div class="screen no-nav">${topbar(c ? 'Modifier la catégorie' : 'Nouvelle catégorie', { back: '#/reglages/categories' })}
    <label class="field">Nom<input id="name" value="${esc(c?.name || '')}"></label>
    <div class="field">Famille Kakeibo<select id="family">${options([...SPEND_FAMILIES, 'revenu'].map((f) => [f, FAMILIES[f].label + ' — ' + FAMILIES[f].hint]), c?.family || 'optionnel')}</select></div>
    <label class="field">Budget type par mois (€)<input id="budget" inputmode="decimal" value="${c?.budget ? String(c.budget).replace('.', ',') : ''}" placeholder="facultatif"></label>
    <label class="field">Mots-clés pour deviner la catégorie<input id="kw" value="${esc((c?.keywords || []).join(', '))}" placeholder="ex. carrefour, lidl"><span class="hint">Séparés par des virgules. Un libellé qui contient un de ces mots sera rangé ici.</span></label>
    <button class="btn block big" data-act="save">Enregistrer</button>
    ${c ? '<button class="btn block danger" data-act="delete">Supprimer la catégorie</button>' : ''}</div>`;
  root.querySelector('[data-act="save"]').addEventListener('click', async () => {
    const name = root.querySelector('#name').value.trim();
    if (!name) return toast('Donnez un nom', true);
    try {
      await S.put('category', {
        ...(c || { order: S.list('category').length }),
        name,
        family: root.querySelector('#family').value,
        budget: round2(parseAmount(root.querySelector('#budget').value) || 0),
        keywords: root.querySelector('#kw').value.split(',').map((k) => k.trim()).filter(Boolean),
      });
      toast('Catégorie enregistrée');
      back('#/reglages/categories');
    } catch (e) {
      toast(e.message, true);
    }
  });
  root.querySelector('[data-act="delete"]')?.addEventListener('click', async () => {
    const used = S.list('tx').some((t) => t.categoryId === c.id) || S.list('schedule').some((s) => s.categoryId === c.id);
    if (!(await confirmBox('Supprimer cette catégorie ?', used ? 'Elle est utilisée par des opérations : elle sera masquée, mais l\'historique est conservé.' : c.name, 'Supprimer', true))) return;
    try {
      if (used) await S.put('category', { ...c, archived: true });
      else await S.del('category', c.id);
      go('#/reglages/categories');
    } catch (e) {
      toast(e.message, true);
    }
  });
}

/* ---------------- Modes de paiement ---------------- */
function modes(root) {
  const list = S.modes();
  root.innerHTML = `<div class="screen">${topbar('Modes de paiement', { back: '#/plus' })}
    <p class="sub">Vous pouvez renommer les modes (ex. « Virement / chèque / Lydia »). La carte bancaire est à débit immédiat.</p>
    <div class="card">${list.map((m) => `<label class="field" style="margin-bottom:10px">${esc(DEFAULT_MODES.find((d) => d.id === m.id)?.label || m.label)}<input data-mode="${m.id}" value="${esc(m.label)}"></label>`).join('')}
    <button class="btn block" data-act="save">Enregistrer</button></div></div>`;
  root.querySelector('[data-act="save"]').addEventListener('click', async () => {
    const m = list.map((x) => ({ id: x.id, label: root.querySelector(`[data-mode="${x.id}"]`).value.trim() || x.label }));
    try {
      await S.put('settings', { ...S.settings(), id: 'main', modes: m });
      toast('Modes de paiement enregistrés');
    } catch (e) {
      toast(e.message, true);
    }
  });
}

/* ---------------- Code PIN et mot de passe ---------------- */
function securite(root) {
  root.innerHTML = `<div class="screen">${topbar('Code PIN et mot de passe', { back: '#/plus' })}
    <form class="card" id="pin" style="display:flex;flex-direction:column;gap:10px"><h2>Changer le code PIN</h2>
      <label class="field">Mot de passe actuel<input type="password" name="cur" autocomplete="current-password" required></label>
      <label class="field">Nouveau code (4 chiffres)<input name="new" inputmode="numeric" pattern="\\d{4}" maxlength="4" autocomplete="off" required></label>
      <button class="btn">Changer le code PIN</button></form>
    <form class="card" id="pwd" style="display:flex;flex-direction:column;gap:10px"><h2>Changer le mot de passe</h2>
      <label class="field">Mot de passe actuel<input type="password" name="cur" autocomplete="current-password" required></label>
      <label class="field">Nouveau mot de passe (8 caractères minimum)<input type="password" name="new" minlength="8" autocomplete="new-password" required></label>
      <button class="btn">Changer le mot de passe</button></form></div>`;
  for (const [id, path] of [['pin', '/auth/change-pin'], ['pwd', '/auth/change-password']]) {
    const f = root.querySelector('#' + id);
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      try {
        await apiPost(path, { currentPassword: f.cur.value, newValue: f.new.value });
        toast(id === 'pin' ? 'Code PIN changé' : 'Mot de passe changé');
        f.reset();
      } catch (x) {
        toast(x.message, true);
      }
    });
  }
}

/* ---------------- Sauvegarde ---------------- */
function sauvegarde(root) {
  root.innerHTML = `<div class="screen">${topbar('Sauvegarder mes données', { back: '#/plus' })}
    <div class="card"><p>Vos données sont enregistrées en ligne. Vous pouvez aussi télécharger une copie complète (fichier JSON) à garder de côté.</p>
    <button class="btn block" style="margin-top:12px" data-act="dl">Télécharger ma sauvegarde</button></div></div>`;
  root.querySelector('[data-act="dl"]').addEventListener('click', () => {
    const kinds = ['settings', 'account', 'category', 'tx', 'schedule', 'goal', 'goalentry', 'budget', 'plan', 'review'];
    const data = Object.fromEntries(kinds.map((k) => [k, S.list(k)]));
    download(`mon-budget-${todayISO()}.json`, JSON.stringify({ exportedAt: new Date().toISOString(), ...data }, null, 2));
  });
}
