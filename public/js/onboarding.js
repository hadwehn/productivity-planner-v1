// Recorrido guiado «Cómo funciona Focus».
// No es una presentación aparte: recorre la app real. La pantalla se atenúa, queda iluminado el
// elemento del que se habla (la pestaña, el calendario, «Empieza tu día»…) y una tarjeta breve, junto
// a él y sin taparlo, dice qué es y qué hacer. Lo iluminado es la interfaz de verdad: se toca, se
// escribe y se usa como siempre (lo que se escriba queda guardado). Cuando el paso pide una acción
// («Toca «Mes»»), el recorrido avanza solo al hacerla; si no, con «Siguiente».
//
// Orden: Bienvenida → Mes → Semana → Hoy (empezar el día, tareas y foco, cerrar el día) → Hábitos
// (crear el primero) → Diario → final. Del mes al día, como baja el tiempo, para terminar en Hoy,
// donde se vive el día.
// Controles: «Anterior», «Siguiente», «Saltar sección» (pasa a la siguiente; omitir una no impide
// seguir), la ✕ (y Esc) para cerrarlo en cualquier momento, y el avance («3 de 12»).
//
// Fuera de lo iluminado nada responde (no se abre nada por error); se puede desplazar la página. Las
// hojas que se abran desde lo iluminado (un evento, el menú de una tarea) funcionan encima. Si un
// elemento no está (p. ej., la intención y la gratitud apagadas en Ajustes), ese paso se salta.
//
// Se abre solo la primera vez que se entra a una cuenta (cfg.welcomed, en la cuenta) y se repite desde
// Ajustes › «Cómo funciona Focus». Lo que el recorrido ya explica (Semana y Mes) no vuelve a salir como
// pista (tipCard); las pistas de los gestos de las tareas y del Diario siguen en su momento.
import { S, save } from './state.js';
import { dayTasks } from './tasks.js';
import { U, toast } from './ui.js';
import { render } from './render.js';
import { enablePush, pushState } from './push.js';
import { icon } from './icons.js';
import { tr } from './i18n.js';
import { today } from './util.js';

const PAD = 6, GAP = 14, EDGE = 12;
let steps = [], at = -1, root = null, hole = null, card = null, frame = 0, sig = '', reminders = '';

const $ = s => document.querySelector(s);
const tab = k => `#nav [data-a="go"][data-k="${k}"]`;

/** Lleva la app a una sección (como tocar la pestaña, pero sin el camino de vuelta). */
function goTab(k) {
  if (k === 'today' && U.date !== today()) U.date = today();
  if (U.tab === k) return;
  U.tab = k;
  render(true);
  scrollTo(0, 0);
}

/**
 * Los pasos. `sec`: sección del recorrido (para «Saltar sección» y la etiqueta). `target`: lo que se
 * ilumina (selector o función). `tap`: pide tocarlo; `done` dice cuándo se hizo y el recorrido avanza.
 * `from`: en un paso que pide tocar una pestaña, la sección donde se espera (al volver con «Anterior»).
 * `on`: sección donde ocurre el paso. `use`: lo iluminado se puede usar (si no, solo se mira).
 */
