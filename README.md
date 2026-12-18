# Dashboard

Tableau de bord maison **installable sur téléphone et tablette** (PWA) : horloges, météo, qualité de l'air, agenda, anniversaires, poubelles, bourse, Bitcoin, volet Shelly, pense-bête, minuteur, compte à rebours, éphéméride.

- 📲 **S'installe comme une appli** (Android, iPhone/iPad, ordinateur), plein écran, fonctionne **hors ligne** avec les dernières données connues.
- 🔄 **Se met à jour toute seule** : chaque modification fusionnée sur `main` est testée puis mise en ligne ; les appareils récupèrent la nouvelle version en arrière-plan.
- ☁️ **Synchro entre appareils** (optionnelle) : mêmes pages et réglages sur le téléphone et la tablette.
- 💸 **100 % gratuit** : Cloudflare Workers + base SQL Cloudflare D1, GitHub Actions.

## Architecture

```
index.html              Structure de la page + fenêtres de réglage
src/
  main.js               Démarrage de l'appli
  core/store.js         Source de vérité unique (localStorage + synchro)
  core/migrations.js    Reprise des réglages de l'ancienne version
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

Sur une tablette installée, l'écran reste allumé tant que l'appli est affichée (idéal en écran mural).

### Récupérer les réglages de l'ancienne version

Les réglages de l'ancienne version sont stockés dans le navigateur, à l'adresse `maximegirard13.github.io`. Pour les transférer : ouvrir l'ancienne adresse sur l'appareil concerné. Elle redirige vers `migrer.html` : y coller la nouvelle adresse, puis *Transférer*. Une fois la synchro activée, les autres appareils récupèrent tout automatiquement. Ensuite, GitHub Pages peut être désactivé (*Settings → Pages*).

Le bouton ☁️ propose aussi **Exporter / Importer** une sauvegarde `.json`.

## Limites connues

- **Volet Shelly** : depuis une appli en HTTPS, les navigateurs bloquent les appels vers une adresse locale (`http://192.168.x.x`). Le widget fonctionne si l'appli est ouverte en `http://` sur le réseau local. Pour un pilotage à distance, il faudrait passer par l'API Shelly Cloud (via le Worker).
- **Bourse** : le widget TradingView nécessite une connexion.
