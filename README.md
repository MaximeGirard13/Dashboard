# Dashboard

Tableau de bord maison **installable sur téléphone et tablette** (PWA) : horloges, météo, qualité de l'air, agenda, anniversaires, poubelles, bourse, Bitcoin, volet Shelly, pense-bête, minuteur, compte à rebours, éphéméride.

- 📲 **S'installe comme une appli** (Android, iPhone/iPad, ordinateur), plein écran, fonctionne **hors ligne** avec les dernières données connues.
- 🔄 **Se met à jour toute seule** : chaque modification fusionnée sur `main` est testée puis mise en ligne ; les appareils récupèrent la nouvelle version en arrière-plan.
- 📐 **Chaque appareil a sa propre organisation** : pages, widgets, tailles et réglages choisis sur la tablette ne changent rien sur le téléphone.
- ☁️ **Anniversaires partagés** (synchro optionnelle) : saisis une fois, visibles sur tous les appareils.
- 💸 **100 % gratuit** : Cloudflare Workers + base SQL Cloudflare D1, GitHub Actions.

## Architecture

```
index.html              Structure de la page + fenêtres de réglage
src/
  main.js               Démarrage de l'appli
  core/store.js         Source de vérité unique : `local` (cet appareil) et `shared` (anniversaires, synchronisés)
  core/migrations.js    Reprise des réglages de l'ancienne version
  core/timers.js        Minuteurs : décompte indépendant des cartes et des pages
  core/widget-host.js   Cycle de vie des widgets (horloge 1 s, rafraîchissements, pause en arrière-plan)
  layout/               Grille, pages, glisser-déposer, catalogue de widgets
  widgets/              Un fichier par widget (rendu, rafraîchissement, réglages)
  services/             Accès aux API (Open-Meteo, Bitcoin, agendas)
  lib/                  Fonctions pures testées (agendas .ics, dates, grille…)
  sync/                 Synchro entre appareils
  pwa/register.js       Service worker, mises à jour automatiques, bouton « Installer »
  ui/                   Modales, notifications, styles de carte, sauvegarde
worker/                 Worker Cloudflare : sert l'appli + API /api/*
  calendar-proxy.js     Lecture des agendas .ics (contourne le CORS sans proxy public)
  sync.js               API de synchro (D1)
migrations/             Schéma SQL de la base D1
tests/                  Tests (Vitest)
migrer.html             Page de transfert depuis l'ancienne adresse GitHub Pages
```

Pour ajouter un widget : créer `src/widgets/mon-widget.js` (objet avec `type`, `defaults`, `render`, et au besoin `refresh`, `tick`, `configure`), l'ajouter dans `src/widgets/index.js` et dans le catalogue `src/layout/catalog.js`.

## Développement

```bash
npm install
npm run dev          # interface seule sur http://localhost:5173
npm run worker:dev   # appli + API (agenda, synchro) sur http://localhost:8787
npm run check        # lint + tests + build (comme la CI)
```

Pour tester la synchro en local : copier `.dev.vars.example` en `.dev.vars`, puis `npx wrangler d1 migrations apply dashboard --local`.

## Mise en ligne (à faire une seule fois)

1. **Compte Cloudflare** gratuit : https://dash.cloudflare.com/sign-up
2. **Jeton d'API** : *My Profile → API Tokens → Create Token → modèle « Edit Cloudflare Workers »*, puis ajouter la permission *Account → D1 → Edit*. Noter aussi l'**Account ID** (colonne de droite de la page *Workers & Pages*).
3. **Secrets GitHub** : *Settings → Secrets and variables → Actions → New repository secret*
   - `CLOUDFLARE_API_TOKEN` : le jeton de l'étape 2
   - `CLOUDFLARE_ACCOUNT_ID` : l'identifiant du compte
4. Fusionner la pull request (ou lancer *Actions → Déploiement → Run workflow*). L'appli est publiée sur `https://dashboard.<ton-sous-domaine>.workers.dev` et la base D1 « dashboard » est créée automatiquement.
5. *(Optionnel)* Variable GitHub `APP_URL` = cette adresse : le déploiement vérifiera qu'elle répond.
6. **Code de synchro** : *Cloudflare → Workers & Pages → dashboard → Settings → Variables and Secrets → Add → Secret* nommé `SYNC_SECRET`, avec un code long et aléatoire (ou `npx wrangler secret put SYNC_SECRET`). Dans l'appli, bouton ☁️ → saisir ce code sur chaque appareil.
7. **Fusion auto des mises à jour de dépendances** : *Settings → General → cocher « Allow auto-merge »*.

### Installer l'appli

- **Android (Chrome)** : ouvrir l'adresse → bouton « ⬇️ Installer » (ou menu ⋮ → *Installer l'application*).
- **iPhone / iPad (Safari)** : bouton Partager → *Sur l'écran d'accueil*.