const STEPS = () => [
  {
    sec: 'intro', center: true,
    title: tr('Te damos la bienvenida a <em>Focus</em>', 'Welcome to <em>Focus</em>'),
    text: tr('Focus te ayuda a ordenar tu tiempo, del mes al día, y a vivir cada día con intención: empezarlo, enfocarte en lo que importa y cerrarlo con una reflexión.', 'Focus helps you order your time, from the month down to the day, and live each day with intention: start it, focus on what matters, and close it with a reflection.'),
    note: tr('Te mostramos cómo, en la app misma. Toma unos dos minutos.', 'We’ll show you how, right in the app. It takes about two minutes.'),
  },
  {
    sec: 'month', target: tab('month'), tap: true, from: 'today', done: () => U.tab === 'month',
    title: tr('Empecemos por el mes', 'Let’s start with the month'),
    text: tr('Es la mirada amplia: tus fechas importantes y lo que quieres lograr.', 'The big picture: your important dates and what you want to achieve.'),
    act: tr('Toca «Mes» para abrir tu planificación mensual.', 'Tap “Month” to open your monthly plan.'),
  },
  {
    sec: 'month', on: 'month', target: '.cal-card', use: true,
    title: tr('Tu calendario', 'Your calendar'),
    text: tr('Los puntos de colores son tus eventos. Toca un día para ver lo que tiene; mantenlo presionado para crear un evento.', 'Colored dots are your events. Tap a day to see what’s on it; press and hold it to create an event.'),
  },
  {
    sec: 'month', on: 'month', target: '#month-focus', use: true,
    title: tr('El foco del mes', 'Your month focus'),
    text: tr('Hasta tres cosas que quieres que definan este mes. Escríbelas ahora con «Completar» o cuando quieras: te acompañarán cada semana.', 'Up to three things you want this month to be about. Write them now with “Complete” or whenever you like: they’ll stay with you every week.'),
  },
  {
    sec: 'week', target: tab('week'), tap: true, from: 'month', done: () => U.tab === 'week',
    title: tr('Ahora, la semana', 'Now, the week'),
    text: tr('La semana baja el mes a la acción.', 'The week turns the month into action.'),
    act: tr('Toca «Semana».', 'Tap “Week”.'),
  },
  {
    sec: 'week', on: 'week', target: '.month-band',
    title: tr('El mes, sobre tu semana', 'The month, above your week'),
    text: tr('Aquí ves el foco del mes mientras planificas: lo que hagas estos días debería acercarte a él.', 'Here you see your month focus while you plan: what you do these days should bring you closer to it.'),
  },
  {
    sec: 'week', on: 'week', target: '[data-tour="week-a"]', use: true,
    title: tr('El foco de la semana', 'Your week focus'),
    text: tr('Hasta cinco cosas que quieres lograr estos días. Escribe una y toca las letras de los días (L M M J V S D) para llevarla a un día: aparecerá en Hoy.', 'Up to five things you want to get done these days. Write one and tap the day letters (M T W T F S S) to send it to a day: it will show up in Today.'),
  },
  {
    sec: 'today', target: tab('today'), tap: true, from: 'week', done: () => U.tab === 'today',
    title: tr('Y llegamos a Hoy', 'And here’s Today'),
    text: tr('Aquí vives tu día, en tres momentos: empezarlo, enfocarte y cerrarlo.', 'This is where you live your day, in three moments: start it, focus, and close it.'),
    act: tr('Toca «Hoy».', 'Tap “Today”.'),
  },
  {
    sec: 'today', on: 'today', target: '.ritual-head[data-k="morning"]', tap: true, done: () => U.morning,
    enter: () => { if (U.morning) { U.morning = false; render(); } },
    title: tr('En la mañana, empieza tu día', 'In the morning, start your day'),
    text: tr('Un minuto para tu intención y para agradecer.', 'A minute for your intention and gratitude.'),
    act: tr('Toca «Empieza tu día» para abrirlo.', 'Tap “Start your day” to open it.'),
  },
  {
    sec: 'today', on: 'today', target: '.ritual[data-ritual="morning"]', use: true,
    enter: () => { if (!U.morning) { U.morning = true; U.evening = false; render(); } },
    leave: () => { if (U.morning) { U.morning = false; render(); } },
    title: tr('Intención y gratitud', 'Intention and gratitude'),
    text: tr('Escribe cómo quieres vivir hoy y algo que agradeces, ahora o después. «Listo» lo deja hecho.', 'Write how you want to live today and something you’re grateful for, now or later. “Done” completes it.'),
  },
  {
    sec: 'today', on: 'today', target: '[data-tour="tasks"]', use: true,
    // Lo que dice depende de lo que la persona ya hizo: aprende un paso a la vez, usándolo.
    live: () => {
      const { focus, rest } = dayTasks(today());
      if (!focus.length && !rest.length) return { title: tr('Tus tareas de hoy', 'Your tasks for today'), text: tr('Escribe en «Añadir tarea» algo que quieras hacer hoy y presiona Enter.', 'Type something you want to do today in “Add task” and press Enter.') };
      if (!focus.length) return { title: tr('Elige tu foco', 'Choose your focus'), text: tr('Toca la ★ de la tarea más importante: entra a tu foco. Hasta tres por día: si todo es prioridad, nada lo es.', 'Tap the ★ on your most important task: it goes into your focus. Up to three a day: if everything is a priority, nothing is.') };
      return { title: tr('Ya está en tu foco', 'It’s in your focus'), text: tr('Las primeras tareas del día entran a tu foco (★): hasta tres. Toca el círculo cuando termines una; desliza una tarea a la izquierda, o usa ⋯, para pasarla a otro día.', 'The first tasks of the day go into your focus (★): up to three. Tap the circle when you finish one; swipe a task left, or use ⋯, to move it to another day.') };
    },
  },
  {
    sec: 'today', on: 'today', target: '.ritual[data-ritual="evening"]',
    enter: () => { if (U.evening || U.morning) { U.evening = U.morning = false; render(); } },
    title: tr('En la noche, cierra tu día', 'At night, close your day'),
    text: tr('Cómo te sentiste y una línea sobre el día. Lo que quede pendiente lo decides en un toque: mañana, esta semana o dejarlo.', 'How you felt and one line about the day. Whatever is left you decide in a tap: tomorrow, this week, or let it go.'),
  },
  {
    sec: 'habits', target: tab('habits'), tap: true, from: 'today', done: () => U.tab === 'habits',
    title: tr('Tus hábitos', 'Your habits'),
    text: tr('Lo que quieres sostener día a día. Constancia, no perfección.', 'What you want to keep up day by day. Consistency, not perfection.'),
    act: tr('Toca «Hábitos».', 'Tap “Habits”.'),
  },
  {
    // Sin hábitos, se ilumina «Crear un hábito» y se crea de verdad (con las ideas de un toque); con
    // hábitos (al repetir el recorrido, o recién creado), el primero, para marcarlo.
    sec: 'habits', on: 'habits', use: true,
    target: () => (S.h.length ? '#v .habit-grid .habit' : '#v .empty-state'),
    live: () => (S.h.length
      ? { title: tr('Márcalo cada día', 'Check it off every day'), text: tr('Toca el día para marcarlo, aquí o en Hoy. Si un día no pudiste, no pasa nada: la racha se retoma cuando vuelves.', 'Tap the day to check it off, here or in Today. If you miss a day, that’s okay: the streak picks up again when you return.') }
      : { title: tr('Crea tu primer hábito', 'Create your first habit'), text: tr('Uno solo y pequeño, como leer una página o caminar 10 minutos. Toca «Crear un hábito»: hay ideas para elegir de un toque.', 'Just one small one, like reading a page or walking 10 minutes. Tap “Create a habit”: there are ideas to pick with one tap.') }),
  },
  {
    sec: 'journal', target: tab('journal'),
    title: tr('Y tu Diario', 'And your Journal'),
    text: tr('Todo lo que escribes (intenciones, gratitud, reflexiones y notas) queda aquí, para releerlo y buscar cuando quieras.', 'Everything you write (intentions, gratitude, reflections and notes) stays here, to reread and search anytime.'),
  },
  {
    sec: 'end', center: true, on: 'today',
    title: tr('Listo. Tu día empieza <em>ahora.</em>', 'Done. Your day starts <em>now.</em>'),
    text: tr('Cada día: empieza con intención, enfócate en lo que importa y ciérralo con una reflexión.', 'Every day: start with intention, focus on what matters, and close it with a reflection.'),
    note: tr('Puedes repetir este recorrido en Ajustes › «Cómo funciona Focus».', 'You can replay this tour in Settings › “How Focus works”.'),
  },
];

