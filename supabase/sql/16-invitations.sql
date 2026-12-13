-- 16 (13/12/2026) : arrivée d'un nouvel élève.
-- 1. Invitations : l'entraîneur crée le compte de l'élève depuis l'appli (fonction « inscription », route inviter) ; un
--    lien à code unique (14 jours) lui permet de choisir son mot de passe (route activer). Le code n'est gardé que haché.
--    Table lue et écrite par la fonction serveur seulement (aucun droit pour l'appli).
-- 2. Questionnaire : les réponses partent dans un message de l'élève à son entraîneur (colonne questionnaire).
-- Rejouable.
create table if not exists public.invitations (
  code_hash   text primary key,
  coach_id    uuid not null references auth.users on delete cascade,
  athlete_id  uuid not null references auth.users on delete cascade,
  email       text not null,
  prenom      text not null check (char_length(prenom) <= 40),
  expire_le   timestamptz not null,
  utilisee_le timestamptz,
  cree_le     timestamptz not null default now()
);
alter table public.invitations enable row level security;
revoke all on public.invitations from anon, authenticated;
grant all on public.invitations to service_role;

alter table public.messages add column if not exists questionnaire jsonb check (pg_column_size(questionnaire) <= 30000);
grant insert (coach_id, athlete_id, texte, seance, question, questionnaire) on public.messages to authenticated;
-- Le questionnaire ne vient que de l'élève
drop policy if exists "ecrire un message" on public.messages;
create policy "ecrire un message" on public.messages for insert to authenticated
  with check (de = (select auth.uid()) and (question is null or de = coach_id) and (questionnaire is null or de = athlete_id) and exists (
    select 1 from public.coaching c where c.coach_id = messages.coach_id and c.athlete_id = messages.athlete_id));
