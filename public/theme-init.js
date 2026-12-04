// Se ejecuta antes de dibujar la página: aplica la apariencia elegida en este dispositivo
// (o la del sistema si es «Automática»), para que la pantalla de carga no destelle en claro.
(function () {
  var pref = 'auto';
  try { pref = localStorage.getItem('focus-apariencia') || 'auto'; /* de este dispositivo (ver ui.js) */ } catch (e) { /* almacenamiento bloqueado */ }
  var dark = pref === 'dark' || (pref === 'auto' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-appearance', dark ? 'dark' : 'light');
  try { if (localStorage.getItem('diario-idioma') === 'en') document.documentElement.lang = 'en'; } catch (e) { /* almacenamiento bloqueado */ }
  var accent = 'piedra'; // estilo del modo claro: piedra (por defecto) o pino (ver storedAccent en ui.js)
  try { accent = localStorage.getItem('focus-acento') === 'pino' ? 'pino' : 'piedra'; } catch (e) { /* almacenamiento bloqueado */ }
  document.documentElement.setAttribute('data-accent', accent);
  // Estilo del modo oscuro: amarillo (por defecto) o celeste (ver storedDark en ui.js).
  try { if (localStorage.getItem('focus-oscuro') === 'celeste') document.documentElement.setAttribute('data-dark', 'celeste'); } catch (e) { /* almacenamiento bloqueado */ }
  try { if (localStorage.getItem('diario-texto') === 'large') document.documentElement.setAttribute('data-text', 'large'); } catch (e) { /* almacenamiento bloqueado */ }
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#111413' : accent === 'piedra' ? '#EDEFED' : '#F4F1EB');
  // Ícono: el elegido en Ajustes (de este dispositivo) o, en «Automático», papel en claro y noche en
  // oscuro. Misma regla que appIcon en ui.js.
  var pick = 'auto';
  try { pick = localStorage.getItem('focus-icono') || 'auto'; } catch (e) { /* almacenamiento bloqueado */ }
  if (pick !== 'papel' && pick !== 'pino' && pick !== 'noche') pick = dark ? 'noche' : 'papel';
  var icon = 'icons/focus-' + pick + '-192.png?v=2';
  var links = document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]');
  for (var i = 0; i < links.length; i++) links[i].setAttribute('href', links[i].rel === 'apple-touch-icon' ? icon.replace('-192', '-180') : icon);
})();
