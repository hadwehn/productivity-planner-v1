# Notificaciones push en Focus · guía paso a paso

Guía para agregar recordatorios **personalizados por usuario** (empezar el día, cerrar el día,
eventos de la agenda, revisión semanal…) con **Web Push** y **Supabase**, para la app tal como está
hoy: HTML + JS sin build, publicada en Vercel y usada como app en la pantalla de inicio.

> Estado: **implementado** (empezar y cerrar el día, más el regreso amable). Falta la puesta en
> marcha en Supabase (abajo). El resto de este documento es el plan original y queda como referencia;
> donde difiere, manda lo implementado y lo que dice esta sección.

## Puesta en marcha (todo desde el panel de Supabase, sin instalar nada)

1. **Claves.** Abrir `https://<la-app>/herramientas/claves.html`, escribir un correo de contacto y
   «Generar claves». Se generan en el navegador; nada se envía. Guardar la copia (.txt) en el gestor
   de contraseñas.
2. **Base de datos.** SQL Editor › pegar y ejecutar `sql/02-recordatorios.sql` (solo agrega tablas y
   funciones; no toca `planner_states`).
3. **Secretos.** Edge Functions › Secrets › pegar el bloque «Todo junto (.env)» de la página de claves
   (`VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`, `CRON_SECRET`).
4. **Función.** Edge Functions › Deploy a new function › Via Editor › nombre **`send-reminders`** ›
   pegar todo `supabase/functions/send-reminders/index.ts` › Deploy. Después, en los ajustes de la
   función, **apagar «Verify JWT»** (el reloj no manda un JWT; la protege `CRON_SECRET`).
5. **Reloj.** Database › Extensions › activar `pg_cron` y `pg_net`. SQL Editor › ejecutar el SQL del
   paso 4 de la página de claves (es `sql/03-recordatorios-reloj.sql` ya completo).
6. **App.** Pegar la línea `export const VAPID_PUBLIC_KEY = '…';` en `public/config.js` y subir.
   Mientras esté vacía, Ajustes › Recordatorios dice «aún no están configurados».
7. **Probar.** En el iPhone, abrir Focus **desde el ícono de inicio** › Ajustes › Recordatorios ›
   «Activar recordatorios» › «Enviar prueba». Para probar la regla sin esperar, poner como hora de
   «Empieza tu día» la actual + 5 minutos. Vigilar con las consultas al final de `sql/03-…sql`.

### Qué quedó decidido

| | |
|---|---|
| Empieza tu día | 8:00 por defecto; solo si ese día no se terminó «Empieza tu día». |
| Cierra tu día | 21:00 por defecto; solo si el día no se cerró. |
| Regreso amable | Tras 3 días sin abrir la app: un solo aviso a la hora de la mañana («Tu diario te espera. Empieza por hoy, sin ponerte al día.»). No se repite antes de 14 días. **Mientras alguien lleva 3+ días sin abrir, no recibe los diarios**: no insistimos con quien se alejó. |
| Quiénes | Todos (sin restricción de admin): hoy solo la usan los fundadores. |
| No interrumpir | Si guardó algo hace menos de 10 minutos, no se avisa (y si en esos 30 minutos termina el ritual, ya no llega). |
| Textos | 3 versiones por tipo, según el día; en inglés si la cuenta está en inglés. Nunca muestran lo escrito. |
| Preferencias | `cfg.notify = { morning, evening: 'HH:MM' \| null, comeback }` y `cfg.tz` (de la cuenta). La suscripción es de cada dispositivo («Desactivar aquí»). |
| «Abrió la app» | `push_subscriptions.last_seen_at` (se renueva al abrir o volver a la app, máx. 1 vez por hora) o el último guardado del diario, lo más reciente. |
| Cifrado | Web Push hecho con Web Crypto dentro de la función (sin `web-push`): probado contra la implementación de referencia `http_ece` y en `tests/reminders.test.js`. |

### Archivos

- `supabase/functions/send-reminders/index.ts`: la función completa (reglas + cifrado + envío). Las
  reglas están entre las marcas `NÚCLEO`; `npm test` las extrae de ahí y las prueba.
- `public/js/push.js`: Ajustes › Recordatorios, suscripción, mantenerla viva, abrir la tarjeta al
  tocar la notificación (`?go=morning|evening|today&d=…&n=…`) y marcarla como abierta.
- `public/sw.js`: recibe el push y abre la app (caché subida a `focus-app-v2`).
- `public/herramientas/claves.html`: genera las claves VAPID y el `CRON_SECRET`.
- `sql/02-recordatorios.sql`, `sql/03-recordatorios-reloj.sql`.

