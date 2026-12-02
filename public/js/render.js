// Dibuja la pestaña activa conservando scroll y foco.
import { drawBackButton } from './back.js';
import { U, dueRituals, planningTime } from './ui.js';
import { $, $$, iso, monday, shiftDate, today } from './util.js';
import { icon } from './icons.js';
import { tr } from './i18n.js';
import { todayView } from './views/today.js';
import { monthPage, planView } from './views/week.js';
import { habitsView } from './views/habits.js';
import { journalView } from './views/journal.js';
import { isUnlocked, journalTab } from './lock.js';
import { S } from './state.js';

const VIEWS = { today: todayView, week: planView, month: monthPage, habits: habitsView, journal: journalView };
// En el celular la barra va de derecha (Hoy, junto al pulgar) a izquierda: los horizontes de tiempo
// quedan juntos y en orden, del más cercano al más lejano. En el computador, al revés (ver styles.css).
export const TABS = () => [['habits', tr('Hábitos', 'Habits')], ['journal', tr('Diario', 'Journal')], ['month', tr('Mes', 'Month')], ['week', tr('Semana', 'Week')], ['today', tr('Hoy', 'Today')]];

// Los campos crecen con su texto. Si cambia el ancho (rotación, barra de desplazamiento, ventana),
// el texto vuelve a repartirse en líneas y hay que recalcular la altura.
let lastWidth = 0;
const resizer = typeof ResizeObserver === 'function' ? new ResizeObserver(([entry]) => {
  const width = Math.round(entry.contentRect.width);
  if (width !== lastWidth) { lastWidth = width; $$('#v textarea').forEach(autosize); }
}) : null;

// En el celular la cabecera va fija a la pantalla y el contenido deja arriba un espacio de su mismo
// alto (--head-h, ver styles.css). Se vuelve a medir si la cabecera cambia de alto (texto más grande,
// giro del celular).
const headSizer = typeof ResizeObserver === 'function' ? new ResizeObserver(() => fitHead($('#v'))) : null;
function fitHead(view) {
  const head = view && $('.sticky-head', view);
  if (!head) { view?.style.removeProperty('--head-h'); return; }
  view.style.setProperty('--head-h', `${head.offsetHeight}px`);
  if (headSizer && head.dataset.sized !== '1') { head.dataset.sized = '1'; headSizer.disconnect(); headSizer.observe(head); }
}

// La cabecera fija muestra una línea suave solo cuando hay contenido pasando por debajo.
const markScrolled = () => document.documentElement.classList.toggle('scrolled', scrollY > 4);
addEventListener('scroll', markScrolled, { passive: true });


// «Hoy» ordena distinto sus bloques en pantallas amplias: se vuelve a dibujar al cruzar ese ancho.
const wideScreen = typeof matchMedia === 'function' ? matchMedia('(min-width: 1200px)') : null;
wideScreen?.addEventListener?.('change', () => { if (shownTab) render(); });

// ——— Punto de aviso en la barra de secciones ———
// Un punto discreto en una sección que tiene algo para ti, aunque estés en otra: en Hoy, de 5:00 a
// 12:00 si «Empieza tu día» no está terminado (y la intención o la gratitud están a la vista), y
// desde las 19:00 si el día sigue sin cerrar; entre medio, nada. En Plan, cuando toca cerrar la semana (domingo desde las 18:00
// hasta el lunes a mediodía, ver reviewReminder). Se mantiene, aunque estés en esa sección, hasta
// que se complete (cerrar el día o la semana). La tarjeta que hay que llenar lleva el mismo punto
// sobre su ícono, y se quita junto con el de la barra (al terminarla, no al empezar a escribir).
export function navDots(now = new Date()) {
  const T = today(), due = dueRituals(now), { morning } = due;
  const pending = { today: morning || due.evening, week: !!due.review };
  const labels = { today: morning ? tr('empieza tu día', 'start your day') : tr('cierra tu día', 'close your day'), week: tr('cierra tu semana', 'close your week') };
  $$('.ritual[data-ritual]').forEach(card => {
    const { ritual, period } = card.dataset;
    card.classList.toggle('has-dot', ritual === 'review' ? period === due.review : period === T && !!due[ritual]);
  });
  $$('#nav button[data-k]').forEach(b => {
    const k = b.dataset.k, dot = !!pending[k];
    b.classList.toggle('has-dot', dot);
    const span = b.querySelector('span');
    b.setAttribute('aria-label', dot ? `${span?.textContent || ''} · ${labels[k]}` : (span?.textContent || ''));
  });
}

