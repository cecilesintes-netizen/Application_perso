// Données de l'utilisateur, gardées en mémoire et enregistrées sur le serveur.
import { api, apiPost } from './api.js';
import { uid, todayISO, normalize } from './utils.js';

const KINDS = ['settings', 'account', 'category', 'tx', 'schedule', 'goal', 'goalentry', 'budget', 'plan', 'review'];
const db = Object.fromEntries(KINDS.map((k) => [k, new Map()]));
let version = 0; // augmente à chaque modification (sert aux caches des calculs)

export const FAMILIES = {
  survie: { label: 'Survie', color: '#257DE0', hint: 'loyer, courses, factures, transport, santé' },
  optionnel: { label: 'Optionnel', color: '#E8692A', hint: 'restaurants, shopping, abonnements' },
  culture: { label: 'Culture', color: '#6A4CE2', hint: 'livres, sorties culturelles, formations' },
  extra: { label: 'Extra', color: '#00A886', hint: 'imprévus, cadeaux, réparations' },
  revenu: { label: 'Revenus', color: '#067647', hint: 'salaire, aides, remboursements' },
};
export const SPEND_FAMILIES = ['survie', 'optionnel', 'culture', 'extra'];

export const DEFAULT_MODES = [
  { id: 'carte', label: 'Carte bancaire' },
  { id: 'prelevement', label: 'Prélèvement' },
  { id: 'especes', label: 'Espèces' },
  { id: 'virement', label: 'Virement / chèque' },
];

export const GOAL_COLORS = ['#257DE0', '#00A886', '#E8692A', '#6A4CE2', '#D92D73', '#B54708'];

// Catégories proposées au départ (modifiables dans les réglages).
const DEFAULT_CATEGORIES = [
  ['logement', 'Logement', 'survie', 'loyer,syndic,charges,copropriete,habitation'],
  ['courses', 'Courses', 'survie', 'carrefour,leclerc,auchan,lidl,intermarche,monoprix,super u,casino,aldi,franprix,picard,courses,marche,biocoop,netto'],
  ['transport', 'Transport', 'survie', 'sncf,essence,carburant,ratp,navigo,peage,parking,total,shell,esso,bp,station,uber,bolt,blablacar,tcl,tisseo'],
  ['energie', 'Énergie & factures', 'survie', 'edf,engie,eau,gaz,electricite,totalenergies,veolia'],
  ['telecom', 'Téléphone & internet', 'survie', 'free,orange,sfr,bouygues,sosh,red,box,internet,forfait'],
  ['assurances', 'Assurances', 'survie', 'assurance,maif,macif,axa,matmut,allianz,groupama,gmf'],
  ['sante', 'Santé', 'survie', 'pharmacie,medecin,docteur,dentiste,mutuelle,opticien,kine,hopital'],
  ['credits', 'Crédits', 'survie', 'credit,pret,echeance,cofidis,cetelem,sofinco'],
  ['frais', 'Frais bancaires', 'survie', 'frais,agios,commission,cotisation carte,tenue de compte'],
  ['restos', 'Restaurants & livraisons', 'optionnel', 'restaurant,resto,boulangerie,patisserie,mcdo,mcdonald,uber eats,deliveroo,burger,kfc,pizza,sushi,cafe,brasserie,starbucks,kebab'],
  ['shopping', 'Shopping', 'optionnel', 'amazon,zara,h&m,fnac,decathlon,ikea,vinted,shein,kiabi,primark,action,darty,boulanger'],
  ['abonnements', 'Abonnements', 'optionnel', 'netflix,spotify,disney,prime,deezer,canal,apple,youtube,abonnement,salle de sport,basic fit'],
  ['beaute', 'Beauté & bien-être', 'optionnel', 'coiffeur,sephora,esthetique,institut,manucure,parfum'],
  ['loisirs', 'Loisirs & culture', 'culture', 'cinema,concert,musee,theatre,bowling,expo,spectacle,place'],
  ['livres', 'Livres & formation', 'culture', 'livre,librairie,cultura,formation,udemy,cours'],
  ['cadeaux', 'Cadeaux', 'extra', 'cadeau,anniversaire,noel,fete'],
  ['imprevus', 'Imprévus & réparations', 'extra', 'reparation,garagiste,garage,plombier,serrurier,panne,amende'],
  ['voyages', 'Voyages', 'extra', 'hotel,airbnb,booking,avion,vol,vacances,camping'],
  ['salaire', 'Salaire', 'revenu', 'salaire,paie,paye'],
  ['aides', 'Aides & allocations', 'revenu', 'caf,apl,prime d activite,allocation,pole emploi,france travail'],
  ['rembourse', 'Remboursements', 'revenu', 'remboursement,ameli,cpam,mutuelle,rembt'],
  ['autresrev', 'Autres revenus', 'revenu', 'vente,leboncoin,vinted,virement recu'],
];

