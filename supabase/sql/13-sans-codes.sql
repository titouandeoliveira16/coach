-- Audit du 7/12/2026 : plus d'inscription par code dans l'appli (depuis le 7/12/2026).
-- La fonction « inscription » ne garde que la suppression de compte. Déjà exécuté.
drop table if exists public.tentatives_inscription;
drop table if exists public.codes_invitation;
