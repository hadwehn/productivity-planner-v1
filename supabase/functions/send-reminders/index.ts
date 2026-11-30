// Focus · Edge Function «send-reminders»: recordatorios push (Web Push) para cada usuario.
//
// Archivo único, listo para pegar en Supabase › Edge Functions › Deploy a new function › Via Editor
// (nombre: send-reminders). Ver docs/notificaciones-push.md, «Puesta en marcha».
//
// - La llama pg_cron cada 5 minutos con «Authorization: Bearer <CRON_SECRET>»: revisa a cada usuario
//   con al menos un dispositivo suscrito y envía lo que le toca a esa hora (su hora local).
// - La app la llama con la sesión del usuario y { test: true } para «Enviar uno de prueba».
// - En la configuración de la función, «Verify JWT» va APAGADO: el cron no manda un JWT; la protege
//   CRON_SECRET (y la sesión del usuario en la prueba, que se comprueba aquí).
//
// Secretos (Edge Functions › Secrets): VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, CRON_SECRET.
// Se generan en /herramientas/claves.html. SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY ya vienen dados.
//
// El cifrado de Web Push (RFC 8291 + RFC 8188) y la firma VAPID (RFC 8292) se hacen con Web Crypto,
// sin bibliotecas: así no depende de que una de Node funcione en el entorno de Supabase.
//
// Las reglas y el cifrado (entre las marcas NÚCLEO) son JavaScript puro: tests/reminders.test.js los
// extrae de este mismo archivo y los prueba con `npm test`. No poner tipos de TypeScript ahí dentro.

import { createClient } from 'npm:@supabase/supabase-js@2';

// ===== NÚCLEO (inicio) =====

// ——— Reglas: qué recordatorio le toca a un usuario ahora ———
const WINDOW = 30;          // minutos de tolerancia desde la hora pedida (el cron corre cada 5)
const AWAY_DAYS = 3;        // días sin abrir la app para el «regreso amable»
const COMEBACK_EVERY = 14;  // el regreso amable no se repite antes de estos días
const ACTIVE_MINUTES = 10;  // si guardó algo hace menos de esto, está usando la app: no se avisa
const DEFAULT_MORNING = '08:00';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const mins = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const inWindow = (now, at) => now >= at && now < at + WINDOW;
// Varía el texto según el día (siempre el mismo para la misma fecha) para que no se vuelva invisible.
const variant = date => date.split('-').reduce((n, x) => n * 31 + Number(x), 7);

const TEXTS = {
  morning: {
    title: ['Empieza tu día', 'Start your day'],
    body: [
      ['¿Cómo quieres vivir hoy? Un minuto para tu intención y tus prioridades.', 'How do you want to live today? One minute for your intention and priorities.'],
      ['Antes de que el día decida por ti: elige tu intención y tu foco.', 'Before the day decides for you: choose your intention and your focus.'],
      ['Un minuto para empezar con calma: tu intención y hasta 3 prioridades.', 'One minute to start calmly: your intention and up to 3 priorities.'],
    ],
  },
  evening: {
    title: ['Cierra tu día', 'Close your day'],
    body: [
      ['¿Cómo estuvo tu día? Un minuto para cerrarlo.', 'How was your day? One minute to close it.'],
      ['Antes de descansar: mira lo que hiciste y suelta lo que quedó.', 'Before you rest: look at what you did and let go of the rest.'],
      ['Cierra el día con una reflexión breve. Mañana empieza más liviano.', 'Close the day with a short reflection. Tomorrow starts lighter.'],
    ],
  },
  comeback: {
    title: ['Tu diario te espera', 'Your journal is waiting'],
    body: [['Empieza por hoy, sin ponerte al día.', 'Start with today, no need to catch up.']],
  },
};

/**
 * Recordatorios que corresponden ahora.
 * data: el diario del usuario (planner_states.data).
 * local: { date: 'AAAA-MM-DD', minutes: 0…1439 } en su zona horaria (ver localNow).
 * ctx: { now (ms), lastSeen (ms: última vez que abrió o guardó), updatedAt (ms: último guardado),
 *        comebackRecently (ya se envió un regreso amable en los últimos 14 días) }.
 * Como mucho dos al día (empezar y cerrar); nunca muestran lo que la persona escribió.
 */