function bump() {
  version++;
}
export const dataVersion = () => version;

export const S = {
  list(kind) {
    return [...db[kind].values()];
  },
  get(kind, id) {
    return id == null ? undefined : db[kind].get(id);
  },
  settings() {
    return db.settings.get('main') || {};
  },
  modes() {
    return this.settings().modes || DEFAULT_MODES;
  },
  modeLabel(id) {
    return (this.modes().find((m) => m.id === id) || {}).label || id || '';
  },
  accounts() {
    return this.list('account').sort((a, b) => (a.type === b.type ? (a.order || 0) - (b.order || 0) : a.type === 'courant' ? -1 : 1));
  },
  courant() {
    return this.accounts().find((a) => a.type === 'courant');
  },
  livrets() {
    return this.accounts().filter((a) => a.type === 'livret');
  },
  categories(family) {
    return this.list('category')
      .filter((c) => !c.archived && (!family || (family === 'spend' ? c.family !== 'revenu' : c.family === family)))
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  },
  goals() {
    return this.list('goal').sort((a, b) => (a.order || 0) - (b.order || 0));
  },

  async load() {
    const { items } = await api('/items');
    for (const k of KINDS) db[k].clear();
    for (const it of items) if (db[it.kind]) db[it.kind].set(it.id, { ...it.data, id: it.id });
    bump();
  },
  clear() {
    for (const k of KINDS) db[k].clear();
    bump();
  },

  /** Enregistre un élément (crée l'identifiant si besoin). */
  async put(kind, obj) {
    const item = { ...obj, id: obj.id || uid() };
    const before = db[kind].get(item.id);
    db[kind].set(item.id, item);
    bump();
    try {
      await api(`/items/${kind}/${item.id}`, { method: 'PUT', body: { data: item } });
    } catch (e) {
      if (before) db[kind].set(item.id, before);
      else db[kind].delete(item.id);
      bump();
      throw e;
    }
    return item;
  },
  async del(kind, id) {
    const before = db[kind].get(id);
    db[kind].delete(id);
    bump();
    try {
      await api(`/items/${kind}/${id}`, { method: 'DELETE' });
    } catch (e) {
      if (before) db[kind].set(id, before);
      bump();
      throw e;
    }
  },
  /** Plusieurs changements d'un coup : [{ op: 'put'|'delete', kind, data|id }] */
  async batch(ops) {
    const prepared = ops.map((o) => (o.op === 'delete' ? o : { ...o, data: { ...o.data, id: o.data.id || uid() } }));
    const backup = prepared.map((o) => [o.kind, o.op === 'delete' ? o.id : o.data.id, db[o.kind].get(o.op === 'delete' ? o.id : o.data.id)]);
    for (const o of prepared) {
      if (o.op === 'delete') db[o.kind].delete(o.id);
      else db[o.kind].set(o.data.id, o.data);
    }
    bump();
    try {
      for (let i = 0; i < prepared.length; i += 400) {
        const chunk = prepared.slice(i, i + 400).map((o) =>
          o.op === 'delete' ? { op: 'delete', kind: o.kind, id: o.id } : { op: 'put', kind: o.kind, id: o.data.id, data: o.data },
        );
        await apiPost('/items/batch', { ops: chunk });
      }
    } catch (e) {
      for (const [kind, id, prev] of backup) {
        if (prev) db[kind].set(id, prev);
        else db[kind].delete(id);
      }
      bump();
      throw e;
    }
    return prepared;
  },
};

/** Ce qu'il faut créer au premier démarrage (catégories et réglages). */
export function defaultSetupOps() {
  return DEFAULT_CATEGORIES.map(([id, name, family, kw], i) => ({
    op: 'put',
    kind: 'category',
    data: { id, name, family, keywords: kw.split(','), budget: 0, order: i },
  }));
}

/** Devine la catégorie d'après le libellé : d'abord les opérations passées, puis les mots-clés. */
export function guessCategory(label, type = 'expense') {
  const n = normalize(label).trim();
  if (n.length < 2) return null;
  const wantIncome = type === 'income';
  const past = S.list('tx')
    .filter((t) => t.type === type && t.categoryId && normalize(t.label).trim() === n)
    .sort((a, b) => (a.date < b.date ? 1 : -1))[0];
  if (past && S.get('category', past.categoryId) && !S.get('category', past.categoryId).archived) return past.categoryId;
  const words = ` ${n.replace(/[^a-z0-9&]+/g, ' ')} `;
  let best = null;
  let bestLen = 0;
  for (const c of S.categories()) {
    if ((c.family === 'revenu') !== wantIncome) continue;
    for (const kw of c.keywords || []) {
      const k = normalize(kw).trim();
      if (k.length >= 2 && words.includes(` ${k} `) && k.length > bestLen) {
        best = c.id;
        bestLen = k.length;
      }
    }
  }
  return best;
}

export const today = () => todayISO();
