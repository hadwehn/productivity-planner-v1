// «Hoy»: lo que importa del día en una sola pantalla.
// Orden pensado para el uso real: empezar (intención, gratitud) → tareas → agenda → hábitos → cerrar (ánimo, reflexión) → notas.
import { S, get } from '../state.js';
import { U, lateNight, planningTime, showToday } from '../ui.js';
import { dayTasks, overdue } from '../tasks.js';
import { isDue, isDone, isWeekly, weekCount } from '../habits.js';
import { categoryColor, MOOD_LEVELS, moodColor, moodName } from '../categories.js';
import { quoteFor } from '../quotes.js';
import { icon } from '../icons.js';
import { dayMonth, tr } from '../i18n.js';
import { DAYS, DAY_SHORT, MONTHS, esc, iso, monday, parseDate, shiftDate, today, withPeriod } from '../util.js';
import { checkButton, emptyState, field, foldable, pageHead, sectionHead, settingsButton, stickyHead, tipCard } from './common.js';
import { eventRow, eventsOn } from '../events.js';
import { hasContent, isFinished, isLockedDay, monthReminder, reviewReminder, ritualState } from '../rituals.js';

const wide = () => typeof matchMedia === 'function' && matchMedia('(min-width: 1200px)').matches;
// Saludo según la hora: «Buenos días» hasta el mediodía (12:00), «Buenas tardes» hasta las 20:00.
// Con la app abierta se actualiza solo cada minuto (ver refreshGreeting).
export const greeting = () => {
  const h = new Date().getHours();
  return h < 6 ? tr('Buenas noches', 'Good night') : h < 12 ? tr('Buenos días', 'Good morning') : h < 20 ? tr('Buenas tardes', 'Good afternoon') : tr('Buenas noches', 'Good evening');
};
/** Cambia el saludo en pantalla si pasó la hora (sin volver a dibujar Hoy). */
export function refreshGreeting() {
  if (U.tab !== 'today' || U.date !== today()) return;
  const title = document.querySelector('#v .page-head .title'), text = greeting();
  const node = title && [...title.childNodes].reverse().find(n => n.nodeType === Node.TEXT_NODE);
  if (node && node.textContent !== text) node.textContent = text;
}
const preview = (value, max = 90) => { const t = String(value || '').replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max - 1) + '…' : t; };

/**
 * Una semana de la franja. `offset` ≠ 0: semana vecina. En el celular su día más cercano asoma cortado
 * en el borde (el domingo anterior a la izquierda, el lunes siguiente a la derecha), para que se note
 * que la franja se desliza; tocarlo abre ese mismo día (paso continuo: el domingo anterior o el
 * lunes siguiente). Deslizar la franja o las flechas abren el lunes (u hoy si es la semana actual).
 */
function weekPanel(mon, selected, offset) {
  const T = today(), side = offset !== 0;
  const days = DAY_SHORT.map((label, i) => {
    const d = shiftDate(mon, i), { focus, rest } = dayTasks(d), all = [...focus, ...rest];
    const mark = all.length ? `<i class="${all.every(x => x.row.c) ? 'full' : ''}"></i>` : '';
    const attrs = side ? `data-a="shiftweek" data-n="${offset}" data-k="${d}" tabindex="-1"`
      : `data-a="date" data-k="${d}" aria-label="${DAYS[i]} ${parseDate(d).getDate()}" aria-current="${d === selected ? 'date' : 'false'}"`;
    return `<button class="day-pill${d === selected ? ' on' : ''}${d === T ? ' today' : ''}" ${attrs}><span>${label.slice(0, 1)}</span><b>${parseDate(d).getDate()}</b>${mark}</button>`;
  }).join('');
  return `<div class="days"${side ? ' aria-hidden="true"' : ''}>${days}</div>`;
}

