-- Deux applis (3/12/2026) : Cycle (entraînement) et Budget. Chaque appareil inscrit aux notifications dit de quelle
-- appli il vient, pour que les rappels vélo aillent à Cycle et ceux d'argent à Budget.
alter table public.push_abonnements add column if not exists appli text not null default 'cycle';
alter table public.push_abonnements drop constraint if exists push_abonnements_appli_check;
alter table public.push_abonnements add constraint push_abonnements_appli_check check (appli in ('cycle', 'budget'));