const SECTIONS = () => ({ month: tr('Mes', 'Month'), week: tr('Semana', 'Week'), today: tr('Hoy', 'Today'), habits: tr('Hábitos', 'Habits'), journal: tr('Diario', 'Journal') });
const counted = () => steps.filter(s => !s.center);

/** Elementos iluminados del paso (puede ser más de uno: se ilumina el rectángulo que los contiene). */
function targets(s) {
  if (!s.target) return [];
  const sel = typeof s.target === 'function' ? s.target() : s.target;
  return [].concat(sel).map(q => $(q)).filter(el => el && el.getClientRects().length);
}
function rectOf(els) {
  if (!els.length) return null;
  const rs = els.map(el => el.getBoundingClientRect());
  const top = Math.min(...rs.map(r => r.top)), left = Math.min(...rs.map(r => r.left));
  const bottom = Math.max(...rs.map(r => r.bottom)), right = Math.max(...rs.map(r => r.right));
  return { top: top - PAD, left: left - PAD, width: right - left + PAD * 2, height: bottom - top + PAD * 2, bottom: bottom + PAD, right: right + PAD };
}
/** Lo que tapa arriba la cabecera fija (en el celular) y abajo la barra de secciones. */
function room() {
  const head = $('.sticky-head')?.getBoundingClientRect();
  const bar = $('#nav')?.getBoundingClientRect();
  const fixedBar = bar && bar.top > innerHeight / 2 ? bar.top : innerHeight;
  return { top: head && head.top <= 1 ? head.bottom : 0, bottom: fixedBar };
}