// Se cambia de día tocándolo y de semana deslizando la franja, que sigue al dedo (ver interactions.js).
// Las flechas se ven en el computador; en el celular quedan solo para el teclado y los lectores de pantalla.
function weekStrip(date) {
  const mon = iso(monday(parseDate(date)));
  const panels = [-1, 0, 1].map(o => weekPanel(shiftDate(mon, 7 * o), o ? '' : date, o)).join('');
  const arrow = (n, label, name) => `<button class="strip-nav" data-a="shiftweek" data-n="${n}" aria-label="${label}" title="${label}">${icon(name)}</button>`;
  return `<div class="strip-wrap">${arrow(-1, tr('Semana anterior', 'Previous week'), 'left')}<div class="week-strip" data-swipe="week" aria-label="${tr('Días de la semana. Desliza para cambiar de semana.', 'Days of the week. Swipe to change week.')}"><div class="strip-track">${panels}</div></div>${arrow(1, tr('Semana siguiente', 'Next week'), 'right')}</div>`;
}

// Deslizar una tarea a la izquierda (celular) deja a mano lo más usado del menú ⋯: pasarla al día
// siguiente (o a hoy, si es de un día pasado) y eliminarla. Una tarea hecha solo se elimina.
// El gesto está en interactions.js (swipeRows); se usan las mismas acciones del menú.
function swipeActions(date, key, row, locked = false) {
  if (locked && row.c) return ''; // un día cerrado: lo hecho queda como registro
  const T = today(), next = shiftDate(date, 1), d = parseDate(next);
  const target = date < T ? T : next;
  const label = date < T ? tr('Hoy', 'Today') : next === shiftDate(T, 1) ? tr('Mañana', 'Tomorrow') : `${DAYS[(d.getDay() + 6) % 7].slice(0, 3)} ${d.getDate()}`;
  const move = row.c ? '' : `<button type="button" class="swipe-move" data-a="taskmove" data-k="${key}" data-date="${target}" tabindex="-1">${icon('tomorrow')}<span>${label}</span></button>`;
  const del = locked ? '' : `<button type="button" class="swipe-delete" data-a="taskdelete" data-k="${key}" tabindex="-1">${icon('trash')}<span>${tr('Eliminar', 'Delete')}</span></button>`;
  return `<div class="swipe-actions" aria-hidden="true">${move}${del}</div>`;
}

function taskItem(date, { key, row }, focus, locked = false) {
  const linked = row.source ? `<span class="task-meta">${tr('De tu semana', 'From your week')}</span>` : '';
  const star = focus ? tr('Quitar del foco', 'Remove from focus') : tr('Poner en foco', 'Add to focus');
  // Una tarea hecha queda como registro: no se renombra (se desmarca con el círculo) ni cambia de foco.
  // Si era del foco conserva su estrella, quieta, para que se vea que era de lo más importante.
  // En un día cerrado (más de 7 días) la tarea solo se lee; si quedó pendiente, el ⋯ ofrece sacarla de ahí.
  const text = row.c || locked ? `<span>${esc(row.t)}</span>`
    : `<textarea data-task-text="${key}" rows="1" enterkeyhint="done" autocapitalize="none" aria-label="${tr('Tarea', 'Task')}">${esc(row.t)}</textarea>`;
  // Hecha: si era del foco, la estrella se puede tocar para sacarla del foco; si no, no hay estrella.
  const starBtn = locked || (row.c && !focus) ? (focus ? `<span class="task-btn star on still" title="${tr('Era del foco', 'Was in focus')}">${icon('star')}</span>` : '') : `<button class="task-btn star${focus ? ' on' : ''}" data-a="taskfocus" data-k="${key}" aria-pressed="${focus}" aria-label="${star}" title="${star}">${icon('star')}</button>`;
  return `<div class="task${focus ? ' focus' : ''}${row.c ? ' done' : ''}" data-task="${key}" data-move="d${key}" data-sort data-swipe-row>
    ${locked ? `<span class="check still${row.c ? ' on' : ''}" aria-label="${row.c ? tr('Hecha', 'Done') : tr('Pendiente', 'Pending')}">${icon('check')}</span>` : checkButton(row.c, `data-a="taskdone" data-k="${key}"`, tr('Marcar como hecha', 'Mark as done'))}
    <div class="task-main">${text}${linked}</div>
    ${starBtn}
    ${locked && row.c ? '' : `<button class="task-btn" data-a="taskmenu" data-k="${key}" aria-label="${tr('Más opciones', 'More options')}" title="${tr('Más opciones', 'More options')}">${icon('more')}</button>`}
    ${swipeActions(date, key, row, locked)}
  </div>`;
}

