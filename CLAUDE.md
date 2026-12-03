# Cycle (ex-Coach) — appli personnelle de Titouan

PWA en français (iPhone d'abord, thème sombre) : Cycle (Entraînement) et une appli Budget à part. **Entraînement** est construit
(vélo seul depuis 11/2026 : la course à pied et le plan Campus sont retirés ; système kJ, CP, feu du jour par VFC) ; **Budget** est construit (saisie manuelle, plafonds, patrimoine, import du relevé CSV de la banque `csvBanque.ts` sans connexion à la banque, objectifs livrets / investissement et calculateur 50/30/20 `CarteObjectifs.tsx`) ;
**Révision CAPEPS** est retirée (code supprimé le 3/12/2026 ; seul `src/modules/revision/types.ts` reste pour les tables de la base, les notions restent sur le compte) ;
l'ancien module **Muscu** (développé couché 5/3/1) est supprimé (19/11/2026) ; la muscu du cycliste est
dans l'Entraînement (`modules/entrainement/muscu/` : force lourde, réglage `force`, séances `renfo` avec `muscu`, page
`/entrainement/muscu/:id`) ;
**Catalogue** affiche le catalogue scientifique de séances (`catalogue/` : route, VTT par discipline, renfo, méthodes ; course à pied et enduro retirés le 19/11/2026 ;
l'Entraînement y pioche ses formats d'intensité vélo ; retiré de l'appli le 3/12/2026 : plus d'écran, plus de « fiche scientifique » ; le module `src/modules/catalogue/` est supprimé, les données `catalogue/` restent).
Plus d’écran d’accueil (3/12/2026) : Cycle s’ouvre sur l’Entraînement et n’a que lui ; le Budget n’existe plus que dans son appli.
**Appli Budget séparée** (3/12/2026) : même code, 2e page `budget/index.html` (build multi-pages dans `vite.config.ts`,
manifeste et icônes jaunes dans `public/budget/`, dessinées par `outils/icones/budget.py`), en ligne sur `/coach/budget/` ;
`src/app/appli.ts` (`APPLI_BUDGET`) la limite au Budget. Sur iPhone chaque appli de l'écran d'accueil a son propre stockage :
il se connecte une fois dans chacune. Une icône d'écran d'accueil de PWA ne peut pas suivre le thème clair/sombre.
Chaque appli a sa propre session (ligne `sessions` de `donnees`, une par appli : `synchro.ts`) et son propre abonnement
aux notifications (colonne `appli` de `push_abonnements`, `supabase/sql/11-appli.sql`) : rappels vélo vers Cycle,
rappels d'argent vers Budget. Dans Budget, le « + » de saisie est au milieu de la barre d'onglets (`action` de `Onglets`).
Semaine (Entraînement) : « Envoyer la semaine à Zwift » (`plan/EnvoiSemaine.tsx`) via le calendrier Intervals.icu.

## Saison fixe (depuis le 2/12/2026, compte de Titouan)
- Sa saison est **écrite et vérifiée à la main**, plus calculée par le moteur : fichier privé importé (clé `saisonFixe`,
  réglage `saison-fixe`), code dans `src/modules/entrainement/fixe/`. Le moteur ne touche plus à ses semaines
  (`modeFixe()` dans `genererSemaineVelo`, `construireSaison`, `actualiserSemaineEnCours`) ; seul le feu adapte le jour
  (orange : 2/3 des efforts, mêmes watts ; rouge : endurance basse ; rien n'est reporté). Watts recalés sur la CP actuelle.
- Toute modification de sa saison : la refaire dans le fichier privé (scratchpad), relancer
  `python3 outils/saison-fixe/verifier.py fichier.json` (doit dire « aucun problème »), puis lui envoyer le fichier.
- Son frère (et les comptes invités) gardent le moteur : l'audit `npm run audit` reste nécessaire après toute
  modification du moteur.
En ligne : https://titouandeoliveira16.github.io/coach/ (GitHub Pages, déployé à chaque push sur `main`).

## Façon de travailler avec Titouan
- Toujours répondre **en français**, simplement, en le tutoyant ; pas de jargon technique sans l'expliquer.
- **Ne rien changer sans son accord** quand il s'agit d'un choix (règle d'entraînement, écran, fonctionnement) :
  proposer d'abord, coder ensuite. Quand il dit « go » / « fais-le », enchaîner jusqu'au déploiement.
- Les règles d'entraînement doivent être **appuyées sur la littérature scientifique** (sous-agent
  `relecteur-scientifique`) et expliquées dans les « ? » de l'appli (`src/modules/entrainement/aides.ts`).
- Référence des connaissances d'entraînement (études, Methodic Cycling, Cyclisme Performance Academy, Antonin) :
  **`docs/arbre-entrainement.md`**, à relire avant de modifier le moteur et à compléter à chaque nouvel apport de Titouan.
- Il veut une appli **simple** : peu d'écrans, peu de chiffres, autonome (pas de service d'IA en ligne).
- Les points mis de côté : chantiers techniques dans **`docs/a-revoir.md`** (public, sans donnée personnelle) ; son
  suivi personnel (santé, budget, saison, emploi du temps) dans son fichier privé `notes-privees-coach.md`, hors dépôt
  depuis l'audit du 11/11/2026 : le lui demander quand il faut, et lui renvoyer une version à jour (SendUserFile) au
  lieu de l'écrire dans le dépôt. Les lui rappeler au bon moment.
