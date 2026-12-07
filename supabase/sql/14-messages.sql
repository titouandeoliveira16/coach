-- 14 (7/12/2026) : messages entre l'entraîneur et chacun de ses coachés (onglet Messages de Cycle).
-- Une ligne « coaching » par paire entraîneur / coaché (ajoutée par le serveur, jamais par l'appli) : elle porte les
-- prénoms affichés et l'état du coaché (feu du jour, séances faites de la semaine), écrit par l'appli du coaché.
-- Les autres données restent séparées : l'entraîneur ne lit que cet état et les messages. Rejouable.
create table if not exists public.coaching (
  coach_id    uuid not null references auth.users on delete cascade,
  athlete_id  uuid not null references auth.users on delete cascade,
  nom_coach   text not null check (char_length(nom_coach) <= 40),
  nom_athlete text not null check (char_length(nom_athlete) <= 40),
  etat        jsonb check (pg_column_size(etat) <= 2000),
  etat_le     timestamptz,
  primary key (coach_id, athlete_id)
);
alter table public.coaching enable row level security;

create table if not exists public.messages (
  id         uuid primary key default gen_random_uuid(),
  coach_id   uuid not null,
  athlete_id uuid not null,
  de         uuid not null default auth.uid(),
  texte      text not null check (char_length(texte) between 1 and 2000),
  -- Séance dont parle le message : { date, titre }
  seance     jsonb check (pg_column_size(seance) <= 1000),
  -- Question à choix : { choix: [{ titre, detail? }] } ; la réponse du destinataire : { choix, le }
  question   jsonb check (pg_column_size(question) <= 4000),
  reponse    jsonb check (pg_column_size(reponse) <= 1000),
  cree_le    timestamptz not null default now(),
  lu_le      timestamptz,
  -- Notification envoyée au destinataire (fonction rappels : à l'envoi, ou au plus tard 15 min après)
  notifie    boolean not null default false,
  foreign key (coach_id, athlete_id) references public.coaching on delete cascade,
  check (de = coach_id or de = athlete_id)
);
create index if not exists messages_paire on public.messages (coach_id, athlete_id, cree_le desc);
alter table public.messages enable row level security;

-- Coaching : chacun des deux lit sa ligne ; seul le coaché écrit son état (colonnes etat, etat_le uniquement)
drop policy if exists "lire mes coachings" on public.coaching;
create policy "lire mes coachings" on public.coaching for select to authenticated
  using ((select auth.uid()) in (coach_id, athlete_id));
drop policy if exists "le coache ecrit son etat" on public.coaching;
create policy "le coache ecrit son etat" on public.coaching for update to authenticated
  using ((select auth.uid()) = athlete_id) with check ((select auth.uid()) = athlete_id);

-- Messages : les deux de la paire lisent ; on n'écrit qu'en son nom, dans une paire existante (questions : l'entraîneur) ;
-- le destinataire marque « lu » et répond à une question (colonnes lu_le, reponse uniquement)
drop policy if exists "lire nos messages" on public.messages;
create policy "lire nos messages" on public.messages for select to authenticated
  using ((select auth.uid()) in (coach_id, athlete_id));
drop policy if exists "ecrire un message" on public.messages;
create policy "ecrire un message" on public.messages for insert to authenticated
  with check (de = (select auth.uid()) and (question is null or de = coach_id) and exists (
    select 1 from public.coaching c where c.coach_id = messages.coach_id and c.athlete_id = messages.athlete_id));
drop policy if exists "le destinataire lit et repond" on public.messages;
create policy "le destinataire lit et repond" on public.messages for update to authenticated
  using ((select auth.uid()) in (coach_id, athlete_id) and de <> (select auth.uid()))
  with check ((select auth.uid()) in (coach_id, athlete_id) and de <> (select auth.uid()));

revoke all on public.coaching from anon, authenticated;
revoke all on public.messages from anon, authenticated;
grant select on public.coaching to authenticated;
grant update (etat, etat_le) on public.coaching to authenticated;
grant select on public.messages to authenticated;
grant insert (coach_id, athlete_id, texte, seance, question) on public.messages to authenticated;
grant update (lu_le, reponse) on public.messages to authenticated;
grant all on public.coaching, public.messages to service_role;
-- (même jour) colonne ajoutée après la première exécution
alter table public.messages add column if not exists notifie boolean not null default false;