### Pendiente (no hecho a propósito)

- Pausa automática si se ignoran 5 seguidos (fase 6.4): necesita avisar en la app que se pausó.
- Horas de silencio (fase 6.5): hoy se respeta la hora que elija la persona.
- Eventos, revisión semanal y lo mejor del mes (fase 7): medir aperturas primero.

---

## 0. Lo que hay que saber antes de empezar

### Dónde funciona

| Dispositivo | ¿Recibe push? | Condición |
|---|---|---|
| iPhone / iPad con **iOS/iPadOS 16.4 o más** | Sí | **Solo si la app está agregada a la pantalla de inicio** y se abre desde ese ícono. En una pestaña de Safari o Chrome **no** hay push. |
| iPhone con Chrome, Edge, Firefox | Sí, igual que arriba | En iPhone todos los navegadores usan el motor de Safari: se agrega a inicio (menú Compartir) y el push llega a esa app instalada, no al navegador. |
| Android (Chrome, Edge, Samsung, Firefox) | Sí | Funciona incluso en la pestaña del navegador, sin instalar. |
| Computador (Chrome, Edge, Firefox, Safari en macOS 13+) | Sí | Con el navegador abierto o en segundo plano, según el sistema. |
| iOS 16.3 o menos | No | Mostrar «Actualiza tu iPhone para recibir recordatorios». |

**Lo que ya tiene Focus a favor:** `public/manifest.json` con `"display": "standalone"`, un service
worker propio (`public/sw.js`) y HTTPS en Vercel. Son los tres requisitos de iOS.

### Reglas de iOS que condicionan el diseño

1. **El permiso solo se puede pedir tras un toque del usuario** (un botón). Nunca al abrir la app.
   Si el usuario dice «No», iOS no vuelve a preguntar: habría que ir a Ajustes del iPhone.
2. **Cada push debe mostrar una notificación visible.** No existen push silenciosos en la web; si el
   service worker recibe un push y no muestra nada, iOS puede cortar la suscripción.
3. **Sin botones de acción** en la notificación (en iOS no se muestran). El toque abre la app.
4. Si el usuario **borra el ícono** de la pantalla de inicio, la suscripción muere. El servidor lo
   sabrá porque Apple responde `410 Gone` (ver paso 5.5).
5. Se puede poner un **número en el ícono** (`navigator.setAppBadge`), pero no lo recomiendo para
   Focus: un contador presiona, y la app quiere guiar sin presionar.

### Arquitectura en una imagen

```
 iPhone (app en inicio)                     Supabase                                 Apple / Google
 ┌──────────────────────┐   suscripción   ┌────────────────────────────┐
 │ Ajustes › «Activar   │ ──────────────▶ │ push_subscriptions (tabla) │
 │ recordatorios»       │   (RPC)         │                            │
 │                      │                 │ pg_cron cada 5 min ──┐     │
 │ sw.js: 'push' →      │                 │                      ▼     │   push cifrado   ┌──────────────┐
 │ showNotification()   │ ◀───────────────┼── Edge Function send-reminders ─────────────▶ │ web.push.    │
 │ 'notificationclick'  │                 │   1. lee planner_states (JSON de cada uno)   │ apple.com /  │
 │ → abre la tarjeta    │                 │   2. reglas: ¿le toca algo ahora?            │ fcm.google…  │
 └──────────────────────┘                 │   3. notification_log (no repetir)           └──────────────┘
                                          │   4. envía con claves VAPID                  │
                                          └────────────────────────────┘
```

La decisión de **a quién y qué** notificar la toma el servidor cada 5 minutos, leyendo el diario
de cada usuario (que ya está en `planner_states`). El teléfono no necesita estar abierto.

---

## Fase 1 · Claves VAPID y preferencias

### 1.1 Generar las claves VAPID (una sola vez)

Las claves identifican a Focus ante Apple y Google. En cualquier computador con Node:

```bash
npx web-push generate-vapid-keys
```

Da dos valores:

- **Clave pública** → va en `public/config.js` (es pública, como la clave publishable de Supabase):
  ```js
  export const VAPID_PUBLIC_KEY = 'BOr…';
  ```
- **Clave privada** → **nunca** al repositorio. Va como secreto de Supabase (paso 4.2).

Guardar ambas en el gestor de contraseñas de los fundadores. Si se pierde la privada hay que generar
otras y todos los usuarios deben volver a activar los recordatorios.

### 1.2 Preferencias del usuario en `cfg` (son de la cuenta)