// Las tareas hechas se muestran al final de su grupo sin cambiar el orden guardado: al desmarcar
// una tarea vuelve a su lugar (ver tasksSection).
const done = t => !!t.row.c;

// Las tareas hechas bajan al final de su grupo, como en Microsoft To Do, Google Tasks o TickTick: al
// marcarla se tacha, espera ~1 s en su lugar (se ve el ✓ y se puede desmarcar) y baja con una animación
// (U.settling y renderMoving). Al desmarcarla vuelve a su lugar. Se probó dejarlas quietas hasta volver
// a la sección y no gustó: el orden cambiaba cuando ya no se estaba mirando.
function tasksSection(date) {
  const { focus: focusRaw, rest: restRaw } = dayTasks(date);
  const isDoneHere = t => done(t) && U.settling !== `d:${t.key}`;
  const settled = list => [...list.filter(t => !isDoneHere(t)), ...list.filter(isDoneHere)];
  const focus = settled(focusRaw), rest = settled(restRaw);
  const doneCount = [...focus, ...rest].filter(x => x.row.c).length, total = focus.length + rest.length;
  const locked = isLockedDay(date);
  const items = (list, focus) => list.map(t => taskItem(date, t, focus, locked)).join('');
  const focusBlock = `<div class="group-label"><span class="label gold">${icon('star')}${tr('En foco', 'In focus')}</span><span class="muted small">${focus.length && focus.every(t => t.row.c) ? tr('✓ hecho', '✓ done') : `${focus.length}/3`}</span></div>`
    + (focus.length ? items(focus, true)
      : `<p class="empty-note" style="padding:0 8px 6px">${locked ? tr('Sin tareas en foco ese día.', 'No focus tasks that day.') : tr('Tus prioridades del día: marca con ★ hasta tres tareas, las que más importa sacar adelante hoy.', 'Your priorities for the day: star up to three tasks, the ones that matter most to get done today.')}</p>`);
  const restBlock = rest.length ? `<div class="divider"></div>${items(rest, false)}` : '';
  const add = locked ? '' : `<form class="add-row" data-form="addtask"><button type="submit" class="add-btn" aria-label="${tr('Añadir', 'Add')}" title="${tr('Añadir', 'Add')}">${icon('plus')}</button><input name="task" autocomplete="off" autocapitalize="none" enterkeyhint="done" placeholder="${tr('Añadir tarea', 'Add a task')}" aria-label="${tr('Añadir tarea', 'Add a task')}"></form>`;
  const card = `<div class="card tasks">${focusBlock}${restBlock}${add}</div>`;
  // Los gestos no se ven: se cuentan una vez, cuando ya hay tareas con qué probarlos.
  const touch = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  const tip = total && !locked ? tipCard('tasks', 'sparkle', touch
    ? tr('Desliza una tarea a la izquierda para pasarla a mañana. Mantenla presionada para cambiarla de lugar. En ⋯, el resto de opciones.', 'Swipe a task left to move it to tomorrow. Press and hold to reorder it. More options in ⋯.')
    : tr('En ⋯ de cada tarea puedes pasarla a mañana, a otro día o a la semana. Arrástrala para cambiarla de lugar.', 'In each task’s ⋯ you can move it to tomorrow, another day or the week. Drag it to reorder.')) : '';
  return `<section class="section" data-tour="tasks">${sectionHead(tr('Tareas', 'Tasks'), total ? `<span class="muted small">${doneCount} ${tr('de', 'of')} ${total}</span>` : '')}
    ${card}${tip}</section>`;
}

