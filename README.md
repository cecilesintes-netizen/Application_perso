# Mon budget

Site de suivi de budget, pensé pour le téléphone : « Il me reste », calendrier des prélèvements, budget prévisionnel, objectifs d'épargne avec photo, analyse du découvert, bilan Kakeibo.

- `public/` : le site (HTML, CSS, JavaScript, sans étape de construction)
- `functions/api/` : le serveur (Cloudflare Pages Functions)
- `schema.sql` : les tables de la base de données (Cloudflare D1)
- `docs/cahier-des-charges.md` : ce qui a été validé

## Mise en ligne sur Cloudflare (une seule fois)

1. **Base de données** : Cloudflare › *Storage & Databases* › *D1* › *Create database*, nom `mon-budget`.
   Copiez son **Database ID** et mettez-le dans `wrangler.toml` (ligne `database_id`).
2. **Tables** : dans la base `mon-budget`, onglet *Console*, collez tout le contenu de `schema.sql` puis *Execute*.
3. **Code d'invitation** : *Workers & Pages* › projet › *Settings* › *Variables and Secrets* › *Add* :
   nom `INVITE_CODE`, type *Secret*, valeur de votre choix (il sera demandé pour créer les 2 comptes).
   Facultatif : `MAX_USERS` (2 par défaut).
4. Relancez un déploiement (*Deployments* › *Retry deployment*), ou envoyez une modification sur GitHub.
5. L'adresse du site est affichée en haut de la page du projet : `https://<nom-du-projet>.pages.dev`.

Réglages de construction du projet Pages : *Framework preset* `None`, *Build command* vide, *Build output directory* `public`.

## Tester sur un ordinateur

```bash
npm install
npm run db:local
echo "INVITE_CODE=test" > .dev.vars
npm run dev
```

Puis ouvrez http://localhost:8788.

## Sécurité

- Mots de passe et codes PIN chiffrés (PBKDF2), jamais stockés en clair.
- Code PIN demandé à chaque ouverture et après 15 minutes d'inactivité ; 5 erreurs obligent à se reconnecter.
- Chaque personne ne voit que ses propres données.
- Inscription seulement avec le code d'invitation, et 2 comptes au maximum.
