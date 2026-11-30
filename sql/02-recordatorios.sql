-- Focus · Recordatorios push. Ejecutar UNA VEZ en Supabase › SQL Editor (paso 2 de la puesta en
-- marcha en docs/notificaciones-push.md). Solo agrega: no toca planner_states ni reejecuta 01-schema.sql.
-- Se puede volver a ejecutar sin dañar nada (usa «if not exists» y «create or replace»).
begin;

-- Una fila por dispositivo suscrito (una persona puede tener iPhone y computador).
create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text,                                  -- «iPhone · Safari», «Mac · Chrome»…
  kind text not null default 'web' check (kind in ('web', 'apns', 'fcm')),  -- 'apns'/'fcm' al llegar a la App Store
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(), -- última vez que se abrió la app en ese dispositivo
  last_success_at timestamptz,
  failures integer not null default 0
);
create index if not exists push_subscriptions_user_idx on public.push_subscriptions(user_id);

-- Qué se envió: evita repetir y sirve para medir aperturas sin leer contenido.
create table if not exists public.notification_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,                            -- 'morning:2026-11-29', 'comeback:2026-12-02'
  kind text not null,                           -- 'morning' | 'evening' | 'comeback'
  sent_at timestamptz not null default now(),
  opened_at timestamptz,
  primary key (user_id, key)
);
create index if not exists notification_log_kind_idx on public.notification_log(kind, sent_at);

-- Sin acceso directo desde la app: solo las funciones de abajo (como save_planner).
-- La Edge Function usa la clave service_role, que sí puede leer y escribir.
alter table public.push_subscriptions enable row level security;
alter table public.notification_log enable row level security;
revoke all on public.push_subscriptions, public.notification_log from anon, authenticated;
grant select, insert, update, delete on public.push_subscriptions, public.notification_log to service_role;

-- Guarda (o renueva) la suscripción de este dispositivo. La app la llama al activar y cada vez que se
-- abre: así el servidor tiene el endpoint vigente y sabe cuándo se usó la app por última vez.
create or replace function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_device text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if p_endpoint is null or length(p_endpoint) > 1000 or p_endpoint !~ '^https://' then raise exception 'BAD_ENDPOINT'; end if;
  if p_p256dh !~ '^[A-Za-z0-9_-]{80,100}$' or p_auth !~ '^[A-Za-z0-9_-]{16,30}$' then raise exception 'BAD_KEYS'; end if;
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth, device)
    values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_device, 60))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        device = excluded.device, last_seen_at = now(), failures = 0;
end; $$;

-- Al desactivar en un dispositivo o cerrar sesión.
create or replace function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

-- Al tocar una notificación: es la métrica de apertura.
create or replace function public.mark_notification_opened(p_key text)
returns void language sql security definer set search_path = '' as $$
  update public.notification_log set opened_at = coalesce(opened_at, now())
   where user_id = auth.uid() and key = p_key;
$$;

revoke all on function public.save_push_subscription(text, text, text, text),
  public.delete_push_subscription(text), public.mark_notification_opened(text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text),
  public.delete_push_subscription(text), public.mark_notification_opened(text) to authenticated;

commit;
