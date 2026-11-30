// Pruebas de los recordatorios: reglas y cifrado de Web Push. Se toman del mismo archivo de la Edge
// Function (lo que está entre las marcas NÚCLEO), así lo probado es exactamente lo que se pega en Supabase.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const src = readFileSync(new URL('../supabase/functions/send-reminders/index.ts', import.meta.url), 'utf8');
const core = src.slice(src.indexOf('// ===== NÚCLEO (inicio)'), src.indexOf('// ===== NÚCLEO (fin)'));
const { dueReminders, localNow, encryptPush, vapidSigner, vapidAuth, b64u } = await import(`data:text/javascript;base64,${Buffer.from(core).toString('base64')}`);

const DAY = '2026-11-30';
const NOW = Date.parse('2026-11-30T12:00:00Z');
const data = (notify = { morning: '08:00', evening: '21:00', comeback: true }, extra = {}) => ({ cfg: { notify, ...extra.cfg }, d: extra.d || {} });
const at = (hhmm, date = DAY) => ({ date, minutes: Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)) });
const kinds = list => list.map(n => n.kind);
const recent = { now: NOW, lastSeen: NOW - 3600e3, updatedAt: NOW - 3600e3 };

test('empieza tu día: a su hora y durante 30 minutos, no antes ni después', () => {
  assert.deepEqual(kinds(dueReminders(data(), at('07:59'), recent)), []);
  assert.deepEqual(kinds(dueReminders(data(), at('08:00'), recent)), ['morning']);
  assert.deepEqual(kinds(dueReminders(data(), at('08:29'), recent)), ['morning']);
  assert.deepEqual(kinds(dueReminders(data(), at('08:30'), recent)), []);
  const [n] = dueReminders(data(), at('08:05'), recent);
  assert.equal(n.key, `morning:${DAY}`);
  assert.equal(n.title, 'Empieza tu día');
  assert.equal(n.url, `./index.html?go=morning&d=${DAY}`);
});

test('cierra tu día a las 21:00 y en inglés si la cuenta está en inglés', () => {
  assert.deepEqual(kinds(dueReminders(data(), at('21:10'), recent)), ['evening']);
  const [n] = dueReminders(data(undefined, { cfg: { lang: 'en' } }), at('21:10'), recent);
  assert.equal(n.title, 'Close your day');
  assert.ok(!/[¿¡]/.test(n.body));
});

test('no avisa lo ya hecho, lo apagado ni sin preferencias', () => {
  assert.deepEqual(dueReminders(data(undefined, { d: { [DAY]: { closed: { m: true } } } }), at('08:05'), recent), []);
  assert.deepEqual(dueReminders(data(undefined, { d: { [DAY]: { closed: { e: true } } } }), at('21:05'), recent), []);
  assert.deepEqual(dueReminders(data({ morning: null, evening: '21:00' }), at('08:05'), recent), []);
  assert.deepEqual(dueReminders({ cfg: {}, d: {} }, at('08:05'), recent), []);
  assert.deepEqual(dueReminders(data({ morning: '7:5' }), at('07:05'), recent), [], 'hora mal escrita');
});

test('no interrumpe a quien está usando la app (guardó hace menos de 10 minutos)', () => {
  assert.deepEqual(dueReminders(data(), at('08:05'), { ...recent, updatedAt: NOW - 5 * 60e3 }), []);
  assert.deepEqual(kinds(dueReminders(data(), at('08:05'), { ...recent, updatedAt: NOW - 11 * 60e3 })), ['morning']);
});

