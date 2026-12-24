// Hojas inferiores: opciones de tarea, pendientes, hábito, evento, bienvenida.
// Todas usan el mismo <dialog id="sheet">; los ajustes tienen su propio diálogo en index.html.
import { S, save } from './state.js';
import { U, toast, toastUndo } from './ui.js';
import {
  dayTasks, dropTask, getTask, isFocusKey, moveTask, moveWeekTaskToNext, overdue, removeTask,
  deleteWeekTask, isWeekend, offerMonday, repeatTask, restore, settleOverdue, setWeekGoal, taskToWeek, weekForDay, weekKey, snapshot, toggleFocus, toggleWeekFocus,
} from './tasks.js';
import { consistency, deleteHabit, frequencyLabel, isDone, isWeekly, saveHabit, streak, toggle } from './habits.js';
import { CATEGORY_ORDER, EVENT_ORDER, categoryColor, categoryName } from './categories.js';
import { icon } from './icons.js';
import { render } from './render.js';
import { HABIT_IDEAS } from './habitIdeas.js';
import { clearNotes, notesEditor, notesWritten } from './views/notes.js';
import { MAX_EVENT_DAYS, putEvent, shiftEnd } from './events.js';
import { isPastWeek, isLockedDay, isLockedWeek } from './rituals.js';
import { dayMonth, monthYear, plural, tr } from './i18n.js';
import { $, $$, DAYS, DAY_SHORT, daysInMonth, esc, iso, monday, p2, parseDate, shiftDate, shiftMonth, today, weekday } from './util.js';

const sheet = () => $('#sheet');
export function openSheet(title, body, onMount) {
  const dlg = sheet();
  dlg.innerHTML = `<div class="sheet-grip" aria-hidden="true"></div><div class="sheet-head"><h2>${title}</h2><button class="icon-btn" data-a="dismiss" aria-label="${tr('Cerrar', 'Close')}">${icon('close')}</button></div><div class="sheet-body">${body}</div>`;
  // La hoja se enfoca a sí misma (no la «X»): sin anillo de foco suelto en el celular; Tab entra al contenido.
  if (!dlg.open) { dlg.showModal(); dlg.focus(); }
  onMount?.(dlg);
}
export const closeSheet = () => { if (sheet().open) sheet().close(); };

// ——— Notas en modo enfoque ———
// Una ventana flotante con bordes redondeados, que no ocupa toda la pantalla (en el celular, arriba y
// con margen a los lados; en computador, centrada): la barra de formato arriba y el espacio para escribir. Se guarda sola mientras se escribe (views/notes.js).
// Con el teclado del celular abierto, la ventana no se mueve ni se achica: el teclado queda encima de
// su parte de abajo. El texto gana espacio abajo (--kb) para poder subir, y
// la línea en que se escribe se mantiene a la vista sobre el teclado (keepCaretVisible).
function keyboardHeight() {
  const vv = window.visualViewport;
  return vv ? Math.max(0, Math.round(innerHeight - vv.height - vv.offsetTop)) : 0;
}
function trackKeyboard() {
  const dlg = sheet(), vv = window.visualViewport;
  if (!dlg.classList.contains('notes-sheet')) return;
  const keyboard = keyboardHeight();
  // La ventana no llega al borde de abajo: solo cuenta la parte que el teclado le tapa.
  const covered = vv && keyboard ? Math.max(0, Math.round(dlg.getBoundingClientRect().bottom - (vv.offsetTop + vv.height))) : 0;
  dlg.style.setProperty('--kb', `${covered}px`);
  // Al escribir, el iPhone desplaza la pantalla para acercar el cursor al teclado y la parte de
  // arriba de la ventana (título y barra de formato) quedaba fuera de la vista. La ventana sigue
  // a la pantalla visible: se corre lo mismo que se desplazó y su parte superior queda arriba.
  dlg.style.setProperty('--vv-top', `${vv ? Math.max(0, Math.round(vv.offsetTop)) : 0}px`);
  dlg.classList.toggle('keyboard', keyboard > 80);
  keepCaretVisible();
}
function keepCaretVisible() {
  const editor = $('#notesEditor', sheet()), sel = window.getSelection(), vv = window.visualViewport;
  if (!editor || !vv || !sel?.rangeCount || !editor.contains(sel.anchorNode)) return;
  const range = sel.getRangeAt(0).cloneRange();
  let rect = range.getClientRects()[0];
  if (!rect) { const node = sel.anchorNode.nodeType === Node.ELEMENT_NODE ? sel.anchorNode : sel.anchorNode.parentElement; rect = node?.getBoundingClientRect(); }
  if (!rect) return;
  const limit = vv.offsetTop + vv.height - 28; // borde de arriba del teclado, con un margen
  if (rect.bottom > limit) editor.scrollTop += rect.bottom - limit;
}
// ——— Reordenar hábitos ———
// Ventana centrada con una fila compacta por hábito (su color, su nombre y ≡). Se arrastra la fila y
// las demás se corren en vivo para hacerle espacio (como en la app Bolsa del iPhone). El orden es un
// borrador: queda fijo al tocar ✓ arriba a la derecha; si se cierra de otra forma, no cambia nada.
let orderDraft = [];
const habitById = id => S.h.find(h => h.id === id);
function orderRows() {
  return orderDraft.map(id => {
    const h = habitById(id);
    if (!h) return '';
    return `<div class="order-row" data-order="${esc(h.id)}" style="--c:${categoryColor(h.color ?? 0)}">
      <i class="order-dot"></i><span class="order-name">${esc(h.name)}</span><span class="order-bars" aria-hidden="true">${icon('bars')}</span>
    </div>`;
  }).join('');
}
/** Arrastre con desplazamiento en vivo: la fila sigue al dedo y las demás se corren a su lugar. */
function orderDrag(list) {
  let drag = null;
  const rowsOf = () => [...list.querySelectorAll('.order-row')];
  list.addEventListener('pointerdown', e => {
    const row = e.target.closest('.order-row');
    if (!row || (e.pointerType === 'mouse' && e.button !== 0)) return;
    const rows = rowsOf(), from = rows.indexOf(row);
    const step = rows.length > 1 ? rows[1].getBoundingClientRect().top - rows[0].getBoundingClientRect().top : row.offsetHeight + 8;
    drag = { row, rows, from, to: from, step, y0: e.clientY, id: e.pointerId, active: false };
  });
  list.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    const dy = e.clientY - drag.y0;
    if (!drag.active) {
      if (Math.abs(dy) < 4) return;
      drag.active = true;
      list.classList.add('is-sorting');
      drag.row.classList.add('lifted');
      try { drag.row.setPointerCapture(e.pointerId); } catch { /* sin captura */ }
    }
    e.preventDefault();
    const { rows, from, step } = drag, last = rows.length - 1;
    // La fila no sale de la lista.
    const clamped = Math.max(-from * step - 6, Math.min((last - from) * step + 6, dy));
    drag.row.style.transform = `translateY(${clamped}px)`;
    const to = Math.max(0, Math.min(last, from + Math.round(clamped / step)));
    if (to === drag.to) return;
    drag.to = to;
    rows.forEach((r, i) => {
      if (r === drag.row) return;
      const shift = from < to && i > from && i <= to ? -step : to < from && i >= to && i < from ? step : 0;
      r.style.transform = shift ? `translateY(${shift}px)` : '';
    });
  });
  const end = e => {
    if (!drag || drag.id !== e.pointerId) return;
    const { row, from, to, step, active } = drag;
    drag = null;
    if (!active) return;
    // La fila se acomoda en su lugar nuevo y después la lista se vuelve a dibujar en el orden borrador.
    row.classList.remove('lifted');
    row.style.transform = `translateY(${(to - from) * step}px)`;
    setTimeout(() => {
      const [id] = orderDraft.splice(from, 1);
      orderDraft.splice(to, 0, id);
      list.classList.remove('is-sorting');
      list.innerHTML = orderRows();
    }, 170);
  };
  list.addEventListener('pointerup', end);
  list.addEventListener('pointercancel', end);
}
export function habitOrderSheet() {
  orderDraft = S.h.map(h => h.id);
  openSheet(tr('Reordenar hábitos', 'Reorder habits'), `<p class="muted small" style="margin:-2px 2px 12px">${tr('Arrastra los hábitos para cambiar su orden.', 'Drag habits to change their order.')}</p>
    <div class="order-list" id="habitOrder">${orderRows()}</div>`, dlg => {
    // Ventana al centro de la pantalla, con bordes redondeados (como Notas), en vez de hoja desde abajo.
    dlg.classList.add('center-sheet');
    dlg.addEventListener('close', () => { dlg.classList.remove('center-sheet'); orderDraft = []; }, { once: true });
    // Arriba a la derecha, ✓ deja fijo el orden (en lugar de la ✕).
    const close = $('.sheet-head [data-a="dismiss"]', dlg);
    if (close) close.outerHTML = `<button type="button" class="order-done" data-a="habitorderdone" aria-label="${tr('Listo: guardar el orden', 'Done: save the order')}" title="${tr('Listo', 'Done')}">${icon('check')}</button>`;
    orderDrag($('#habitOrder', dlg));
  });
}
/** ✓: el orden del borrador queda fijo. */
export function saveHabitOrder() {
  if (orderDraft.length === S.h.length) {
    const next = orderDraft.map(habitById).filter(Boolean);
    if (next.length === S.h.length && next.some((h, i) => h !== S.h[i])) { S.h = next; save(); }
  }
  closeSheet();
  render();
}

