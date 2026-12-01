// Se ejecuta antes de dibujar la página: aplica la apariencia elegida en este dispositivo
// (o la del sistema si es «Automática»), para que la pantalla de carga no destelle en claro.
(function () {
  var pref = 'auto';
  try { pref = localStorage.getItem('focus-apariencia') || 'auto'; /* de este dispositivo (ver ui.js) */ } catch (e) { /* almacenamiento bloqueado */ }
  var dark = pref === 'dark' || (pref === 'auto' && !!window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.setAttribute('data-appearance', dark ? 'dark' : 'light');
  try { if (localStorage.getItem('diario-idioma') === 'en') document.documentElement.lang = 'en'; } catch (e) { /* almacenamiento bloqueado */ }
  try { if (localStorage.getItem('diario-texto') === 'large') document.documentElement.setAttribute('data-text', 'large'); } catch (e) { /* almacenamiento bloqueado */ }
  var meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', dark ? '#111413' : '#F4F1EB');
  // El ícono sigue a la apariencia: pino en claro y noche (punto amarillo) en oscuro.
  var icon = dark ? 'icons/focus-noche-192.png?v=2' : 'icons/focus-papel-192.png?v=2';
  var links = document.querySelectorAll('link[rel="icon"], link[rel="apple-touch-icon"]');
  for (var i = 0; i < links.length; i++) links[i].setAttribute('href', links[i].rel === 'apple-touch-icon' ? icon.replace('-192', '-180') : icon);
})();