Según CLAUDE.md, las preferencias de la cuenta van en `cfg` y todo campo nuevo se valida en
`checkedState` con prueba. Propuesta:

```js
cfg.tz = 'America/Santiago';            // zona horaria, se toma del dispositivo al activar
cfg.notify = {
  on: true,                              // interruptor general
  morning: '08:00',                      // «Empieza tu día» (null = apagado)
  evening: '21:30',                      // «Cierra tu día» (null = apagado)
  events: 15,                            // minutos antes de un evento con hora (null = apagado)
  week: true,                            // revisión semanal (domingo)
  month: true,                           // lo mejor del mes (último día)
  details: false,                        // ¿mostrar el nombre del evento en la pantalla bloqueada?
};
```

- `tz`: `Intl.DateTimeFormat().resolvedOptions().timeZone`. Se actualiza cada vez que se abre la
  app (si alguien viaja, los recordatorios siguen su hora local).
- Validación en `checkedState`: horas con `/^([01]\d|2[0-3]):[0-5]\d$/`, `events` entero 5–120 o
  `null`, booleanos, `tz` texto de hasta 64 caracteres. Más prueba en `tests/unit.mjs`.
- **Por defecto solo mañana y noche encendidas.** Lo demás, apagado hasta que el usuario lo pida.

---

## Fase 2 · Base de datos (`sql/02-notificaciones.sql`, aditivo)

Regla del proyecto: **no reejecutar `01-schema.sql`**. Este archivo es nuevo y solo agrega.

```sql
-- Ejecutar UNA VEZ en SQL Editor. Solo agrega; no toca planner_states.
begin;

-- Una fila por dispositivo suscrito (un usuario puede tener iPhone + computador).
create table public.push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  device text,                                  -- «iPhone», «Mac · Chrome»… (para Ajustes)
  kind text not null default 'web' check (kind in ('web','apns','fcm')),  -- 'apns'/'fcm' al llegar a la App Store
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failures integer not null default 0
);
create index on public.push_subscriptions(user_id);

-- Qué se envió, para no repetir y para medir (sin leer contenido).
create table public.notification_log (
  user_id uuid not null references auth.users(id) on delete cascade,
  key text not null,                            -- 'morning:2026-11-29', 'event:2026-11-29:0'
  kind text not null,                           -- 'morning' | 'evening' | 'event' | …
  sent_at timestamptz not null default now(),
  opened_at timestamptz,
  primary key (user_id, key)
);

alter table public.push_subscriptions enable row level security;
alter table public.notification_log enable row level security;
revoke all on public.push_subscriptions, public.notification_log from anon, authenticated;
-- Sin acceso directo desde la app: solo las RPC de abajo (como save_planner).

create function public.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_device text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'AUTH_REQUIRED' using errcode = '42501'; end if;
  if length(p_endpoint) > 1000 or p_endpoint !~ '^https://' then raise exception 'BAD_ENDPOINT'; end if;
  insert into public.push_subscriptions(user_id, endpoint, p256dh, auth, device)
    values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(p_device, 60))
  on conflict (endpoint) do update
    set user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth,
        device = excluded.device, failures = 0;
end; $$;

create function public.delete_push_subscription(p_endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid();
$$;

create function public.mark_notification_opened(p_key text)
returns void language sql security definer set search_path = '' as $$
  update public.notification_log set opened_at = coalesce(opened_at, now())
   where user_id = auth.uid() and key = p_key;
$$;

revoke all on function public.save_push_subscription(text,text,text,text),
  public.delete_push_subscription(text), public.mark_notification_opened(text) from public, anon;
grant execute on function public.save_push_subscription(text,text,text,text),
  public.delete_push_subscription(text), public.mark_notification_opened(text) to authenticated;

commit;
```

Activar las extensiones (Dashboard › Database › Extensions): **`pg_cron`** y **`pg_net`**.

---

## Fase 3 · La app: suscribirse, recibir y abrir

### 3.1 Service worker (`public/sw.js`): recibir y tocar

Agregar al final de `sw.js` (no toca la copia sin conexión que ya hace):