/** Borra la nota abierta y ofrece recuperarla. */
export function clearNotesNow() {
  const undo = clearNotes();
  if (!undo) return;
  sheet().dispatchEvent(new Event('notes:changed'));
  $('#notesEditor', sheet())?.focus({ preventScroll: true });
  toastUndo(tr('Nota borrada', 'Note deleted'), () => {
    if (undo()) sheet().dispatchEvent(new Event('notes:changed'));
    else render(); // la ventana ya se cerró: la tarjeta de Hoy vuelve a mostrarla
  });
}
export function notesSheet(date) {
  const d = parseDate(date);
  const title = date === today() ? tr('Notas de hoy', 'Today’s notes') : `${tr('Notas', 'Notes')} · ${DAYS[weekday(d)]} ${d.getDate()}`;
  openSheet(title, notesEditor(date), dlg => {
    dlg.classList.add('notes-sheet');
    trackKeyboard();
    window.visualViewport?.addEventListener('resize', trackKeyboard);
    window.visualViewport?.addEventListener('scroll', trackKeyboard);
    // Basurero para empezar la nota de cero: arriba, junto a la ✕ (lejos de donde se escribe y de
    // «Guardar»), y solo si hay algo escrito. Borra al instante y ofrece «Deshacer».
    const trash = document.createElement('button');
    trash.type = 'button';
    trash.className = 'icon-btn notes-clear';
    trash.dataset.a = 'notesclear';
    trash.setAttribute('aria-label', tr('Borrar la nota', 'Delete the note'));
    trash.title = tr('Borrar la nota', 'Delete the note');
    trash.innerHTML = icon('trash');
    // Arriba a la derecha, «Guardar» reemplaza a la ✕ (que se prestaba a confusión: ¿descarta lo
    // escrito?). Las notas se guardan solas al escribir; el botón deja claro que queda guardado y cierra.
    const close = $('.sheet-head [data-a="dismiss"]', dlg);
    if (close) {
      close.outerHTML = `<button type="button" class="btn small notes-done" data-a="notesdone">${icon('check')}${tr('Guardar', 'Save')}</button>`;
    }
    $('.sheet-head .notes-done', dlg)?.before(trash);
    const showTrash = () => { trash.hidden = !notesWritten(); };
    showTrash();
    const onType = () => requestAnimationFrame(() => { trackKeyboard(); showTrash(); });
    // El navegador también puede correr el contenido de la ventana al enfocar el texto: se mantiene
    // fija (solo el texto se desplaza, dentro de su recuadro).
    const pinTop = e => { if (e.target === dlg || e.target.classList?.contains('sheet-body') || e.target.classList?.contains('notes')) e.target.scrollTop = 0; };
    dlg.addEventListener('scroll', pinTop, true);
    dlg.addEventListener('input', onType);
    document.addEventListener('selectionchange', onType);
    dlg.addEventListener('close', () => {
      window.visualViewport?.removeEventListener('resize', trackKeyboard);
      window.visualViewport?.removeEventListener('scroll', trackKeyboard);
      dlg.removeEventListener('input', onType);
      dlg.removeEventListener('scroll', pinTop, true);
      dlg.style.removeProperty('--vv-top');
      document.removeEventListener('selectionchange', onType);
      dlg.classList.remove('notes-sheet', 'keyboard');
      dlg.style.removeProperty('--kb');
      render(); // la tarjeta de Hoy muestra lo recién escrito
    }, { once: true });
    dlg.addEventListener('notes:changed', showTrash);
    // Una nota vacía queda lista para escribir; una con texto se abre para leer primero.
    const editor = $('#notesEditor', dlg);
    if (editor?.classList.contains('is-empty')) setTimeout(() => editor.focus({ preventScroll: true }), 60);
  });
}

// ——— Selector de día (próximas dos semanas + calendario) ———
function datePicker(action, attrs, from = today()) {
  const T = today();
  const buttons = Array.from({ length: 14 }, (_, i) => {
    const d = shiftDate(T, i), pd = parseDate(d);
    return `<button data-a="${action}" ${attrs} data-date="${d}" class="${d === T ? 'today' : ''}"${d === from ? ' disabled' : ''}>${DAY_SHORT[weekday(pd)]}<b>${pd.getDate()}</b></button>`;
  }).join('');
  return `<div class="date-grid">${buttons}</div>`;
}
/**
 * «Otra fecha…»: plegada al final, como un enlace discreto. Posponer algo más allá de dos semanas
 * es raro, así que no ocupa espacio hasta que se pide.
 */
function otherDate(action, attrs) {
  const T = today();
  return `<details class="other-date"><summary>${tr('Otra fecha…', 'Another date…')}</summary>
    <div class="other-date-row"><input id="pickDate" class="input" type="date" min="${T}" aria-label="${tr('Otra fecha', 'Another date')}">
    <button class="btn secondary" data-a="${action}" ${attrs} data-date="" data-from-input="1">${tr('Mover', 'Move')}</button></div></details>`;
}

// ——— Tarea del día ———
/**
 * Aviso tras mover: «Pasada a mañana» solo si el destino es realmente mañana; si no, se nombra el
 * día («Pasada al viernes 20»). También «hoy» cuando corresponde.
 */