Sur tablette, l'appli s'affiche en plein écran : si les barres d'Android sont visibles à l'ouverture, elles disparaissent au premier toucher. Le bouton ⛶ désactive ou réactive ce comportement sur l'appareil.

Sur une tablette installée, l'écran reste allumé tant que l'appli est affichée (idéal en écran mural).

### Récupérer les réglages de l'ancienne version

Les réglages de l'ancienne version sont stockés dans le navigateur, à l'adresse `maximegirard13.github.io`. Pour les transférer : ouvrir l'ancienne adresse sur l'appareil concerné. Elle redirige vers `migrer.html` : y coller la nouvelle adresse, puis *Transférer*. Une fois la synchro activée, les autres appareils récupèrent les anniversaires ; pour copier aussi l'organisation, utiliser *Exporter / Importer*. Ensuite, GitHub Pages peut être désactivé (*Settings → Pages*).

Le bouton ☁️ propose aussi **Exporter / Importer** une sauvegarde `.json` (pratique pour copier l'organisation d'un appareil sur un autre).

Une mise à jour de l'appli **ne change jamais l'organisation** d'un appareil. Par sécurité, une copie est gardée à chaque nouvelle version (☁️ → *Organisation de cet appareil*).

### Minuteur

Un appui sur un raccourci (*5 min*…) lance le décompte ; *✏️ Durée* permet de saisir n'importe quelle durée. Pendant le décompte, les raccourcis et − / + ajoutent ou retirent du temps. À la fin, l'appareil sonne sur toutes les pages jusqu'à *Arrêter* (3 minutes de son au maximum). Le minuteur continue si on change de page ou si l'appli se recharge, et l'écran reste allumé. L'appli doit rester affichée pour sonner : une fois quittée, Android peut la mettre en veille. ⚙️ sur la carte : raccourcis et sonnerie.

### Changer la taille des éléments

*✏️ Modifier*, puis toucher un élément : tirer ses bords ou ses coins, ou utiliser les boutons − / + en bas de l'écran. En paysage, les voisins rétrécissent pour laisser la place, et un élément se déplace en le faisant glisser. En portrait, on règle la largeur (moitié ou pleine sur téléphone, au quart près sur tablette), la hauteur et l'ordre. *↶ Annuler* revient en arrière.

## Volets Shelly (Shelly Cloud, HTTPS)

Les volets sont pilotés **par le serveur de l'appli** via l'API Shelly Cloud : tout reste en HTTPS, ça marche depuis n'importe où (pas seulement chez toi), et la clé Shelly n'est jamais envoyée au navigateur.

**Sécurité**
- La clé Shelly et les identifiants des volets sont des *secrets Cloudflare*, invisibles côté appli.
- Chaque appel exige ton **code d'accès** (le même que la synchro, bouton ☁️), comparé en temps constant, limité à 60 requêtes/minute par adresse IP, et refusé s'il vient d'un autre site.
- Seules les actions *ouvrir / fermer / stop / position 0-100* sont possibles, et uniquement sur les volets déclarés ; le serveur Shelly doit être en `*.shelly.cloud`.
- Chaque commande est **journalisée** (date, volet, action, IP) dans D1, les 500 dernières sont gardées.
- Conseil : choisis un code d'accès long (≥ 20 caractères, gestionnaire de mots de passe) et active, si tu veux aller plus loin, *Cloudflare Access* devant l'appli.

**Configuration (une fois)**
1. Application Shelly → *Paramètres utilisateur → Autorisation cloud → Obtenir la clé*. Note la **clé** et le **serveur** (ex. `shelly-123-eu.shelly.cloud`).
2. Identifiant de chaque volet : application Shelly → appareil → *Paramètres → Infos sur l'appareil* (12 caractères hexadécimaux).
3. Dans Cloudflare (*Workers & Pages → dashboard → Settings → Variables and Secrets*), ajouter 3 secrets :
   - `SHELLY_AUTH_KEY` : la clé
   - `SHELLY_HOST` : le serveur
   - `SHELLY_DEVICES` : `Salon:a8032ab12345,Chambre:b48a0a1cd978` (un nom puis l'identifiant, séparés par des virgules ; `:1` après l'identifiant pour la voie n°2 d'un Shelly Plus 2PM)
   - Préfère le type *Secret* pour `SHELLY_AUTH_KEY` (la clé ne sera plus jamais affichée). Les variables de type *Texte* sont conservées au déploiement grâce à `--keep-vars`.
4. Dans le widget Volet : ⚙️ → choisir le volet.

Limite : Shelly Cloud accepte 1 requête par seconde ; l'état se rafraîchit toutes les 15 s (2,5 s pendant un mouvement).

## Limites connues

- **Bourse** : le widget TradingView nécessite une connexion.
