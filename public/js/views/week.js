// «Semana»: dirección (intención y foco), reparto en los días y revisión. Incluye la vista «Mes».
import { S, get } from '../state.js';
import { U } from '../ui.js';
import { WEEK_MAX, dayTasks, weekTasks } from '../tasks.js';
import { categoryColor } from '../categories.js';
import { weekHabitRate } from '../habits.js';
import { weekQuestions } from '../prefs.js';
import { icon } from '../icons.js';
import { monthYear, tr, weekRange } from '../i18n.js';
import { DAYS, DAY_SHORT, MONTHS, daysInMonth, esc, iso, monday, p2, parseDate, shiftDate, shiftMonth, today, weekday, withPeriod } from '../util.js';
import { eventRow, eventsOn } from '../events.js';
import { hasMonthText, intentState, isPastWeek, monthDone, reviewState, isLockedDay, isLockedWeek } from '../rituals.js';
import { checkButton, field, foldable, sectionHead, segmented, settingsButton, stickyHead, tipCard } from './common.js';

function overview(week, side = false) {
  const T = today();
  return `<div class="week-overview"${side ? ' aria-hidden="true"' : ''}>${DAY_SHORT.map((label, i) => {
    const d = shiftDate(week, i), { focus, rest } = dayTasks(d), all = [...focus, ...rest], left = all.filter(x => !x.row.c).length;
    const events = eventsOn(d).length;
    const lines = [...eventsOn(d).map(({ e }) => `<li class="ev">${e.h ? `<time>${esc(e.h)}</time> ` : ''}${esc(e.t)}</li>`), ...all.map(x => `<li class="${x.row.c ? 'done' : ''}">${esc(x.row.t)}</li>`)];
    const list = lines.length ? `<ul class="wo-list">${lines.slice(0, 5).join('')}${lines.length > 5 ? `<li class="more">+${lines.length - 5}</li>` : ''}</ul>` : '';
    const info = all.length ? (left ? `${left} ${tr('pend.', 'left')}` : tr('✓ listo', '✓ done')) : events ? `${events} ev.` : '';
    return `<button class="wo-day${d === T ? ' today' : ''}${d < T ? ' past' : ''}" data-a="openday" data-k="${d}" aria-label="${tr('Abrir', 'Open')} ${DAYS[i]} ${parseDate(d).getDate()}"${side ? ' tabindex="-1"' : ''}><span class="wo-date"><span>${label}</span><b>${parseDate(d).getDate()}</b></span><small>${info}</small>${list}</button>`;
  }).join('')}</div>`;
}

/**
 * «Eventos de la semana»: lo que ya está agendado, a la vista apenas se abre la semana (en el celular
 * los recuadros de «Tu semana día a día» no alcanzan a mostrarlos). Va bajo la intención y antes del
 * foco: primero se ve qué viene y después se eligen las prioridades. Solo aparece si hay eventos. Un
 * evento de varios días se anota una vez (el día en que empieza, o el lunes si viene de antes). Lo de
 * días ya pasados va atenuado. Tocar un evento abre su día.
 */
const WEEK_EVENTS_MAX = 5;
const monthShort = date => tr(MONTHS[date.getMonth()].slice(0, 3).toLowerCase(), ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'][date.getMonth()]);
function weekEvents(week) {
  const T = today(), rows = [];
  for (let i = 0; i < 7; i++) {
    const d = shiftDate(week, i);
    for (const x of eventsOn(d)) if (x.start === d || (i === 0 && x.start < week)) rows.push({ ...x, d, i });
  }
  if (!rows.length) return '';
  const short = i => tr(DAY_SHORT[i], ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][i]);
  const item = ({ e, d, i }) => {
    const end = parseDate(e.to || d), until = end.getMonth() === parseDate(d).getMonth() ? end.getDate() : `${end.getDate()} ${monthShort(end)}`, when = e.to && e.to > d ? tr(`hasta el ${until}`, `until the ${until}`) : e.h ? esc(e.h) : '';
    return `<li><button type="button" class="wev${d < T && !(e.to >= T) ? ' past' : ''}" data-a="openday" data-k="${d}" style="--c:${categoryColor(e.c ?? -1)}"><i aria-hidden="true"></i><span class="wev-day">${short(i)} ${parseDate(d).getDate()}</span><span class="wev-t">${when ? `<time>${when}</time> ` : ''}${esc(e.t)}</span></button></li>`;
  };
  // Con más de 5 se muestran los primeros y «+3 más» despliega el resto (hasta cambiar de semana).
  const all = U.weekEvents === week, more = all ? 0 : rows.length - WEEK_EVENTS_MAX;
  return `<section class="section week-events">${sectionHead(tr('Eventos de la semana', 'This week’s events'))}<ul class="card wev-list">${(all ? rows : rows.slice(0, WEEK_EVENTS_MAX)).map(item).join('')}${more > 0 ? `<li><button type="button" class="wev-more" data-a="weekevents">${tr(`+${more} más`, `+${more} more`)}</button></li>` : ''}</ul></section>`;
}