const shortDay = date => { const pd = parseDate(date); return tr(`${DAYS[weekday(pd)].toLowerCase()} ${pd.getDate()}`, `${DAYS[weekday(pd)]} ${pd.getDate()}`); };
function dayName(target, es, en) {
  const T = today(), pd = parseDate(target);
  if (target === T) return tr(`${es} hoy`, `${en} today`);
  if (target === shiftDate(T, 1)) return tr(`${es} mañana`, `${en} tomorrow`);
  return tr(`${es}l ${DAYS[weekday(pd)].toLowerCase()} ${pd.getDate()}`, `${en} ${DAYS[weekday(pd)]} ${pd.getDate()}`);
}
export function taskMenu(date, key) {
  const row = getTask(date, key);
  if (!row) return;
  // Día cerrado (más de 7 días): solo sacar lo pendiente de ahí, sin cambiar el registro.
  if (isLockedDay(date)) {
    if (row.c) return;
    const T = today();
    openSheet(`<span class="caps">${esc(row.t)}</span>`, `<div class="menu">
      <button data-a="taskmove" data-k="${key}" data-date="${T}">${icon('tomorrow')}${tr('Pasar a hoy', 'Move to today')}</button>
      <button data-a="taskweek" data-k="${key}" data-w="${weekKey(T)}">${icon('week')}${tr('Pasar a esta semana', 'Move to this week')}</button>
      ${row.drop ? '' : `<button data-a="taskleave" data-k="${key}">${icon('check')}${tr('Dejar en su día', 'Leave on its day')}</button>`}
    </div><p class="muted small" style="margin:14px 2px 0">${tr('Este día ya es parte de tu registro: lo pendiente se puede pasar a hoy o a esta semana.', 'This day is part of your record: what’s pending can move to today or this week.')}</p>`);
    return;
  }
  const focus = isFocusKey(key), tomorrow = shiftDate(date, 1), T = today();
  // En un día pasado lo natural es traerla a hoy; en los demás, pasarla al día siguiente.
  const moveFirst = date < T
    ? `<button data-a="taskmove" data-k="${key}" data-date="${T}">${icon('tomorrow')}${tr('Pasar a hoy', 'Move to today')}</button>`
    : tomorrow === shiftDate(T, 1)
      ? `<button data-a="taskmove" data-k="${key}" data-date="${tomorrow}">${icon('tomorrow')}${tr('Pasar a mañana', 'Move to tomorrow')}</button>`
      // En un día futuro, «mañana» no es el día siguiente: se dice así y se muestra la fecha.
      : `<button data-a="taskmove" data-k="${key}" data-date="${tomorrow}">${icon('tomorrow')}<span class="menu-text">${tr('Pasar al día siguiente', 'Move to the next day')}<small>${shortDay(tomorrow)}</small></span></button>`;
  // «Repetir mañana»: una copia pendiente al día siguiente (u hoy, si es de un día pasado); la tarea se
  // queda donde está. Para las hechas y también para las pendientes (algo que se hará otra vez).
  const again = date < T ? T : tomorrow;
  const repeatLabel = again === shiftDate(T, 1) ? tr('Repetir mañana', 'Repeat tomorrow') : again === T ? tr('Repetir hoy', 'Repeat today')
    : `<span class="menu-text">${tr('Repetir el día siguiente', 'Repeat the next day')}<small>${shortDay(again)}</small></span>`;
  const repeatBtn = `<button data-a="taskrepeat" data-k="${key}" data-date="${again}">${icon('repeat')}${repeatLabel}</button>`;
  // Hecha: queda como registro (ni nombre ni foco cambian). Se puede repetir otro día o eliminar.
  if (row.c) {
    openSheet(`<span class="caps">${esc(row.t)}</span>`, `<div class="menu">
      ${repeatBtn}
      <button class="danger" data-a="taskdelete" data-k="${key}">${icon('trash')}${tr('Eliminar', 'Delete')}</button>
    </div>`);
    return;
  }
  openSheet(`<span class="caps">${esc(row.t)}</span>`, `<div class="menu">
    ${moveFirst}
    <button data-a="taskpick" data-k="${key}">${icon('calendar')}${tr('Pasar a otro día', 'Move to another day')}</button>
    ${repeatBtn}
    <button class="danger" data-a="taskdelete" data-k="${key}">${icon('trash')}${tr('Eliminar', 'Delete')}</button>
  </div>${row.source ? `<p class="muted small" style="margin:14px 2px 0">${tr('Viene de tu semana: al marcarla como hecha también se marca allí, y si le cambias el nombre, cambia en tu semana y en los demás días.', 'This comes from your week: marking it done also marks it there, and renaming it renames it in your week and on the other days.')}</p>` : ''}`);
}
/** «Pasar a otro día»: un día, esta semana o la próxima (sin día). */
export function taskPick(date, key) {
  const row = getTask(date, key);
  if (!row) return;
  const thisWeek = weekKey(today()), nextWeek = shiftDate(thisWeek, 7);
  openSheet(tr('¿Cuándo?', 'When?'), datePicker('taskmove', `data-k="${key}"`, date)
    + `<div class="when-more">
      <button class="btn quiet" data-a="taskweek" data-k="${key}" data-w="${thisWeek}">${icon('week')}${tr('Esta semana (sin día)', 'This week (no day)')}</button>
      <button class="btn quiet" data-a="taskweek" data-k="${key}" data-w="${nextWeek}">${icon('week')}${tr('Próxima semana (sin día)', 'Next week (no day)')}</button>
    </div>${otherDate('taskmove', `data-k="${key}"`)}`);
}
/** «Repetir mañana» (hecha o pendiente): una copia pendiente en ese día; la original se queda. */
export function doRepeatTask(date, key, target) {
  const result = repeatTask(date, key, target);
  closeSheet();
  if (result.error) { toast(result.error); return; }
  render();
  const pd = parseDate(target), when = target === today() ? tr('hoy', 'today') : target === shiftDate(today(), 1) ? tr('mañana', 'tomorrow')
    : tr(`el ${DAYS[weekday(pd)].toLowerCase()} ${pd.getDate()}`, `${DAYS[weekday(pd)]} ${pd.getDate()}`);
  const msg = result.wasFocus && !result.focus ? tr(`Se repite ${when}, fuera del foco (ya tenía tres)`, `Repeats ${when}, outside focus (it already had three)`)
    : tr(`Se repite ${when}`, `Repeats ${when}`);
  toastUndo(msg, () => { restore(result.undo); render(); });
}
export function doTaskToWeek(date, key, week) {
  const result = taskToWeek(date, key, today(), week || undefined);
  closeSheet();
  if (result.error) { toast(result.error); return; }
  render();
  const next = result.week > weekKey(today());
  const msg = result.unscheduled ? tr('Se quitó de este día · sigue en tu semana', 'Removed from this day · still in your week')
    : next ? (result.list === 'a' ? tr('Pasó al foco de la próxima semana · está en Semana', 'Moved to next week’s focus · it’s in Week') : tr('Pasó a la próxima semana · está en Semana', 'Moved to next week · it’s in Week'))
      : result.list === 'a' ? tr('Pasó al foco de la semana · está en Semana', 'Moved to this week’s focus · it’s in Week')
        : tr('Pasó a la semana · está en Semana', 'Moved to the week · it’s in Week');
  toastUndo(msg, () => { restore(result.undo); render(); });
}
export function doMoveTask(date, key, target) {
  if (!target) { toast(tr('Elige una fecha.', 'Pick a date.')); return; }
  const result = moveTask(date, key, target);
  closeSheet();
  if (result.error) { toast(result.error); return; }
  render();
  const pd = parseDate(target);
  const message = result.merged ? tr('Ese día ya la tenía: quedó una sola', 'That day already had it: kept just one') : dayName(target, 'Pasada a', 'Moved to');
  toastUndo(message, () => { restore(result.undo); render(); });
}
export function doDeleteTask(date, key) {
  const undo = snapshot([date]);
  removeTask(date, key);
  closeSheet();
  render();
  toastUndo(tr('Tarea eliminada', 'Task deleted'), () => { restore(undo); render(); });
}
export function doToggleFocus(date, key) {
  // Una tarea hecha puede salir del foco (corregir o liberar el lugar), pero no entrar: sería contar
  // como foco cumplido algo que no se eligió como prioridad antes de hacerlo.
  if (getTask(date, key)?.c && !isFocusKey(key)) return;
  const result = toggleFocus(date, key);
  if (result.error) toast(result.error);
  render();
}