```js
// ——— Notificaciones ———
// Cada push trae { title, body, url, tag, key }. Siempre se muestra algo (iOS lo exige).
self.addEventListener('push', event => {
  let data = {};
  try { data = event.data?.json() || {}; } catch { /* push sin contenido válido */ }
  const title = data.title || 'Focus';
  event.waitUntil(self.registration.showNotification(title, {
    body: data.body || '',
    icon: 'icons/estoico-productivity-icon.png',
    badge: 'icons/estoico-productivity-icon.png',
    tag: data.tag || data.key,          // la nueva reemplaza a la vieja del mismo tipo
    data: { url: data.url || './index.html', key: data.key },
  }));
});

// Tocar la notificación: si la app ya está abierta, se lleva ahí; si no, se abre.
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const { url, key } = event.notification.data || {};
  const target = new URL(url || './index.html', self.registration.scope);
  if (key) target.searchParams.set('n', key);
  event.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const win = wins.find(w => new URL(w.url).origin === target.origin);
    if (win) { await win.focus(); win.postMessage({ type: 'open', url: target.href }); return; }
    await self.clients.openWindow(target.href);
  })());
});
```

Después de cambiar `sw.js`, subir `CACHE = 'focus-app-v2'` para que los teléfonos tomen la versión nueva.

### 3.2 Enlaces profundos: qué abre cada notificación

Cada notificación lleva una URL con lo que debe mostrar, por ejemplo:

| Notificación | URL |
|---|---|
| Empieza tu día | `./index.html?go=morning&d=2026-11-29` |
| Cierra tu día | `./index.html?go=evening&d=2026-11-29` |
| Evento | `./index.html?go=day&d=2026-11-29` |
| Revisión semanal | `./index.html?go=review&w=2026-11-23` |
| Lo mejor del mes | `./index.html?go=monthbest&m=2026-11` |

En `app.js`, al terminar de cargar el diario (después de `render(true)` en `loadUser`) y al recibir el
mensaje `open` del service worker:

1. Leer `URLSearchParams`. Para `morning`/`evening`: `U.tab='today'`, `U.date=d`,
   `U.foldsFor.today=d`, abrir la tarjeta (`U.morning`/`U.evening = true`) y `focusRitual(...)`.
   Para `review` y `monthbest`: reutilizar las acciones `reviewnow` y `monthbest` que ya existen.
2. Si viene `n`, llamar a la RPC `mark_notification_opened(n)` (es la métrica de apertura).
3. Limpiar la URL: `history.replaceState(null, '', location.pathname)`.

### 3.3 Activar en Ajustes (el único lugar donde se pide permiso)

Nueva sección **«Recordatorios»** en la hoja de Ajustes (`index.html`). Tiene tres estados posibles:

**A. iPhone sin instalar** (`navigator.standalone !== true` y es iOS): no se puede pedir permiso.
Mostrar: «Para recibir recordatorios, agrega Focus a tu pantalla de inicio: toca Compartir ›
Agregar a inicio, y ábrelo desde ese ícono». Con un dibujo simple de los dos pasos.

**B. Se puede activar** (`'PushManager' in window` y permiso `default`): un botón **«Activar
recordatorios»**. Al tocarlo, en ese mismo toque:

```js
async function enablePush() {
  const permission = await Notification.requestPermission();      // debe ir dentro del toque
  if (permission !== 'granted') return showDenied();
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlB64ToUint8Array(VAPID_PUBLIC_KEY),
  });
  const { endpoint, keys } = sub.toJSON();
  await client.rpc('save_push_subscription', {
    p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_device: deviceName(),
  });
  S.cfg.tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
  S.cfg.notify = S.cfg.notify || { on: true, morning: '08:00', evening: '21:30', events: null, week: true, month: false, details: false };
  save();
}
const urlB64ToUint8Array = b64 => {
  const pad = '='.repeat((4 - b64.length % 4) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
};
```

**C. Activados**: interruptores por tipo («Empieza tu día · 08:00», «Cierra tu día · 21:30»,
«Eventos · 15 min antes», «Revisión semanal», «Lo mejor del mes»), con la hora editable, la opción
«Mostrar el nombre del evento en la pantalla bloqueada», y **«Enviar una de prueba»** (llama a la
Edge Function con `{ test: true }`).

Si el permiso está en `denied`: «Los recordatorios están bloqueados. Actívalos en Ajustes del
iPhone › Notificaciones › Focus».

### 3.4 Mantener la suscripción viva

Cada vez que se abre la app (en `loadUser`, sin pedir nada):

```js
const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
if (sub && Notification.permission === 'granted') { /* save_push_subscription(sub) otra vez */ }
```

Así, si el navegador renovó el endpoint, el servidor lo tiene. También se actualiza `cfg.tz`.
Al **cerrar sesión**: `delete_push_subscription(endpoint)` y `sub.unsubscribe()`. Si no, el
teléfono seguiría recibiendo los recordatorios de la cuenta anterior.

### 3.5 Política de seguridad (`vercel.json`)