// Las tareas hechas bajan al final de su lista, igual que en Hoy: ~1 s después de marcarlas y con
// una animación (U.settling y renderMoving en render.js).
function settledWeek(week, list, items) {
  const isDoneHere = t => t.row.c && U.settling !== `w:${list}.${t.i}`;
  return [...items.filter(t => !isDoneHere(t)), ...items.filter(isDoneHere)];
}

function weekList(week, list, title, hint, lettersHint = false) {
  const T = today(), items = settledWeek(week, list, weekTasks(week, list)), locked = isLockedWeek(week);
  const rows = items.map(({ i, row, days, done }) => {
    // Un objetivo no se reparte en días: en vez de las letras, una marca que lo distingue.
    const goal = `<div class="day-toggles"><span class="goal-tag">${icon('flag')}${tr('Objetivo', 'Goal')}</span></div>`;
    // Cada día programado es independiente: los ya hechos llevan ✓ y al lado se ve el avance («2/5»).
    const toggles = DAY_SHORT.map((label, w) => {
      const d = shiftDate(week, w), on = days.includes(d), ok = done.includes(d), what = on ? tr('Quitar de', 'Remove from') : tr('Llevar a', 'Move to');
      const cls = `day-toggle${on ? ' on' : ''}${ok ? ' ok' : ''}`, face = ok ? icon('check') : label.slice(0, 1);
      // Hecha: las letras quedan solo para ver en qué días se hizo (ya no se lleva a otros días).
      if (row.c || locked) return `<span class="${cls}${d < T ? ' past' : ''} still" aria-label="${DAYS[w]}${ok ? ` (${tr('hecha', 'done')})` : ''}">${face}</span>`;
      return `<button class="${cls}${d < T ? ' past' : ''}" data-a="weekday" data-list="${list}" data-i="${i}" data-k="${d}" aria-pressed="${on}" aria-label="${what} ${DAYS[w]}${ok ? ` (${tr('hecha', 'done')})` : ''}" title="${what} ${DAYS[w]}">${face}</button>`;
    }).join('') + (days.length > 1 ? `<span class="day-count">${done.filter(d => days.includes(d)).length}/${days.length}</span>` : '');
    // Hecha: el nombre queda como registro (se desmarca con el círculo para corregirlo).
    const text = row.c || locked ? `<span>${esc(row.t)}</span>`
      : `<textarea data-week-text="${list}.${i}" rows="1" enterkeyhint="done" autocapitalize="none" aria-label="${tr('Tarea de la semana', 'Weekly task')}">${esc(row.t)}</textarea>`;
    // Al deslizar (celular): pasarla a la próxima semana (o a esta, si es de una pasada) y eliminarla.
    const ids = `data-list="${list}" data-i="${i}" tabindex="-1"`, past = isPastWeek(week);
    const move = row.c ? '' : locked ? `<button type="button" class="swipe-move" data-a="weekthis" ${ids}>${icon('arrowRight')}<span>${tr('Esta semana', 'This week')}</span></button>` : `<button type="button" class="swipe-move" data-a="${past ? 'weekthis' : 'weeknext'}" ${ids}>${icon('arrowRight')}<span>${past ? tr('Esta semana', 'This week') : tr('Próxima', 'Next week')}</span></button>`;
    const swipe = locked && row.c ? '' : `<div class="swipe-actions" aria-hidden="true">${move}${locked ? '' : `<button type="button" class="swipe-delete" data-a="weekdelete" ${ids}>${icon('trash')}<span>${tr('Eliminar', 'Delete')}</span></button>`}</div>`;
    return `<div class="wtask" data-move="w${list}${i}"><div class="task${list === 'a' ? ' focus' : ''}${row.c ? ' done' : ''}" data-swipe-row>
      ${locked ? `<span class="check still${row.c ? ' on' : ''}">${icon('check')}</span>` : checkButton(row.c, `data-a="weekdone" data-list="${list}" data-i="${i}"`, tr('Marcar como hecha', 'Mark as done'))}
      <div class="task-main">${text}</div>
      ${locked && row.c ? '' : `<button class="task-btn" data-a="weekmenu" data-list="${list}" data-i="${i}" aria-label="${tr('Más opciones', 'More options')}">${icon('more')}</button>`}
      ${swipe}
    </div>${row.goal ? goal : `<div class="day-toggles" aria-label="${tr('Días', 'Days')}">${toggles}</div>`}</div>`;
  }).join('');
  const full = items.length >= WEEK_MAX[list];
  const placeholder = list === 'a' ? tr('Añadir al foco de la semana', 'Add to this week’s focus') : tr('Añadir otra tarea', 'Add another task');
  const empty = hint;
  return `<section class="section" data-tour="week-${list}">${sectionHead(title, list === 'a' ? `<span class="muted small">${items.length}/5</span>` : items.length ? `<span class="muted small">${items.length}</span>` : '', list === 'a' ? 'gold' : '')}
    <div class="card tasks">${rows || `<p class="empty-note" style="padding:6px 8px">${empty}</p>`}
      ${locked ? '' : full ? (list === 'a' ? `<p class="empty-note" style="padding:8px 8px 4px">${tr('Foco completo. Lo demás va en «También esta semana».', 'Focus is full. Everything else goes in “Also this week”.')}</p>` : '') : `<form class="add-row" data-form="addweek" data-list="${list}"><button type="submit" class="add-btn" aria-label="${tr('Añadir', 'Add')}" title="${tr('Añadir', 'Add')}">${icon('plus')}</button><input name="task" autocomplete="off" autocapitalize="none" enterkeyhint="done" placeholder="${placeholder}" aria-label="${placeholder}"></form>`}
    </div>${lettersHint ? `<p class="muted small" style="margin:8px 4px 0">${tr('Toca las letras bajo cada tarea para llevarla a un día.', 'Tap the letters under each task to move it to a day.')}</p>` : ''}</section>`;
}