export function dueReminders(data, local, ctx = {}) {
  const n = data?.cfg?.notify;
  if (!n || typeof n !== 'object') return [];
  const en = data.cfg.lang === 'en' ? 1 : 0;
  const note = (kind, extra) => {
    const t = TEXTS[kind], body = t.body[variant(local.date) % t.body.length];
    return { key: `${kind}:${local.date}`, kind, title: t.title[en], body: body[en], ...extra };
  };
  const now = ctx.now ?? Date.now();
  const morning = TIME.test(n.morning || '') ? mins(n.morning) : null;
  const evening = TIME.test(n.evening || '') ? mins(n.evening) : null;

  // Quien lleva días sin abrir la app no recibe los diarios: un solo aviso amable, a la hora de la
  // mañana, y no otro hasta 14 días después. Al volver, todo sigue como siempre.
  if (ctx.lastSeen && now - ctx.lastSeen >= AWAY_DAYS * 864e5) {
    if (n.comeback === false || ctx.comebackRecently) return [];
    if (!inWindow(local.minutes, morning ?? mins(DEFAULT_MORNING))) return [];
    return [note('comeback', { url: './index.html?go=today', ttl: 4 * 3600 })];
  }
  // Está usando la app en este momento: no se interrumpe.
  if (ctx.updatedAt && now - ctx.updatedAt < ACTIVE_MINUTES * 60000) return [];

  const closed = data.d?.[local.date]?.closed || {}, out = [];
  if (morning !== null && !closed.m && inWindow(local.minutes, morning))
    out.push(note('morning', { url: `./index.html?go=morning&d=${local.date}`, ttl: 2 * 3600 }));
  if (evening !== null && !closed.e && inWindow(local.minutes, evening))
    out.push(note('evening', { url: `./index.html?go=evening&d=${local.date}`, ttl: 3 * 3600 }));
  return out;
}

/** Fecha y minutos del día en la zona horaria del usuario. */
export function localNow(tz, now = new Date()) {
  let parts;
  try {
    parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
      timeZone: tz || 'America/Santiago', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(now).map(p => [p.type, p.value]));
  } catch { return localNow('America/Santiago', now); } // zona desconocida
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
}

// ——— Web Push con Web Crypto ———
const utf8 = new TextEncoder();
export const b64u = {
  enc: bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''),
  dec: text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - text.length % 4) % 4)), c => c.charCodeAt(0)),
};
const concat = (...parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
};
async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

/** Clave privada VAPID para firmar. publicKey: 65 bytes en base64url; privateKey: 32 bytes en base64url. */
export function vapidSigner(publicKey, privateKey) {
  const pub = b64u.dec(publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw Error('VAPID_PUBLIC_KEY no válida');
  const jwk = { kty: 'EC', crv: 'P-256', x: b64u.enc(pub.slice(1, 33)), y: b64u.enc(pub.slice(33)), d: privateKey, ext: true };
  return crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
}

/** Cabecera Authorization de VAPID (JWT ES256 válido 12 horas para el servicio de push del endpoint). */
export async function vapidAuth(endpoint, signer, publicKey, subject, now = Date.now()) {
  const part = obj => b64u.enc(utf8.encode(JSON.stringify(obj)));
  const unsigned = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: subject })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, signer, utf8.encode(unsigned)); // r‖s, como pide JWS
  return `vapid t=${unsigned}.${b64u.enc(signature)}, k=${publicKey}`;
}

/** Cifra el mensaje para un dispositivo (aes128gcm, un solo registro). p256dh y auth vienen de la suscripción. */
export async function encryptPush(payload, p256dh, auth) {
  const uaPublic = b64u.dec(p256dh), secret = b64u.dec(auth);
  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaKey = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, local.privateKey, 256));
  const ikm = await hkdf(secret, shared, concat(utf8.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, utf8.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, utf8.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const plain = concat(utf8.encode(payload), new Uint8Array([2])); // 2 = último registro, sin relleno
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, key, plain));
  const header = new Uint8Array(21 + asPublic.length);
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096); // tamaño de registro
  header[20] = asPublic.length;
  header.set(asPublic, 21);
  return concat(header, cipher);
}

// ===== NÚCLEO (fin) =====

const env = name => Deno.env.get(name) || '';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body, status = 200) => Response.json(body, { status, headers: CORS });
const db = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
let signer = null;

/** Envía un mensaje a un dispositivo. Devuelve el código HTTP del servicio de push (201 = recibido). */
async function pushTo(sub, message, ttl, urgency = 'normal') {
  signer ||= await vapidSigner(env('VAPID_PUBLIC_KEY'), env('VAPID_PRIVATE_KEY'));
  const res = await fetch(sub.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await vapidAuth(sub.endpoint, signer, env('VAPID_PUBLIC_KEY'), env('VAPID_SUBJECT')),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl),
      Urgency: urgency,
    },
    body: await encryptPush(JSON.stringify(message), sub.p256dh, sub.auth),
  });
  await res.body?.cancel();
  return res.status;
}