No hay que agregar dominios: la suscripción la gestiona el navegador y la app solo habla con
`*.supabase.co`, que ya está en `connect-src`. Los dominios de Apple y Google los contacta el
servidor, no la página.

---

## Fase 4 · El servidor: Edge Function `send-reminders`

### 4.1 Estructura en el repositorio

```
supabase/
  functions/
    send-reminders/index.ts      ← recorre usuarios, decide y envía
    _shared/rules.js             ← reglas puras: (estado, ahora) → notificaciones que tocan
```

`rules.js` es **JavaScript puro, sin dependencias**, igual que `tasks.js`. Así se prueba con
`npm test` (importarlo desde `tests/unit.mjs`) y lo usa la Edge Function (Deno importa `.js`).

### 4.2 Secretos (nunca en el repositorio)

```bash
npx supabase login
npx supabase link --project-ref <ref-del-proyecto>
npx supabase secrets set VAPID_PUBLIC_KEY=BOr… VAPID_PRIVATE_KEY=… VAPID_SUBJECT=mailto:<correo-de-contacto>
npx supabase secrets set CRON_SECRET=$(openssl rand -hex 32)
```

`SUPABASE_URL` y `SUPABASE_SERVICE_ROLE_KEY` ya existen dentro de las Edge Functions. La clave
*service role* salta RLS: **solo se usa en el servidor**, jamás en `public/`.

### 4.3 Reglas puras (`_shared/rules.js`)

La función recibe el diario de un usuario y la hora local, y devuelve lo que corresponde **ahora**.
Ventana de 30 minutos desde la hora pedida: si el cron se atrasa unos minutos, igual se envía, y el
registro (`notification_log`) impide repetir.

```js
// Reglas de recordatorios. Sin dependencias: se prueban con npm test y las usa la Edge Function.
const WINDOW = 30; // minutos de tolerancia desde la hora pedida
const mins = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const inWindow = (now, at) => now >= at && now < at + WINDOW;
const clean = v => String(v || '').trim();

/** local = { date: 'AAAA-MM-DD', minutes: 0…1439, weekday: 0 (lun)…6 (dom), lastDayOfMonth, monday } */
export function dueNotifications(data, local) {
  const n = data.cfg?.notify, out = [];
  if (!n?.on) return out;
  const day = data.d?.[local.date] || {}, closed = day.closed || {};

  // 1. Empieza tu día: a su hora, si no lo ha terminado.
  if (n.morning && !closed.m && inWindow(local.minutes, mins(n.morning)))
    out.push({ key: `morning:${local.date}`, kind: 'morning',
      title: 'Empieza tu día', body: '¿Cómo quieres vivir hoy? Un minuto para tu intención y tus prioridades.',
      url: `./index.html?go=morning&d=${local.date}`, ttl: 2 * 3600 });

  // 2. Cierra tu día: a su hora, si no lo cerró.
  if (n.evening && !closed.e && inWindow(local.minutes, mins(n.evening)))
    out.push({ key: `evening:${local.date}`, kind: 'evening',
      title: 'Cierra tu día', body: '¿Cómo estuvo tu día? Un minuto para cerrarlo.',
      url: `./index.html?go=evening&d=${local.date}`, ttl: 3 * 3600 });

  // 3. Eventos con hora: N minutos antes.
  if (n.events) (data.ev?.[local.date] || []).forEach((e, i) => {
    if (!e?.h || !clean(e.t)) return;
    if (inWindow(local.minutes, mins(e.h) - n.events))
      out.push({ key: `event:${local.date}:${i}:${e.h}`, kind: 'event',
        title: n.details ? clean(e.t) : 'Tienes un evento',
        body: `A las ${e.h}`, url: `./index.html?go=day&d=${local.date}`, ttl: n.events * 60, urgency: 'high' });
  });

  // 4. Revisión semanal: domingo a las 18:00, si la semana no está cerrada.
  if (n.week && local.weekday === 6 && !data.w?.[local.monday]?.closed && inWindow(local.minutes, 18 * 60))
    out.push({ key: `week:${local.monday}`, kind: 'week',
      title: 'Tu semana termina', body: 'Ciérrala en 2 minutos: mira lo que lograste y qué cambias.',
      url: `./index.html?go=review&w=${local.monday}`, ttl: 6 * 3600 });

  // 5. Lo mejor del mes: último día a las 19:00, si está vacío.
  const ym = local.date.slice(0, 7);
  if (n.month && local.lastDayOfMonth && !Object.values(data.m?.[ym]?.h || {}).some(clean) && inWindow(local.minutes, 19 * 60))
    out.push({ key: `month:${ym}`, kind: 'month',
      title: 'Se termina el mes', body: '¿Qué fue lo mejor? Anótalo antes de que se te olvide.',
      url: `./index.html?go=monthbest&m=${ym}`, ttl: 12 * 3600 });

  return limitPerDay(out);
}

/** Tope de 2 recordatorios de rituales por día (los eventos no cuentan: el usuario los pidió). */
function limitPerDay(list) { return list; } // ver fase 6: se completa con el registro del día
```