function progress(week) {
  const all = [...weekTasks(week, 'a'), ...weekTasks(week, 'b')], done = all.filter(x => x.row.c).length;
  if (!all.length) return '';
  return `<div class="progress-line" style="margin:14px 4px 0"><div class="bar"><i style="width:${Math.round(done / all.length * 100)}%"></i></div><span class="muted small">${done} ${tr('de', 'of')} ${all.length}</span></div>`;
}

/**
 * Al cerrar la revisión, el paso siguiente (bajo la tarjeta, que se pliega al cerrarla): preparar la semana que viene (revisar → planear → hacer).
 * Organizar la semana de una vez, dándole un día a cada tarea, resulta mejor que armar cada día por
 * separado; este es el momento natural, recién respondido «¿Qué cambias para la próxima semana?».
 * Solo en la revisión de esta semana (→ la próxima) o de la pasada (→ esta). Si esa semana ya tiene
 * tareas con día, invita solo a verla.
 */
const hasDays = week => ['a', 'b'].some(list => weekTasks(week, list).some(t => t.days.length));
function planNext(week) {
  const thisWeek = iso(monday(new Date())), target = shiftDate(week, 7);
  if (target !== shiftDate(thisWeek, 7) && target !== thisWeek) return '';
  const next = target !== thisWeek, planned = hasDays(target);
  const title = planned ? (next ? tr('Ver la próxima semana', 'See next week') : tr('Ver esta semana', 'See this week'))
    : next ? tr('Prepara la próxima semana', 'Plan next week') : tr('Prepara esta semana', 'Plan this week');
  const sub = `${weekRange(parseDate(target), parseDate(shiftDate(target, 6)))}${planned ? '' : ` · ${tr('anota lo que viene y dale un día a cada tarea', 'write down what’s coming and give each task a day')}`}`;
  return `<button type="button" class="plan-next" data-a="planweek" data-k="${target}"><span class="plan-next-ic">${icon('arrowRight')}</span><span><b>${title}</b><span>${sub}</span></span></button>`;
}
/** En la semana que se abrió desde «Prepara la próxima semana», una ayuda hasta que alguna tarea tenga día. */
function planHint(week) {
  if (U.planWeek !== week || hasDays(week)) return '';
  return `<div class="card plan-hint"><span class="plan-hint-ic">${icon('calendar')}</span><p><b>${tr('Organiza tu semana de una vez', 'Plan your whole week at once')}</b>${tr('Anota el foco y lo demás, y toca las letras de cada tarea para darle su día. Cada mañana la encontrarás en Hoy.', 'Add your focus and the rest, then tap a task’s letters to give it a day. Each morning you’ll find it in Today.')}</p></div>`;
}

