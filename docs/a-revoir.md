# À revoir (partie publique)

Depuis l'audit du 11/11/2026, les notes de suivi personnelles (santé, poids, budget, emploi du temps, saison) ne sont
plus dans ce dépôt public : Titouan les garde dans un fichier privé (« notes-privees-coach.md »), qu'il donne en début
de conversation quand il faut s'en servir. Ici ne restent que les chantiers techniques, sans aucune donnée personnelle.

## Audit du 11/11/2026 (voir AUDIT.md)
- Plan de correction en 9 étapes, suivi dans AUDIT.md.
- Supabase : `sql/05` et `sql/06` sont joués (colonne `seq` présente, rappels vérifiés le 13/11/2026).

## Audit des experts du 14/11/2026 (lot 1 fait en 14.1.0)
- Fait : synchro (coupures iPhone, ouverture hors ligne), limites serveur (`sql/08-limites.sql`, appliqué), inscription
  (8 caractères, codes valables 30 jours, 10 essais ratés par heure, accord santé), contrôles Intervals, CSP, mineurs sans perte de gras.
- Reste : rotation de la clé de chiffrement Intervals, nom du modèle `chauvin`
  dans le code, épingler les versions des actions GitHub.
- À régler dans le tableau de bord Supabase : protection contre les mots de passe compromis, inscriptions libres désactivées.

## Lot 2 de l'audit des experts (fait en 14.2.0, règles relues)
- Tranché le 16/11/2026 : course très loin → base plus longue au début (14.2.1) ; débutant à +5 % par semaine.
- À confirmer à l'usage : bilan de semaine du dimanche (séance du jour comptée comme faite).
- À vérifier à l'usage : séance dédiée au 1er seuil qui avance d'un cran par séance ; test CP à la place de la sortie
  longue ; muscu à 4 exercices (volume à ajuster plus tard si besoin).

