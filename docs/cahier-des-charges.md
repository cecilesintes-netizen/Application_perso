# Mon Budget — cahier des charges

> Statut : **à valider**. Rien n'est codé tant que ce document n'est pas validé.

## 1. Objectif

Savoir exactement où va l'argent du mois, combien il reste vraiment, et comprendre
pourquoi le compte finit à découvert. Le site est pensé **d'abord pour le téléphone**,
et il doit rester simple.

## 2. Utilisateurs et accès

| Sujet | Décision |
|---|---|
| Utilisateurs | 2 personnes, **chacune a son propre budget** |
| Confidentialité | **Totalement privé** : chacun ne voit que ses comptes, ses opérations, ses objectifs |
| Stockage | **En ligne** (base de données Cloudflare) : mêmes données sur téléphone et ordinateur |
| Connexion | **E-mail + mot de passe** une fois, puis **code PIN à 4 chiffres** à chaque ouverture |
| Format | Site web (pas d'installation sur l'écran d'accueil) |
| Apparence | **Thème clair** |

## 3. Comptes

- Un **compte courant** et **un ou plusieurs livrets d'épargne**, chacun avec son solde.
- Les **virements entre comptes fonctionnent dans les deux sens** : du compte courant vers un livret (mettre de côté), et **d'un livret vers le compte courant** (reprendre de l'argent).
  - Un virement n'est **ni une dépense ni une recette** : il ne change pas les revenus du mois.
  - Vers un livret, il **diminue** « Il me reste » ; depuis un livret, il **l'augmente**.
  - On indique **sur quel objectif** l'argent est mis ou repris (ou « argent libre »), et l'application montre les soldes avant et après le virement.
- Chaque livret a **sa propre page de suivi** : solde, répartition entre les objectifs et l'argent libre, total versé et total repris, liste des mouvements dans les deux sens.
- Pas de découvert autorisé : **tout passage sous zéro déclenche une alerte**.

## 4. Revenus et mois de budget

- **Plusieurs revenus** possibles (salaire, aides, autres rentrées…).
- Le **mois de budget commence le jour où arrive le salaire principal** (ex. du 28 au 27). Cette date se règle, et les autres revenus s'ajoutent au mois en cours.
- **Début de mois (méthode Kakeibo)** : à l'arrivée du salaire, un écran demande d'abord **combien je veux épargner ce mois-ci**, et comment le répartir sur mes objectifs. Il montre ce qui restera pour vivre et le rapporte à la semaine. Les résolutions du mois précédent y sont rappelées.

## 5. Page d'accueil — « Il me reste »