/** Pie de la revisión: desde el domingo se puede dar por terminada; terminada, se puede volver a editar. */
const preview = (value, max = 90) => { const t = String(value || '').replace(/\s+/g, ' ').trim(); return t.length > max ? t.slice(0, max - 1) + '…' : t; };
// Pies de la intención y la revisión: mismo botón y misma nota que «Empieza/Cierra tu día» en Hoy.
function reviewFoot(state, week) {
  if (state === 'done' && U.editing === `review:${week}`) return `<button class="btn ritual-finish" data-a="reviewsave">${icon('check')}${tr('Guardar', 'Save')}</button>`;
  if (state === 'ready') return `<button class="btn ritual-finish" data-a="reviewdone">${icon('check')}${tr('Cerrar la semana', 'Close the week')}</button>`;
  if (state === 'done') return `<p class="ritual-note">${icon('check')}${tr('Cerraste esta semana.', 'You closed this week.')}<button class="link" data-a="reviewedit">${tr('Editar', 'Edit')}</button></p>`;
  return `<p class="ritual-note">${icon('calendar')}${tr('Podrás escribirla cuando llegue esa semana.', 'You can write it when that week comes.')}</p>`;
}
function intentFoot(week, state, thisWeek) {
  if (state === 'done' && U.editing === `intent:${week}`) return `<button class="btn ritual-finish" data-a="intentsave">${icon('check')}${tr('Guardar', 'Save')}</button>`;
  if (state === 'done') return `<p class="ritual-note">${icon('check')}${week < thisWeek ? tr('Definiste la intención de esa semana.', 'You set the intention for that week.') : tr('Empezaste esta semana.', 'You started this week.')}<button class="link" data-a="intentedit">${tr('Editar', 'Edit')}</button></p>`;
  const label = week < thisWeek ? tr('Listo', 'Done') : week > thisWeek ? tr('Listo, dejarla definida', 'Done, set it') : tr('Listo, empezar la semana', 'Done, start the week');
  return `<button class="btn ritual-finish" data-a="intentdone">${icon('check')}${label}</button>`;
}

/**
 * Antes de preguntar, la revisión muestra la semana con lo que ya está registrado: foco cumplido,
 * días cerrados y hábitos. Así la primera pregunta se responde mirando, no recordando.
 */
function weekLook(week) {
  const T = today(), end = shiftDate(week, 6) < T ? shiftDate(week, 6) : T;
  if (end < week) return '';
  const focus = weekTasks(week, 'a'), lived = Math.round((parseDate(end) - parseDate(week)) / 864e5) + 1;
  let closed = 0;
  for (let d = week; d <= end; d = shiftDate(d, 1)) if (S.d[d]?.closed?.e === true) closed++;
  const habits = weekHabitRate(week, T);
  const stat = (value, label) => `<div><b>${value}</b><span>${label}</span></div>`;
  const stats = [
    focus.length ? stat(`${focus.filter(x => x.row.c).length}/${focus.length}`, tr('Foco cumplido', 'Focus done')) : '',
    stat(`${closed}/${lived}`, tr('Días cerrados', 'Days closed')),
    habits === null ? '' : stat(`${habits} %`, tr('Hábitos', 'Habits')),
  ].join('');
  // El foco se puede marcar aquí mismo (la misma acción que en la lista de la semana): al revisar es
  // cuando uno se da cuenta de lo que sí hizo y no marcó. En una semana ya cerrada al registro, solo se lee.
  const locked = isLockedWeek(week);
  const mark = (i, row) => (row.c ? icon('check') : '<i aria-hidden="true"></i>');
  const list = focus.map(({ i, row }) => locked
    ? `<li class="${row.c ? 'done' : ''}">${mark(i, row)}<span>${esc(row.t)}</span></li>`
    : `<li class="${row.c ? 'done' : ''}"><button type="button" class="look-check" data-a="weekdone" data-list="a" data-i="${i}" aria-pressed="${!!row.c}" aria-label="${esc(row.t)}: ${row.c ? tr('desmarcar', 'mark as not done') : tr('marcar como hecha', 'mark as done')}">${mark(i, row)}<span>${esc(row.t)}</span></button></li>`).join('');
  return `<div class="week-look"><div class="look-stats">${stats}</div>${list ? `<ul class="look-focus" aria-label="${tr('Foco de la semana', 'Weekly focus')}">${list}</ul>` : ''}</div>`;
}