- Ne jamais lui demander de coller un mot de passe, une clé ou un jeton dans la conversation.
- **Le dépôt GitHub est public : aucune donnée personnelle dans le code, les tests ou les docs** (montants, soldes,
  poids, taille, date de naissance, FC, records, employeur, proches). Ses valeurs vivent dans ses données synchronisées ;
  pour les lui faire entrer, préparer un fichier privé (scratchpad, envoyé avec SendUserFile) à importer via
  Réglages → « Importer mes données » (`src/app/importDonnees.ts`) ou Budget → Réglages → « Importer des mouvements ».

## Comptes
- Une seule appli pour Titouan, son frère et ses élèves : chacun son compte (données séparées par RLS), même moteur.
  Inscription seulement avec un code (`supabase/functions/inscription`, `supabase/sql/04-codes.sql`) ; un compte créé
  avec un code a le réglage `compte.invite` : accueil = Entraînement seul, questionnaire d'arrivée
  (`modules/entrainement/arrivee/`), saison calculée depuis sa course (`metrics/saison.ts`). Depuis 11/2026, le compte
  de Titouan passe aussi par le questionnaire (prérempli, ses tests CP et données gardées) : sa saison écrite à la main
  est abandonnée, `PROGRAMME_DEFAUT` n'est plus qu'un repli vélo seul.

## Commandes
- `npm run dev` · `npm test` (Vitest) · `npx tsc -b` · `npm run lint` (oxlint) · `npm run build`
- `npm run audit` : audit complet du moteur, 500 saisons tirées au hasard (~1 min 30 ; `AUDIT_DECALAGE=500` pour 500 autres),
  `plan/audit/simulation.ts` ; à lancer après toute modification du moteur (pas dans `npm test`, trop long)
- Publier une version : skill **`publier`** (version, vérifications, commit, push, déploiement, contrôle).
- Contrôle visuel : sous-agent **`testeur-mobile`**.
- Un hook bloque `git push` si les types ou les tests échouent.

## Repères dans le code
- `src/app/` : coquille (registre `modules.ts`). Navigation (3/12/2026) : une seule barre en bas, les onglets du
  module (`core/ui/Onglets.tsx`) ; titre de l'en-tête = onglet ; réglages en haut à droite (`BoutonsHaut.tsx`).
  Un seul écran Réglages par module (`Reglages.tsx`) : réglages du module en groupes (`core/ui/Groupe.tsx`), puis
  « L'appli » (compte, notifications, version : `SectionsAppli` dans `ReglagesGeneraux.tsx`).
  Couleurs : jetons de `src/index.css` (graphiques compris : `var(--color-z1…z6)`, `--color-argent`) ; texte sur bouton coloré = `text-encre`.
- `src/core/` : base locale Dexie (IndexedDB), écritures via `stockage.ts` (horodatage + suppressions),
  synchro « local d'abord » avec Supabase (`synchro.ts`), notifications (`notifications.ts`), composants `ui/`.
- `src/metrics/` : formules pures et testées (charge, VFC, signal du jour, programme vélo, planification).
- `src/modules/entrainement/` : écrans Aujourd'hui · Semaine · Saison · Progrès, programme vélo
  (`plan/programme.ts`, discipline visée route ou VTT : `familleVtt`, `formatsPour`), imprévus (panne, report d'intensité),
  import Intervals.icu / .FIT.
- `src/modules/budget/` : écrans Mois · Liste · Patrimoine · Analyses, saisie rapide (`Saisie.tsx`), calculs purs et
  testés (`calculs.ts`, montants en centimes), plafonds par mois (`plafonds`, repris les mois suivants), relevés d'investissement.
- `catalogue/` : séances appuyées sur la littérature (`seances.json` généré par `generer.py`, voir son README).
- Séances : activités enchaînées regroupées (`seances/enchainements.ts`), watts par bloc vs cible (`plan/blocs.ts`),
  contrôle FC et question « en réserve » selon le type de séance (`plan/controleFc.ts`, repères d'entraîneur).
- Journal des repas du soir (Entraînement) : table `repas`, carte « Nutrition du jour » `forme/CarteNutrition.tsx` (besoin / mangé / écart ; formulaire dans `forme/CarteRepas.tsx`), suivi dans Progrès.
- Mise en page : chaque ligne de chiffres tient sur une ligne, ou sur deux lignes bien réparties (jamais un mot seul à la
  ligne) ; `text-wrap: pretty` est posé sur tout le texte. Thème clair ou sombre selon le téléphone (`src/index.css`).
- Nommage en français dans le code (`seance`, `prevue`, `enregistrer`…) : garder ce style.
- Nouveau module : un dossier dans `src/modules/`, déclaré dans `src/app/modules.ts`.

## Serveur (Supabase, projet `vjjuopkiwfyqjolxmnho`)
- Fonctions : `supabase/functions/intervals` (clé Intervals chiffrée) et `rappels` (notifications Web Push,
  appelée toutes les 15 min par pg_cron ; envoie aussi le rappel de saisie du Budget, réglé dans `reglages|budget`),
  `agenda` (séances prévues en iCal pour Google Agenda, clé secrète dans `reglages|agenda`). « Verify JWT » désactivé sur les trois.
- SQL : `supabase/sql/01…11` (déjà exécutés). Toute nouvelle table doit recevoir ses droits explicitement
  (le projet n'expose pas les nouvelles tables).
- Modifier une fonction ou le SQL ne passe pas par GitHub : déployer via le serveur MCP `supabase` s'il est
  disponible, sinon donner à Titouan les étapes exactes dans le tableau de bord.
