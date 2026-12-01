// Recordatorios en este dispositivo: suscribirse a Web Push (Ajustes › Recordatorios), mantener viva
// la suscripción y abrir lo que pide una notificación. Qué se envía y cuándo lo decide el servidor
// (supabase/functions/send-reminders) leyendo cfg.notify; ver docs/notificaciones-push.md.
import { VAPID_PUBLIC_KEY } from '../config.js';
import { S, save } from './state.js';
import { U, toast } from './ui.js';
import { focusRitual, render } from './render.js';
import { tr } from './i18n.js';
import { $, today } from './util.js';

/** Horas por defecto al activar: 8:00 para empezar el día, 21:00 para cerrarlo, y el regreso amable. */
export const NOTIFY_DEFAULT = { morning: '08:00', evening: '21:00', comeback: true };
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const ZONE = /^[A-Za-z0-9_+\-/]{1,64}$/;

let client = null;
export const setPushClient = c => { client = c; };

// ——— ¿Se puede en este dispositivo? ———
const ios = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = () => navigator.standalone === true || !!globalThis.matchMedia?.('(display-mode: standalone)').matches;
const hasApi = () => 'serviceWorker' in navigator && 'PushManager' in globalThis && 'Notification' in globalThis;

/** 'ok' | 'unconfigured' (falta la clave pública) | 'install' (iPhone sin agregar a inicio) | 'old' | 'unsupported' | 'denied'. */
export function pushState() {
  if (!VAPID_PUBLIC_KEY) return 'unconfigured';
  if (ios() && !installed()) return 'install'; // en el iPhone solo funciona desde el ícono de inicio
  if (!hasApi()) return ios() ? 'old' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  return 'ok';
}

const later = (promise, ms) => Promise.race([promise, new Promise(resolve => setTimeout(() => resolve(null), ms))]);
const registration = () => later(navigator.serviceWorker.ready, 5000);
async function currentSub() {
  if (!hasApi()) return null;
  try { return (await (await registration())?.pushManager.getSubscription()) || null; } catch { return null; }
}
const keyBytes = b64 => Uint8Array.from(atob(b64.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - b64.length % 4) % 4)), c => c.charCodeAt(0));
/** ¿La suscripción se hizo con la clave pública actual? (si se generaron otras, hay que renovarla). */
function sameKey(sub) {
  const k = sub.options?.applicationServerKey;
  if (!k) return true;
  const a = new Uint8Array(k), b = keyBytes(VAPID_PUBLIC_KEY);
  return a.length === b.length && a.every((x, i) => x === b[i]);
}
const subscribe = reg => reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) });

/** Nombre del dispositivo para reconocerlo («iPhone · Safari», «Mac · Chrome»). Sin datos personales. */
function deviceName() {
  const ua = navigator.userAgent;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) || (ios() && /Mac/.test(ua)) ? 'iPad' : /Android/.test(ua) ? 'Android'
    : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : '';
  const browser = /Edg\//.test(ua) ? 'Edge' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : '';
  return [os, browser].filter(Boolean).join(' · ') || 'Navegador';
}

async function remember(sub) {
  const { endpoint, keys } = sub.toJSON();
  const { error } = await client.rpc('save_push_subscription', { p_endpoint: endpoint, p_p256dh: keys.p256dh, p_auth: keys.auth, p_device: deviceName() });
  if (error) throw error;
}
/** Preferencias por defecto (si faltan) y la zona horaria de este dispositivo (si cambió, p. ej., de viaje). */
function syncPrefs() {
  let changed = false, tz = '';
  if (!S.cfg.notify) { S.cfg.notify = { ...NOTIFY_DEFAULT }; changed = true; }
  try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''; } catch { /* sin zona */ }
  if (ZONE.test(tz) && S.cfg.tz !== tz) { S.cfg.tz = tz; changed = true; }
  if (changed) save();
}

// ——— Activar, mantener y quitar ———
/** Pide el permiso y suscribe este dispositivo. Debe llamarse en el mismo toque del botón (iOS lo exige). */
export async function enablePush() {
  const permission = await Notification.requestPermission(); // lo primero: dentro del toque
  if (permission !== 'granted') return permission;
  const reg = await registration();
  if (!reg) throw Error(tr('La app no terminó de prepararse en este dispositivo. Recarga e inténtalo de nuevo.', 'The app isn’t ready on this device yet. Reload and try again.'));
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub)) { await sub.unsubscribe(); sub = null; }
  sub ||= await subscribe(reg);
  await remember(sub);
  syncPrefs();
  return 'granted';
}