/** «Intención de la semana», con el mismo formato que «Empieza tu día». */
function weekIntent(week, thisWeek) {
  const W = `w.${week}.`, text = String(get(W + 'i')).trim(), state = intentState(week), done = state === 'done';
  const body = done && U.editing !== `intent:${week}`
    ? `<div class="prompt"><span class="prompt-label">${tr('¿Qué quieres que defina esta semana?', 'What do you want this week to be about?')}</span><p class="ritual-read serif">${esc(withPeriod(text))}</p></div>`
    : `<div class="prompt"><label for="f-wintent">${tr('¿Qué quieres que defina esta semana?', 'What do you want this week to be about?')}</label>${field(W + 'i', tr('Una palabra o una frase que te guíe…', 'A word or a phrase to guide you…'), '', ' id="f-wintent"')}</div>`;
  const summary = done ? tr('Lista', 'Set') + (text ? ` · “${esc(preview(text, 70))}”` : '')
    : text ? `“${esc(preview(text))}”` : week < thisWeek ? tr('Sin escribir · puedes completarla', 'Not written · you can still fill it in') : tr('Una frase para tu semana', 'A phrase for your week');
  return foldable({ key: 'weekIntent', open: U.weekIntent, iconName: done ? 'check' : 'sunrise', iconCls: 'evening', title: tr('Intención de la semana', 'Intention for the week'), summary, written: !done && !!text, body: body + intentFoot(week, state, thisWeek) });
}