export function renderNav() {
  if (resizer && $('#v')) resizer.observe($('#v'));
  // La marca, Ajustes y los atajos solo se ven en la barra lateral del computador (ver «Escritorio» en
  // styles.css). En el computador Ajustes va abajo en la barra lateral, con su nombre, y no arriba a la
  // derecha (una tuerca sola se veía suelta); en el celular sigue la tuerca de la cabecera.
  // Marca: el anillo y «focus» (el producto) grandes; debajo, más chico, «by estoico.» (la marca madre).
  $('#nav').innerHTML = `<div class="brand nav-brand" aria-hidden="true"><span class="brand-main"><svg class="brand-ring" viewBox="17 17 66 66"><path d="M77.57 45.14A28 28 0 1 1 54.86 22.43"/><circle cx="69.8" cy="30.2" r="6.5"/></svg><strong class="brand-name">focus</strong></span><span class="brand-by">by <span class="estoico">estoi<b>co</b><i>.</i></span></span></div>`
    // En el celular, el Diario va aparte, a la izquierda, en un círculo solo con su ícono (como el
    // buscador de la app Apple TV); las otras cuatro secciones, juntas en la barra. En el computador
    // ambos grupos se funden en la lista de la barra lateral (display: contents).
    + TABS().filter(([k]) => k === 'journal').map(([k, label]) => `<div class="nav-solo"><button data-a="go" data-k="${k}" aria-label="${label}" title="${label}">${icon(k)}<span>${label}</span></button></div>`).join('')
    + `<div class="nav-group"><i class="tab-pill" aria-hidden="true"></i>${TABS().filter(([k]) => k !== 'journal').map(([k, label]) => `<button data-a="go" data-k="${k}">${icon(k)}<span>${label}</span></button>`).join('')}</div>`
    + `<button class="nav-help nav-settings" data-a="settings">${icon('settings')}<span>${tr('Ajustes', 'Settings')}</span><i class="sync-dot" aria-hidden="true"></i></button>`
    + `<button class="nav-help" data-a="shortcuts">${icon('keyboard')}<span>${tr('Atajos de teclado', 'Keyboard shortcuts')}</span><kbd>?</kbd></button>`;
}

export function autosize(el) {
  if (!(el instanceof HTMLTextAreaElement)) return;
  el.style.height = 'auto';
  // Vacío, se mide con el texto de ayuda: si ocupa dos líneas, el recuadro también.
  if (!el.value && el.placeholder) {
    el.value = el.placeholder;
    el.style.height = el.scrollHeight + 'px';
    el.value = '';
    return;
  }
  el.style.height = el.scrollHeight + 'px';
}

// ——— Cada sección y cada periodo recuerdan dónde quedaste ———
// La posición se anota por sección y periodo (cada día en Hoy, cada semana o mes en Plan, cada mes
// en Diario). Al ir y volver entre secciones, o entre días (p. ej., ir a mañana y volver a hoy), se
// vuelve al mismo punto si pasaron menos de 7 minutos. Un periodo que no se había abierto, o
// pasado ese tiempo, se ve desde el inicio. Solo en memoria: al cerrar la app se olvida.
export const SCROLL_MEMORY_MS = 7 * 60 * 1000;
const scrollMemory = {};
const memoryKey = (tab, key = viewKey(tab)) => `${tab}|${key}`;
export function viewKey(tab) {
  if (tab === 'today') return U.date;
  if (tab === 'week') return 'w' + U.week;
  if (tab === 'month') return 'm' + U.month;
  if (tab === 'journal') return `${U.journalTab}·${U.journalMonth}·${isUnlocked() ? 1 : 0}`;
  return tab;
}
/** Anota la posición de lo que se deja (la sección y el periodo que muestra). */
export function rememberScroll(tab = U.tab, key = viewKey(tab), y = scrollY) {
  scrollMemory[memoryKey(tab, key)] = { y, at: Date.now() };
}
/** Posición a la que volver en `tab` (con el periodo que muestra), o 0 si no se abrió o pasó el tiempo. */
export function savedScroll(tab, now = Date.now()) {
  const m = scrollMemory[memoryKey(tab)];
  return m && now - m.at < SCROLL_MEMORY_MS ? m.y : 0;
}
export function restoreScroll(y) {
  if (!y) return;
  scrollTo(0, y);
  requestAnimationFrame(() => { scrollTo(0, y); markScrolled(); }); // tras ajustar la altura de los textos
}