/** Sube o baja la página para que lo iluminado quede a la vista, bajo la cabecera. */
function reveal(els) {
  const r = rectOf(els);
  if (!r || els.some(el => getComputedStyle(el).position === 'fixed' || el.closest('#nav'))) return;
  const { top, bottom } = room();
  if (r.top >= top + 8 && r.bottom <= bottom - 8 && r.bottom < innerHeight * .62) return; // ya se ve, con espacio para la tarjeta
  scrollTo({ top: Math.max(0, scrollY + r.top - top - 18), behavior: 'auto' });
}

function draw() {
  const s = steps[at], list = counted(), n = list.indexOf(s) + 1, total = list.length, sections = SECTIONS();
  const live = s.live?.() || {};
  const title = live.title || s.title, text = live.text || s.text;
  sig = live.title || '';
  const push = s.sec === 'end' ? pushState() : '';
  const remind = push === 'ok'
    ? (reminders === 'on' ? `<p class="tour-ok">${icon('check')}${tr('Te avisaremos a las 8:00 y a las 21:00, solo si aún no lo hiciste.', 'We’ll remind you at 8:00 and 21:00, only if you haven’t yet.')}</p>`
      : `<button type="button" class="btn quiet tour-remind" data-tour="remind">${icon('bell')}${tr('Recordármelo cada día', 'Remind me every day')}</button>`)
    : '';
  const foot = s.sec === 'intro'
    ? `<button type="button" class="link tour-skip" data-tour="close">${tr('Ahora no', 'Not now')}</button><button type="button" class="btn" data-tour="next">${tr('Empezar el recorrido', 'Start the tour')}${icon('right')}</button>`
    : s.sec === 'end'
      ? `<button type="button" class="icon-btn tour-prev" data-tour="prev" aria-label="${tr('Anterior', 'Back')}">${icon('left')}</button><button type="button" class="btn" data-tour="next">${tr('Empezar a usar Focus', 'Start using Focus')}</button>`
      : `<button type="button" class="icon-btn tour-prev" data-tour="prev" aria-label="${tr('Anterior', 'Back')}">${icon('left')}</button>`
        + `<button type="button" class="link tour-skip" data-tour="section">${tr('Saltar sección', 'Skip section')}</button>`
        + (s.tap ? '' : `<button type="button" class="btn small" data-tour="next">${tr('Siguiente', 'Next')}</button>`);
  card.className = `tour-card${s.center ? ' center' : ''}`;
  card.innerHTML = `${s.center ? '' : `<div class="tour-top"><span class="tour-sec">${sections[s.sec]}</span><span class="tour-count">${tr(`${n} de ${total}`, `${n} of ${total}`)}</span><button type="button" class="icon-btn tour-x" data-tour="close" aria-label="${tr('Cerrar el recorrido', 'Close the tour')}">${icon('close')}</button></div>
      <div class="tour-bar" aria-hidden="true"><i style="width:${Math.round(n / total * 100)}%"></i></div>`}
    ${s.center ? `<svg class="tour-ring" viewBox="17 17 66 66" aria-hidden="true"><path d="M77.57 45.14A28 28 0 1 1 54.86 22.43"/><circle cx="69.8" cy="30.2" r="6.5"/></svg>` : ''}
    <h2 class="tour-title" id="tour-title">${title}</h2>
    <p class="tour-text">${text}</p>
    ${s.act ? `<p class="tour-act">${icon('right')}<span>${s.act}</span></p>` : ''}
    ${s.note ? `<p class="tour-note">${s.note}</p>` : ''}
    ${remind}
    <div class="tour-foot">${foot}</div>
    <i class="tour-arrow" aria-hidden="true"></i>`;
  card.classList.add('in');
  hole.classList.toggle('tap', !!s.tap);
  place(true);
}

