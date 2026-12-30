# Saison fixe

Depuis le 2/12/2026, la saison d'un compte peut être **écrite et vérifiée à la main** au lieu d'être calculée par le
moteur. Elle vit dans un fichier privé (jamais dans ce dépôt public), importé dans l'appli via Accueil → Réglages →
« Importer mes données » (clé `saisonFixe`, voir `src/app/importDonnees.ts`).

- `verifier.py` contrôle le fichier contre l'arbre de décision (`docs/arbre-entrainement.md`, partie 21) : charge,
  semaines allégées (3 + 1), semaines aménagées (`"amenagee": "examens"` : 1 seule séance dure, volume réduit ; `"reprise"` : la semaine qui suit, hors calcul de progression), 1 à 2 séances difficiles par semaine + une intermédiaire, jour facile avant une séance
  intense, polarité (80 % ± 5 du temps sous le 1er seuil), blocs au 1er seuil, sortie longue, affûtage CPA, semaine de
  course, récupération, muscu loin des courses, tests, durées rondes, blocs de même longueur.
- À relancer après **chaque** modification de la saison, avant de l'envoyer : `python3 outils/saison-fixe/verifier.py fichier.json`.

Format (résumé) : `{ "saisonFixe": { "version": 1, "cpRef": <CP des watts écrits>, "reperes": { "z2W", "sv1W", "soupleW",
"echW", "dehorsDes", "chargeesAvant", "testsDejaFaits", "joursCourts", "jourRepos", "jourMuscuOuRepos", "jourSprints" }, "semaines": [ { "lundi", "bloc", "type", "note", "jours": [7 ×
{ "t", "titre", "min", "kj", "det", "seg": [[minutes, watts], …] }] } ] } }`. Types de jour : `z2`, `long`, `dur`, `sv1`,
`test`, `course`, `ouv`, `muscu`, `repos`, `fait`. Watts de 600 ou plus = à fond.

Jours de la personne (7/12/2026) : `joursCourts` (jours à 1 h 15 au plus), `jourRepos`, `jourMuscuOuRepos` (`null` : pas de
règle) et `jourSprints`, avec 0 = lundi ; sans eux, ceux de Titouan. Les règles sont les mêmes pour tous les comptes.