function weekView() {
  const week = U.week, W = `w.${week}.`, thisWeek = iso(monday(new Date())), questions = weekQuestions(week);
  // Foco del mes arriba de la semana: el del mes en curso (en la semana actual, el de hoy: el 1 de
  // diciembre ya es el de diciembre aunque la semana empiece en noviembre); en otras semanas, el del
  // mes al que pertenece la mayoría de sus días (el del jueves). Antes se tomaba el mes del lunes y en
  // una semana entre dos meses seguía mostrando el foco del mes anterior.
  const focusMonth = week === thisWeek ? today().slice(0, 7) : shiftDate(week, 3).slice(0, 7);
  const monthFocus = Object.values(S.m[focusMonth]?.p || {}).filter(x => typeof x === 'string' && x.trim());
  const monthName = tr(MONTHS[+focusMonth.slice(5) - 1], new Date(`${focusMonth}-15T12:00`).toLocaleString('en', { month: 'long' }));
  // El foco del mes sobre la intención de la semana: su etiqueta, como «FOCO DE LA SEMANA», y cada punto
  // en una pastilla amarilla suave (un nivel más arriba: el mes alimenta la semana). Antes era una línea
  // gris que se perdía. Tocarlo abre Mes en el foco, para verlo o editarlo.
  const monthTitle = tr(`Foco de ${monthName}`, `${monthName[0].toUpperCase() + monthName.slice(1)} focus`);
  const monthBand = body => `<button type="button" class="month-band" data-a="monthfocus" data-k="${focusMonth}"><span class="month-band-label">${icon('flag')}${monthTitle}</span>${body}</button>`;
  const monthLine = monthFocus.length
    ? monthBand(`<span class="month-band-chips">${monthFocus.map(t => `<span>${esc(t)}</span>`).join('')}</span>`)
    : week >= thisWeek
      // Sin foco definido para ese mes: se dice, y tocar la franja lleva a definirlo en Mes.
      ? monthBand(`<span class="month-band-items empty">${tr('Aún no lo defines.', 'Not set yet.')} <u>${tr('Definirlo', 'Set it')}</u></span>`)
      : '';
  // La ayuda «Toca las letras…» va bajo la primera lista que tenga tareas con letras (pendientes y no objetivos).
  const hasLetters = list => weekTasks(week, list).some(({ row }) => !row.goal && !row.c);
  const lettersIn = hasLetters('a') ? 'a' : hasLetters('b') ? 'b' : '';
  const answered = questions.filter((_, i) => String(get(`${W}r.${i}`)).trim()).length;
  const reviewDay = weekday(new Date()) >= 4 && week === thisWeek;
  const state = reviewState(week), editable = state === 'ready' || U.editing === `review:${week}`;
  const firstAnswer = questions.map((_, i) => String(get(`${W}r.${i}`)).trim()).find(Boolean);
  const summary = state === 'done' ? tr('Lista', 'Done') + (firstAnswer ? ` · “${esc(preview(firstAnswer, 70))}”` : '')
    : answered ? tr(`${answered} de ${questions.length} respuestas`, `${answered} of ${questions.length} answered`)
      : state === 'future' ? tr('Disponible durante esa semana', 'Available during that week')
        : week < thisWeek ? tr('Sin revisión · puedes completarla', 'No review · you can still fill it in') : reviewDay ? tr('Buen momento para mirar tu semana', 'A good moment to look at your week') : tr('Tres preguntas para cerrar la semana', 'Three questions to close the week');
  const tip = tipCard('week', 'week', tr('Anota aquí lo que quieres lograr esta semana. Toca las letras bajo una tarea (L M M J V S D) para llevarla a un día: ese día aparecerá en Hoy.', 'Write down what you want to get done this week. Tap the letters under a task (M T W T F S S) to send it to a day: it will show up in Today.'));
  return `<div class="cols"><div class="col">${planHint(week)}${tip}${monthLine}
    <section class="section">${weekIntent(week, thisWeek)}${progress(week)}</section>
    ${weekEvents(week)}
    ${weekList(week, 'a', `${icon('star')}${tr('Foco de la semana', 'Weekly focus')}`, tr('Tus prioridades de la semana: hasta cinco tareas, las que más importa sacar adelante esta semana.', 'Your priorities for the week: up to five tasks, the ones that matter most to get done this week.'), lettersIn === 'a')}
    ${weekList(week, 'b', tr('También esta semana', 'Also this week'), tr('Pendientes que conviene resolver, sin que sean el centro.', 'Things worth getting done, without being the center.'), lettersIn === 'b')}
    </div><div class="col">
    <section class="section">${sectionHead(tr('Tu semana día a día', 'Your week, day by day'))}<div class="ov-swipe" data-swipe="plan"><div class="strip-track">${[-1, 0, 1].map(o => overview(shiftDate(week, 7 * o), o !== 0)).join('')}</div></div><p class="muted small" style="margin:8px 4px 0">${tr('Toca un día para abrirlo.', 'Tap a day to open it.')}</p></section>
    <div class="section" id="week-review">${foldable({
      key: 'review', period: week, open: U.review, iconName: state === 'done' ? 'check' : 'moon', iconCls: 'evening', title: tr('Revisión semanal', 'Weekly review'), summary, written: state !== 'done' && answered > 0,
      body: (state === 'future' ? '' : weekLook(week)) + questions.map((q, i) => {
        if (editable) return `<div class="prompt"><label for="rv${i}">${q}</label>${field(`${W}r.${i}`, '', '', ` id="rv${i}"`)}</div>`;
        const text = String(get(`${W}r.${i}`)).trim();
        return text ? `<div class="prompt"><span class="prompt-label">${q}</span><p class="ritual-read">${esc(withPeriod(text))}</p></div>` : '';
      }).join('') + reviewFoot(state, week),
    })}${state === 'done' && U.editing !== `review:${week}` ? planNext(week) : ''}</div></div></div>`;
}

/** Cuadrícula de un mes. `side`: mes vecino (solo se ve al deslizar), sin foco de teclado. */
function calGrid(m, T, side) {
  const [y, mo] = m.split('-').map(Number), offset = weekday(new Date(y, mo - 1, 1)), n = daysInMonth(m);
  // En los meses vecinos se marca el día que se abrirá al pasar a ellos (hoy en el mes actual; si no, el 1).
  const selected = side ? (m === T.slice(0, 7) ? T : `${m}-01`) : U.calDay;
  let grid = DAY_SHORT.map(d => `<span class="wd">${d.slice(0, 1)}</span>`).join('');
  for (let i = 0; i < offset; i++) grid += '<span></span>';
  for (let d = 1; d <= n; d++) {
    const k = `${m}-${p2(d)}`, events = eventsOn(k);
    const marks = events.slice(0, 3).map(({ e }) => `<u style="--c:${categoryColor(e.c ?? -1)}"></u>`).join('');
    grid += `<button class="cal-day${events.length ? ' has-ev' : ''}${k === selected ? ' on' : ''}${k === T ? ' today' : ''}" data-a="calday" data-k="${k}"${side ? ' tabindex="-1"' : ''}>${d}<span class="marks">${marks}</span></button>`;
  }
  // Arriba de cada mes, su nombre grande y centrado: se ve de inmediato qué mes es, y se desliza con él.
  return `<div class="cal-panel"${side ? ' aria-hidden="true"' : ''}><p class="cal-month">${monthYear(m)}</p><div class="cal">${grid}</div></div>`;
}