function agendaSection(date) {
  const events = eventsOn(date), locked = isLockedDay(date);
  const add = locked ? '' : `<button class="link" data-a="eventnew">${icon('plus')}${tr('Evento', 'Event')}</button>`;
  if (!events.length) return `<section class="section">${sectionHead(tr('Agenda', 'Schedule'), add)}<p class="empty-note" style="margin-left:4px">${tr('Sin eventos.', 'No events.')}</p></section>`;
  return `<section class="section">${sectionHead(tr('Agenda', 'Schedule'), add)}<div class="card" style="padding:6px 8px">${events.map(x => eventRow(x, date, locked)).join('')}</div></section>`;
}

// Los hábitos van siempre en el orden de la sección Hábitos, marcados o no: ese orden lo elige la
// persona (p. ej., de la mañana a la noche) y es parte de su rutina, como en Streaks o Loop.
function habitsSection(date) {
  const list = S.h.filter(h => isDue(h, date)), title = tr('Hábitos', 'Habits');
  const manage = `<button class="link" data-a="go" data-k="habits">${tr('Ver todo', 'See all')}</button>`;
  if (!S.h.length) return `<section class="section">${sectionHead(title, '')}${emptyState({
    iconName: 'habits', title: tr('Empieza con un hábito', 'Start with one habit'),
    text: tr('Algo pequeño que quieras repetir. La constancia hace el resto.', 'Something small you want to repeat. Consistency does the rest.'),
    action: `<button class="btn" data-a="habitnew">${icon('plus')}${tr('Crear un hábito', 'Create a habit')}</button>`,
  })}</section>`;
  if (!list.length) return `<section class="section">${sectionHead(title, manage)}<p class="empty-note" style="margin-left:4px">${tr('Hoy es un día libre de hábitos.', 'No habits planned for today.')}</p></section>`;
  const chips = list.map(h => {
    const on = isDone(h, date), extra = isWeekly(h) ? `<small>${weekCount(h, date)}/${h.perWeek}</small>` : '';
    // Día cerrado: los hábitos quedan como registro (no se marcan ni desmarcan).
    if (isLockedDay(date)) return `<span class="habit-chip still${on ? ' on' : ''}" style="--c:${categoryColor(h.color ?? 0)}"><span class="dot">${icon('check')}</span><span>${esc(h.name)}</span>${extra}</span>`;
    return `<button class="habit-chip${on ? ' on' : ''}" data-a="habittoggle" data-id="${esc(h.id)}" data-date="${date}" aria-pressed="${on}" style="--c:${categoryColor(h.color ?? 0)}"><span class="dot">${icon('check')}</span><span>${esc(h.name)}</span>${extra}</button>`;
  }).join('');
  return `<section class="section">${sectionHead(title, manage)}<div class="habit-chips">${chips}</div></section>`;
}

// Campo editable o, si el ritual ya está terminado (o el día aún no llega), el texto para leer.
const ritualField = (editable, path, label, placeholder, cls = '', id = '', hint = '') => {
  if (editable) return `<div class="prompt"><label for="${id}">${label}</label>${field(path, placeholder, cls, ` id="${id}"`)}${hint}</div>`;
  const text = String(get(path)).trim();
  return text ? `<div class="prompt"><span class="prompt-label">${label}</span><p class="ritual-read ${cls}">${esc(withPeriod(text))}</p></div>` : '';
};

/** Pie del ritual: botón para terminarlo o, ya terminado, la opción de volver a editarlo. */
function ritualFoot(date, which, state) {
  // Editando uno ya terminado: sigue terminado; «Guardar» solo vuelve a dejarlo para leer.
  if (state === 'done' && U.editing === `${which}:${date}`) return `<button class="btn ritual-finish" data-a="ritualsave" data-k="${which}">${icon('check')}${tr('Guardar', 'Save')}</button>`;
  if (state === 'open') {
    const label = which === 'e' ? tr('Cerrar el día', 'Close the day') : date < today() ? tr('Listo', 'Done') : tr('Listo, empezar el día', 'Done, start the day');
    return `<button class="btn ritual-finish" data-a="ritualdone" data-k="${which}">${icon('check')}${label}</button>`;
  }
  if (state === 'future') return `<p class="ritual-note">${icon('calendar')}${tr('Podrás escribirlo cuando llegue ese día.', 'You can write it when that day comes.')}</p>`;
  const note = which === 'm' ? tr('Empezaste este día.', 'You started this day.') : tr('Cerraste este día.', 'You closed this day.');
  return `<p class="ritual-note">${icon('check')}${note}<button class="link" data-a="ritualedit" data-k="${which}">${tr('Editar', 'Edit')}</button></p>`;
}

