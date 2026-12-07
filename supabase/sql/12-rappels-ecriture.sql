-- Audit du 7/12/2026 : la fonction « rappels » doit pouvoir retenir les sorties déjà annoncées
-- (réglage « notif-seances ») ; sans ces droits, l'écriture était refusée (403) et la notification
-- « Nouvelle sortie » ne partait jamais. Déjà exécuté.
grant insert, update on public.donnees to service_role;
grant usage on sequence public.donnees_seq to service_role;