## Compteur iGPSPORT (14.3.0, 16/11/2026)
- Fonction `igpsport` + `sql/09` : accès non officiel à iGPSPORT (même chemin que l'outil libre intervalssync) →
  .fit envoyés dans Intervals.icu (external_id `igpsport_<id>`), 12 par compte et par passage, toutes les 15 min.
- À surveiller : si iGPSPORT change son site, l'erreur s'affiche dans Réglages → Compteur iGPSPORT ; comptes chinois
  (app.igpsport.cn) pas gérés.

## Sans course et appareils (14.6.0, 16/11/2026)
- Sans course : cycle vers un test de début de saison (1er mars par défaut), sans semaines course, affûtage ni
  récupération ; carte « Ton cycle est fini » ensuite. Saisons « forme générale » existantes recalculées une fois (V7).
- Appareils (questionnaire + Mon profil sportif) : conseils de connexion Intervals et boutons d'envoi selon le matériel.
  Bryton : pas encore de lien automatique (l'outil libre intervalssync sait le faire : à ajouter si un élève en a un).

## Moteur rangé (7/12/2026)
- Toutes les saisons sont écrites à la main ; le moteur, le questionnaire d'arrivée, les codes d'invitation et l'audit
  des 500 saisons sont retirés de l'appli et gardés sur la branche `archive-moteur-2026-12-07`.
- Côté serveur, la fonction `inscription` et la table des codes restent mais ne servent plus : à supprimer un jour.

## Chantiers techniques en attente
- Envoi des séances vers un compteur (iGPSPORT…) ; Intervals → TrainingPeaks ou fichier .FIT.
- 1er seuil mesuré (DFA-α1 avec une ceinture qui enregistre les intervalles RR) plutôt qu'estimé.
- Durabilité : efforts en fin de sortie longue, test 5′ frais vs après 2 h 30.
- Catalogue : certains PMID restent à vérifier (PubMed inaccessible depuis l'environnement).
- Budget de l'entretien après la dernière course A (reste au niveau d'avant).
- Plafond « heures par semaine » du profil sportif : vérifier qu'il ne bloque pas la hausse des kJ.

## Audit complet du 18/11/2026 (32 experts, lot 1 fait en 14.12.0)
- Fait : recalcul de la semaine qui n'écrase plus une séance faite ou déplacée (test `plan/regeneration.test.ts`), muscu
  jamais sur un jour passé ni deux fois le même jour, classement « dure » sur la puissance lissée 30 s (≥ 3 min au-dessus de
  la CP), technique VTT non jugée sur les watts, test CP impossible refusé, VFC et pouls hors limites ignorés, feu sans
  « tout est normal » quand il manque des mesures, célébration remise à l'écran, Aujourd'hui qui voit le nouveau jour,
  remboursement du mois suivant, rappels de Révision qui ne se remplissent plus, synchro (horloge, changement de compte,
  Safari qui vide la base, envoi refusé coupé en deux), écran « Nouvelle version » après une mise à jour, aides corrigées.
- Lot 2 fait en 14.13.0 (choix du 19/11) : règle « saturation » retirée, pouls haut 2 matins de suite → orange (relu,
  Alavi 2022), muscu bloquée avant 18 ans, charge en TSS comme Intervals, FTP = 97 % de la CP partout (relu, Karsten 2021),
  ancien module Muscu, alerte de course à pied et séances course / enduro du catalogue supprimés. Révision mise de côté.
- Lot 2 (suite) fait en 14.15.0 (choix du 19/11, relus) : allégées en fin de bloc avec le test CP, sortie longue ≤ +10 %
  et toujours la plus longue, semaine de course A −50 % course à part, garde-fou « pic » retiré, débutant 3 jours avec une
  sortie facile, affûtage sur chaque séance dure, 1 semaine de reprise au plus entre deux A, départs XCO chaque semaine et
  simulation 7-13 j avant la A, kJ technique réels, 48 h dimanche → lundi, reprise après 10 jours sans vélo, course
  annulée / repoussée, douleur, plancher du maintien, rappels de pesée (adultes avec objectif de poids).
- Lots 3 et 4 faits en 14.18.0 (choix du 19/11) : aides courtes + « Pour aller plus loin », icônes au trait à la place des
  emoji (catégories du Budget : le champ `emoji` reste la clé enregistrée, traduite dans `budget/IconeCategorie.tsx`),
  un seul bouton « Imprévu », bilan du dimanche en premier avec la semaine suivante, fin du questionnaire en 3 lignes,
  jours passés figés, zoom permis, jargon expliqué sur place, accessibilité (aria-pressed, noms des champs, annonces),
  page `public/confidentialite.html`, code mort retiré, rappels avec délai et envois en parallèle, abonnement aux rappels
  refait à l'ouverture, audit du moteur et tests d'écrans (`tests-ecrans/parcours.mjs`) dans GitHub, clé de chiffrement
  dédiée et sauvegarde chiffrée du lundi (voir supabase/README.md).
- 19/11 : secrets `CLE_CHIFFREMENT` (Supabase), `SAUVEGARDE_CLE` et `SUPABASE_JETON_SAUVEGARDE` (GitHub, jeton en lecture
  seule) ajoutés ; mots de passe iGPSPORT rechiffrés, clés Intervals rechiffrées à leur prochaine lecture ; 1re sauvegarde
  réussie. N4 et N5 abandonnés.
- 14.18.1 (19/11, remontés par Titouan) : semaines construites à l'avance en fausse reprise (« 53 jours sans vélo » compté
  jusqu'à une date future) et baisse en cascade ; recalcul en milieu de semaine qui perdait la séance au 1er seuil, la 2e
  séance dure et réécrivait le budget de la semaine (bonds de +15 à +35 % la semaine d'après) ; technique VTT refaite deux
  fois ; 1er seuil affiché en Z3 (couleurs en % de CP au lieu de tes zones) ; graphique de la Saison qui ne lisait que
  les 3 premières semaines construites. L'audit construisait chaque semaine le lundi même : il teste maintenant aussi les
  semaines construites 6 semaines à l'avance (et le graphique), et un recalcul le vendredi matin.
- 19/11 (choix de Titouan) : semaine en cours plus recalculée toute seule (seulement par ses actions, et le lundi avec le
  vrai bilan) ; toute la saison construite chaque jour avec le vrai moteur (option A : graphique = semaines) ; semaine
  allégée avec la séance au 1er seuil un cran plus courte (relu : Bosquet 2007, Wang 2023, choix d'entraîneur).
- À voir : après une panne, la séance dure reportée le même jour que la sortie longue disparaît au recalcul suivant.
- Contrôle visuel du 19/11 : « Programme adapté » sur un profil vide annonce un total vélo au-dessus du budget (1825 kJ
  pour 1485 visés) ; à vérifier sur un vrai profil.
- Lot 1 bis fait en 14.14.0 : bouton « J'ai changé de montre » (Réglages → Intervals.icu), fond et fatigue qui partent de
  la charge des 4 premières semaines (plus de « +91 % »), W/kg du jour du test partout, alerte des zones qui ne revient
  plus, VFC en ms, axe du pouls d'au moins 10 bpm, « 7 derniers jours » seulement avec assez d'historique, « 1 h 60 »,
  .FIT à 1 point toutes les 2-4 s et pauses, sortie à la main + importée = une seule, une petite sortie n'emporte plus la
  séance d'un autre jour, clé Intervals refusée signalée sur Aujourd'hui, flux non reçu relu au prochain import.
- 19/11/2026 : jeton `SUPABASE_ACCESS_TOKEN` des GitHub Actions renouvelé (l'ancien était refusé) ; déploiement des 5
  fonctions vérifié. Jeton sans date de fin : le supprimer dans supabase.com → Access Tokens s'il fuit.
