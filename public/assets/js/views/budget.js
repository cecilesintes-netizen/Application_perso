// Budget prévisionnel : prévu comparé au réel, par semaine, par famille et par catégorie.
import { S, FAMILIES, SPEND_FAMILIES } from '../store.js';
import { stats, budgetRows, currentKey, period, periodName, plannedFor } from '../calc.js';
import { money, esc, fmtDate, addMonths, sum, parseAmount, round2, monthLabel } from '../utils.js';
import { bar, toast } from '../ui.js';
import { refresh, go } from '../router.js';

export function budget(root, params, query) {
  const key = query.get('mois') || currentKey();
  const editing = query.get('edit') === '1';
  const st = stats(key);
  const p = st.p;
  const rows = budgetRows(key);
  const planned = sum(rows, (r) => r.planned);
  const spent = st.spent;
  const override = S.get('budget', key);
  const changed = override ? rows.filter((r) => override.amounts?.[r.c.id] != null && Number(override.amounts[r.c.id]) !== Number(r.c.budget || 0)) : [];
  const nav = (m, extra = '') => `#/budget?mois=${m}${extra}`;
  const weeks = st.weeks;
  const maxW = Math.max(1, ...weeks.map((w) => Math.max(w.budget, w.spent)));
  const fam = SPEND_FAMILIES.map((f) => {
    const rs = rows.filter((r) => r.c.family === f);
    return { f, planned: sum(rs, (r) => r.planned), actual: st.byFamily[f] || 0 };
  });

  if (editing) return editBudget(root, key, rows);

  root.innerHTML = `<div class="screen">
    <div class="head"><h1>Budget prévisionnel</h1><a class="pill-btn" href="${nav(key, '&edit=1')}">Ajuster</a></div>
    <div class="period"><a class="icon-btn" href="${nav(addMonths(key, -1))}" aria-label="Mois précédent">‹</a><div class="label"><b>${periodName(key)}</b><span>du ${fmtDate(p.start)} au ${fmtDate(p.end)}</span></div><a class="icon-btn" href="${nav(addMonths(key, 1))}" aria-label="Mois suivant">›</a></div>
    <div class="grid3">
      <div class="card stat" style="padding:12px"><span class="label">Prévu</span><b>${money(planned, true)}</b></div>
      <div class="card stat" style="padding:12px"><span class="label">Dépensé</span><b>${money(spent, true)}</b></div>
      <div class="card stat" style="padding:12px"><span class="label">Reste prévu</span><b class="${planned - spent < 0 ? 'neg' : 'pos'}">${money(planned - spent, true)}</b></div>
    </div>
    <p class="sub">Budget type recopié chaque mois${changed.length ? ` · <b>ajusté pour ${monthLabel(key, 'month')}</b> (${changed.map((r) => `${esc(r.c.name)} ${money(override.amounts[r.c.id], true)}`).join(', ')})` : ''}.</p>
    <div class="card"><div class="row"><h2>Semaine par semaine</h2><span class="sub">${weeks.length ? money(weeks[0].budget * 7 / weeks[0].days, true) : '0 €'} / semaine</span></div>
      <div class="weeks">${weeks.map((w) => {
        const over = w.spent > w.budget;
        const future = !w.current && w.start > (weeks.find((x) => x.current)?.start || '9999');
        return `<div class="week${w.current ? ' current' : ''}"><b style="color:var(--ink)">${future ? '–' : Math.round(w.spent)}</b><div class="tube" title="${money(w.spent)} / ${money(w.budget)}"><span style="height:${((w.spent / maxW) * 100).toFixed(0)}%;background:${over ? 'var(--red)' : 'var(--blue)'}"></span></div><span>S${w.i + 1}</span></div>`;
      }).join('')}</div>
      <p class="sub" style="margin-top:8px">Dépenses variables par semaine (hors prélèvements du calendrier) · rouge = semaine dépassée.</p></div>
    <div class="card"><h2>Les 4 familles Kakeibo</h2>
      ${fam.map((x) => `<div style="margin-top:10px"><div class="row"><span><i style="display:inline-block;width:9px;height:9px;border-radius:3px;background:${FAMILIES[x.f].color};margin-right:6px"></i><b>${FAMILIES[x.f].label}</b></span><span><b>${money(x.actual, true)}</b> <span class="sub">/ ${money(x.planned, true)}</span></span></div>${bar(x.planned ? x.actual / x.planned : x.actual ? 1 : 0, FAMILIES[x.f].color)}</div>`).join('')}</div>
    <div class="card tight">${rows.filter((r) => r.planned > 0 || r.actual > 0).map((r) => {
      const left = r.planned - r.actual;
      const isSched = !Number(r.c.budget) && !(override?.amounts?.[r.c.id] != null);
      return `<a class="item" href="#/historique?cat=${r.c.id}" style="flex-direction:column;align-items:stretch;gap:0">
        <div class="row"><span>${esc(r.c.name)} <span class="tag" style="color:${FAMILIES[r.c.family].color}">${FAMILIES[r.c.family].label}</span></span><span><b>${money(r.actual, true)}</b> <span class="sub">/ ${money(r.planned, true)}</span></span></div>
        ${bar(r.ratio)}
        <div class="meta" style="margin-top:4px">${r.planned === 0 ? 'pas de budget prévu' : left < 0 ? `<span class="neg">dépassé de ${money(-left, true)}</span>` : isSched && left === 0 ? 'prélevé' : `reste ${money(left, true)}`}</div></a>`;
    }).join('') || '<div class="empty">Aucun budget pour l\'instant. Touchez « Ajuster » pour indiquer combien vous prévoyez par catégorie.</div>'}</div>
  </div>`;
}