/** Este dispositivo deja de recibir recordatorios (los demás de la cuenta siguen igual). */
export async function disablePush() {
  const sub = await currentSub();
  if (!sub) return;
  try { await client.rpc('delete_push_subscription', { p_endpoint: sub.endpoint }); }
  finally { await sub.unsubscribe().catch(() => {}); }
}

/** Cada vez que se abre la app, sin pedir nada: renueva la suscripción (el navegador puede cambiarla),
 *  avisa al servidor que se usó la app (para el regreso amable) y actualiza la zona horaria. */
let lastKept = 0;
export async function keepPushAlive() {
  // Al volver a la app ya abierta (sin recargar) también cuenta como uso, pero como mucho una vez por hora.
  if (!client || Date.now() - lastKept < 3600e3 || pushState() !== 'ok' || Notification.permission !== 'granted') return;
  lastKept = Date.now();
  try {
    let sub = await currentSub();
    if (!sub) return;
    if (!sameKey(sub)) { await sub.unsubscribe().catch(() => {}); sub = await subscribe(await registration()); }
    await remember(sub);
    syncPrefs();
  } catch { /* sin conexión: se reintenta la próxima vez */ }
}

/** Al cerrar sesión: si no, este dispositivo seguiría recibiendo los recordatorios de la cuenta. */
export async function forgetPush() {
  lastKept = 0;
  try { await disablePush(); } catch { /* sin conexión: el servidor la borrará cuando falle */ }
}

// ——— Abrir lo que pide una notificación (?go=morning&d=…&n=…) ———
let pending = null;
export function readLink(href) {
  const url = new URL(href);
  const go = url.searchParams.get('go'), n = url.searchParams.get('n');
  return go || n ? { go, d: url.searchParams.get('d'), n } : null;
}
/** Al cargar la página: guarda lo pedido para cuando el diario esté listo y limpia la URL. */
export function takeLaunchLink() {
  pending = readLink(location.href);
  if (pending) history.replaceState(null, '', location.pathname);
}
export const pendingLink = () => { const p = pending; pending = null; return p; };

export function openLink(link) {
  if (!link) return;
  if (link.n && client) client.rpc('mark_notification_opened', { p_key: link.n }).then(() => {}, () => {}); // métrica de apertura
  const d = /^\d{4}-\d{2}-\d{2}$/.test(link.d || '') && link.d <= today() ? link.d : today();
  if (!['morning', 'evening', 'today'].includes(link.go)) return;
  document.querySelectorAll('dialog[open]').forEach(x => x.close());
  U.tab = 'today';
  U.date = link.go === 'today' ? today() : d;
  U.foldsFor.today = U.date;
  U.editing = null;
  if (link.go !== 'today') { U.morning = link.go === 'morning'; U.evening = link.go === 'evening'; }
  scrollTo(0, 0);
  render(true);
  if (link.go !== 'today') setTimeout(() => focusRitual(link.go), 60);
}

/** «Enviar uno de prueba»: la función envía a todos los dispositivos activados de esta cuenta. */
async function sendTest() {
  const { data, error } = await client.functions.invoke('send-reminders', { body: { test: true } });
  if (error) throw error;
  return data;
}

// ——— Ajustes › Recordatorios ———
const prefs = () => ({ ...NOTIFY_DEFAULT, ...(S.cfg.notify || {}) });
const setPref = (k, v) => { S.cfg.notify = { ...prefs(), [k]: v }; save(); };
const hint = (es, en) => `<p class="notify-msg">${tr(es, en)}</p>`;

const MESSAGES = () => ({
  unconfigured: hint('Los recordatorios aún no están configurados en el servidor.', 'Reminders aren’t set up on the server yet.'),
  install: hint('Para recibir recordatorios en el iPhone, agrega Focus a tu pantalla de inicio: toca Compartir › «Agregar a inicio» y ábrelo desde ese ícono.',
    'To get reminders on iPhone, add Focus to your Home Screen: tap Share › “Add to Home Screen” and open it from that icon.'),
  old: hint('Actualiza tu iPhone (iOS 16.4 o más) para recibir recordatorios.', 'Update your iPhone (iOS 16.4 or later) to get reminders.'),
  unsupported: hint('Este navegador no permite recordatorios.', 'This browser doesn’t support reminders.'),
  denied: hint('Los recordatorios están bloqueados para Focus. Permítelos en los ajustes de notificaciones del dispositivo (en el iPhone: Ajustes › Notificaciones › Focus) y vuelve aquí.',
    'Reminders are blocked for Focus. Allow them in your device’s notification settings (on iPhone: Settings › Notifications › Focus) and come back here.'),
});