### 4.4 Hora local de cada usuario

```ts
function localNow(tz: string, now = new Date()) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23',
  }).formatToParts(now).map(p => [p.type, p.value]));
  const date = `${parts.year}-${parts.month}-${parts.day}`;
  const weekday = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(parts.weekday);
  const d = new Date(`${date}T12:00:00Z`);
  const monday = new Date(d.getTime() - weekday * 864e5).toISOString().slice(0, 10);
  const tomorrow = new Date(d.getTime() + 864e5).toISOString().slice(0, 10);
  return { date, minutes: +parts.hour * 60 + +parts.minute, weekday, monday,
           lastDayOfMonth: tomorrow.slice(0, 7) !== date.slice(0, 7) };
}
```

### 4.5 La Edge Function (`send-reminders/index.ts`)

```ts
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';
import { dueNotifications } from '../_shared/rules.js';

webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT')!, Deno.env.get('VAPID_PUBLIC_KEY')!, Deno.env.get('VAPID_PRIVATE_KEY')!);
const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async req => {
  // Solo el cron (o una prueba firmada) puede llamarla.
  if (req.headers.get('authorization') !== `Bearer ${Deno.env.get('CRON_SECRET')}`) return new Response('no', { status: 401 });

  // Usuarios con al menos un dispositivo suscrito, con su diario.
  const { data: subs } = await db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth');
  const byUser = Map.groupBy(subs ?? [], s => s.user_id);
  const { data: states } = await db.from('planner_states').select('user_id, data').in('user_id', [...byUser.keys()]);

  let sent = 0;
  for (const { user_id, data } of states ?? []) {
    const local = localNow(data.cfg?.tz || 'America/Santiago');
    for (const note of dueNotifications(data, local)) {
      // El registro es el candado: si la fila ya existe, otra corrida ya la envió.
      const { error } = await db.from('notification_log').insert({ user_id, key: note.key, kind: note.kind });
      if (error) continue; // duplicada (clave primaria) → no repetir
      for (const s of byUser.get(user_id)!) {
        try {
          await webpush.sendNotification(
            { endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } },
            JSON.stringify({ title: note.title, body: note.body, url: note.url, tag: note.kind, key: note.key }),
            { TTL: note.ttl, urgency: note.urgency || 'normal' });
          await db.from('push_subscriptions').update({ last_success_at: new Date().toISOString(), failures: 0 }).eq('id', s.id);
          sent++;
        } catch (e) {
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410) await db.from('push_subscriptions').delete().eq('id', s.id); // ya no existe
          else await db.from('push_subscriptions').update({ failures: 1 }).eq('id', s.id);
        }
      }
    }
  }
  return Response.json({ users: states?.length ?? 0, sent });
});
```

Notas:

- **Biblioteca**: `npm:web-push` es la estándar. Si diera problemas en el runtime de Deno de
  Supabase, la alternativa nativa es `jsr:@negrel/webpush`. Probarlo en la fase 4.6 antes de seguir.
- **`TTL`** corto: si el teléfono estaba apagado, un «Empieza tu día» no debe llegar a las 3 de la
  tarde. Pasado el TTL, Apple/Google lo descartan.
- **Escala**: con 15 usuarios no hace falta más. Pasados los ~2.000, conviene procesar por tandas o
  filtrar en SQL a quienes tienen una hora dentro de la ventana actual.

Desplegar:

```bash
npx supabase functions deploy send-reminders --no-verify-jwt
```

(`--no-verify-jwt` porque la protege `CRON_SECRET`, no la sesión de un usuario.)

### 4.6 Primera prueba manual

```bash
curl -X POST "https://<ref>.supabase.co/functions/v1/send-reminders" \
  -H "Authorization: Bearer <CRON_SECRET>"
```

Para probar sin esperar a la hora: poner en `cfg.notify.morning` la hora actual + 2 minutos en la
propia cuenta, y llamar a la función. Debe llegar al iPhone y quedar la fila en `notification_log`.

---

## Fase 5 · El reloj: pg_cron cada 5 minutos

### 5.1 Guardar la URL y el secreto en Vault (SQL Editor)

