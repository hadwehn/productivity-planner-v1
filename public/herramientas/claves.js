// Genera las claves VAPID (P-256) y el CRON_SECRET en el navegador, con Web Crypto. Nada sale de aquí.
// Formato igual al de `npx web-push generate-vapid-keys`: pública = punto sin comprimir (65 bytes) y
// privada = el escalar d (32 bytes), ambas en base64url.
import { SUPABASE_URL, VAPID_PUBLIC_KEY } from '../config.js';

const $ = s => document.querySelector(s);
const b64u = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const hex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
let values = null;

if (VAPID_PUBLIC_KEY) $('#existing').hidden = false;

async function generate() {
  const email = $('#email').value.trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { $('#status').textContent = 'Escribe un correo válido.'; $('#email').focus(); return; }
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const publicKey = b64u(await crypto.subtle.exportKey('raw', pair.publicKey));
  const privateKey = (await crypto.subtle.exportKey('jwk', pair.privateKey)).d;
  // Prueba: firmar y verificar con el par recién creado.
  const probe = new TextEncoder().encode('focus');
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, pair.privateKey, probe);
  if (!await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, signature, probe)) throw Error('El par de claves no pasó la prueba.');
  values = {
    VAPID_PUBLIC_KEY: publicKey,
    VAPID_PRIVATE_KEY: privateKey,
    VAPID_SUBJECT: `mailto:${email}`,
    CRON_SECRET: hex(crypto.getRandomValues(new Uint8Array(32))),
  };
  values.config = `export const VAPID_PUBLIC_KEY = '${publicKey}';`;
  values.env = ['VAPID_PUBLIC_KEY', 'VAPID_PRIVATE_KEY', 'VAPID_SUBJECT', 'CRON_SECRET'].map(k => `${k}=${values[k]}`).join('\n');
  values.sql = cronSql(SUPABASE_URL, values.CRON_SECRET);
  for (const box of document.querySelectorAll('[data-copy]')) draw(box, box.dataset.copy);
  $('#result').hidden = false;
  $('#status').textContent = 'Listas. Guárdalas antes de cerrar esta página.';
}

function draw(box, key) {
  const titles = { config: 'public/config.js', env: 'Todo junto (.env)', sql: 'SQL Editor' };
  box.innerHTML = '<div class="item-head"><span></span><button class="quiet" type="button">Copiar</button></div><pre></pre>';
  box.querySelector('span').textContent = titles[key] || key;
  box.querySelector('pre').textContent = values[key];
  box.querySelector('button').onclick = async e => {
    try { await navigator.clipboard.writeText(values[key]); e.target.textContent = 'Copiado'; }
    catch { e.target.textContent = 'Selecciónalo y cópialo'; }
    setTimeout(() => { e.target.textContent = 'Copiar'; }, 1600);
  };
}

const cronSql = (url, secret) => `-- Focus · reloj de los recordatorios (equivale a sql/03-recordatorios-reloj.sql, ya completo)
do $$
declare
  v_url text := '${url}';
  v_secret text := '${secret}';
begin
  if exists (select 1 from vault.secrets where name = 'focus_project_url')
    then perform vault.update_secret((select id from vault.secrets where name = 'focus_project_url'), v_url);
    else perform vault.create_secret(v_url, 'focus_project_url'); end if;
  if exists (select 1 from vault.secrets where name = 'focus_cron_secret')
    then perform vault.update_secret((select id from vault.secrets where name = 'focus_cron_secret'), v_secret);
    else perform vault.create_secret(v_secret, 'focus_cron_secret'); end if;
end $$;

select cron.unschedule('focus-recordatorios') where exists (select 1 from cron.job where jobname = 'focus-recordatorios');

select cron.schedule('focus-recordatorios', '*/5 * * * *', $cron$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'focus_project_url') || '/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'Authorization', 'Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name = 'focus_cron_secret')),
    body := '{}'::jsonb,
    timeout_milliseconds := 25000);
$cron$);`;

$('#generate').onclick = () => generate().catch(error => { $('#status').textContent = 'No se pudo generar: ' + error.message; });
$('#download').onclick = () => {
  if (!values) return;
  const text = `Focus · claves de recordatorios (${new Date().toISOString().slice(0, 10)})\nGuardar en el gestor de contraseñas. No subir al repositorio.\n\n`
    + `public/config.js:\n${values.config}\n\nSecretos de la Edge Function:\n${values.env}\n`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = 'focus-claves-recordatorios.txt';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