function morning(date) {
  const Z = `d.${date}.`, intent = get(Z + 'i'), grat = get(Z + 'g'), state = ritualState(date, 'm'), editable = state === 'open' || U.editing === `m:${date}`;
  const parts = [];
  if (showToday('intention')) parts.push(ritualField(editable, Z + 'i', tr('¿Cómo quieres vivir este día?', 'How do you want to live today?'), tr('Con calma, presente…', 'Calm, present…'), '', 'f-intent'));
  // Mismo formato que «Cierra tu día»: dos preguntas, sin texto de ayuda aparte.
  if (showToday('gratitude')) parts.push(ritualField(editable, Z + 'g', tr('¿Qué agradeces hoy?', 'What are you grateful for today?'), tr('Una persona, un momento, algo simple…', 'A person, a moment, something simple…'), '', 'f-grat'));
  if (!showToday('intention') && !showToday('gratitude')) return '';
  const done = state === 'done';
  const summary = done ? tr('Listo', 'Done') + (intent.trim() ? ` · “${esc(preview(intent, 70))}”` : '')
    : intent.trim() ? `“${esc(preview(intent))}”` : grat.trim() ? tr('Gratitud escrita', 'Gratitude written')
      : state === 'future' ? tr('Disponible ese día', 'Available on that day') : date < today() ? tr('Sin escribir · puedes completarlo', 'Not written · you can still fill it in') : tr('Intención y gratitud', 'Intention and gratitude');
  return foldable({ key: 'morning', period: date, open: U.morning, iconName: done ? 'check' : 'sunrise', iconCls: 'evening', title: tr('Empieza tu día', 'Start your day'), summary, written: !done && !!intent.trim(), body: parts.join('') + ritualFoot(date, 'm', state) });
}

function evening(date) {
  const Z = `d.${date}.`, mood = S.d[date]?.mood, reflection = get(Z + 'r'), state = ritualState(date, 'e'), editable = state === 'open' || U.editing === `e:${date}`;
  const parts = [];
  if (showToday('mood')) {
    const levels = editable ? MOOD_LEVELS : MOOD_LEVELS.filter(n => n === mood);
    if (levels.length) parts.push(`<div class="prompt"><span class="prompt-label">${tr('¿Cómo estuvo tu día?', 'How was your day?')}</span><div class="moods${editable ? '' : ' read'}" role="radiogroup" aria-label="${tr('Estado de ánimo', 'Mood')}">${levels.map(n =>
      `<button class="mood${mood === n ? ' on' : ''}" role="radio" aria-checked="${mood === n}" ${editable ? `data-a="mood" data-k="${n}"` : 'disabled'} style="--c:${moodColor(n)}">${icon('mood' + n, 'icon face')}${moodName(n)}</button>`).join('')}</div></div>`);
  }
  if (showToday('reflection')) {
    const legacy = [['hl', tr('Momento que guardaste', 'A moment you kept')], ['learn', tr('Lo que aprendiste', 'What you learned')], ['remember', tr('Lo que quisiste recordar', 'What you wanted to remember')], ['p', tr('Planes del día', 'Plans for the day')]]
      .filter(([k]) => String(get(Z + k)).trim());
    parts.push(ritualField(editable, Z + 'r', tr('¿Qué te dejó este día?', 'What did today leave you?'), tr('Algo que aprendiste, sentiste o quieres recordar…', 'Something you learned, felt or want to remember…'), '', 'f-refl')
      + legacy.map(([k, label]) => ritualField(editable, Z + k, `${label} <span class="muted small">(${tr('versión anterior', 'previous version')})</span>`, label, '', `f-${k}`)).join(''));
  }
  if (!showToday('mood') && !showToday('reflection')) return '';
  const done = state === 'done';
  const summary = done ? tr('Listo', 'Done') + (reflection.trim() ? ` · “${esc(preview(reflection, 70))}”` : mood ? ` · ${moodName(mood)}` : '')
    : reflection.trim() ? `“${esc(preview(reflection))}”` : mood ? moodName(mood)
      : state === 'future' ? tr('Disponible ese día', 'Available on that day') : date < today() ? tr('Sin escribir · puedes completarlo', 'Not written · you can still fill it in') : tr('Ánimo y reflexión', 'Mood and reflection');
  return foldable({ key: 'evening', period: date, open: U.evening, iconName: done ? 'check' : 'moon', iconCls: 'evening', title: tr('Cierra tu día', 'Close your day'), summary, written: !done && !!reflection.trim(), body: parts.join('') + ritualFoot(date, 'e', state) });
}