function monthView() {
  const m = U.month, T = today();
  const panels = [-1, 0, 1].map(o => calGrid(shiftMonth(m, o), T, o !== 0)).join('');
  const sel = U.calDay, sd = parseDate(sel);
  const selLocked = isLockedDay(sel), list = eventsOn(sel).map(x => eventRow(x, sel, selLocked)).join('');
  // Foco y Lo mejor del mes: se escriben y «Listo» los deja para leer (como la intención de la
  // semana); «Editar» los reabre con «Guardar».
  const three = key => {
    const done = monthDone(m, key), editing = U.editing === `month-${key}:${m}`;
    if (done && !editing) {
      const lines = [0, 1, 2].map(i => String(get(`m.${m}.${key}.${i}`)).trim()).map((t, i) => t ? `<div class="line"><span>${i + 1}</span><p class="ritual-read">${esc(withPeriod(t))}</p></div>` : '').join('');
      const note = key === 'p' ? tr('Definiste el foco del mes.', 'You set the month’s focus.') : tr('Guardaste lo mejor del mes.', 'You saved the best of the month.');
      return `<div class="numbered">${lines}</div><p class="ritual-note">${icon('check')}${note}<button class="link" data-a="monthedit" data-k="${key}">${tr('Editar', 'Edit')}</button></p>`;
    }
    // Sin nada escrito: solo una línea y «Completar»; al tocarlo aparecen los tres campos.
    if (!done && !editing && !hasMonthText(m, key)) {
      const hint = key === 'p' ? tr('Hasta tres prioridades para este mes.', 'Up to three priorities for this month.') : tr('Lo que valió la pena este mes.', 'What was worth it this month.');
      return `<div class="month-empty"><span class="muted">${hint}</span><button class="btn small" data-a="monthfill" data-k="${key}">${icon('edit')}${tr('Completar', 'Fill in')}</button></div>`;
    }
    const fields = [0, 1, 2].map(i => `<div class="line"><span>${i + 1}</span>${field(`m.${m}.${key}.${i}`, i === 0 ? (key === 'p' ? tr('Lo más importante este mes', 'The most important thing this month') : tr('Algo que valió la pena', 'Something that was worth it')) : '')}</div>`).join('');
    const foot = done && editing ? `<button class="btn ritual-finish" data-a="monthsave" data-k="${key}">${icon('check')}${tr('Guardar', 'Save')}</button>`
      : `<button class="btn ritual-finish" data-a="monthdone" data-k="${key}">${icon('check')}${tr('Listo', 'Done')}</button>`;
    // Abierto con «Completar» o «Editar»: la ✕ sale sin guardar (vuelve a como estaba).
    const cancel = editing ? `<button type="button" class="icon-btn month-cancel" data-a="monthcancel" data-k="${key}" aria-label="${tr('Salir sin guardar', 'Leave without saving')}" title="${tr('Salir sin guardar', 'Leave without saving')}">${icon('close')}</button>` : '';
    return `<div class="numbered">${fields}</div><div class="month-foot">${cancel}${foot}</div>`;
  };
  return `<div class="cols"><div class="col">
    ${tipCard('month', 'month', tr('Tu calendario. Toca un día para ver sus eventos; mantenlo presionado para crear uno. Más abajo, el foco del mes.', 'Your calendar. Tap a day to see its events; press and hold to create one. Further down, the month’s focus.'))}
    <div class="card cal-card"><div class="cal-swipe" data-swipe="month" aria-label="${tr('Calendario del mes. Desliza para cambiar de mes.', 'Month calendar. Swipe to change month.')}"><div class="strip-track">${panels}</div></div></div>
    <section class="section">${sectionHead(`${DAYS[weekday(sd)]} ${sd.getDate()}`, `<span class="pill-actions">${selLocked ? '' : `<button class="pill" data-a="eventnew" data-k="${sel}">${icon('plus')}${tr('Evento', 'Event')}</button>`}<button class="pill" data-a="openday" data-k="${sel}">${tr('Abrir día', 'Open day')}${icon('right')}</button></span>`)}
      ${list ? `<div class="card" style="padding:6px 8px">${list}</div>` : `<p class="empty-note" style="margin-left:4px">${tr('Sin eventos.', 'No events.')}</p>`}</section>
    </div><div class="col">
    <section class="section" id="month-focus">${sectionHead(tr('Foco del mes', 'Month focus'))}<div class="card">${three('p')}</div></section>
    <section class="section" id="month-best">${sectionHead(tr('Lo mejor del mes', 'Best of the month'))}<div class="card">${three('h')}</div></section>
    </div></div>`;
}