/** Ubica el foco de luz y la tarjeta: al lado del elemento, sin taparlo, dentro de la pantalla. */
function place(moving = false) {
  const s = steps[at];
  if (!s) return;
  const r = s.center ? null : rectOf(targets(s));
  hole.classList.toggle('moving', moving);
  if (moving) setTimeout(() => hole?.classList.remove('moving'), 320);
  if (!r) {
    Object.assign(hole.style, { top: `${innerHeight / 2}px`, left: `${innerWidth / 2}px`, width: '0px', height: '0px' });
    card.style.left = card.style.top = '';
    card.dataset.side = 'none';
    return;
  }
  Object.assign(hole.style, { top: `${r.top}px`, left: `${r.left}px`, width: `${r.width}px`, height: `${r.height}px` });
  const w = card.offsetWidth, h = card.offsetHeight, vw = innerWidth, vh = innerHeight;
  const fits = { below: vh - r.bottom - GAP - EDGE, above: r.top - GAP - EDGE, right: vw - r.right - GAP - EDGE, left: r.left - GAP - EDGE };
  // Junto a la barra lateral del computador, la tarjeta va a la derecha (debajo taparía las otras secciones).
  const side = r.right < 300 && fits.right >= w ? 'right' : fits.below >= h ? 'below' : fits.above >= h ? 'above' : fits.right >= w ? 'right' : fits.left >= w ? 'left'
    : (fits.below >= fits.above ? 'below' : 'above');
  let x, y;
  if (side === 'below' || side === 'above') {
    x = Math.min(Math.max(EDGE, r.left + r.width / 2 - w / 2), vw - w - EDGE);
    y = side === 'below' ? r.bottom + GAP : r.top - GAP - h;
    y = Math.min(Math.max(EDGE, y), vh - h - EDGE);
  } else {
    x = side === 'right' ? r.right + GAP : r.left - GAP - w;
    y = Math.min(Math.max(EDGE, r.top + r.height / 2 - h / 2), vh - h - EDGE);
  }
  card.style.left = `${Math.round(x)}px`;
  card.style.top = `${Math.round(y)}px`;
  card.dataset.side = side;
  // La flecha apunta al centro del elemento, sin salirse de las esquinas redondeadas de la tarjeta.
  const arrow = card.querySelector('.tour-arrow');
  if (arrow) {
    if (side === 'below' || side === 'above') arrow.style.cssText = `left:${Math.min(Math.max(22, r.left + r.width / 2 - x), w - 22)}px`;
    else arrow.style.cssText = `top:${Math.min(Math.max(22, r.top + r.height / 2 - y), h - 22)}px`;
  }
}

/** Cada cuadro: sigue al elemento (la página se mueve, se abre un campo…) y mira si ya se hizo la acción. */
function tick() {
  frame = requestAnimationFrame(tick);
  const s = steps[at];
  if (!s) return;
  if (s.done?.()) { go(at + 1); return; }
  if (s.live && (s.live().title || '') !== sig) draw();
  // Con el teclado del celular abierto sobre lo iluminado, la tarjeta se aparta para no taparlo.
  const typing = document.activeElement?.matches?.('input, textarea, [contenteditable="true"]') && !card.contains(document.activeElement);
  const kb = window.visualViewport && visualViewport.height < innerHeight * .8;
  card.classList.toggle('away', !!(typing && kb));
  place();
}

/** Pasa al paso `i` (adelante o atrás); salta los que no tienen su elemento a la vista. */
function go(i, dir = Math.sign(i - at) || 1) {
  const prev = steps[at];
  prev?.leave?.();
  if (i >= steps.length) return finish(true);
  if (i < 0) i = 0;
  at = i;
  const s = steps[at];
  if (s.tap && s.from && s.done?.()) goTab(s.from); // volver a un paso que pide tocar una pestaña
  if (s.on) goTab(s.on);
  s.enter?.();
  // Espera un cuadro a que la pantalla se dibuje antes de buscar el elemento.
  requestAnimationFrame(() => {
    if (steps[at] !== s) return;
    const els = targets(s);
    if (!s.center && !els.length) { const next = at + dir; if (next < 0) return go(0, 1); return next >= steps.length ? finish(true) : go(next, dir); }
    reveal(els);
    draw();
    card.querySelector('[data-tour="next"]')?.focus({ preventScroll: true });
  });
}

function skipSection() {
  const sec = steps[at].sec;
  let i = at;
  while (i < steps.length && steps[i].sec === sec) i++;
  go(i, 1);
}