// ——— Pendientes de días anteriores ———
/** Abre la hoja como ventana centrada (ver «Reordenar hábitos»). */
function centered(dlg) {
  dlg.classList.add('center-sheet');
  dlg.addEventListener('close', () => dlg.classList.remove('center-sheet'), { once: true });
}
// Pendientes y cerrar el día comparten el formato: la lista de siempre. Tocar el círculo es «ya la
// hice» (queda hecha en su día: muchas veces se hizo y no se marcó); ⋯ ofrece dos opciones para una
// tarea puntual (p. ej., «Pasar a esta semana» · «Ya no la haré»); el resto va con el botón grande,
// que dice lo que hará («Pasar las 3 a hoy»). «Decidir después» aplica lo marcado y deja el resto
// pendiente. Antes cada tarea tenía un selector «Hoy · Esta semana · En su día» que no decía qué
// pasaba, y no había forma de decir que ya se hizo.
const overdueChoice = new WeakMap(); // fila de la tarea → lo elegido (mientras la ventana está abierta)
const ACTION = () => ({ today: tr('Pasar a hoy', 'Move to today'), tomorrow: tr('Pasar a mañana', 'Move to tomorrow'), monday: tr('Pasar al lunes', 'Move to Monday'),
  week: tr('Pasar a esta semana', 'Move to this week'), nextweek: tr('Pasar a la próxima semana', 'Move to next week'), drop: tr('Ya no la haré', 'I won’t do it') });
const TAG = () => ({ today: tr('→ Hoy', '→ Today'), tomorrow: tr('→ Mañana', '→ Tomorrow'), monday: tr('→ Lunes', '→ Monday'),
  week: tr('→ Esta semana', '→ This week'), nextweek: tr('→ Próxima semana', '→ Next week'), drop: tr('Ya no la haré', 'Won’t do') });
const TO = () => ({ today: tr('a hoy', 'to today'), tomorrow: tr('a mañana', 'to tomorrow'), monday: tr('al lunes', 'to Monday') });
/** Qué ofrece cada ventana: el destino del botón grande y las dos opciones de ⋯. */
let sheetPlan = { bulk: 'today', more: ['week', 'drop'], later: '' };
const overduePlanFor = T => isWeekend(T)
  ? { bulk: 'monday', more: ['today', 'drop'], later: tr('Decidir después', 'Decide later') }   // fin de semana: lo del trabajo, al lunes
  : { bulk: 'today', more: ['week', 'drop'], later: tr('Decidir después', 'Decide later') };
/** Una fila: círculo («ya la hice»), el nombre, la etiqueta de lo elegido y ⋯ con sus opciones. */
function pickRow({ date, key, row }) {
  const c = overdueChoice.get(row) || '';
  return `<div class="overdue-row${c === 'done' ? ' done' : ''}${c && c !== 'done' ? ' picked' : ''}" data-date="${date}" data-k="${key}">
    <button class="check${c === 'done' ? ' on' : ''}" data-a="overduecheck" aria-pressed="${c === 'done'}" aria-label="${tr('Ya la hice', 'I did it')}">${icon('check')}</button>
    <span class="caps overdue-name">${isFocusKey(key) ? icon('star', 'icon star-fill') : ''}${esc(row.t)}</span>
    <span class="overdue-tag">${c && c !== 'done' ? TAG()[c] : ''}</span>
    <button class="task-btn" data-a="overduemore" aria-expanded="false" aria-label="${tr('Más opciones', 'More options')}">${icon('more')}</button>
    <div class="overdue-more" hidden>${sheetPlan.more.map(k => `<button class="btn small quiet${c === k ? ' on' : ''}" data-a="overduepick" data-to="${k}" aria-pressed="${c === k}">${ACTION()[k]}</button>`).join('')}</div>
  </div>`;
}
/** Las tareas de la ventana abierta (filas con su tarea). */
const sheetRows = dlg => [...(dlg?.querySelectorAll('.overdue-row') || [])].map(el => ({ el, date: el.dataset.date, key: +el.dataset.k, row: getTask(el.dataset.date, +el.dataset.k) })).filter(x => x.row);
/** Botón grande y «Decidir después»: dicen lo que harán según lo marcado. */
function overdueLabel(dlg) {
  const btn = dlg?.querySelector('.overdue-done .btn');
  if (!btn) return;
  const rows = sheetRows(dlg), left = rows.filter(x => !overdueChoice.get(x.row)).length, touched = rows.length - left;
  const to = TO()[sheetPlan.bulk];
  btn.textContent = !left ? tr('Listo', 'Done')
    : !touched ? (left === 1 ? tr(`Pasarla ${to}`, `Move it ${to}`) : tr(`Pasar las ${left} ${to}`, `Move all ${left} ${to}`))
      : left === 1 ? tr(`Pasar la que queda ${to}`, `Move the one left ${to}`) : tr(`Pasar las ${left} que quedan ${to}`, `Move the ${left} left ${to}`);
  const later = dlg.querySelector('[data-a="overduelater"]');
  if (later) later.hidden = !left || !sheetPlan.later;
}
/** Pinta una fila según lo elegido (sin volver a dibujar la ventana: no salta). */
function paintRow(el, c) {
  el.classList.toggle('done', c === 'done');
  el.classList.toggle('picked', !!c && c !== 'done');
  const check = el.querySelector('.check');
  check.classList.toggle('on', c === 'done');
  check.setAttribute('aria-pressed', c === 'done');
  el.querySelector('.overdue-tag').textContent = c && c !== 'done' ? TAG()[c] : '';
  for (const b of el.querySelectorAll('.overdue-more button')) { const on = b.dataset.to === c; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); }
}
function setChoice(el, c) {
  const row = getTask(el.dataset.date, +el.dataset.k);
  if (!row) return;
  if (c) overdueChoice.set(row, c); else overdueChoice.delete(row);
  paintRow(el, c);
  overdueLabel(el.closest('dialog'));
}
/** Círculo: «ya la hice» (otra vez, deshace). */
export function overdueCheck(btn) {
  const el = btn.closest('.overdue-row'), row = getTask(el.dataset.date, +el.dataset.k);
  setChoice(el, overdueChoice.get(row) === 'done' ? '' : 'done');
}
/** ⋯: muestra u oculta las dos opciones de esa tarea. */
export function overdueMore(btn) {
  const el = btn.closest('.overdue-row'), box = el.querySelector('.overdue-more');
  box.hidden = !box.hidden;
  btn.setAttribute('aria-expanded', String(!box.hidden));
}
/** Una opción de ⋯ (tocarla de nuevo la quita y la tarea vuelve a ir con el botón grande). */
export function overduePick(btn) {
  const el = btn.closest('.overdue-row'), row = getTask(el.dataset.date, +el.dataset.k);
  const c = btn.dataset.to;
  setChoice(el, overdueChoice.get(row) === c ? '' : c);
  el.querySelector('.overdue-more').hidden = true;
  el.querySelector('[data-a="overduemore"]').setAttribute('aria-expanded', 'false');
}
/** Grupos por día (la fecha una vez). */
function overdueGroups(items) {
  const byDay = new Map();
  for (const item of items) byDay.set(item.date, [...(byDay.get(item.date) || []), item]);
  return [...byDay].map(([date, list]) => {
    const pd = parseDate(date);
    return `<section class="overdue-day"><h3 class="label">${DAYS[weekday(pd)]} ${pd.getDate()}</h3>${list.map(pickRow).join('')}</section>`;
  }).join('');
}
const overdueFoot = later => `<div class="row-actions overdue-done"><button class="btn" data-a="overduedone"></button>
    ${later ? `<button type="button" class="link overdue-later" data-a="overduelater">${later}</button>` : ''}</div>`;