/** Nombre relativo al presente: «Esta semana», «Semana pasada», «Hace 3 semanas», «Este mes», «Mes pasado»… */
function relativeTitle(n, unit) {
  const T = {
    week: [tr('Esta semana', 'This week'), tr('Semana pasada', 'Last week'), tr('Próxima semana', 'Next week'), k => tr(`Hace ${k} semanas`, `${k} weeks ago`), k => tr(`En ${k} semanas`, `In ${k} weeks`)],
    month: [tr('Este mes', 'This month'), tr('Mes pasado', 'Last month'), tr('Próximo mes', 'Next month'), k => tr(`Hace ${k} meses`, `${k} months ago`), k => tr(`En ${k} meses`, `In ${k} months`)],
  }[unit];
  return n === 0 ? T[0] : n === -1 ? T[1] : n === 1 ? T[2] : n < 0 ? T[3](-n) : T[4](n);
}
const monthIndex = ym => { const [y, m] = ym.split('-').map(Number); return y * 12 + m; };

/** Fila bajo el título: las fechas y, fijas a la derecha, las flechas para cambiar de semana o de mes. */
function rangeRow({ action, label, prev, next, side, short = false }) {
  const skip = side ? ' tabindex="-1"' : '';
  const arrow = (dir, aria, name) => `<button type="button" data-a="${action}" data-n="${dir}" aria-label="${aria}" title="${aria}"${skip}>${icon(name)}</button>`;
  return `<div class="plan-range${short ? ' short' : ''}"><b>${label}</b><span class="range-nav">${arrow(-1, prev, 'left')}${arrow(1, next, 'right')}</span></div>`;
}

/** Título y fechas de la semana (o el mes) a `o` pasos de la elegida. `o` ≠ 0: panel vecino, solo visible al deslizar. */
function headPanel(isWeek, o) {
  const thisWeek = iso(monday(new Date())), thisMonth = today().slice(0, 7);
  const week = shiftDate(U.week, 7 * o), month = shiftMonth(U.month, o), side = o !== 0;
  const n = isWeek ? Math.round((parseDate(week) - parseDate(thisWeek)) / (7 * 864e5)) : monthIndex(month) - monthIndex(thisMonth);
  const row = isWeek
    ? rangeRow({ action: 'shiftplan', label: weekRange(parseDate(week), parseDate(shiftDate(week, 6))), prev: tr('Semana anterior', 'Previous week'), next: tr('Semana siguiente', 'Next week'), side })
    : rangeRow({ action: 'shiftmonth', label: `<span class="cap">${monthYear(month)}</span>`, prev: tr('Mes anterior', 'Previous month'), next: tr('Mes siguiente', 'Next month'), side, short: true });
  return `<div class="plan-head-panel"${side ? ' aria-hidden="true"' : ''}><h1 class="title">${relativeTitle(n, isWeek ? 'week' : 'month')}</h1>${row}</div>`;
}

/**
 * Semana y Mes son dos secciones de la barra (antes, «Plan» con un selector «Semana | Mes»): cada
 * horizonte de tiempo a un toque. Comparten la cabecera: al deslizarla se ve la semana (o el mes)
 * vecino, como la franja de días en Hoy.
 */
function planPage(isWeek) {
  const head = `<header class="plan-head"><div class="plan-swipe" data-swipe="plan"><div class="strip-track">${[-1, 0, 1].map(o => headPanel(isWeek, o)).join('')}</div></div>${settingsButton()}</header>`;
  return `<div class="view">${stickyHead(head)}
    ${isWeek ? weekView() : monthView()}</div>`;
}
export const planView = () => planPage(true);
export const monthPage = () => planPage(false);
