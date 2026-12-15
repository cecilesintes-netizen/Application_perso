// Connexion, création de compte, code PIN et premier démarrage.
import { api, apiPost } from '../api.js';
import { S, defaultSetupOps, DEFAULT_MODES } from '../store.js';
import { esc, todayISO, parseAmount, round2 } from '../utils.js';
import { toast } from '../ui.js';
import { dateIn } from '../calc.js';
import { addMonths, monthOf } from '../utils.js';

const logo = '<div class="logo" aria-hidden="true">€</div>';

/* ---------------- Connexion / inscription ---------------- */
export function loginScreen(root, onDone, mode = 'login') {
  const reg = mode === 'register';
  root.innerHTML = `<div class="auth">${logo}<h1 style="font-size:24px">Mon budget</h1>
    <p class="sub center">${reg ? 'Créez votre compte. Votre budget reste totalement privé.' : 'Connectez-vous une fois sur cet appareil ; ensuite, seul votre code PIN sera demandé.'}</p>
    <form id="f" novalidate>
      ${reg ? '<label class="field">Prénom<input name="name" autocomplete="given-name" maxlength="60"></label>' : ''}
      <label class="field">E-mail<input name="email" type="email" autocomplete="email" required></label>
      <label class="field">Mot de passe${reg ? ' (8 caractères minimum)' : ''}<input name="password" type="password" autocomplete="${reg ? 'new-password' : 'current-password'}" required></label>
      ${reg ? `<label class="field">Code PIN à 4 chiffres<input name="pin" inputmode="numeric" maxlength="4" pattern="\\d{4}" autocomplete="off" required><span class="hint">Il sera demandé à chaque ouverture du site.</span></label>
      <label class="field">Code d'invitation<input name="inviteCode" autocomplete="off" required><span class="hint">Le code choisi lors de la mise en ligne du site.</span></label>` : ''}
      <div class="form-error" id="err" role="alert"></div>
      <button class="btn block big">${reg ? 'Créer mon compte' : 'Se connecter'}</button>
    </form>
    <button class="link-btn" id="switch">${reg ? 'J\'ai déjà un compte : me connecter' : 'Première fois ? Créer mon compte'}</button></div>`;
  root.querySelector('#switch').addEventListener('click', () => loginScreen(root, onDone, reg ? 'login' : 'register'));
  const f = root.querySelector('#f');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = root.querySelector('#err');
    err.textContent = '';
    const body = Object.fromEntries(new FormData(f));
    if (reg && !/^\d{4}$/.test(body.pin || '')) return (err.textContent = 'Le code PIN doit comporter 4 chiffres.');
    const btn = f.querySelector('button');
    btn.disabled = true;
    try {
      await apiPost(reg ? '/auth/register' : '/auth/login', body);
      sessionStorage.setItem('mbUnlocked', '1');
      onDone();
    } catch (x) {
      err.textContent = x.message;
      btn.disabled = false;
    }
  });
}

/* ---------------- Code PIN ---------------- */
export function pinScreen(root, onDone, onRelogin) {
  let code = '';
  let busy = false;
  root.innerHTML = `<div class="auth">${logo}<h1 style="font-size:22px">Code PIN</h1><p class="sub">Entrez votre code à 4 chiffres</p>
    <div class="pin-dots" aria-live="polite">${'<i></i>'.repeat(4)}</div>
    <div class="form-error" id="err" role="alert"></div>
    <div class="pad">${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-n="${n}">${n}</button>`).join('')}
      <button type="button" class="fn" data-act="logout">Changer de compte</button><button type="button" data-n="0">0</button><button type="button" class="fn" data-act="del" aria-label="Effacer">⌫</button></div></div>`;
  const dots = [...root.querySelectorAll('.pin-dots i')];
  const err = root.querySelector('#err');
  const paint = () => dots.forEach((d, i) => d.classList.toggle('on', i < code.length));
  async function submit() {
    busy = true;
    try {
      await apiPost('/auth/pin', { pin: code }, { quiet: true });
      sessionStorage.setItem('mbUnlocked', '1');
      onDone();
    } catch (x) {
      code = '';
      paint();
      err.textContent = x.message;
      if (x.body?.relogin || x.status === 401) setTimeout(onRelogin, 1500);
    }
    busy = false;
  }
  function press(n) {
    if (busy || code.length >= 4) return;
    err.textContent = '';
    code += n;
    paint();
    if (code.length === 4) submit();
  }
  root.querySelector('.pad').addEventListener('click', async (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.n) press(b.dataset.n);
    else if (b.dataset.act === 'del') {
      code = code.slice(0, -1);
      paint();
    } else if (b.dataset.act === 'logout') {
      await apiPost('/auth/logout', {}, { quiet: true }).catch(() => {});
      onRelogin();
    }
  });
  const onKey = (e) => {
    if (!document.body.contains(root.querySelector('.pad'))) return document.removeEventListener('keydown', onKey);
    if (/^\d$/.test(e.key)) press(e.key);
    if (e.key === 'Backspace') {
      code = code.slice(0, -1);
      paint();
    }
  };
  document.addEventListener('keydown', onKey);
}