/** Termina el recorrido. `finished`: llegó al final (vuelve a Hoy); si no, se cerró a mitad. */
function finish(finished) {
  if (!root) return;
  steps[at]?.leave?.();
  cancelAnimationFrame(frame);
  removeEventListeners();
  root.remove();
  root = hole = card = null;
  at = -1;
  document.documentElement.classList.remove('touring');
  S.cfg.welcomed = true;
  save();
  if (finished) { goTab('today'); render(); scrollTo(0, 0); }
  else toast(tr('Puedes volver a verlo en Ajustes › «Cómo funciona Focus».', 'You can see it again in Settings › “How Focus works”.'));
}

// ——— Lo que se toca durante el recorrido ———
// Se intercepta antes que la app (en la fase de captura de window): la tarjeta maneja sus botones; lo
// iluminado responde si el paso lo permite; las hojas abiertas, siempre; lo demás, nada.
const POINTER = ['pointerdown', 'mousedown', 'touchstart', 'click', 'dblclick', 'contextmenu'];
function inHole(x, y) {
  const r = hole.getBoundingClientRect();
  return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
}
function onPointer(e) {
  if (!root) return;
  const t = e.target;
  if (card.contains(t)) {
    e.stopPropagation();
    if (e.type === 'click') onCard(t.closest('[data-tour]'));
    return;
  }
  if (t.closest?.('dialog[open]')) return; // una hoja abierta desde lo iluminado
  const s = steps[at], p = e.touches?.[0] || e;
  // Dentro de lo iluminado (por posición o por pertenencia: Enter en un campo «toca» su botón sin coordenadas).
  if ((s.use || s.tap) && (inHole(p.clientX, p.clientY) || targets(s).some(el => el.contains(t)))) return;
  e.stopPropagation();
  if (e.type !== 'touchstart' && e.type !== 'pointerdown') e.preventDefault();
}
function onKey(e) {
  if (!root || document.querySelector('dialog[open]')) return;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(false); return; }
  const el = e.target;
  if (card.contains(el) || el.matches?.('input, textarea, [contenteditable="true"]')) return;
  e.stopPropagation(); // sin atajos de teclado durante el recorrido
}
function onCard(b) {
  if (!b) return;
  const act = b.dataset.tour;
  if (act === 'next') go(at + 1, 1);
  else if (act === 'prev') go(at - 1, -1);
  else if (act === 'section') skipSection();
  else if (act === 'close') finish(steps[at].sec === 'end');
  else if (act === 'remind') {
    b.disabled = true;
    enablePush().then(r => { if (r === 'granted') reminders = 'on'; draw(); })
      .catch(err => { toast(tr('No se pudo: ', 'Couldn’t: ') + (err?.message || err)); draw(); });
  }
}
function addEventListeners() {
  POINTER.forEach(t => addEventListener(t, onPointer, { capture: true, passive: false }));
  addEventListener('keydown', onKey, true);
}
function removeEventListeners() {
  POINTER.forEach(t => removeEventListener(t, onPointer, { capture: true }));
  removeEventListener('keydown', onKey, true);
}

/** Abre el recorrido. `force`: desde Ajustes, aunque ya se haya visto. */
export function startOnboarding({ force = false } = {}) {
  if (!force && S.cfg.welcomed) return;
  if (root) finish(false);
  // Semana y Mes ya los explica el recorrido: sus pistas no se repiten. Las de las tareas y el Diario
  // vuelven a salir en su momento (desde Ajustes se muestran otra vez).
  const tips = force || !Array.isArray(S.cfg.tips) ? [] : S.cfg.tips;
  S.cfg.tips = [...new Set([...tips, 'week', 'month'])];
  save();
  steps = STEPS();
  reminders = '';
  root = document.createElement('div');
  root.className = 'tour';
  root.innerHTML = '<div class="tour-hole" aria-hidden="true"></div><div class="tour-card" role="dialog" aria-modal="true" aria-labelledby="tour-title" aria-live="polite"></div>';
  document.body.append(root);
  hole = root.firstElementChild;
  card = root.lastElementChild;
  document.documentElement.classList.add('touring');
  document.activeElement?.blur?.();
  addEventListeners();
  at = -1;
  go(0, 1);
  frame = requestAnimationFrame(tick);
}