export function overdueSheet() {
  const T = today(), items = overdue(T);
  if (!items.length) { closeSheet(); render(); return; }
  sheetPlan = overduePlanFor(T);
  openSheet(tr('Pendientes', 'Left over'), `<p class="muted small overdue-intro">${isWeekend(T)
    ? tr('Si ya la hiciste, márcala. Lo demás, al lunes, o elige en ⋯.', 'If you already did it, check it. The rest goes to Monday, or choose in ⋯.')
    : tr('Si ya la hiciste, márcala. Lo demás, a hoy, o elige en ⋯.', 'If you already did it, check it. The rest goes to today, or choose in ⋯.')}</p>${overdueGroups(items)}
    ${overdueFoot(sheetPlan.later)}`, dlg => { centered(dlg); overdueLabel(dlg); });
}
/** Botón grande: lo marcado, más el resto al destino de la ventana. */
export function overdueDone() {
  const rows = sheetRows(sheet());
  applyPicks(rows.map(({ date, row }) => ({ date, row, to: overdueChoice.get(row) || sheetPlan.bulk })));
}
/** «Decidir después»: solo lo marcado; el resto sigue pendiente. */
export function overdueLater() {
  const plan = sheetRows(sheet()).map(({ date, row }) => ({ date, row, to: overdueChoice.get(row) })).filter(x => x.to);
  if (!plan.length) { closeSheet(); return; }
  applyPicks(plan);
}
/** Aplica lo elegido, cierra la ventana y resume en un aviso con Deshacer. */
function applyPicks(plan) {
  const { undo, counts, failed } = settleOverdue(today(), plan);
  closeSheet();
  render();
  const parts = [
    counts.done && (counts.done === 1 ? tr('1 marcada como hecha', '1 marked done') : tr(`${counts.done} marcadas como hechas`, `${counts.done} marked done`)),
    counts.tomorrow && tr(`${counts.tomorrow} a mañana`, `${counts.tomorrow} to tomorrow`),
    counts.monday && tr(`${counts.monday} al lunes`, `${counts.monday} to Monday`),
    counts.today && tr(`${counts.today} a hoy`, `${counts.today} to today`),
    counts.week && tr(`${counts.week} a esta semana`, `${counts.week} to this week`),
    counts.nextweek && tr(`${counts.nextweek} a la próxima semana`, `${counts.nextweek} to next week`),
    counts.drop && (counts.drop === 1 ? tr('1 que ya no harás', '1 you won’t do') : tr(`${counts.drop} que ya no harás`, `${counts.drop} you won’t do`)),
  ].filter(Boolean);
  if (failed) parts.push(tr(`${failed} no ${failed === 1 ? 'cupo' : 'cupieron'} en la semana`, `${failed} didn’t fit in the week`));
  if (parts.length) toastUndo(parts.join(' · '), () => { restore(undo); render(); });
}

// ——— Tarea de la semana ———
export function weekMenu(list, i) {
  const row = S.w[U.week]?.[list]?.[i];
  if (!row) return;
  // Semana cerrada (terminó hace más de 7 días): solo traer lo pendiente a esta semana.
  if (isLockedWeek(U.week)) {
    if (row.c) return;
    openSheet(`<span class="caps">${esc(row.t)}</span>`, `<div class="menu">
      <button data-a="weekthis" data-list="${list}" data-i="${i}">${icon('arrowRight')}${tr('Pasar a esta semana', 'Move to this week')}</button></div>`);
    return;
  }
  const focusMove = `<button data-a="weekmove" data-list="${list}" data-i="${i}">${icon(list === 'a' ? 'starOff' : 'star')}${list === 'a' ? tr('Pasar a «También esta semana»', 'Move to “Also this week”') : tr('Pasar al foco de la semana', 'Move to weekly focus')}</button>`;
  const goalBtn = row.goal
    ? `<button data-a="weekgoal" data-list="${list}" data-i="${i}">${icon('close')}${tr('Quitar objetivo', 'Remove goal')}</button>`
    : `<button data-a="weekgoal" data-list="${list}" data-i="${i}" data-on="1">${icon('flag')}${tr('Convertir en objetivo', 'Turn into a goal')}</button>`;
  // Hecha: no se renombra ni se lleva a días, pero sí puede marcarse como objetivo (o dejar de serlo)
  // y eliminarse.
  if (row.c) {
    openSheet(`<span class="caps">${esc(row.t)}</span>`, `<div class="menu">
      ${goalBtn}
      <button class="danger" data-a="weekdelete" data-list="${list}" data-i="${i}">${icon('trash')}${tr('Eliminar', 'Delete')}</button></div>`);
    return;
  }
  // En una semana pasada lo natural es traerla a esta semana; en las demás, pasarla a la siguiente.
  const moveOn = isPastWeek(U.week)
    ? `<button data-a="weekthis" data-list="${list}" data-i="${i}">${icon('arrowRight')}${tr('Pasar a esta semana', 'Move to this week')}</button>`
    : `<button data-a="weeknext" data-list="${list}" data-i="${i}">${icon('arrowRight')}${tr('Pasar a la próxima semana', 'Move to next week')}</button>`;
  openSheet(`<span class="caps">${esc(row.t)}</span>`, `<div class="menu">
    ${moveOn}
    ${focusMove}
    ${goalBtn}
    <button class="danger" data-a="weekdelete" data-list="${list}" data-i="${i}">${icon('trash')}${tr('Eliminar', 'Delete')}</button></div>
    <p class="muted small" style="margin:14px 2px 0">${tr('Eliminarla de la semana también la quita de los días donde está pendiente. Lo ya hecho queda en su día.', 'Deleting it from the week also removes it from the days where it’s pending. What’s already done stays on its day.')}</p>`);
}
export function weekAction(kind, list, i) {
  const undo = snapshot(Object.keys(S.d));
  if (kind === 'move') { const r = toggleWeekFocus(U.week, list, i); if (r.error) toast(r.error); closeSheet(); render(); return; }
  if (kind === 'this') {
    const r = moveWeekTaskToNext(U.week, list, i, iso(monday(new Date())));
    closeSheet();
    if (r.error) { toast(r.error); return; }
    render();
    toastUndo(tr('Pasó a esta semana', 'Moved to this week'), () => { restore(undo); render(); });
    return;
  }
  if (kind === 'goal' || kind === 'ungoal') {
    const r = setWeekGoal(U.week, list, i, kind === 'goal');
    closeSheet();
    if (r.error) { toast(r.error); return; }
    render();
    if (kind === 'ungoal') { toast(tr('Ya no es objetivo: puedes llevarla a días.', 'No longer a goal: you can place it on days.')); return; }
    const msg = r.removed === 0 ? tr('Ahora es un objetivo de la semana', 'Now it’s a goal for the week')
      : r.removed === 1 ? tr('Ahora es un objetivo. Se quitó de 1 día.', 'Now it’s a goal. Removed from 1 day.')
        : tr(`Ahora es un objetivo. Se quitó de ${r.removed} días.`, `Now it’s a goal. Removed from ${r.removed} days.`);
    toastUndo(msg, () => { restore(undo); render(); });
    return;
  }
  if (kind === 'next') {
    const r = moveWeekTaskToNext(U.week, list, i);
    closeSheet();
    if (r.error) { toast(r.error); return; }
    render();
    toastUndo(tr('Pasó a la próxima semana', 'Moved to next week'), () => { restore(undo); render(); });
    return;
  }
  const { removed } = deleteWeekTask(U.week, list, i);
  closeSheet();
  render();
  const msg = removed === 0 ? tr('Tarea eliminada de la semana', 'Task deleted from the week')
    : removed === 1 ? tr('Tarea eliminada de la semana y de 1 día', 'Task deleted from the week and 1 day')
      : tr(`Tarea eliminada de la semana y de ${removed} días`, `Task deleted from the week and ${removed} days`);
  toastUndo(msg, () => { restore(undo); render(); });
}

