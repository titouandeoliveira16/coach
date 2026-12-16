-- Audit du 16/12/2026 : l'appli choisit l'identifiant du message (uuid) avant de l'envoyer. Un « Réessayer » après une
-- coupure réseau renvoie le même identifiant : le serveur le refuse (déjà là) au lieu de créer un doublon.
grant insert (id, coach_id, athlete_id, texte, seance, question, questionnaire) on public.messages to authenticated;