/**
 * Avisos de hoy, juntos en un solo bloque discreto:
 * - por la mañana, si ayer se usó pero quedó sin cerrar, se ofrece cerrarlo (p. ej., al llegar tarde
 *   a casa); desaparece solo al mediodía o al escribir algo en el cierre de ayer;
 * - tareas pendientes de días anteriores;
 * - el domingo desde las 18:00 (o el lunes en la mañana), cerrar la semana si no se ha cerrado;
 * - el último día del mes desde las 18:00 (o los días 1 y 2), escribir «Lo mejor del mes».
 */
const reviewWeek = () => reviewReminder();
const bestMonth = () => monthReminder();
function notices(T) {
  const rows = [];
  const Y = shiftDate(T, -1), { focus, rest } = dayTasks(Y);
  const unclosed = new Date().getHours() < 12 && (showToday('mood') || showToday('reflection'))
    && !isFinished(Y, 'e') && !hasContent(Y, 'e') && (hasContent(Y, 'm') || focus.length || rest.length);
  if (unclosed) rows.push([icon('moon'), tr('Ayer quedó sin cerrar.', 'Yesterday wasn’t closed.'), 'closeyesterday', tr('Cerrarlo', 'Close it')]);
  const late = overdue(T);
  if (late.length) rows.push([icon('inbox'), late.length === 1 ? tr('Quedó 1 tarea pendiente de días anteriores.', '1 task left over from previous days.')
    : tr(`Quedaron ${late.length} tareas pendientes de días anteriores.`, `${late.length} tasks left over from previous days.`), 'overdue', tr('Revisar', 'Review')]);
  const week = reviewWeek();
  if (week) rows.push([icon('leaf'), week === iso(monday(new Date())) ? tr('Tu semana termina: es buen momento para cerrarla.', 'Your week is ending: a good moment to close it.')
    : tr('La semana pasada quedó sin cerrar.', 'Last week wasn’t closed.'), 'reviewnow', tr('Cerrarla', 'Close it'), week]);
  const month = bestMonth();
  if (month) rows.push([icon('star'), tr(`¿Qué fue lo mejor de ${MONTHS[+month.slice(5) - 1]}?`, `What was the best of ${MONTHS[+month.slice(5) - 1]}?`), 'monthbest', tr('Escribirlo', 'Write it'), month]);
  if (!rows.length) return '';
  return `<div class="notices">${rows.map(([ic, text, action, label, k]) => `<div class="notice">${ic}<p>${text}</p><button class="btn small" data-a="${action}"${k ? ` data-k="${k}"` : ''}>${label}</button></div>`).join('')}</div>`;
}

/**
 * Elegir cuál de dos días organizar (si está encendido en Ajustes): de noche, estando en hoy o en
 * mañana, «Hoy | Mañana»; de madrugada (hasta las 4:00), estando en ayer o en hoy, «Ayer | Hoy».
 */