// ——— Hábitos ———
const FREQ_PRESETS = () => [['all', tr('Todos los días', 'Every day'), [0, 1, 2, 3, 4, 5, 6]], ['wk', tr('Lunes a viernes', 'Weekdays'), [0, 1, 2, 3, 4]], ['we', tr('Fin de semana', 'Weekends'), [5, 6]]];
export function habitEditor(id) {
  const h = S.h.find(x => x.id === id);
  const draft = { name: h?.name || '', color: h?.color ?? 2, mode: h && isWeekly(h) ? 'week' : 'days', days: h?.days || [0, 1, 2, 3, 4, 5, 6], perWeek: h?.perWeek || 3, ideas: false };
  // Ideas (solo al crear): se despliegan bajo el nombre; elegir una rellena nombre, frecuencia y área.
  const fold = v => String(v).normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
  const taken = new Set(S.h.map(x => fold(x.name)));
  const ideas = () => HABIT_IDEAS().map(g => ({ ...g, items: g.items.filter(([name]) => !taken.has(fold(name))) })).filter(g => g.items.length);
  const ideasBlock = () => {
    if (h) return '';
    const groups = ideas();
    if (!groups.length) return '';
    const toggle = `<button type="button" class="link ideas-toggle" data-ideas="1" aria-expanded="${draft.ideas}">${icon('sparkle')}${draft.ideas ? tr('Ocultar ideas', 'Hide ideas') : tr('¿Sin ideas? Ver hábitos para empezar', 'No ideas? See habits to start with')}</button>`;
    if (!draft.ideas) return toggle;
    return toggle + `<div class="habit-ideas">${groups.map((g, gi) => `<div class="idea-group"><span class="idea-title">${g.title}</span><div class="choices">${g.items.map(([name, color], ii) =>
      `<button type="button" class="choice idea${fold(draft.name) === fold(name) ? ' on' : ''}" data-idea="${gi}.${ii}" style="--c:${categoryColor(color)}"><i></i>${esc(name)}</button>`).join('')}</div></div>`).join('')}</div>`;
  };
  const draw = () => {
    const days = DAY_SHORT.map((d, i) => `<button type="button" class="choice${draft.days.includes(i) ? ' on' : ''}" data-day="${i}" aria-pressed="${draft.days.includes(i)}">${d.slice(0, 1)}</button>`).join('');
    const presets = FREQ_PRESETS().map(([k, label, list]) => `<button type="button" class="choice${draft.days.join() === list.join() ? ' on' : ''}" data-preset="${k}">${label}</button>`).join('');
    const times = tr(`${draft.perWeek === 1 ? 'vez' : 'veces'} por semana, cualquier día`, `${draft.perWeek === 1 ? 'time' : 'times'} a week, any day`);
    openSheet(h ? tr('Editar hábito', 'Edit habit') : tr('Nuevo hábito', 'New habit'), `<form id="habitForm">
      <div class="field"><label for="habitName">${tr('¿Qué quieres hacer?', 'What do you want to do?')}</label><input id="habitName" class="input" required maxlength="100" autocapitalize="none" placeholder="${tr('Leer 10 páginas, caminar, meditar…', 'Read 10 pages, walk, meditate…')}" value="${esc(draft.name)}">${ideasBlock()}</div>
      <div class="field"><span class="field-label">${tr('Frecuencia', 'Frequency')}</span><div class="seg" style="margin-bottom:10px"><button type="button" class="${draft.mode === 'days' ? 'on' : ''}" data-mode="days">${tr('Días fijos', 'Set days')}</button><button type="button" class="${draft.mode === 'week' ? 'on' : ''}" data-mode="week">${tr('Veces por semana', 'Times a week')}</button></div>
        ${draft.mode === 'days' ? `<div class="choices" style="margin-bottom:8px">${presets}</div><div class="day-choices">${days}</div>`
          : `<div class="stepper"><button type="button" data-step="-1" aria-label="${tr('Menos', 'Fewer')}">−</button><b>${draft.perWeek}</b><button type="button" data-step="1" aria-label="${tr('Más', 'More')}">+</button><span class="muted">${times}</span></div>`}</div>
      <div class="field"><span class="field-label">${tr('Área de tu vida', 'Area of your life')}</span><div class="choices">${CATEGORY_ORDER.map(i => `<button type="button" class="choice${draft.color === i ? ' on' : ''}" data-color="${i}" style="--c:${categoryColor(i)}"><i></i>${categoryName(i)}</button>`).join('')}</div></div>
      <button class="btn" type="submit">${h ? tr('Guardar cambios', 'Save changes') : tr('Crear hábito', 'Create habit')}</button>
      ${h ? `<button class="btn danger" type="button" data-a="habitdelete" data-id="${esc(h.id)}" style="margin-top:8px">${tr('Eliminar hábito', 'Delete habit')}</button>` : ''}
    </form>`, dlg => {
      const form = $('#habitForm', dlg);
      const keep = () => { draft.name = $('#habitName', dlg).value; };
      form.addEventListener('click', e => {
        const b = e.target.closest('button[type=button]');
        if (!b || b.dataset.a) return;
        keep();
        if (b.dataset.mode) draft.mode = b.dataset.mode;
        if (b.dataset.preset) draft.days = FREQ_PRESETS().find(([k]) => k === b.dataset.preset)[2].slice();
        if (b.dataset.day) { const d = +b.dataset.day; draft.days = draft.days.includes(d) ? draft.days.filter(x => x !== d) : [...draft.days, d].sort(); }
        if (b.dataset.step) draft.perWeek = Math.min(7, Math.max(1, draft.perWeek + +b.dataset.step));
        if (b.dataset.color) draft.color = +b.dataset.color;
        if (b.dataset.ideas) { draft.ideas = !draft.ideas; draw(); return; }
        if (b.dataset.idea) {
          // Una idea rellena el hábito; se puede ajustar antes de crearlo.
          const [gi, ii] = b.dataset.idea.split('.').map(Number), [name, color, freq] = ideas()[gi].items[ii];
          Object.assign(draft, { name, color, ideas: false, mode: freq.perWeek ? 'week' : 'days' });
          if (freq.perWeek) draft.perWeek = freq.perWeek; else draft.days = freq.days.slice();
          draw();
          return;
        }
        draw();
        $('#habitName', sheet())?.focus({ preventScroll: true });
      });
      form.addEventListener('submit', e => {
        e.preventDefault();
        keep();
        if (!draft.name.trim()) { toast(tr('Ponle un nombre al hábito.', 'Give the habit a name.')); return; }
        if (draft.mode === 'days' && !draft.days.length) { toast(tr('Elige al menos un día.', 'Pick at least one day.')); return; }
        saveHabit({ id: h?.id, name: draft.name, color: draft.color, days: draft.mode === 'days' ? draft.days : undefined, perWeek: draft.mode === 'week' ? draft.perWeek : undefined });
        closeSheet();
        render();
        toast(h ? tr('Hábito actualizado', 'Habit updated') : tr('Hábito creado', 'Habit created'));
      });
    });
  };
  draw();
  // Al crear no se abre el teclado solo: así se ve la opción de ideas (en computador, sí se enfoca).
  if (!h && matchMedia('(pointer: fine)').matches) setTimeout(() => $('#habitName')?.focus(), 50);
}