/** Vuelve a dibujar. `toTop` lleva el scroll arriba (cambio de pantalla). Conserva el campo enfocado. */
let shownTab = null, shownKey = null;
export function render(toTop = false) {
  // Si la misma sección pasa a mostrar otro periodo (otro día en Hoy, otra semana o mes en Plan,
  // otro mes en Diario), se anota dónde quedó el anterior y el nuevo vuelve a su posición si se
  // vio hace poco; si no, se ve desde el inicio (la altura del periodo anterior no le sirve).
  const key = viewKey(U.tab), otherPeriod = U.tab === shownTab && key !== shownKey;
  // Otro día (u otra semana): sus tarjetas se ven plegadas, como siempre, y sin modo «Editar».
  if (FOLDS[U.tab]) {
    const seen = U.foldsFor[U.tab];
    if (seen !== undefined && seen !== key) { for (const k of FOLDS[U.tab]) U[k] = false; U.editing = null; }
    U.foldsFor[U.tab] = key;
  }
  if (otherPeriod) rememberScroll(shownTab, shownKey);
  shownKey = key;
  const top = toTop || otherPeriod, back = otherPeriod && !toTop ? savedScroll(U.tab) : 0;
  journalTab(shownTab, U.tab);
  shownTab = U.tab;
  const y = scrollY, active = document.activeElement;
  const focusKey = active?.dataset?.p || active?.dataset?.taskText || active?.dataset?.weekText;
  const caret = active?.selectionStart;
  const view = $('#v');
  document.documentElement.dataset.tasks = 'list'; // siempre lista (filas dentro de una tarjeta); las opciones «Tarjetas» y «Píldoras» se retiraron
  document.documentElement.dataset.type = 'geometric'; // tipografía elegida: Geométrica (Outfit en todo, Newsreader en lo escrito); ver «Tipografía» en styles.css
  view.innerHTML = VIEWS[U.tab]();
  if (!toTop) view.firstElementChild?.classList.remove('view');
  $$('#nav button[data-k]').forEach(b => {
    const on = b.dataset.k === U.tab;
    b.classList.toggle('on', on);
    b.setAttribute('aria-current', on ? 'page' : 'false');
  });
  placeTabPill();
  navDots();
  drawBackButton(view);
  fitHead(view);
  $$('textarea', view).forEach(autosize);
  requestAnimationFrame(() => $$('textarea', view).forEach(autosize));
  drawBackNow();
  scrollTo(0, top ? 0 : y);
  markScrolled();
  restoreScroll(back);
  if (focusKey && !top) {
    const el = $(`[data-p="${focusKey}"],[data-task-text="${focusKey}"],[data-week-text="${focusKey}"]`);
    if (el) { el.focus({ preventScroll: true }); if (caret != null) el.setSelectionRange?.(caret, caret); }
  }
  applyRitualFocus(view);
}

// ——— Rituales en primer plano ———
// Con un ritual abierto (Empieza/Cierra tu día, Intención/Revisión de la semana), el resto de la
// pantalla se atenúa: es un momento propio, no un formulario en el camino. Al abrirlo, además,
// la página lo sube hasta quedar justo bajo la cabecera (ver focusRitual).
// Solo cuando la persona lo abre: la apertura automática de la mañana o la noche no atenúa nada.
export const FOCUS_CARDS = ['morning', 'evening', 'weekIntent', 'review']; // Notas se abre en su propia hoja
let focused = null; // ritual abierto en primer plano
/** Tarjetas plegables de cada sección (se pliegan al cambiar de día o de semana). */
const FOLDS = { today: ['morning', 'evening'], week: ['weekIntent', 'review'] };
/**
 * Lleva a la vista una tarjeta (sin atenuar el resto): se usa al abrir un día desde el buscador del
 * Diario, para mostrar justo donde está lo encontrado. `key`: morning, evening o notes.
 */