function editBudget(root, key, rows) {
  const override = S.get('budget', key);
  root.innerHTML = `<div class="screen no-nav">
    <div class="topbar"><a class="link-btn" href="#/budget?mois=${key}">Annuler</a><h1>Ajuster le budget</h1><div></div></div>
    <p class="sub">Montant prévu par catégorie pour ${monthLabel(key)}. Laissez vide pour reprendre automatiquement les prélèvements du calendrier.</p>
    ${SPEND_FAMILIES.map((f) => `<div class="card tight"><div style="padding-top:12px"><h2 style="color:${FAMILIES[f].color}">${FAMILIES[f].label}</h2></div>
      ${rows.filter((r) => r.c.family === f).map((r) => {
        const v = override?.amounts?.[r.c.id] ?? (Number(r.c.budget) || '');
        return `<label class="item"><span>${esc(r.c.name)}<span class="meta" style="display:block">${r.planned && !Number(r.c.budget) && override?.amounts?.[r.c.id] == null ? 'calendrier : ' + money(r.planned, true) : 'budget type : ' + money(r.c.budget || 0, true)}</span></span>
          <input data-cat="${r.c.id}" inputmode="decimal" value="${v === '' ? '' : String(v).replace('.', ',')}" placeholder="—" style="width:96px;height:42px;border:1px solid var(--field);border-radius:10px;text-align:right;padding:0 10px;font-size:16px"></label>`;
      }).join('')}</div>`).join('')}
    <button class="btn block big" data-act="all">Enregistrer pour tous les mois</button>
    <button class="btn block secondary" data-act="month">Seulement pour ${monthLabel(key, 'month')}</button>
    ${override ? `<button class="btn block danger" data-act="reset">Revenir au budget type pour ${monthLabel(key, 'month')}</button>` : ''}
  </div>`;
  const values = () => {
    const out = {};
    root.querySelectorAll('[data-cat]').forEach((i) => {
      const n = parseAmount(i.value);
      out[i.dataset.cat] = i.value.trim() === '' || !Number.isFinite(n) ? null : round2(n);
    });
    return out;
  };
  root.querySelector('[data-act="all"]').addEventListener('click', async () => {
    const v = values();
    const ops = S.categories('spend').filter((c) => (v[c.id] ?? 0) !== (Number(c.budget) || 0)).map((c) => ({ op: 'put', kind: 'category', data: { ...c, budget: v[c.id] ?? 0 } }));
    if (override) ops.push({ op: 'delete', kind: 'budget', id: key });
    try {
      if (ops.length) await S.batch(ops);
      toast('Budget type enregistré');
      go('#/budget?mois=' + key);
    } catch (e) {
      toast(e.message, true);
    }
  });
  root.querySelector('[data-act="month"]').addEventListener('click', async () => {
    const v = values();
    const amounts = {};
    for (const [k, n] of Object.entries(v)) if (n != null) amounts[k] = n;
    try {
      await S.put('budget', { id: key, month: key, amounts });
      toast(`Budget ajusté pour ${monthLabel(key, 'month')}`);
      go('#/budget?mois=' + key);
    } catch (e) {
      toast(e.message, true);
    }
  });
  root.querySelector('[data-act="reset"]')?.addEventListener('click', async () => {
    try {
      await S.del('budget', key);
      go('#/budget?mois=' + key);
    } catch (e) {
      toast(e.message, true);
    }
  });
}