export function habitDetail(id, month = today().slice(0, 7)) {
  const h = S.h.find(x => x.id === id);
  if (!h) return;
  const T = today(), [y, mo] = month.split('-').map(Number), offset = weekday(new Date(y, mo - 1, 1)), n = daysInMonth(month);
  let cells = DAY_SHORT.map(d => `<span class="wd">${d.slice(0, 1)}</span>`).join('');
  for (let i = 0; i < offset; i++) cells += '<span></span>';
  let monthDone = 0;
  for (let d = 1; d <= n; d++) {
    const k = `${month}-${p2(d)}`, on = isDone(h, k), future = k > T, before = h.createdOn && k < h.createdOn, locked = isLockedDay(k);
    if (on) monthDone++;
    cells += `<button class="${on ? 'on' : ''}${k === T ? ' today' : ''}${future ? ' off' : ''}" data-a="habitday" data-id="${esc(id)}" data-date="${k}" data-month="${month}"${future || locked ? ' disabled' : ''} aria-pressed="${on}" aria-label="${d}"${before && !on ? ' style="opacity:.5"' : ''}>${d}</button>`;
  }
  const s = streak(h, T), pct = consistency(h, T);
  openSheet(`<span class="caps">${esc(h.name)}</span>`, `<p class="muted small" style="margin:-4px 0 14px">${frequencyLabel(h)} · ${categoryName(h.color ?? 0)}</p>
    <div class="stats"><div class="stat"><b>${s.n}</b><small>${s.unit} ${tr('de racha', 'streak')}</small></div><div class="stat"><b>${pct ?? '—'}${pct !== null ? '%' : ''}</b><small>${tr('constancia en 4 semanas', 'consistency, 4 weeks')}</small></div><div class="stat"><b>${monthDone}</b><small>${tr('este mes', 'this month')}</small></div></div>
    <div class="week-strip" style="margin:0 0 10px"><button class="nav" data-a="habitmonth" data-id="${esc(id)}" data-month="${shiftMonth(month, -1)}" aria-label="${tr('Mes anterior', 'Previous month')}">${icon('left')}</button><div style="flex:1;text-align:center;font-weight:600;text-transform:capitalize">${monthYear(month)}</div><button class="nav" data-a="habitmonth" data-id="${esc(id)}" data-month="${shiftMonth(month, 1)}" aria-label="${tr('Mes siguiente', 'Next month')}"${month >= T.slice(0, 7) ? ' disabled' : ''}>${icon('right')}</button></div>
    <div class="heat" style="--c:${categoryColor(h.color ?? 0)}">${cells}</div>
    <p class="muted small" style="margin:12px 2px 18px">${tr('Toca un día para marcarlo o desmarcarlo.', 'Tap a day to mark or unmark it.')}</p>
    <button class="btn secondary" data-a="habitedit" data-id="${esc(id)}">${icon('edit')}${tr('Editar hábito', 'Edit habit')}</button>`);
}
export function habitDayToggle(id, date, month) {
  const h = S.h.find(x => x.id === id);
  if (!h) return;
  toggle(h, date);
  habitDetail(id, month);
  render();
}
/** Opciones de un hábito: historial, editar o eliminar. */
export function habitMenu(id) {
  const h = S.h.find(x => x.id === id);
  if (!h) return;
  openSheet(`<span class="caps">${esc(h.name)}</span>`, `<p class="muted small" style="margin:-4px 0 12px">${frequencyLabel(h)} · ${categoryName(h.color ?? 0)}</p><div class="menu">
    <button data-a="habitopen" data-id="${esc(id)}">${icon('calendar')}${tr('Ver historial', 'See history')}</button>
    <button data-a="habitedit" data-id="${esc(id)}">${icon('edit')}${tr('Editar', 'Edit')}</button>
    <button class="danger" data-a="habitdelete" data-id="${esc(id)}">${icon('trash')}${tr('Eliminar', 'Delete')}</button></div>`);
}
/** Elimina el hábito y su historial, con opción de deshacer. */
export function confirmDeleteHabit(id) {
  const h = S.h.find(x => x.id === id);
  if (!h) return;
  const undo = { h: structuredClone(S.h), hl: structuredClone(S.hl) };
  deleteHabit(id);
  closeSheet();
  render();
  toastUndo(tr(`«${h.name}» eliminado`, `“${h.name}” deleted`), () => { S.h = undo.h; S.hl = undo.hl; save(); render(); });
}