export function revealCard(key) {
  const head = key === 'notes' ? $('#v [data-a="notesopen"]') : $(`#v .ritual-head[data-k="${key}"]`);
  const card = head?.closest('.card, section');
  if (!card) return;
  const sticky = $('#v .sticky-head')?.getBoundingClientRect().height || 0;
  scrollTo({ top: Math.max(0, Math.round(card.getBoundingClientRect().top + scrollY - sticky - 14)) });
  markScrolled();
}
const openRitual = view => [...view.querySelectorAll('.ritual.open')].find(s => FOCUS_CARDS.includes(s.querySelector('.ritual-head')?.dataset.k));
function applyRitualFocus(view) {
  const open = openRitual(view), card = open?.querySelector('.ritual-head').dataset.k === focused ? open : null;
  if (!card) focused = null;
  view.classList.toggle('ritual-focus', !!card);
  if (!card) { view.style.paddingBottom = ''; return; }
  // Se atenúan los hermanos de cada contenedor del ritual, salvo la cabecera fija.
  for (let el = card; el && el !== view; el = el.parentElement) {
    for (const sib of el.parentElement.children) {
      if (sib !== el && !sib.matches('.sticky-head, .back-now') && !sib.querySelector('.sticky-head')) sib.classList.add('dimmed');
    }
  }
}
/** Sube el ritual `key` hasta dejarlo bajo la cabecera fija, con un fundido del resto. */
export function focusRitual(key) {
  const view = $('#v'), card = openRitual(view);
  if (!card || card.querySelector('.ritual-head')?.dataset.k !== key) return;
  focused = key;
  applyRitualFocus(view);
  const head = $('.sticky-head', view)?.getBoundingClientRect().height || 0;
  const target = Math.max(0, Math.round(card.getBoundingClientRect().top + scrollY - head - 14));
  // Si la tarjeta está cerca del final, se agrega espacio abajo para que pueda subir del todo.
  view.style.paddingBottom = '';
  const missing = target + innerHeight - document.documentElement.scrollHeight;
  if (missing > 0) view.style.paddingBottom = `${parseFloat(getComputedStyle(view).paddingBottom) + missing + 24}px`; // se suma al espacio de la barra
  view.classList.add('dim-in');
  setTimeout(() => view.classList.remove('dim-in'), 450);
  const reduce = matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  scrollTo({ top: target, behavior: reduce ? 'auto' : 'smooth' });
}

/**
 * «Volver al presente»: un solo botón (#back-now) y una sola acción, igual en Hoy, Plan y Diario; aparece
 * solo cuando se mira otro día, semana o mes. Siempre en el color de acción (verde en claro, amarillo en
 * oscuro) y con «↺ Hoy»: como en los calendarios del iPhone o de Google, «Hoy» vale también para volver a
 * esta semana o este mes; el nombre completo («Volver a esta semana») queda como etiqueta accesible.
 * Dos lugares, que se cambian arrastrando el botón (backNowDrag en interactions.js; cfg.backNow,
 * `data-backnow`), sin ajuste:
 *  - 'date' (por defecto; el nombre viene de cuando iba en la fila de la fecha): arriba a la derecha,
 *    como burbuja justo bajo la cabecera fija. Cuelga de ella, así se mueve con la cabecera.
 *  - 'bottom': burbuja abajo a la derecha, sobre la barra de secciones.
 * Se probaron también un ícono con el número de hoy, una píldora centrada arriba y una burbuja abajo al
 * centro, y se descartaron.
 * Antes colgaba bajo la cabecera, a la derecha, justo en la esquina de la frase del día: parecía un
 * «volver a la frase de hoy». La flecha curva se refleja si el presente queda adelante.
 */
const BACK_STYLES = ['bottom'];
export const backNowStyle = () => (BACK_STYLES.includes(S?.cfg?.backNow) ? S.cfg.backNow : 'date');
function backNow() {
  const T = today(), month = T.slice(0, 7), week = iso(monday(new Date()));
  // De noche, con «¿Qué día quieres organizar?» a la vista, esa tarjeta ya ofrece volver a hoy: la
  // burbuja sobraría (y taparía la opción «Mañana»).
  if (U.tab === 'today' && U.date === shiftDate(T, 1) && planningTime()) return null;
  if (U.tab === 'today' && U.date !== T) return { a: 'date', k: T, later: U.date > T, label: tr('Hoy', 'Today'), full: tr('Volver a hoy', 'Back to today') };
  if (U.tab === 'week' && U.week !== week) return { a: 'thisweek', later: U.week > week, label: tr('Esta semana', 'This week'), full: tr('Volver a esta semana', 'Back to this week') };
  if (U.tab === 'month' && U.month !== month) return { a: 'thismonth', later: U.month > month, label: tr('Este mes', 'This month'), full: tr('Volver a este mes', 'Back to this month') };
  if (U.tab === 'journal' && isUnlocked() && U.journalMonth !== month) return { a: 'thisjournal', later: U.journalMonth > month, label: tr('Este mes', 'This month'), full: tr('Volver a este mes', 'Back to this month') };
  return null;
}
/** Dónde va el botón: en la fila de la fecha ('date') o colgando de la cabecera fija (burbujas abajo). */
// Las dos burbujas cuelgan de la cabecera fija (arriba: justo bajo ella; abajo: fija sobre la barra).
function backNowSlot(head) { return head; }
// El botón vive dentro de la cabecera fija: así se mueve siempre con ella (también en el rebote del
// iPhone). Como la vista se vuelve a dibujar, se guarda aquí y se vuelve a poner en su lugar cada vez.
let backBtn = null;
function drawBackNow() {
  backBtn ||= $('#back-now');
  const btn = backBtn, b = backNow(), head = $('#v .sticky-head'), style = backNowStyle();
  if (!btn) return;
  document.documentElement.dataset.backnow = style;
  const wasHidden = btn.hidden || !btn.isConnected;
  btn.hidden = !b || !head;
  document.documentElement.classList.toggle('has-back-now', !btn.hidden);
  if (btn.hidden) return;
  const slot = backNowSlot(head, style);
  if (btn.parentElement !== slot) { if (slot.classList.contains('range-nav')) slot.prepend(btn); else slot.append(btn); }
  // Aparece con una animación solo al mostrarse, no cada vez que se redibuja la pantalla.
  btn.classList.toggle('enter', wasHidden);
  btn.dataset.a = b.a;
  if (b.k) btn.dataset.k = b.k; else delete btn.dataset.k;
  btn.innerHTML = `${icon('back', `icon${b.later ? '' : ' flip'}`)}<span>${b.label}</span>`;
  btn.setAttribute('aria-label', b.full);
  btn.title = `${b.full} · ${tr('Mantén presionado y arrastra para moverlo arriba o abajo', 'Press and hold, then drag to move it up or down')}`;
}

