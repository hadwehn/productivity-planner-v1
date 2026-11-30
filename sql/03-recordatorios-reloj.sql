-- Focus · El reloj de los recordatorios: pg_cron llama a la Edge Function cada 5 minutos.
-- Paso 5 de la puesta en marcha (docs/notificaciones-push.md). Antes, activar las extensiones
-- pg_cron y pg_net (Supabase › Database › Extensions).
--
-- Lo más cómodo: /herramientas/claves.html genera este mismo SQL ya completo con la URL del proyecto
-- y el CRON_SECRET. Si lo completas a mano, reemplaza los dos valores entre <>.
-- NO subas al repositorio una copia con el CRON_SECRET real.
-- Se puede volver a ejecutar: reemplaza los secretos y la tarea si ya existían.

do $$
declare
  v_url text := '<https://TU-PROYECTO.supabase.co>';
  v_secret text := '<CRON_SECRET>';
begin
  -- Si quedaron los valores de ejemplo, se detiene (si no, el reloj falla en silencio cada 5 minutos).
  if v_url !~ '^https://[a-z0-9]+\.supabase\.co$' or v_secret like '<%' then
    raise exception 'Reemplaza la URL del proyecto y el CRON_SECRET (los valores entre < >) antes de ejecutar.';
  end if;
  if exists (select 1 from vault.secrets where name = 'focus_project_url')
    then perform vault.update_secret((select id from vault.secrets where name = 'focus_project_url'), v_url);
    else perform vault.create_secret(v_url, 'focus_project_url'); end if;
  if exists (select 1 from vault.secrets where name = 'focus_cron_secret')
    then perform vault.update_secret((select id from vault.secrets where name = 'focus_cron_secret'), v_secret);
    else perform vault.create_secret(v_secret, 'focus_cron_secret'); end if;
end $$;

select cron.unschedule('focus-recordatorios') where exists (select 1 from cron.job where jobname = 'focus-recordatorios');

select cron.schedule('focus-recordatorios', '*/5 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'focus_project_url') || '/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'focus_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000);
$$);

-- Vigilar:
--   select * from cron.job_run_details order by start_time desc limit 20;   -- ¿corre el cron?
--   select * from net._http_response order by created desc limit 20;        -- ¿respondió la función?
--   select kind, count(*), count(opened_at) from public.notification_log
--     where sent_at > now() - interval '7 days' group by kind;              -- enviadas vs. abiertas
-- Pausar:  select cron.unschedule('focus-recordatorios');