test('regreso amable: tras 3 días sin abrir, uno solo a la hora de la mañana, y reemplaza a los diarios', () => {
  const away = { now: NOW, lastSeen: NOW - 3 * 864e5, updatedAt: NOW - 5 * 864e5 };
  const [n, ...rest] = dueReminders(data(), at('08:10'), away);
  assert.equal(n.kind, 'comeback');
  assert.equal(n.key, `comeback:${DAY}`);
  assert.equal(n.url, './index.html?go=today');
  assert.equal(rest.length, 0);
  assert.deepEqual(dueReminders(data(), at('21:05'), away), [], 'sin cierre del día mientras está lejos');
  assert.deepEqual(dueReminders(data(), at('08:10'), { ...away, comebackRecently: true }), [], 'no se repite antes de 14 días');
  assert.deepEqual(dueReminders(data({ morning: '08:00', evening: '21:00', comeback: false }), at('08:10'), away), [], 'apagado');
  assert.deepEqual(kinds(dueReminders(data({ morning: null, evening: '21:00' }), at('08:10'), away)), ['comeback'], 'sin hora de mañana: a las 8:00');
  assert.deepEqual(kinds(dueReminders(data(), at('08:10'), { ...away, lastSeen: NOW - 2.9 * 864e5 })), ['morning'], 'menos de 3 días');
});

test('el texto varía según el día pero es el mismo para la misma fecha', () => {
  const bodies = new Set(['2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03'].map(d => dueReminders(data(), at('08:05', d), recent)[0].body));
  assert.ok(bodies.size > 1);
  assert.equal(dueReminders(data(), at('08:05'), recent)[0].body, dueReminders(data(), at('08:05'), recent)[0].body);
});

test('hora local según la zona horaria del usuario', () => {
  const now = new Date('2026-11-30T11:05:00Z');
  assert.deepEqual(localNow('America/Santiago', now), { date: '2026-11-30', minutes: 8 * 60 + 5 }); // verano: UTC−3
  assert.deepEqual(localNow('Europe/Madrid', now), { date: '2026-11-30', minutes: 12 * 60 + 5 });
  assert.deepEqual(localNow('Pacific/Auckland', now), { date: '2026-12-01', minutes: 5 });
  assert.deepEqual(localNow('No/Existe', now), localNow('America/Santiago', now));
});

// ——— Cifrado: se descifra como lo haría el navegador (RFC 8291) ———
async function hkdf(salt, ikm, info, length) {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}
const cat = (...p) => Uint8Array.from(p.flatMap(x => [...x]));

test('el mensaje cifrado lo descifra el dispositivo con su clave', async () => {
  const ua = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', ua.publicKey));
  const secret = crypto.getRandomValues(new Uint8Array(16));
  const message = JSON.stringify({ title: 'Cierra tu día', body: '¿Cómo estuvo tu día? ✓' });
  const body = await encryptPush(message, b64u.enc(uaPublic), b64u.enc(secret));

  const salt = body.slice(0, 16), rs = new DataView(body.buffer).getUint32(16), len = body[20];
  const asPublic = body.slice(21, 21 + len), cipher = body.slice(21 + len);
  assert.equal(rs, 4096);
  const asKey = await crypto.subtle.importKey('raw', asPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, ua.privateKey, 256));
  const enc = new TextEncoder();
  const ikm = await hkdf(secret, shared, cat(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const key = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['decrypt']);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, key, cipher));
  assert.equal(plain.at(-1), 2, 'delimitador del último registro');
  assert.equal(new TextDecoder().decode(plain.slice(0, -1)), message);
});

test('la firma VAPID es un JWT ES256 válido para el servicio de push del dispositivo', async () => {
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = b64u.enc(await crypto.subtle.exportKey('raw', pair.publicKey));
  const privateKey = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d;
  const header = await vapidAuth('https://web.push.apple.com/QGx…', await vapidSigner(publicKey, privateKey), publicKey, 'mailto:hola@ejemplo.cl', NOW);
  const [, token, k] = /^vapid t=([^,]+), k=(.+)$/.exec(header);
  assert.equal(k, publicKey);
  const [h, p, s] = token.split('.');
  const claims = JSON.parse(new TextDecoder().decode(b64u.dec(p)));
  assert.deepEqual(claims, { aud: 'https://web.push.apple.com', exp: NOW / 1000 + 12 * 3600, sub: 'mailto:hola@ejemplo.cl' });
  assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, b64u.dec(s), new TextEncoder().encode(`${h}.${p}`)));
  assert.throws(() => vapidSigner('corta', privateKey));
});