// ——— Eventos ———
export function eventEditor(date, index = null) {
  const current = index === null ? null : S.ev[date]?.[index];
  if (index !== null && !current) return;
  const draft = current ? { ...current } : { t: '', h: '', c: -1 };
  const optional = `<span class="muted">(${tr('opcional', 'optional')})</span>`;
  openSheet(current ? tr('Editar evento', 'Edit event') : tr('Nuevo evento', 'New event'), `<form id="eventForm">
    <div class="field"><label for="eventTitle">${tr('¿Qué tienes?', 'What do you have?')}</label><input id="eventTitle" class="input" required maxlength="200" placeholder="${tr('Reunión, cumpleaños, médico…', 'Meeting, birthday, doctor…')}" value="${esc(draft.t)}"></div>
    <div class="field"><label for="eventDay">${tr('Día', 'Day')}</label><input id="eventDay" class="input" type="date" required value="${date}"></div>
    <div class="field"><label for="eventTo">${tr('Hasta', 'Until')} ${optional}</label><input id="eventTo" class="input" type="date" min="${shiftDate(date, 1)}" max="${shiftDate(date, MAX_EVENT_DAYS - 1)}" value="${esc(draft.to || '')}"><p class="prompt-hint">${tr('Para algo de varios días, como un viaje o unas vacaciones.', 'For something that lasts several days, like a trip or a holiday.')}</p></div>
    <div class="field"><label for="eventHour">${tr('Hora', 'Time')} ${optional}</label><input id="eventHour" class="input" type="time" step="300" value="${esc(draft.h || '')}"></div>
    <div class="field"><span class="field-label">${tr('Área', 'Area')} ${optional}</span><div class="choices">${EVENT_ORDER.map(i => `<label class="choice" style="--c:${categoryColor(i)}"><input type="radio" name="eventCategory" value="${i}"${draft.c === i ? ' checked' : ''}><i></i>${categoryName(i)}</label>`).join('')}</div></div>
    <button class="btn" type="submit">${current ? tr('Guardar', 'Save') : tr('Añadir evento', 'Add event')}</button>
    ${current ? `<button class="btn danger" type="button" id="eventDelete" style="margin-top:8px">${tr('Eliminar evento', 'Delete event')}</button>` : ''}</form>`, dlg => {
    const radios = $$('input[name=eventCategory]', dlg);
    // Cambiar el día corre también el «Hasta» (misma duración) y sus límites.
    const dayInput = $('#eventDay', dlg), toInput = $('#eventTo', dlg);
    let lastDay = date;
    dayInput.addEventListener('change', () => {
      const day = dayInput.value;
      if (!day) return;
      if (toInput.value) toInput.value = shiftEnd(toInput.value, lastDay, day);
      toInput.min = shiftDate(day, 1);
      toInput.max = shiftDate(day, MAX_EVENT_DAYS - 1);
      lastDay = day;
    });
    // La categoría es opcional: tocar la elegida la desmarca.
    radios.forEach(r => { r.dataset.was = String(r.checked); r.addEventListener('click', () => { if (r.dataset.was === 'true') { r.checked = false; r.dataset.was = 'false'; } else radios.forEach(o => { o.dataset.was = String(o === r); }); }); });
    $('#eventForm', dlg).addEventListener('submit', e => {
      e.preventDefault();
      const t = $('#eventTitle', dlg).value.trim(), h = $('#eventHour', dlg).value, c = Number(radios.find(r => r.checked)?.value ?? -1);
      const to = $('#eventTo', dlg).value, day = $('#eventDay', dlg).value;
      if (!t) { toast(tr('Escribe qué tienes.', 'Write what you have.')); return; }
      if (!day) { toast(tr('Elige el día.', 'Pick the day.')); return; }
      if (to && to <= day) { toast(tr('La fecha final tiene que ser después del primer día.', 'The end date has to be after the first day.')); return; }
      if (to && to > shiftDate(day, MAX_EVENT_DAYS - 1)) { toast(tr('Un evento puede durar hasta un año.', 'An event can last up to a year.')); return; }
      const event = to ? { t, h, c, to } : { t, h, c };
      if (isLockedDay(day)) { toast(tr('Ese día ya es parte de tu registro: elige un día de la última semana o posterior.', 'That day is part of your record: pick a day from the last week or later.')); return; }
      putEvent(date, index, day, event);
      if (U.tab === 'month') U.calDay = day; // en Mes queda elegido el día donde quedó el evento
      save();
      closeSheet();
      render();
      const pd = parseDate(day), where = tr(`${DAYS[weekday(pd)].toLowerCase()} ${pd.getDate()}`, `${DAYS[weekday(pd)]} ${pd.getDate()}`);
      toast(day !== date ? (current ? tr(`Evento pasado al ${where}`, `Event moved to ${where}`) : tr(`Evento añadido al ${where}`, `Event added to ${where}`))
        : current ? tr('Evento guardado', 'Event saved') : tr('Evento añadido', 'Event added'));
    });
    $('#eventDelete', dlg)?.addEventListener('click', () => {
      const undo = structuredClone(S.ev[date]);
      S.ev[date].splice(index, 1);
      save();
      closeSheet();
      render();
      toastUndo(tr('Evento eliminado', 'Event deleted'), () => { S.ev[date] = undo; save(); render(); });
    });
    if (!current) setTimeout(() => $('#eventTitle', dlg)?.focus(), 50);
  });
}

// ——— Al cerrar el día: ¿pasar lo pendiente a mañana? ———
let undoClose = null;
/** Se abre al cerrar el día si quedaron tareas sin hacer. `undo` deshace el cierre. */
// Al cerrar hoy (o ayer) con tareas sin terminar: la misma ventana que Pendientes. El botón grande
// las pasa a mañana (viernes y sábado, al lunes: lo del trabajo; al cerrar ayer, a hoy); ⋯ ofrece la
// otra opción natural y «Ya no la haré». «Decidir mañana» deja el resto: mañana aparecen en Pendientes.
let carryDay = '';
function carryPlan(date) {
  const later = tr('Decidir mañana', 'Decide tomorrow');
  if (date < today()) return { bulk: 'today', more: ['week', 'drop'], later: tr('Decidir después', 'Decide later') };
  if (offerMonday(date)) return { bulk: 'monday', more: ['tomorrow', 'drop'], later };
  if (isWeekend(date)) return { bulk: 'tomorrow', more: ['nextweek', 'drop'], later };   // domingo: esta semana ya termina
  return { bulk: 'tomorrow', more: ['week', 'drop'], later };
}
export function carryOverSheet(date, undo) {
  const { focus, rest } = dayTasks(date), pending = [...focus, ...rest].filter(t => !t.row.c);
  if (!pending.length) return false;
  undoClose = undo;
  carryDay = date;
  sheetPlan = carryPlan(date);
  const n = pending.length;
  openSheet(tr('Día cerrado. Bien hecho.', 'Day closed. Well done.'), `<p class="muted small overdue-intro">${n === 1
    ? tr('Te quedó una tarea sin marcar. Si la hiciste, márcala.', 'One task is left unchecked. If you did it, check it.')
    : tr(`Te quedaron ${n} tareas sin marcar. Si alguna la hiciste, márcala.`, `${n} tasks are left unchecked. If you did any, check it.`)}</p>
    <div class="overdue-day">${pending.map(t => pickRow({ date, ...t })).join('')}</div>
    ${overdueFoot(sheetPlan.later)}
    <button type="button" class="link" data-a="closeundo" style="display:block;margin:12px auto 0">${tr('Deshacer el cierre del día', 'Undo closing the day')}</button>`, dlg => { centered(dlg); overdueLabel(dlg); });
  return true;
}
export const carryDone = () => overdueDone();
export function undoDayClose() {
  closeSheet();
  undoClose?.();
  undoClose = null;
}

// ——— Atajos de teclado (computador) ———
export function shortcutsSheet() {
  const rows = [
    [tr('Mayús + ↑ ↓', 'Shift + ↑ ↓'), tr('Sección anterior o siguiente', 'Previous or next section')],
    ['N', tr('Nueva tarea (en Hoy y en Semana), hábito o evento (en Mes)', 'New task (in Today and Week), habit or event (in Month)')],
    ['← →', tr('Día anterior o siguiente (semana en Semana, mes en Mes y Diario)', 'Previous or next day (week in Week, month in Month and Journal)')],
    ['H', tr('Volver a hoy', 'Back to today')],
    ['Enter', tr('Pasar a la siguiente tarea', 'Go to the next task')],
    [tr('Mayús + Enter', 'Shift + Enter'), tr('Salto de línea', 'Line break')],
    ['Esc', tr('Salir del campo o cerrar la ventana', 'Leave the field or close the window')],
    ['?', tr('Ver estos atajos', 'Show these shortcuts')],
  ];
  openSheet(tr('Atajos de teclado', 'Keyboard shortcuts'), `<dl class="shortcuts">${rows.map(([k, text]) => `<div><dt><kbd>${k}</kbd></dt><dd>${text}</dd></div>`).join('')}</dl>`);
}
