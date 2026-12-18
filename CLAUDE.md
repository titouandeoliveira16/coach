# Cycle (ex-Coach) — appli personnelle de Titouan

PWA en français (iPhone d'abord, thème sombre) : Cycle (Entraînement) et une appli Budget à part. **Entraînement** est construit
(vélo seul depuis 11/2026 : la course à pied et le plan Campus sont retirés ; système kJ, CP, feu du jour par VFC) ; **Budget** est construit (saisie manuelle, plafonds, patrimoine, import du relevé CSV de la banque `csvBanque.ts` sans connexion à la banque, objectifs livrets / investissement et calculateur 50/30/20 `CarteObjectifs.tsx`, compte joint 14/12/2026 : type `joint`, ta part au prorata des versements dans le patrimoine, hors précaution, relevé mensuel, intérêts nets après flat tax 31,4 % ; Réglages → « Ce qui revient chaque mois » : abonnements, revenus réguliers, virements réguliers entre comptes `versCompteId`) ;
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

## Saisons écrites à la main (depuis le 7/12/2026, tous les comptes)
- Plus de moteur : chaque saison est **écrite et vérifiée à la main** (fichier privé, clé `saisonFixe`, réglage
  `saison-fixe`), code dans `src/modules/entrainement/fixe/` (`appliquerSaisonFixe` au démarrage et à chaque
  changement de CP). Seul le feu adapte le jour (orange : 2/3 des efforts, mêmes watts ; rouge : endurance basse ;
  rien n'est reporté). Watts recalés sur la CP actuelle. Sans saison : carte « Ta saison arrive ».
- Toute saison (nouvelle ou modifiée) : l'écrire dans le fichier privé (scratchpad), relancer
  `python3 outils/saison-fixe/verifier.py fichier.json` (doit dire « aucun problème »), puis :
  Titouan → lui envoyer le fichier (SendUserFile) ; son frère → la déposer directement sur son compte par le serveur
  (Supabase, ligne `reglages` de son compte), **avec l'accord de Titouan à chaque nouvelle saison**.
- Messages (7/12/2026, maquette C) : onglet Messages de Cycle pour un compte relié (table `coaching`, une ligne par paire
  entraîneur / coaché, ajoutée par le serveur ; `messages`, sql/14) ; code dans `modules/entrainement/messages/`.
  Bulles, « Lu », questions à choix (l'entraîneur ; le coaché répond d'un geste), « En parler à mon entraîneur » sous chaque séance
  (`DetailSeance`), pastilles (onglet, icône). Notification à chaque message (route `rappels/message`, filet dans la
  tâche des 15 min). Le coaché publie seulement son état (feu du jour, séances de la semaine) dans `coaching.etat`.
  Pour lui écrire depuis le serveur : une ligne dans `messages` (de = l'entraîneur), notifiée par la tâche des 15 min.
  **Jamais de message à un élève (ou à son frère) sans l'accord de Titouan** : lui montrer le texte exact, attendre son « ok », puis envoyer.
  Pareil pour toute modification de la saison d'un élève : proposer d'abord, déposer seulement après son accord.
  Seule exception, accordée par Titouan le 18/12/2026 : **après chaque test CP** d'un coaché (séance « Test CP… »
  remontée, 3′ et 12′ tenus à fond), le serveur envoie tout seul un message de félicitations (puissances, CP estimée et
  écart, rappel de la saisir dans Réglages → Vélo → « + Calculer depuis mon test », FTP = 97 % de la CP) :
  `messagesTestCp` dans `rappels`, un seul par test (réglage `message-test-cp` du coaché).
- L'ancien moteur (saisons calculées, questionnaire d'arrivée, codes d'invitation, audit des 500 saisons, panne,
  report d'intensité) est rangé sur la branche `archive-moteur-2026-12-07`, retiré de l'appli.
En ligne : https://titouandeoliveira16.github.io/coach/ (GitHub Pages, déployé à chaque push sur `main`).

## Façon de travailler avec Titouan
- Toujours répondre **en français**, simplement, en le tutoyant ; pas de jargon technique sans l'expliquer.
- **Ne rien changer sans son accord** quand il s'agit d'un choix (règle d'entraînement, écran, fonctionnement) :
  proposer d'abord, coder ensuite. Quand il dit « go » / « fais-le », enchaîner jusqu'au déploiement.
- Les règles d'entraînement doivent être **appuyées sur la littérature scientifique** (sous-agent
  `relecteur-scientifique`) et expliquées dans les « ? » de l'appli (`src/modules/entrainement/aides.ts`).
- Référence des connaissances d'entraînement (études, Methodic Cycling, Cyclisme Performance Academy, Antonin) :
  **`docs/arbre-entrainement.md`**, à relire avant d'écrire une saison et à compléter à chaque nouvel apport de Titouan.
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
- Comptes : Titouan, son frère et ses élèves (données séparées par RLS), même appli. Pas d'inscription libre : Titouan
  invite un élève depuis Réglages → « Mes élèves » (`reglages/InviterEleve.tsx`, 13/12/2026) ; la fonction `inscription`
  crée le compte et la ligne `coaching`, et rend un lien à code unique (table `invitations`, sql/16, 14 jours) que
  Titouan envoie lui-même (aucun e-mail envoyé par Supabase). L'élève choisit son mot de passe (`app/EcranInvitation.tsx`),
  installe l'appli, remplit le questionnaire d'arrivée (`entrainement/arrivee/`, réponses envoyées dans un message à
  l'entraîneur, colonne `messages.questionnaire`), puis voit l'écran d'attente jusqu'au dépôt de sa saison.

## Commandes
- `npm run dev` · `npm test` (Vitest) · `npx tsc -b` · `npm run lint` (oxlint) · `npm run build`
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
- `src/metrics/` : formules pures et testées (charge, VFC, signal du jour, formats de séances).
- `src/modules/entrainement/` : écrans Aujourd'hui · Semaine · Saison · Progrès, saison écrite à la main
  (`fixe/`), séance du jour et feu, import Intervals.icu / .FIT, envois Zwift / iGPSPORT (`plan/envois.ts`).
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
- SQL : `supabase/sql/01…15` (déjà exécutés). Toute nouvelle table doit recevoir ses droits explicitement
  (le projet n'expose pas les nouvelles tables).
- Modifier une fonction ou le SQL ne passe pas par GitHub : déployer via le serveur MCP `supabase` s'il est
  disponible, sinon donner à Titouan les étapes exactes dans le tableau de bord.
