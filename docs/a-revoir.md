# À revoir (partie publique)

Chantiers techniques seulement, sans aucune donnée personnelle (dépôt public). Le suivi personnel (santé, poids,
budget, saison, emploi du temps) est dans le fichier privé de Titouan, « notes-privees-coach.md ».
Réécrit à l'audit du 7/12/2026 : l'historique des audits précédents (11/11, 14/11, 18/11) est dans `git log`, et l'ancien
moteur de saisons sur la branche `archive-moteur-2026-12-07`.

## Fait à l'audit du 7/12/2026
- Notification « Nouvelle sortie » : la fonction `rappels` n'avait pas le droit d'écrire le réglage `notif-seances`
  (403 toutes les 15 min), la notification ne partait jamais → `sql/12-rappels-ecriture.sql`.
- Inscription par code : tables des codes supprimées (`sql/13-sans-codes.sql`) ; la fonction `inscription` ne garde que
  `supprimer-compte` (Réglages → Supprimer mon compte) : **ne pas la supprimer**.
- Code de l'ancien moteur retiré (placement des séances, niveaux A/B/C des courses, watts par col…), dépendances à jour.

## À régler dans le tableau de bord Supabase (Titouan)
- Authentication → protection contre les mots de passe compromis (Leaked Password Protection) : à activer.

## À surveiller
- Sauvegarde chiffrée du lundi (GitHub Actions « Sauvegarde ») : GitHub la lance souvent avec plusieurs heures de retard.
- iGPSPORT (accès non officiel, fonction `igpsport`) : si le site change, l'erreur s'affiche dans Réglages → Compteur
  iGPSPORT ; comptes chinois (app.igpsport.cn) pas gérés.
- Jeton `SUPABASE_ACCESS_TOKEN` des GitHub Actions sans date de fin : le supprimer dans supabase.com → Access Tokens s'il fuit.

## Fait le 26/12/2026
- Durabilité (meilleurs 5′ et 20′ après 10, 20, 30 kJ/kg), watts par battement standardisés, « Ce qui marche pour toi » : carte « Mon moteur » de Progrès (16.45).

## Chantiers en attente
- 1er seuil mesuré (DFA-α1) : mis de côté le 26/12/2026, le champ AlphaHRV ne captait pas le signal avec le matériel
  actuel ; le seuil se suit au ressenti, à la dérive entre les blocs et à la régularité du cœur.
- Catalogue (`catalogue/`) : certains PMID restent à vérifier.
- Bryton : pas de lien automatique (l'outil libre intervalssync sait le faire).
- Versions des actions GitHub à épingler ; avertissements « Fast refresh » / « purity » du lint (sans effet pour toi).
- Charge (TSS, fond / fatigue / fraîcheur) : pas dans l'appli (essai retiré en 16.20.1, seul le TSS reste sur la séance faite). À utiliser comme indicateur lors de l'audit d'entraîneur, pour ajuster la saison et les mésocycles.

- RYDR (home trainer, cyclocross en salle) : savoir s'il lit un fichier de séance (.zwo, .erg) ou se relie à Intervals.icu ;
  Titouan se renseigne (20/12/2026). Si oui : bouton « Télécharger la séance » ou envoi comme Zwift / MyWhoosh.

## Idées refusées par Titouan (ne pas reproposer)
- Budget : « ≈ X € par jour jusqu'à la fin du mois » sous le reste à vivre (retiré le 15/12/2026, refusé deux fois).
- Budget : rappel « mouvements à classer » dans la carte « À faire » (retiré le 15/12/2026 : une catégorie n'est pas obligatoire, seul le solde compte).
- Budget : partage des dépenses du compte joint autrement qu'à 50/50 (audit du 14/12/2026, point A10).
