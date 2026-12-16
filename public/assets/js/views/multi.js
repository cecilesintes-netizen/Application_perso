// Saisie de plusieurs dépenses d'un coup, sous forme de tableau.
import { S, guessCategory } from '../store.js';
import { money, esc, todayISO, parseAmount, round2, sum } from '../utils.js';
import { options, categoryOptions, toast } from '../ui.js';
import { go } from '../router.js';

const newId = () => (crypto.randomUUID ? crypto.randomUUID() : String(Date.now() + Math.random()));

/** Choix « Une saisie / Plusieurs saisies » en haut de l'écran d'ajout. */
export const entryTabs = (multi) =>
  `<div class="seg"><a href="#/ajout"${multi ? '' : ' aria-current="true"'}>Une saisie</a><a href="#/ajout-multiple"${multi ? ' aria-current="true"' : ''}>Plusieurs saisies</a></div>`;

export function ajoutMulti(root) {
  const accounts = S.accounts();
  if (!accounts.length) {
    root.innerHTML = '<div class="screen"><div class="empty">Ajoutez d\'abord un compte dans Réglages › Comptes.</div></div>';
    return;
  }
  const blank = (prev) => ({ id: newId(), amount: '', label: '', categoryId: '', catTouched: false, mode: prev?.mode || 'carte', date: prev?.date || todayISO() });
  const rows = [];
  for (let i = 0; i < 5; i++) rows.push(blank(rows[i - 1]));
  let accountId = S.courant()?.id || accounts[0].id;

  const modeOpts = () => S.modes().map((m) => [m.id, m.label]);

  function read() {
    accountId = root.querySelector('#macc')?.value || accountId;
    root.querySelectorAll('tr[data-row]').forEach((tr) => {
      const r = rows.find((x) => x.id === tr.dataset.row);
      if (!r) return;
      r.amount = tr.querySelector('[name=a]').value;
      r.label = tr.querySelector('[name=l]').value;
      r.categoryId = tr.querySelector('[name=c]').value;
      r.mode = tr.querySelector('[name=m]').value;
      r.date = tr.querySelector('[name=d]').value;
    });
  }

  const rowHtml = (r, i) => `<tr data-row="${r.id}">
      <td class="n">${i + 1}</td>
      <td><input name="a" inputmode="decimal" placeholder="0,00" aria-label="Montant ligne ${i + 1}" value="${esc(r.amount)}"></td>
      <td><input name="l" list="mlabels" autocomplete="off" placeholder="ex. Carrefour" aria-label="Libellé ligne ${i + 1}" value="${esc(r.label)}"></td>
      <td><select name="c" aria-label="Catégorie ligne ${i + 1}">${options([], '', 'Choisir…')}${categoryOptions('expense', r.categoryId)}</select></td>
      <td><select name="m" aria-label="Mode de paiement ligne ${i + 1}">${options(modeOpts(), r.mode)}</select></td>
      <td><input name="d" type="date" aria-label="Date ligne ${i + 1}" value="${r.date}"></td>
      <td><button type="button" class="icon-btn" data-del="${r.id}" aria-label="Supprimer la ligne ${i + 1}">✕</button></td>
    </tr>`;

  function render(focusLast = false) {
    const labels = [...new Set(S.list('tx').filter((t) => t.type === 'expense').sort((a, b) => (a.date < b.date ? 1 : -1)).map((t) => t.label).filter(Boolean))].slice(0, 200);
    root.innerHTML = `<div class="screen no-nav multi-screen">
      <div class="topbar"><button class="link-btn" data-act="cancel">Annuler</button><h1>Plusieurs dépenses</h1><div></div></div>
      ${entryTabs(true)}
      <label class="field">Compte débité<select id="macc">${options(accounts.map((a) => [a.id, a.name]), accountId)}</select></label>
      <div class="card tight" style="padding-bottom:10px">
        <div class="multi-wrap"><table class="multi">
          <thead><tr><th></th><th>Montant (€)</th><th>Libellé</th><th>Catégorie</th><th>Mode de paiement</th><th>Date</th><th></th></tr></thead>
          <tbody>${rows.map(rowHtml).join('')}</tbody>
        </table></div>
        <datalist id="mlabels">${labels.map((l) => `<option value="${esc(l)}">`).join('')}</datalist>
        <button type="button" class="btn secondary block" data-act="add" style="margin-top:8px">+ Ajouter une ligne</button>
        <div class="row" style="padding-top:10px"><span class="sub" id="mcount"></span><b id="mtotal"></b></div>
      </div>
      <p class="sub">Faites glisser le tableau vers la gauche pour voir toutes les colonnes. La catégorie est devinée d'après le libellé ; vous pouvez la changer. Les lignes vides sont ignorées.</p>
      <div class="form-error" id="err" role="alert"></div>
      <button class="btn block big" data-act="save">Enregistrer les dépenses</button>
    </div>`;
    const q = (s) => root.querySelector(s);
    q('[data-act="cancel"]').addEventListener('click', () => go('#/'));
    q('[data-act="save"]').addEventListener('click', save);
    q('[data-act="add"]').addEventListener('click', () => {
      read();
      rows.push(blank(rows[rows.length - 1]));
      render(true);
    });
    root.querySelectorAll('[data-del]').forEach((b) =>
      b.addEventListener('click', () => {
        read();
        const i = rows.findIndex((x) => x.id === b.dataset.del);
        if (i >= 0) rows.splice(i, 1);
        if (!rows.length) rows.push(blank());
        render();
      }),
    );
    root.querySelectorAll('tr[data-row]').forEach((tr) => {
      const r = rows.find((x) => x.id === tr.dataset.row);
      const sel = tr.querySelector('[name=c]');
      tr.querySelector('[name=l]').addEventListener('input', (e) => {
        if (r.catTouched) return;
        const g = guessCategory(e.target.value, 'expense');
        sel.value = g || '';
        tr.classList.remove('bad');
      });
      sel.addEventListener('change', () => (r.catTouched = true));
      tr.querySelector('[name=a]').addEventListener('input', () => {
        tr.classList.remove('bad');
        updateTotal();
      });
    });
    updateTotal();
    if (focusLast) root.querySelector('tr[data-row]:last-child [name=a]')?.focus();
  }

  function updateTotal() {
    const vals = [...root.querySelectorAll('tr[data-row] [name=a]')].map((i) => parseAmount(i.value)).filter((v) => v > 0);
    root.querySelector('#mtotal').textContent = money(round2(sum(vals)));
    root.querySelector('#mcount').textContent = `${vals.length} dépense${vals.length > 1 ? 's' : ''}`;
  }

  async function save(e) {
    read();
    const err = root.querySelector('#err');
    err.textContent = '';
    root.querySelectorAll('tr.bad').forEach((tr) => tr.classList.remove('bad'));
    const ops = [];
    const problems = [];
    rows.forEach((r, i) => {
      const filled = r.amount.trim() || r.label.trim();
      if (!filled) return;
      const amount = round2(parseAmount(r.amount));
      let msg = '';
      if (!Number.isFinite(amount) || amount <= 0) msg = 'indiquez un montant';
      else if (!r.label.trim()) msg = 'indiquez un libellé';
      else if (!r.date) msg = 'indiquez une date';
      if (msg) {
        problems.push(`Ligne ${i + 1} : ${msg}.`);
        root.querySelector(`tr[data-row="${r.id}"]`)?.classList.add('bad');
        return;
      }
      ops.push({ op: 'put', kind: 'tx', data: { type: 'expense', amount, label: r.label.trim(), categoryId: r.categoryId || null, mode: r.mode, accountId, date: r.date, note: '', createdAt: Date.now() + i } });
    });
    if (problems.length) return (err.textContent = problems.join(' '));
    if (!ops.length) return (err.textContent = 'Remplissez au moins une ligne (montant et libellé).');
    e.target.disabled = true;
    try {
      await S.batch(ops);
      toast(`${ops.length} dépense${ops.length > 1 ? 's' : ''} enregistrée${ops.length > 1 ? 's' : ''} · ${money(sum(ops, (o) => o.data.amount))}`);
      go('#/');
    } catch (x) {
      err.textContent = x.message;
      e.target.disabled = false;
    }
  }

  render();
}