```sql
select vault.create_secret('https://<ref>.supabase.co', 'project_url');
select vault.create_secret('<el mismo CRON_SECRET>', 'cron_secret');
```

### 5.2 Programar

```sql
select cron.schedule('focus-recordatorios', '*/5 * * * *', $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url') || '/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000);
$$);
```

### 5.3 Vigilar

```sql
select * from cron.job_run_details order by start_time desc limit 20;   -- ¿corre el cron?
select * from net._http_response order by created desc limit 20;        -- ¿respondió la función?
select kind, count(*), count(opened_at) from notification_log
  where sent_at > now() - interval '7 days' group by kind;              -- enviadas vs. abiertas
```

### 5.4 Pausar o quitar

```sql
select cron.unschedule('focus-recordatorios');
```

### 5.5 Limpieza automática

Ya está en la función: un `404/410` de Apple o Google borra la suscripción (ícono borrado, permiso
quitado). Opcional: un cron semanal que borre filas de `notification_log` de más de 90 días.

---

## Fase 6 · Que no molesten (lo más importante)

Un recordatorio que molesta hace que la gente quite el permiso, y en iOS **no se puede volver a
pedir**. Reglas para implementar en `rules.js` y en la función:

1. **Máximo 2 recordatorios de rituales por día** (mañana y noche). Los eventos no cuentan: los
   pidió el usuario para algo concreto.
2. **No avisar lo que ya hizo**: si terminó «Empieza tu día», no hay recordatorio de mañana; si ya
   cerró la semana, no hay revisión. (Las reglas leen `closed`, `w.closed`, etc.)
3. **No avisar si está usando la app**: si `planner_states.updated_at` cambió en los últimos 10
   minutos, saltarse el recordatorio de ritual. Ya está ahí, no necesita nada nuevo.
4. **Pausa sola si los ignora**: si los últimos 5 de un tipo no se abrieron (`opened_at` nulo),
   dejar de enviar ese tipo y mostrar en la app una vez: «Pausamos el recordatorio de la noche
   porque no lo estabas usando. ¿Lo reactivamos?».
5. **Horas de silencio**: nunca entre 22:30 y 7:00 hora local, salvo un evento pedido.
6. **Tono**: guiar, no presionar (como los puntos de aviso de la app). Sin «¡No pierdas tu
   racha!», sin signos de exclamación, sin culpa. Variar el texto (3–4 versiones por tipo) para
   que no se vuelva invisible.
7. **Privacidad en la pantalla bloqueada**: nunca mostrar lo escrito en el diario. Los nombres de
   eventos, solo si el usuario activa «Mostrar detalles».

---

## Fase 7 · Ideas de notificaciones, de más a menos valiosa

| # | Notificación | Cuándo | Condición | Texto (ejemplo) | Abre | Por defecto |
|---|---|---|---|---|---|---|
| 1 | **Empieza tu día** | Hora elegida (08:00) | No terminó «Empieza tu día» | «¿Cómo quieres vivir hoy? Un minuto para tu intención y tus prioridades.» | Empieza tu día | **Sí** |
| 2 | **Cierra tu día** | Hora elegida (21:30) | No cerró el día | «¿Cómo estuvo tu día? Un minuto para cerrarlo.» | Cierra tu día | **Sí** |
| 3 | **Evento próximo** | N min antes (15) | Evento con hora | «Reunión con el equipo · a las 15:00» (o «Tienes un evento») | El día | No |
| 4 | **Agenda del día** | Junto con «Empieza tu día» | Hay eventos hoy | Se suma al texto: «…Hoy tienes 2 eventos.» | Empieza tu día | Con #1 |
| 5 | **Revisión semanal** | Domingo 18:00 | Semana sin cerrar | «Tu semana termina. Ciérrala en 2 minutos.» | Revisión semanal | Sí |
| 6 | **Elige tu foco de la semana** | Lunes, con «Empieza tu día» | Sin foco de la semana | Se suma: «…y elige el foco de tu semana.» | Plan › Semana | Con #1 |
| 7 | **Lo mejor del mes** | Último día 19:00 | «Lo mejor del mes» vacío | «Se termina noviembre. ¿Qué fue lo mejor?» | Lo mejor del mes | No |
| 8 | **Lo que dejaste para el lunes** | Lunes, con «Empieza tu día» | Pasó tareas al lunes | Se suma: «…Tienes 3 tareas que dejaste del viernes.» | Hoy | Con #1 |
| 9 | **Un regreso amable** | Tras 3 días sin abrir | Ninguna actividad | «Tu diario te espera. Empieza por hoy, sin ponerte al día.» Una vez; no se repite en 14 días. | Hoy | Sí |
| 10 | **Resumen que devuelve** | Domingo, en la revisión | Hay datos de la semana | «Esta semana cerraste 5 días y cumpliste 3 de 5 prioridades.» | Revisión semanal | Con #5 |
| 11 | **Recordatorio de un hábito** | Hora propia del hábito | No marcado hoy | «Hora de: caminar 20 minutos.» Requiere `h.remind` ('HH:MM') en el editor de hábitos. | Hábitos | No |