- En grand : **le reste réel à dépenser** = revenus du mois − dépenses déjà faites − dépenses obligatoires encore à venir − **épargne prévue du mois**. Il est aussi donné par jour.
- **Le budget de la semaine en cours** : dépensé, et ce qu'il reste pour la semaine.
- **L'épargne du mois** : ce qui est déjà mis de côté, comparé à l'épargne prévue.
- Juste en dessous, **le détail** : revenus, dépenses faites, obligatoires à venir, ainsi que « revenus − dépenses faites ».
- Le **solde du compte courant** et des **livrets**.
- La **part des revenus qui part en crédits** (taux d'endettement), **en alerte au-delà de 35 %**.
- Un **bandeau de notifications en haut du site** (pas de notification sur le téléphone) :
  - un prélèvement à confirmer, ou prévu demain ;
  - une catégorie qui atteint **80 % de son budget** ;
  - un solde prévu sous zéro.

## 6. Saisie des opérations

- **Saisie à la main uniquement** (pas d'import de relevé bancaire).
- Types : **dépense**, **recette**, **virement** (compte courant → livret, ou livret → compte courant).
- Champs : montant, libellé, catégorie, **mode de paiement**, compte, date, note facultative.
- Modes de paiement : **carte bancaire (débit immédiat)**, **prélèvement**, **espèces**, **virement / chèque** (y compris PayPal, Lydia, Wero).
- Catégories : **liste proposée d'environ 15 catégories, modifiable** (renommer, ajouter, supprimer).
- Chaque catégorie appartient à une des **4 familles Kakeibo** : **Survie** (loyer, courses, factures, transport, santé), **Optionnel** (restaurants, shopping, abonnements), **Culture** (livres, sorties culturelles, formations) et **Extra** (imprévus, cadeaux, réparations).

## 7. Calendrier des dépenses obligatoires et abonnements

- Vue **grille du mois** avec des pastilles les jours de prélèvement ; en touchant un jour, la **liste détaillée** apparaît.
- Fréquences possibles :
  - **mensuelle** (loyer, téléphone, abonnements…) ;
  - **annuelle** (assurance auto, taxe foncière…) : elle compte **uniquement le mois où elle tombe** ;
  - **paiement en plusieurs fois** (avec un nombre d'échéances et une date de fin).
- Quand la date arrive : **confirmation d'un clic** (« Loyer 750 € — prélevé ? » → Valider / Corriger le montant / Pas ce mois-ci).
- Pas d'épargne automatique programmée : l'épargne se fait **à la main**.

## 8. Crédits

- **Au choix pour chaque crédit** :
  - **suivi complet** : mensualité, jour de prélèvement, capital restant dû, date de fin, échéances restantes, barre de progression ;
  - **simple mensualité** : il apparaît comme un prélèvement dans le calendrier.
- Dans les deux cas, la mensualité apparaît dans le calendrier, à confirmer d'un clic, et elle compte dans le taux d'endettement.

## 9. Budget prévisionnel

- **Par catégorie, prévu comparé au réel** : chaque catégorie a un montant prévu ; l'application montre ce qu'il en reste en temps réel, et fait un bilan en fin de mois.
- Un **budget type recopié chaque mois**, que l'on peut **ajuster pour un mois précis** (Noël, vacances, rentrée…).
- Les dépenses obligatoires du calendrier sont reprises automatiquement dans le prévisionnel.
- Une **vue par famille Kakeibo** (prévu comparé au réel pour Survie, Optionnel, Culture, Extra).
- Un **budget par semaine** : (revenus − obligatoires − épargne prévue) ÷ nombre de semaines du mois, avec le dépensé semaine par semaine.

## 10. Historique (plusieurs mois et années)

- **Graphique mois par mois** : revenus comparés aux dépenses sur 12 mois ; en touchant un mois, on voit son détail.
- **Bilan par année** : total par catégorie, comparé à l'année précédente.
- **Évolution d'une catégorie** mois par mois (ex. restaurants depuis janvier).
- **Recherche dans tout l'historique** (commerçant, mot-clé, montant).

## 11. Analyse — « Pourquoi je suis à découvert »

- Une page avec **les chiffres et graphiques** : solde jour après jour, catégories en hausse, petites dépenses, prévu comparé au réel.
- Une section séparée, **qu'on peut masquer**, avec **les raisons et des actions concrètes**.

## 11 bis. Bilan du mois (méthode Kakeibo)

- Les 4 questions du Kakeibo : **Combien avais-je ? Combien voulais-je épargner ? Combien ai-je dépensé (par famille) ? Comment m'améliorer ?**
- Les 3 premières réponses sont calculées automatiquement. Pour la 4e, je note mes **résolutions**, qui me sont rappelées au début du mois suivant.

## 12. Objectifs d'épargne

- **Une page qui montre tous les objectifs de façon visuelle** : pour chacun une carte avec sa couleur et son icône, le montant économisé comparé au montant visé, une barre de progression, une mini-courbe et un statut (dans les temps, en retard, sans date). En haut, le **total économisé** et sa courbe d'évolution.
- Chaque objectif a **sa propre page** : montant économisé, montant visé, date visée, **courbe de progression** (économisé réel, plan pour atteindre l'objectif à temps, projection au rythme actuel), montant à mettre par mois, rythme actuel, historique des versements.
- **Chaque objectif a une photo** (ex. la plage des vacances, la voiture visée), prise avec le téléphone ou choisie dans la galerie, et que l'on peut changer à tout moment. La photo apparaît sur la carte de l'objectif et en haut de sa page.
- **Suivi en batterie et en pourcentage** :
  - sur chaque carte et en haut de la page, une **batterie horizontale** se remplit avec le pourcentage atteint ;
  - sur la page de l'objectif, une **batterie par mois** montre le pourcentage du montant mensuel prévu qui a été mis de côté : vert à 100 %, orange de 50 à 99 %, rouge sous 50 %. Les mois à venir sont en pointillés, et un message dit combien il manque pour remplir la batterie du mois en cours.
- Sa page montre aussi les **étapes franchies** (25 %, 50 %, 75 %, 100 %).
- **Créer un objectif** : photo, nom, montant visé, date visée (facultative), livret ou suivi à part, couleur, montant déjà mis de côté. L'application calcule tout de suite combien mettre de côté par mois.
- **Selon l'objectif**, il peut être :
  - **rattaché à un livret** (il représente une part du solde de ce livret) ;
  - **indépendant** (suivi à part).

## 13. Hébergement

- Le site est hébergé sur **Cloudflare Pages**.
- Les données sont dans **Cloudflare D1** (base de données) ; la connexion passe par des **Cloudflare Workers / Pages Functions**.
- À l'usage de deux personnes, Cloudflare reste dans son offre gratuite.

## 14. Écrans prévus (téléphone)

1. Connexion et code PIN
2. Début de mois — épargne d'abord (Kakeibo)
3. Accueil — « Il me reste », semaine en cours, épargne du mois, soldes, bandeau de notifications
3. Ajouter une opération (bouton +)
4. Mouvements du compte (par compte, avec le solde après chaque journée)
4 bis. Virement entre comptes (dans les deux sens)
4 ter. Suivi d'un livret
5. Calendrier des obligatoires, et ajout d'une échéance
6. Budget prévisionnel (prévu comparé au réel)
7. Historique (mois, année, catégorie, recherche)
8. Analyse — pourquoi je suis à découvert
8 bis. Bilan du mois (Kakeibo)
9. Objectifs (page visuelle avec photos), page d'un objectif (photo, courbe, étapes) et création d'un objectif
10. Crédits, et fiche d'un crédit
11. Réglages (comptes, revenus et jour de paie, catégories, modes de paiement, code PIN)

Navigation en bas de l'écran : **Accueil · Calendrier · [ + ] · Budget · Plus** (dans « Plus » : Bilan du mois, Historique, Analyse, Objectifs, Crédits, Comptes, Réglages).