/* ---------------- Premier démarrage ---------------- */
export function onboarding(root, onDone, userName = '') {
  root.innerHTML = `<div class="screen no-nav">
    <div class="center" style="margin-top:12px">${logo.replace('class="logo"', 'class="logo" style="margin:0 auto"')}<h1 style="font-size:22px;margin-top:10px">Bienvenue${userName ? ' ' + esc(userName) : ''} !</h1>
    <p class="sub">Quatre informations pour démarrer. Tout se modifie ensuite dans Plus › Réglages.</p></div>
    <form id="f" style="display:flex;flex-direction:column;gap:12px">
      <div class="card" style="display:flex;flex-direction:column;gap:10px"><h2>1. Votre salaire</h2>
        <div class="grid2"><label class="field">Montant net (€)<input name="salary" inputmode="decimal" placeholder="1 950" required></label>
        <label class="field">Jour d'arrivée<input name="payDay" type="number" min="1" max="31" inputmode="numeric" value="28" required></label></div>
        <p class="sub">Votre mois de budget commencera ce jour-là (ex. du 28 au 27).</p></div>
      <div class="card" style="display:flex;flex-direction:column;gap:10px"><h2>2. Un autre revenu régulier ? <span class="sub">(facultatif)</span></h2>
        <div class="grid2"><label class="field">Nom<input name="otherLabel" placeholder="ex. CAF"></label><label class="field">Montant (€)<input name="otherAmount" inputmode="decimal"></label></div>
        <label class="field">Jour du mois<input name="otherDay" type="number" min="1" max="31" inputmode="numeric" value="5"></label></div>
      <div class="card" style="display:flex;flex-direction:column;gap:10px"><h2>3. Votre compte courant</h2>
        <label class="field">Solde aujourd'hui (€)<input name="courant" inputmode="decimal" placeholder="ex. 504,20 ou -120" required></label></div>
      <div class="card" style="display:flex;flex-direction:column;gap:10px"><h2>4. Votre livret <span class="sub">(facultatif)</span></h2>
        <div class="grid2"><label class="field">Nom<input name="livret" value="Livret A"></label><label class="field">Solde (€)<input name="livretBal" inputmode="decimal" placeholder="0"></label></div></div>
      <div class="form-error" id="err" role="alert"></div>
      <button class="btn block big">Commencer</button>
    </form></div>`;
  const f = root.querySelector('#f');
  f.addEventListener('submit', async (e) => {
    e.preventDefault();
    const err = root.querySelector('#err');
    const v = Object.fromEntries(new FormData(f));
    const salary = round2(parseAmount(v.salary));
    const payDay = parseInt(v.payDay);
    const courant = round2(parseAmount(v.courant));
    if (!(salary > 0)) return (err.textContent = 'Indiquez le montant de votre salaire.');
    if (!(payDay >= 1 && payDay <= 31)) return (err.textContent = 'Le jour de paie doit être entre 1 et 31.');
    if (!Number.isFinite(courant)) return (err.textContent = 'Indiquez le solde de votre compte courant (0 si vous ne savez pas).');
    const today = todayISO();
    // Le salaire de ce mois-ci compte déjà : le mois de budget a commencé au dernier jour de paie.
    const thisStart = dateIn(monthOf(today), payDay);
    const periodStart = today >= thisStart ? thisStart : dateIn(addMonths(monthOf(today), -1), payDay);
    const courantId = 'courant';
    const ops = [
      { op: 'put', kind: 'settings', data: { id: 'main', payDay, name: userName, modes: DEFAULT_MODES, setupDone: true } },
      ...defaultSetupOps(),
      { op: 'put', kind: 'account', data: { id: courantId, name: 'Compte courant', type: 'courant', opening: courant, openingDate: today, order: 0 } },
      { op: 'put', kind: 'schedule', data: { label: 'Salaire', amount: salary, kind: 'income', type: 'revenu', freq: 'monthly', day: payDay, startDate: periodStart, categoryId: 'salaire', mode: 'virement', accountId: courantId, skips: [] } },
    ];
    const otherAmount = round2(parseAmount(v.otherAmount));
    if (v.otherLabel.trim() && otherAmount > 0) {
      ops.push({ op: 'put', kind: 'schedule', data: { label: v.otherLabel.trim(), amount: otherAmount, kind: 'income', type: 'revenu', freq: 'monthly', day: parseInt(v.otherDay) || 1, startDate: periodStart, categoryId: 'aides', mode: 'virement', accountId: courantId, skips: [] } });
    }
    if (v.livret.trim()) {
      ops.push({ op: 'put', kind: 'account', data: { name: v.livret.trim(), type: 'livret', opening: round2(parseAmount(v.livretBal) || 0), openingDate: today, order: 1 } });
    }
    const btn = f.querySelector('button');
    btn.disabled = true;
    try {
      await S.batch(ops);
      toast('C\'est parti !');
      onDone();
    } catch (x) {
      err.textContent = x.message;
      btn.disabled = false;
    }
  });
}