export function focusEnd(el) {
  if (!el) return false;
  el.focus({ preventScroll: true });
  const end = el.value?.length ?? 0;
  el.setSelectionRange?.(end, end);
  el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  return true;
}

/**
 * Vuelve a dibujar animando el cambio de lugar de las tareas (técnica FLIP): se anota dónde estaba
 * cada una, se dibuja y cada tarea se desliza desde su lugar anterior al nuevo. Se usa cuando una
 * tarea recién marcada baja al final de su grupo.
 */
export function renderMoving() {
  const rows = () => [...document.querySelectorAll('#v [data-move]')];
  const before = new Map(rows().map(el => [el.dataset.move, el.getBoundingClientRect().top]));
  render();
  if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (const el of rows()) {
    const was = before.get(el.dataset.move);
    if (was === undefined) continue;
    const dy = was - el.getBoundingClientRect().top;
    if (Math.abs(dy) < 1) continue;
    el.style.transition = 'none';
    el.style.transform = `translateY(${dy}px)`;
    el.getBoundingClientRect();
    el.style.transition = 'transform .38s cubic-bezier(.2, .8, .2, 1)';
    el.style.transform = '';
    el.addEventListener('transitionend', () => { el.style.transition = ''; }, { once: true });
  }
}

/**
 * La sombra de la sección activa es una sola pieza que se desliza de una sección a otra (como en
 * WhatsApp), también al pasar el pulgar por la barra (tabSlide). Se mide sobre el botón activo; la
 * primera vez (o tras redibujar la barra) aparece sin animación.
 */
export function placeTabPill() {
  // El círculo del Diario, tan ancho como alta es la barra (cambia con «Texto más grande»).
  const solo = $('#nav .nav-solo'), group = $('#nav .nav-group');
  if (solo && group) solo.style.width = getComputedStyle(group).display === 'contents' ? '' : `${group.offsetHeight}px`;
  const pill = $('#nav .tab-pill'), on = $('#nav button.on'), host = pill?.offsetParent;
  if (!pill) return;
  // En el celular el Diario queda fuera de la barra (su círculo se marca solo); ahí la sombra se oculta.
  if (!on || !on.offsetWidth || !host?.contains(on)) { pill.style.opacity = '0'; return; }
  const first = !pill.dataset.placed;
  if (first) pill.style.transition = 'none';
  const r = on.getBoundingClientRect(), h = host.getBoundingClientRect();
  pill.style.opacity = '1';
  pill.style.width = `${r.width}px`;
  pill.style.height = `${r.height}px`;
  pill.style.transform = `translate(${r.left - h.left - host.clientLeft}px, ${r.top - h.top - host.clientTop}px)`;
  if (first) { pill.getBoundingClientRect(); pill.style.transition = ''; pill.dataset.placed = '1'; }
}
if (typeof window !== 'undefined') window.addEventListener('resize', () => { const p = $('#nav .tab-pill'); if (p) { delete p.dataset.placed; placeTabPill(); } });
