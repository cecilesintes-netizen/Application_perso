// Démarrage de l'application : connexion, code PIN, chargement des données et navigation.
import { api, setAuthHandlers } from './api.js';
import { S } from './store.js';
import { icon, toast } from './ui.js';
import { setRenderer, noteNavigation, back } from './router.js';
import { loginScreen, pinScreen, onboarding } from './views/auth.js';
import { home, debut } from './views/home.js';
import { ajout, mouvements, livret } from './views/ops.js';
import { ajoutMulti } from './views/multi.js';
import { calendrier, echeance, credits, echeances } from './views/calendar.js';
import { budget } from './views/budget.js';
import { historique, analyse, bilan } from './views/history.js';
import { objectifs, objectif, nouvelObjectif } from './views/goals.js';
import { plus, reglages } from './views/more.js';

const app = document.getElementById('app');
const view = document.getElementById('view');
const nav = document.getElementById('nav');
let user = null;
let ready = false;

/* ---------------- Routes ---------------- */
const routes = [
  [/^\/$/, home, 'home'],
  [/^\/debut$/, debut, 'home'],
  [/^\/ajout$/, ajout, null],
  [/^\/ajout-multiple$/, ajoutMulti, null],
  [/^\/mouvements$/, mouvements, 'home'],
  [/^\/livret\/(?<id>[\w-]+)$/, livret, 'home'],
  [/^\/calendrier$/, calendrier, 'calendar'],
  [/^\/echeance\/(?<id>[\w-]+)$/, echeance, null],
  [/^\/credits$/, credits, 'more'],
  [/^\/echeances$/, echeances, 'calendar'],
  [/^\/budget$/, budget, 'budget'],
  [/^\/historique$/, historique, 'more'],
  [/^\/analyse$/, analyse, 'more'],
  [/^\/bilan$/, bilan, 'more'],
  [/^\/objectifs$/, objectifs, 'more'],
  [/^\/objectif\/nouveau$/, nouvelObjectif, null],
  [/^\/objectif\/modifier\/(?<id>[\w-]+)$/, nouvelObjectif, null],
  [/^\/objectif\/(?<id>[\w-]+)$/, objectif, 'more'],
  [/^\/plus$/, plus, 'more'],
  [/^\/reglages\/(?<section>\w+)(?:\/(?<id>[\w-]+))?$/, reglages, 'more'],
];

function render() {
  if (!ready) return;
  const raw = location.hash.replace(/^#/, '') || '/';
  const [path, qs] = raw.split('?');
  const query = new URLSearchParams(qs || '');
  let found = null;
  for (const [re, fn, tab] of routes) {
    const m = path.match(re);
    if (m) {
      found = { fn, tab, params: m.groups || {} };
      break;
    }
  }
  if (!found) return (location.hash = '#/');
  nav.hidden = found.tab === null;
  nav.querySelectorAll('a[data-tab]').forEach((a) => (a.dataset.tab === found.tab ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  try {
    found.fn(view, found.params, query);
  } catch (e) {
    console.error(e);
    view.innerHTML = `<div class="screen"><div class="card"><h2>Oups, cet écran a rencontré un problème.</h2><p class="sub" style="margin-top:6px">${String(e.message || e)}</p><a class="btn" style="margin-top:12px" href="#/">Revenir à l'accueil</a></div></div>`;
  }
}
setRenderer(render);

window.addEventListener('hashchange', () => {
  noteNavigation();
  const y = window.scrollY;
  render();
  window.scrollTo(0, 0);
  void y;
});
// Bouton « retour » : revient à l'écran précédent de l'application
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-back]');
  if (!a) return;
  e.preventDefault();
  back(a.getAttribute('href'));
});

/* ---------------- Barre de navigation ---------------- */
nav.innerHTML = `<div class="inner">
  <a href="#/" data-tab="home">${icon('home')}<span>Accueil</span></a>
  <a href="#/calendrier" data-tab="calendar">${icon('calendar')}<span>Calendrier</span></a>
  <a href="#/ajout" class="plus" aria-label="Ajouter une opération"><span>+</span></a>
  <a href="#/budget" data-tab="budget">${icon('budget')}<span>Budget</span></a>
  <a href="#/plus" data-tab="more">${icon('more')}<span>Plus</span></a></div>`;

/* ---------------- Connexion et code PIN ---------------- */
function showAuth(fn, ...args) {
  ready = false;
  nav.hidden = true;
  fn(view, ...args);
}
function askLogin() {
  S.clear();
  sessionStorage.removeItem('mbUnlocked');
  showAuth(loginScreen, start);
}
function askPin() {
  if (!ready && view.querySelector('.pad')) return;
  showAuth(pinScreen, start, askLogin);
}
setAuthHandlers(askPin, askLogin);

function showError(msg) {
  view.innerHTML = `<div class="auth"><div class="logo">€</div><p class="center"></p><button class="btn">Réessayer</button></div>`;
  view.querySelector('p').textContent = msg;
  view.querySelector('button').addEventListener('click', () => location.reload());
}

async function start() {
  ready = false;
  nav.hidden = true;
  view.innerHTML = '<div class="loading">Chargement…</div>';
  let me;
  try {
    me = await api('/auth/me', { quiet: true });
  } catch (e) {
    if (e.status === 401) return askLogin();
    return showError(e.message);
  }
  user = me.user;
  // Code PIN à chaque ouverture du site (et après 15 minutes sans utilisation)
  if (!me.unlocked || !sessionStorage.getItem('mbUnlocked')) return showAuth(pinScreen, start, askLogin);
  try {
    await S.load();
  } catch (e) {
    if (e.status === 423 || e.status === 401) return;
    return showError(e.message);
  }
  if (!S.settings().setupDone) return showAuth(onboarding, start, user?.name || '');
  ready = true;
  render();
}

// Au retour sur l'onglet après un moment, vérifie que la session est toujours déverrouillée.
let hiddenAt = 0;
document.addEventListener('visibilitychange', async () => {
  if (document.hidden) {
    hiddenAt = Date.now();
    return;
  }
  if (!ready || Date.now() - hiddenAt < 60e3) return;
  try {
    const me = await api('/auth/me', { quiet: true });
    if (!me.unlocked) askPin();
    else {
      await S.load();
      render();
    }
  } catch (e) {
    if (e.status === 401) askLogin();
  }
});
window.addEventListener('unhandledrejection', (e) => {
  if (e.reason && e.reason.message) toast(e.reason.message, true);
});

start();
void app;
