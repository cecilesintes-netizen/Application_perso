# Mon budget

Site de suivi de budget, pensé pour le téléphone : « Il me reste », calendrier des prélèvements, budget prévisionnel, objectifs d'épargne avec photo, analyse du découvert, bilan Kakeibo.

- `public/` : le site (HTML, CSS, JavaScript, sans étape de construction)
- `functions/api/` et `src/worker.js` : le serveur (Cloudflare Workers)
- `schema.sql` : les tables de la base de données (Cloudflare D1)
- `docs/cahier-des-charges.md` : ce qui a été validé

## Mise en ligne sur Cloudflare (une seule fois)

1. **Base de données** : Cloudflare › *Storage & Databases* › *D1* › *Create database*, nom `mon-budget`.
   Copiez son **Database ID** et mettez-le dans `wrangler.toml` (ligne `database_id`).
2. **Tables** : rien à faire, le site les crée tout seul au premier appel.
3. **Code d'invitation** : *Workers & Pages* › projet › *Settings* › *Variables and Secrets* › *Add* :
   nom `INVITE_CODE`, type *Secret*, valeur de votre choix (il sera demandé pour créer les 2 comptes).
   Facultatif : `MAX_USERS` (2 par défaut).
4. Relancez la construction (*Deployments* › *Retry build*), ou envoyez une modification sur GitHub.
5. L’adresse du site est affichée dans la page du Worker : `https://application-perso.<votre-compte>.workers.dev`.

Le projet Cloudflare est un **Worker** relié à GitHub : commande de déploiement `npx wrangler deploy`. Le nom du Worker doit être celui indiqué dans `wrangler.toml` (`application-perso`).

## Tester sur un ordinateur

```bash
npm install
npm run db:local
echo "INVITE_CODE=test" > .dev.vars
npm run dev
```

Puis ouvrez l’adresse affichée (http://localhost:8787).

## Sécurité

- Mots de passe et codes PIN chiffrés (PBKDF2), jamais stockés en clair.
- Code PIN demandé à chaque ouverture et après 15 minutes d'inactivité ; 5 erreurs obligent à se reconnecter.
- Chaque personne ne voit que ses propres données.
- Inscription seulement avec le code d'invitation, et 2 comptes au maximum.

## Variante : Cloudflare Pages (adresse en .pages.dev)

1. *Workers & Pages* › *Create* › *Pages* › *Import an existing Git repository* › `Application_perso`.
2. Branche de production `claude/jolly-planck-68xa1b`, *Framework preset* `None`, *Build command* vide, *Build output directory* `public`.
3. *Settings* › *Bindings* › *Add* › *D1 database* : nom `DB`, base de votre choix (les tables se créent toutes seules).
4. *Settings* › *Variables and Secrets* › *Add* : `INVITE_CODE` (type *Secret*).
5. Une liaison ou une variable ne compte qu'à la mise en ligne suivante : relancez un déploiement ou envoyez une modification sur GitHub.