**Recomendación para la prueba con usuarios:** lanzar solo **#1, #2 y #9**, más #3 para quien lo
active. Medir aperturas por tipo durante dos semanas y recién ahí sumar las demás. Las #4, #6, #8 y
#10 no son notificaciones nuevas: enriquecen el texto de #1 y #5, así no suman interrupciones.

Ideas que **no** recomiendo: avisar «racha en riesgo» (presiona, va contra el tono de Focus),
números en el ícono, más de un recordatorio por ritual, y notificaciones de marketing o novedades.

---

## Fase 8 · Pruebas antes de abrirlo a los 15 usuarios

1. **`npm test`**: pruebas de `rules.js` para cada regla (hora exacta, dentro y fuera de la ventana,
   ya terminado, apagado, zona horaria distinta, último día del mes, domingo) y de la validación de
   `cfg.notify` en `checkedState`.
2. **Computador (Chrome)**: activar, recibir la de prueba, tocarla con la app abierta y cerrada.
3. **iPhone con iOS 16.4+**:
   - En Safari (sin instalar) Ajustes muestra «Agrega Focus a tu pantalla de inicio».
   - Instalada: activar, aceptar el permiso, recibir la de prueba con el teléfono bloqueado.
   - Tocar la notificación abre la tarjeta correcta (con la app cerrada y con la app abierta).
   - Borrar el ícono → la siguiente corrida borra la suscripción (`410`).
   - Cerrar sesión → no llegan más.
4. **Android (Chrome)**: lo mismo, sin instalar.
5. **Dos dispositivos de la misma cuenta**: llega a ambos, una sola vez cada uno.
6. **Zona horaria**: cambiar la del iPhone y ver que la hora sigue a la local.

Recomendado: un **segundo proyecto de Supabase de pruebas** (gratis) para no tocar los datos reales
mientras se ajusta el cron.

---

## Fase 9 · Lanzamiento

1. Subir la fase 3 (app) **con el botón oculto** para todos menos los fundadores (por ejemplo, solo
   si `app_roles` es admin). Los fundadores lo usan una semana.
2. Abrirlo a los 15 usuarios. En la bienvenida nueva, después del primer cierre del día, invitar:
   «¿Quieres que te recordemos empezar y cerrar el día?» → mismo flujo de la fase 3.3. Pedirlo
   **después** de que vivan el ciclo, no al entrar.
3. Revisar cada semana la consulta de la fase 5.3: % de aperturas por tipo y cuántos quitan el permiso.

---

## Costos y límites

- **Supabase gratis**: Edge Functions hasta 500.000 invocaciones al mes. Un cron cada 5 minutos son
  ~8.600 al mes. `pg_cron` y `pg_net` están incluidos.
- **Web Push**: gratis (Apple y Google no cobran por el envío).
- **Tamaño**: el mensaje cifrado debe pesar menos de ~4 KB. Con título y texto cortos sobra.

## Cuando llegue la App Store

Con Capacitor, el push pasa a ser nativo (APNs en iPhone, FCM en Android). **Lo que se reutiliza
tal cual**: las reglas (`rules.js`), el registro (`notification_log`), las preferencias
(`cfg.notify`), el cron y los enlaces profundos. **Lo que cambia**: la forma de suscribirse (token
nativo en vez de `pushManager`) y el envío (APNs/FCM en vez de `web-push`). Por eso conviene
guardar en `push_subscriptions` una columna `kind` (`'web' | 'apns' | 'fcm'`) desde el principio.

## Orden sugerido de trabajo

| Fase | Qué | Esfuerzo aprox. |
|---|---|---|
| 1–2 | Claves, preferencias en `cfg`, SQL | ½ día |
| 3 | Service worker, Ajustes, enlaces profundos | 1 día |
| 4–5 | Edge Function, reglas #1 y #2, cron | 1 día |
| 6 | Reglas anti-molestia y pausa automática | ½ día |
| 7 | #3 (eventos) y #9 (regreso amable) | ½ día |
| 8 | Pruebas en iPhone, Android y computador | ½–1 día |