function planSwitch(date, T) {
  const option = (k, label, on) => `<button role="tab" class="${on ? 'on' : ''}" data-a="planday" data-k="${k}" aria-selected="${on}">${label}</button>`;
  const card = options => `<div class="plan-switch">${icon('moon')}<span>${tr('¿Qué día quieres organizar?', 'Which day do you want to plan?')}</span>
    <div class="seg" role="tablist">${options}</div></div>`;
  const next = shiftDate(T, 1), prev = shiftDate(T, -1);
  if (planningTime() && (date === T || date === next)) return card(option('today', tr('Hoy', 'Today'), date === T) + option('tomorrow', tr('Mañana', 'Tomorrow'), date === next));
  if (lateNight() && (date === T || date === prev)) return card(option('yesterday', tr('Ayer', 'Yesterday'), date === prev) + option('today', tr('Hoy', 'Today'), date === T));
  return '';
}

// Notas: la tarjeta muestra el comienzo de lo escrito y al tocarla se abre la hoja para escribir
// (modo enfoque, ver notesSheet en sheets.js).
function notes(date) {
  const text = String(get(`d.${date}.n`, '')).trim();
  return `<section class="card ritual notes-card">
    <button class="ritual-head" data-a="notesopen" aria-haspopup="dialog">
      <span class="ritual-icon">${icon('note')}</span>
      <span class="ritual-text"><strong>${tr('Notas', 'Notes')}</strong><small class="${text ? 'written' : ''}">${text ? esc(preview(text)) : tr('Ideas y apuntes del día', 'Ideas and notes for the day')}</small></span>
      <span class="chev">${icon('right')}</span>
    </button>
  </section>`;
}

export function todayView() {
  const date = U.date, d = parseDate(date), T = today(), isToday = date === T;
  // La fecha va bajo el saludo, como las fechas bajo el título en Plan y Diario: así el título queda a la misma altura en todas las pantallas.
  const dayName = DAYS[(d.getDay() + 6) % 7];
  const subtitle = `<span class="period">${tr(`${dayName} ${dayMonth(d)}`, `${dayName}, ${dayMonth(d)}`)}</span>`;
  const title = isToday ? greeting() : date < T ? tr('Mirando atrás', 'Looking back') : tr('Planificando', 'Planning ahead');
  // «Volver a hoy» es el botón flotante de abajo (render.js), igual que en Plan y Diario.
  const side = `<div class="head-actions">${settingsButton()}</div>`;
  // La frase del día se ve siempre. Con «Frase en días futuros» apagado, un día futuro
  // repite la de hoy (no se adelantan las frases que vienen).
  const [q, author] = quoteFor(date > T && !showToday('futureQuotes') ? T : date);
  const quote = `<figure class="quote"><span class="quote-mark" aria-hidden="true">“</span><blockquote>${q}</blockquote><figcaption>${author}</figcaption></figure>`;
  const section = html => (html ? `<div class="section">${html}</div>` : '');
  const start = section(morning(date)), close = evening(date), pad = notes(date);
  const nudge = isToday ? notices(T) : isLockedDay(date) ? `<p class="locked-note">${icon('journal')}${tr('Este día ya es parte de tu registro: puedes leerlo y editar lo que escribiste.', 'This day is now part of your record: you can read it and edit what you wrote.')}</p>` : '', habits = showToday('habits') ? habitsSection(date) : '';
  // Pantalla amplia: la franja de días y la frase ocupan todo el ancho. Debajo, a la izquierda el
  // recorrido del día (avisos → empezar → tareas → cerrar) y a la derecha, más angosto, lo que
  // acompaña (hábitos, agenda y notas). En el resto, una sola columna.
  const body = wide()
    ? `${quote.replace('class="quote"', 'class="quote quote-wide"')}<div class="cols today-cols"><div class="col">${nudge}${start}${tasksSection(date)}${section(close)}</div>
        <div class="col">${habits}${agendaSection(date)}${section(pad)}</div></div>`
    : `${quote}${nudge}${start}${tasksSection(date)}${agendaSection(date)}${habits}
        <div class="section">${close}${close ? '<div style="height:12px"></div>' : ''}${pad}</div>`;
  return `<div class="view">${stickyHead(pageHead({ title, subtitle, side }) + weekStrip(date))}${planSwitch(date, T)}${body}</div>`;
}