function timeRow(kind, label) {
  const n = prefs(), on = TIME.test(n[kind] || '');
  return `<div class="toggle-row notify-row"><span>${label}</span>`
    + `<input type="time" class="notify-time" data-n="time" data-k="${kind}" value="${on ? n[kind] : NOTIFY_DEFAULT[kind]}" step="300"${on ? '' : ' disabled'} aria-label="${tr('Hora', 'Time')}: ${label}">`
    + `<span class="switch"><input type="checkbox" data-n="toggle" data-k="${kind}"${on ? ' checked' : ''} aria-label="${label}"><i></i></span></div>`;
}

let drawing = 0;
export async function drawNotify() {
  const box = $('#notify-prefs');
  if (!box) return;
  const state = pushState(), turn = ++drawing;
  const val = text => { const el = $('#fold-notify'); if (el) el.textContent = text; };
  if (state !== 'ok') { val(''); box.innerHTML = MESSAGES()[state]; return; }
  const sub = await currentSub();
  if (turn !== drawing) return;
  if (!sub || Notification.permission !== 'granted') {
    val(tr('Apagados', 'Off'));
    box.innerHTML = hint('Te avisamos a las 8:00 para empezar el día y a las 21:00 para cerrarlo, solo si aún no lo hiciste. Después puedes cambiar las horas.',
      'We’ll remind you at 8:00 to start your day and at 21:00 to close it, only if you haven’t yet. You can change the times later.')
      + `<button type="button" class="btn" data-n="enable">${tr('Activar recordatorios', 'Turn on reminders')}</button>`;
    return;
  }
  const times = ['morning', 'evening'].map(k => prefs()[k]).filter(t => TIME.test(t || ''));
  val(times.length ? times.join(' · ') : tr('Activados', 'On'));
  box.innerHTML = `<div class="settings-group">${timeRow('morning', tr('Empieza tu día', 'Start your day'))}${timeRow('evening', tr('Cierra tu día', 'Close your day'))}`
    + `<div class="toggle-row notify-row"><span>${tr('Regreso amable', 'Gentle return')}<small>${tr('Si pasan 3 días sin abrir Focus, un solo aviso. No otro hasta 14 días después.', 'If 3 days go by without opening Focus, a single nudge. No other for 14 days.')}</small></span>`
    + `<span class="switch"><input type="checkbox" data-n="toggle" data-k="comeback"${prefs().comeback !== false ? ' checked' : ''} aria-label="${tr('Regreso amable', 'Gentle return')}"><i></i></span></div></div>`
    + hint('Valen para todos los dispositivos donde los actives. Solo llegan si aún no hiciste ese momento del día, y nunca muestran lo que escribes.',
      'They apply to every device where you turn them on. They only arrive if you haven’t done that part of the day yet, and never show what you write.')
    + `<div class="row-actions"><button type="button" class="btn secondary" data-n="test">${tr('Enviar prueba', 'Send a test')}</button>`
    + `<button type="button" class="btn quiet" data-n="disable">${tr('Desactivar aquí', 'Turn off here')}</button></div>`;
}

async function busy(button, fn) {
  button.disabled = true;
  try { await fn(); } catch (error) { toast(tr('No se pudo: ', 'Couldn’t: ') + (error?.message || error)); } finally { button.disabled = false; }
}

/** Escucha los botones e interruptores de la sección (una sola vez). */
export function initNotify() {
  const box = $('#notify-prefs');
  if (!box) return;
  box.addEventListener('click', e => {
    const b = e.target.closest('button[data-n]');
    if (!b) return;
    if (b.dataset.n === 'enable') busy(b, async () => {
      const result = await enablePush();
      if (result === 'granted') toast(tr('Recordatorios activados', 'Reminders turned on'));
      await drawNotify();
    });
    if (b.dataset.n === 'test') busy(b, async () => {
      const r = await sendTest();
      toast(r?.sent ? tr('Enviado. Debería llegar en unos segundos.', 'Sent. It should arrive in a few seconds.')
        : tr('No llegó a ningún dispositivo. Desactiva y vuelve a activar.', 'It didn’t reach any device. Turn off and on again.'));
    });
    if (b.dataset.n === 'disable') busy(b, async () => { await disablePush(); toast(tr('Recordatorios desactivados en este dispositivo', 'Reminders turned off on this device')); await drawNotify(); });
  });
  box.addEventListener('change', e => {
    const el = e.target, k = el.dataset.k;
    if (el.dataset.n === 'toggle' && k === 'comeback') setPref('comeback', el.checked);
    else if (el.dataset.n === 'toggle') {
      const time = box.querySelector(`[data-n=time][data-k=${k}]`);
      time.disabled = !el.checked;
      setPref(k, el.checked ? (TIME.test(time.value) ? time.value : NOTIFY_DEFAULT[k]) : null);
    } else if (el.dataset.n === 'time' && TIME.test(el.value)) setPref(k, el.value);
  });
}