/** Envía a todos los dispositivos de una persona y limpia los que ya no existen. Devuelve cuántos recibieron. */
async function deliver(subs, message, ttl) {
  let sent = 0;
  for (const s of subs) {
    let status = 0;
    try { status = await pushTo(s, message, ttl); } catch (error) { console.error('push', error); }
    if (status >= 200 && status < 300) {
      sent++;
      await db.from('push_subscriptions').update({ last_success_at: new Date().toISOString(), failures: 0 }).eq('id', s.id);
    } else if (status === 404 || status === 410) {
      // Ícono borrado, permiso quitado o sesión cerrada en ese navegador: la suscripción ya no existe.
      await db.from('push_subscriptions').delete().eq('id', s.id);
    } else {
      console.error('push rechazado', status, new URL(s.endpoint).host);
      await db.from('push_subscriptions').update({ failures: (s.failures || 0) + 1 }).eq('id', s.id);
    }
  }
  return sent;
}

const byUser = rows => {
  const map = new Map();
  for (const r of rows) map.set(r.user_id, [...(map.get(r.user_id) || []), r]);
  return map;
};
const ms = value => (value ? new Date(value).getTime() : 0);

/** La corrida del cron: a cada usuario suscrito, lo que le toca ahora. */
async function runReminders() {
  const now = new Date();
  const { data: subs, error } = await db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth, last_seen_at, failures');
  if (error) throw error;
  const devices = byUser(subs || []), ids = [...devices.keys()];
  if (!ids.length) return { users: 0, sent: 0 };
  const { data: states, error: e1 } = await db.from('planner_states').select('user_id, data, updated_at').in('user_id', ids);
  if (e1) throw e1;
  const since = new Date(now.getTime() - COMEBACK_EVERY * 864e5).toISOString();
  const { data: recent, error: e2 } = await db.from('notification_log').select('user_id').eq('kind', 'comeback').gte('sent_at', since).in('user_id', ids);
  if (e2) throw e2;
  const comebackSent = new Set((recent || []).map(r => r.user_id));

  let sent = 0, due = 0;
  for (const { user_id, data, updated_at } of states || []) {
    const mine = devices.get(user_id);
    const ctx = {
      now: now.getTime(),
      updatedAt: ms(updated_at),
      lastSeen: Math.max(ms(updated_at), ...mine.map(s => ms(s.last_seen_at))),
      comebackRecently: comebackSent.has(user_id),
    };
    for (const note of dueReminders(data, localNow(data?.cfg?.tz, now), ctx)) {
      // El registro es el candado: si la fila ya existe, otra corrida ya lo envió.
      const { error: taken } = await db.from('notification_log').insert({ user_id, key: note.key, kind: note.kind });
      if (taken) continue;
      due++;
      sent += await deliver(mine, { title: note.title, body: note.body, url: note.url, tag: note.kind, key: note.key }, note.ttl);
    }
  }
  return { users: states?.length || 0, due, sent };
}

/** «Enviar uno de prueba» desde Ajustes: solo a los dispositivos de quien lo pide. */
async function sendTest(userId) {
  const { data: subs } = await db.from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth, failures').eq('user_id', userId);
  if (!subs?.length) return { devices: 0, sent: 0 };
  const { data: state } = await db.from('planner_states').select('data').eq('user_id', userId).maybeSingle();
  const en = state?.data?.cfg?.lang === 'en';
  const message = {
    title: 'Focus',
    body: en ? 'This is how your reminders will look.' : 'Así se verán tus recordatorios.',
    url: './index.html', tag: 'test', key: '',
  };
  return { devices: subs.length, sent: await deliver(subs, message, 600) };
}

Deno.serve(async req => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const missing = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'CRON_SECRET'].filter(k => !env(k));
  if (missing.length) return reply({ error: `Faltan secretos: ${missing.join(', ')}` }, 500);
  const auth = req.headers.get('authorization') || '';
  try {
    if (auth === `Bearer ${env('CRON_SECRET')}`) return reply(await runReminders());
    const body = await req.json().catch(() => ({}));
    if (body?.test && auth.startsWith('Bearer ')) {
      const { data, error } = await db.auth.getUser(auth.slice(7));
      if (error || !data?.user) return reply({ error: 'Sesión no válida' }, 401);
      return reply(await sendTest(data.user.id));
    }
    return reply({ error: 'No autorizado' }, 401);
  } catch (error) {
    console.error(error);
    return reply({ error: String(error?.message || error) }, 500);
  }
});
