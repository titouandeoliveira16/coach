-- Audit du 9/12/2026 : la fonction « rappels » met 4 à 8 s ; la tâche n'attendait que 5 s (délai par défaut) et notait
-- presque chaque passage « trop long ». On lui laisse 60 s (même principe que la tâche igpsport).
select cron.unschedule('coach-rappels') where exists (select 1 from cron.job where jobname = 'coach-rappels');
select cron.schedule(
  'coach-rappels',
  '*/15 * * * *',
  $$ select net.http_post(
       url := 'https://vjjuopkiwfyqjolxmnho.supabase.co/functions/v1/rappels/envoyer',
       headers := jsonb_build_object('Content-Type', 'application/json', 'x-coach-cron', (select valeur from public.secret_cron where id = 1)),
       body := '{}'::jsonb,
       timeout_milliseconds := 60000
     ) $$
);
