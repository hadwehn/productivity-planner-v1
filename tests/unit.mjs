// Pruebas de lógica (sin backend). Corren en Node (`npm test`) o en el navegador (tests/run.html).
import { S, checkedState, onSave, setState, summary, setPath } from '../public/js/state.js';
import { migrate } from '../public/js/migrate.js';
import { readdirSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import {
  addTask, addWeekTask, bringOverdue, dayTasks, dropTask, moveTask, overdue, removeTask, removeWeekTask, deleteWeekTask, renameTask, moveWeekTaskToNext, snapshot,
  renameWeekTask, reorderTask, restore, scheduledDays, setDone, setWeekDone, toggleFocus, toggleWeekDay, toggleWeekFocus, weekTasks,
  movePendingTo, dropOldOverdue, setWeekGoal, taskToWeek, undatedToDay, weekForDay, repeatTask, isWeekend, nextMonday, offerMonday, settleOverdue, weekKey,
} from '../public/js/tasks.js';
import { consistency, isDue, saveHabit, streak, toggle, weekCount, weekHabitRate } from '../public/js/habits.js';
import { firstDay, usedBetween, monthReminder, reviewReminder, finishMonth, hasMonthText, monthDone, reopenMonth, isLockedDay, isLockedWeek } from '../public/js/rituals.js';
import { weekQuestions } from '../public/js/prefs.js';
import { QUOTES, QUOTES_EN, quoteFor } from '../public/js/quotes.js';
import { U, tomorrowCard, lateNight } from '../public/js/ui.js';
import { todayView } from '../public/js/views/today.js';
import { monthPage, planView } from '../public/js/views/week.js';
import { habitsView } from '../public/js/views/habits.js';
import { journalView, snippet } from '../public/js/views/journal.js';
import { shiftDate, today, weekdayOf, withPeriod } from '../public/js/util.js';
import { eventsOn, putEvent, shiftEnd } from '../public/js/events.js';
import { canEditIntent, canEditRitual, finishIntent, finishRitual, hasIntent, intentState, reopenIntent, reopenReview, reopenRitual, reviewState, ritualState } from '../public/js/rituals.js';

const tests = [];
const test = (name, fn) => tests.push({ name, fn });
const json = v => JSON.stringify(v);
const eq = (actual, expected, what = '') => { if (json(actual) !== json(expected)) throw Error(`${what} esperado ${json(expected)}, obtenido ${json(actual)}`); };
const ok = (value, what = 'condición falsa') => { if (!value) throw Error(what); };
const throws = (fn, what = 'debía fallar') => { try { fn(); } catch { return; } throw Error(what); };

const DAY = '2026-10-28', NEXT = '2026-10-29', WEEK = '2026-10-26';
const fixture = () => ({
  h: [{ id: 'habit-1', name: 'Caminar', days: [0, 1, 2, 3, 4, 5, 6], createdOn: '2026-10-01' }],
  hl: { [DAY]: { 'habit-1': 1 } },
  m: { '2026-10': { p: ['Una prioridad'], h: ['Un logro'] } },
  ev: { [DAY]: [{ t: 'Clase', h: '10:00', c: 1 }] },
  w: { [WEEK]: { i: 'Mi semana', a: [{ t: 'Estudiar', c: false }], b: [], r: ['Aprendí'] } },
  d: { [DAY]: { i: 'Intención', g: 'Gracias', n: 'Notas', r: 'Reflexión', c: { h6: 'Café' }, k: { 1: { t: 'Estudiar', c: false, s: 2, source: `w.${WEEK}.a.0` } }, otherCount: 2 } },
  cfg: { acc: 2, hide: { d_gr_wk: false }, days: { 6: { d_hab: false } } },
});
function load(data) { setState(checkedState(data)); migrate(); onSave(() => true); }
const texts = date => { const { focus, rest } = dayTasks(date); return { focus: focus.map(x => x.row.t), rest: rest.map(x => x.row.t) }; };
const keyOf = (date, t) => [...dayTasks(date).focus, ...dayTasks(date).rest].find(x => x.row.t === t)?.key;

/**
 * Validador de la versión anterior (v1, en producción en main): mismas reglas de forma.
 * Si v2 guarda algo que v1 no acepta, v1 no podría abrir la cuenta.
 */
function v1Accepts(state) {
  const o = structuredClone(state);
  for (const [, day] of Object.entries(o.d)) {
    for (const [i, t] of Object.entries(day.k || {})) {
      if (!/^\d+$/.test(i) || +i > 502) return 'índice de tarea ' + i;
      if (t && t.source !== undefined && !/^w\.\d{4}-\d{2}-\d{2}\.[ab]\.[0-4]$/.test(t.source)) return 'source ' + t.source;
    }
    if (day.otherCount !== undefined && (day.otherCount < 0 || day.otherCount > 500)) return 'otherCount';
    if (day.priorityCount !== undefined && (day.priorityCount < 1 || day.priorityCount > 3)) return 'priorityCount';
  }
  for (const w of Object.values(o.w)) for (const k of ['a', 'b']) for (const i of Object.keys(w[k] || {})) if (+i > 4) return 'índice semanal';
  for (const h of o.h) if (h.days !== undefined && !Array.isArray(h.days)) return 'días de hábito';
  return true;
}

// ——— Datos y validación ———
test('un respaldo completo conserva todas sus entidades', () => {
  const data = fixture();
  eq(checkedState(data), { ...data, cfg: { ...data.cfg, theme: 'modern', appearance: 'auto' } });
  const s = summary(data);
  eq([s.habitos, s.eventos, s.vinculos, s.origenesAusentes], [1, 1, 1, 0]);
});
test('se rechazan claves peligrosas, fechas inválidas, índices enormes y valores nuevos inválidos', () => {
  for (const modify of [d => { d.d['2026-02-31'] = {}; }, d => { d.d[DAY].k[999999] = { t: 'x' }; }, d => { d.ev[DAY][0].h = '" onmouseover=alert(1)'; },
    d => { d.d[DAY].mood = 9; }, d => { d.h[0].perWeek = 0; }, d => { d.cfg.today = { quote: 'sí' }; }, d => { d.cfg.taskStyle = 'tiles'; }, d => { d.cfg.backNow = 'left'; }, d => { d.cfg.typeStyle = 'comic'; }]) {
    const data = fixture();
    modify(data);
    throws(() => checkedState(data));
  }
  { const ok = fixture(); for (const v of ['editorial', 'geometric', 'modern', 'classic']) { ok.cfg.typeStyle = v; checkedState(ok); } } // tipografías
  { const ok = fixture(); for (const v of ['icon', 'bottom', 'dock', 'top']) { ok.cfg.backNow = v; checkedState(ok); } } // estilos del botón para volver al presente (los antiguos se aceptan)
  { const old = fixture(); old.cfg.backNow = 'dock'; load(old); migrate(); eq(S.cfg.backNow, 'bottom', 'la burbuja al centro pasa a abajo a la derecha'); }
  { const ok = fixture(); ok.cfg.taskStyle = 'cards'; checkedState(ok); ok.cfg.taskStyle = 'pills'; checkedState(ok); } // tarjetas, y la antigua «píldoras»
  throws(() => checkedState(JSON.parse('{"h":[],"__proto__":{"polluted":true}}')));
  load(fixture());
  throws(() => setPath('__proto__.polluted', 1));
});

// ——— Migraciones ———
test('recordatorios: se aceptan horas y zona válidas y se rechaza lo demás', () => {
  const base = fixture();
  const ok1 = checkedState({ ...base, cfg: { ...base.cfg, notify: { morning: '08:00', evening: '21:00', comeback: true }, tz: 'America/Santiago' } });
  eq(ok1.cfg.notify, { morning: '08:00', evening: '21:00', comeback: true });
  checkedState({ ...base, cfg: { ...base.cfg, notify: { morning: null, evening: '23:55' } } });
  for (const notify of [{ morning: '8:00' }, { evening: '24:00' }, { comeback: 'sí' }, { otro: true }, [], 'on'])
    throws(() => checkedState({ ...base, cfg: { ...base.cfg, notify } }), 'debía rechazar ' + json(notify));
  for (const tz of ['', 'a b', 'x'.repeat(65), 3]) throws(() => checkedState({ ...base, cfg: { ...base.cfg, tz } }), 'zona ' + json(tz));
});

test('migración: gratitud unida, tareas sin huecos y preferencias de Hoy desde las antiguas', () => {
  const data = fixture();
  Object.assign(data.d[DAY], { g: 'Uno', g2: 'Dos', g3: '', priorityCount: 2 });
  data.cfg.hide.d_gr_wk = true; // en el formato antiguo, hide=true significa oculto
  data.d[DAY].k = { 0: { t: 'A' }, 3: { t: '' }, 7: { t: 'B' }, 502: { t: 'Oculta' } };
  load(data);
  eq(S.d[DAY].g, 'Uno\nDos');
  eq(texts(DAY), { focus: ['A', 'Oculta'], rest: ['B'] });
  eq(Object.keys(S.d[DAY].k), ['0', '1', '501']);
  eq([S.d[DAY].priorityCount, S.d[DAY].otherCount], [2, 1]);
  eq(S.cfg.today.gratitude, false, 'la gratitud estaba oculta de lunes a viernes');
  eq(v1Accepts(S), true);
});

// ——— Tareas del día ———
test('añadir: foco hasta tres, luego al resto', () => {
  load(fixture());
  S.d[DAY].k = {};
  for (const t of ['A', 'B', 'C', 'D']) addTask(DAY, t, { focus: true });
  eq(texts(DAY), { focus: ['A', 'B', 'C'], rest: ['D'] });
  eq(addTask(DAY, '   '), null, 'no agrega vacías');
});
test('una tarea hecha puede salir del foco, pero no entrar', () => {
  load(fixture());
  const D = '2026-11-20';
  S.d[D] = { k: { 0: { t: 'Hecha en foco', c: true }, 1: { t: 'Hecha suelta', c: true } } };
  const out = toggleFocus(D, 0);
  eq([out.error, dayTasks(D).focus.length, dayTasks(D).rest.map(t => t.row.t)], [undefined, 0, ['Hecha en foco', 'Hecha suelta']], 'sale del foco');
});

test('poner y quitar del foco respeta el máximo de tres', () => {
  load(fixture());
  S.d[DAY].k = {};
  ['A', 'B', 'C', 'D'].forEach(t => addTask(DAY, t, { focus: true }));
  ok(toggleFocus(DAY, keyOf(DAY, 'D')).error, 'cuarta en foco');
  toggleFocus(DAY, keyOf(DAY, 'B'));
  eq(texts(DAY), { focus: ['A', 'C'], rest: ['B', 'D'] });
  toggleFocus(DAY, keyOf(DAY, 'D'));
  eq(texts(DAY).focus, ['A', 'C', 'D']);
  eq(v1Accepts(S), true);
});
test('eliminar y reordenar mantienen el orden sin huecos', () => {
  load(fixture());
  S.d[DAY].k = {};
  ['A', 'B', 'C'].forEach(t => addTask(DAY, t));
  removeTask(DAY, keyOf(DAY, 'A'));
  eq(texts(DAY).rest, ['B', 'C']);
  reorderTask(DAY, keyOf(DAY, 'C'), keyOf(DAY, 'B'));
  eq(texts(DAY).rest, ['C', 'B']);
  eq(S.d[DAY].otherCount, 2);
});
test('mover a otro día conserva el foco si cabe y se puede deshacer', () => {
  load(fixture());
  S.d[DAY].k = {};
  addTask(DAY, 'Mover', { focus: true });
  setDone(DAY, keyOf(DAY, 'Mover'), false);
  const r = moveTask(DAY, keyOf(DAY, 'Mover'), NEXT);
  eq([texts(DAY).focus, texts(NEXT).focus], [[], ['Mover']]);
  restore(r.undo);
  eq([texts(DAY).focus, S.d[NEXT]], [['Mover'], undefined]);
});
test('pendientes de días anteriores: traer, soltar y traer todo', () => {
  load(fixture());
  const T = today(), y1 = shiftDate(T, -1), y2 = shiftDate(T, -2);
  S.d = {};
  addTask(y2, 'Vieja');
  addTask(y1, 'Ayer');
  addTask(y1, 'Hecha');
  setDone(y1, keyOf(y1, 'Hecha'), true);
  eq(overdue(T).map(x => x.row.t), ['Vieja', 'Ayer']);
  dropTask(y2, keyOf(y2, 'Vieja'));
  eq(overdue(T).map(x => x.row.t), ['Ayer']);
  const r = bringOverdue(T);
  eq([r.count, texts(T).rest, texts(y1).rest], [1, ['Ayer'], ['Hecha']]);
});
test('pendientes: aplica a cada tarea lo elegido (ya la hice, hoy, esta semana, ya no la haré) y se deshace', () => {
  load(fixture());
  const T = today(), y1 = shiftDate(T, -1);
  S.d = {};
  for (const t of ['A hoy', 'A la semana', 'Se queda', 'Ya hecha']) addTask(y1, t);
  const to = { 'A hoy': 'today', 'A la semana': 'week', 'Se queda': 'drop', 'Ya hecha': 'done' };
  const before = JSON.stringify({ d: S.d, w: S.w });
  const r = settleOverdue(T, overdue(T).map(x => ({ ...x, to: to[x.row.t] })));
  eq([r.counts, r.failed], [{ done: 1, today: 1, tomorrow: 0, monday: 0, week: 1, nextweek: 0, drop: 1 }, 0]);
  eq(texts(T).rest, ['A hoy']);
  eq(dayTasks(y1).rest.filter(x => x.row.c).map(x => x.row.t), ['Ya hecha'], '«ya la hice»: queda hecha en su día, no se mueve');
  eq(overdue(T).length, 0, 'ya no queda nada pendiente');
  eq(Object.values(S.w[weekForDay(y1, T)]?.b || {}).map(x => x.t), ['A la semana']);
  restore(r.undo);
  eq(JSON.stringify({ d: S.d, w: S.w }), before, 'deshacer deja todo como estaba');
});
test('renombrar una tarea traída de la semana cambia el nombre en la semana y en los demás días', () => {
  load(fixture());
  const source = S.d[DAY].k[1].source;
  toggleWeekDay(WEEK, 'a', 0, NEXT);
  renameTask(DAY, 1, '');
  eq([S.d[DAY].k[1].source, weekTasks(WEEK, 'a')[0].row.t], [source, 'Estudiar'], 'vacío mientras se escribe: no se propaga');
  renameTask(DAY, 1, 'Estudiar química');
  eq(S.d[DAY].k[1].source, source, 'sigue vinculada');
  eq(weekTasks(WEEK, 'a')[0].row.t, 'Estudiar química', 'en Plan');
  eq(Object.values(S.d[NEXT].k).find(r => r.source === source).t, 'Estudiar química', 'en el otro día');
  setWeekDone(WEEK, 'a', 0, true);
  eq(S.d[DAY].k[1].c, true, 'marcar en Plan sigue marcando el día');
  renameWeekTask(WEEK, 'a', 0, 'Estudiar química y física');
  eq([S.d[DAY].k[1].t, Object.values(S.d[NEXT].k).find(r => r.source === source).t], ['Estudiar química y física', 'Estudiar química y física'], 'desde Plan, también');
});

// ——— Semana ———
test('semana: foco hasta cinco, «También» sin límite práctico; programar y marcar sincroniza', () => {
  load(fixture());
  for (const t of ['B', 'C', 'D', 'E']) addWeekTask(WEEK, 'a', t);
  eq(addWeekTask(WEEK, 'a', 'F').full, 'a', 'el foco no acepta una sexta');
  const before = weekTasks(WEEK, 'b').length;
  for (let n = 0; n < 12; n++) ok(!addWeekTask(WEEK, 'b', 'Otra ' + n).error, '«También» acepta más de cinco');
  eq(weekTasks(WEEK, 'b').length, before + 12);
  const last = weekTasks(WEEK, 'b').at(-1);
  toggleWeekDay(WEEK, 'b', last.i, NEXT);
  eq(scheduledDays(`w.${WEEK}.b.${last.i}`), [NEXT], 'una tarea en la posición 12 o más se programa y se valida');
  checkedState(JSON.parse(JSON.stringify(S)));
  eq(toggleWeekFocus(WEEK, 'b', last.i).error !== undefined, true, 'no entra al foco lleno');
  toggleWeekDay(WEEK, 'b', last.i, NEXT);
  removeWeekTask(WEEK, 'b', last.i);
  for (let n = 0; n < 11; n++) removeWeekTask(WEEK, 'b', weekTasks(WEEK, 'b').at(-1).i);
  toggleWeekDay(WEEK, 'a', 1, NEXT);
  eq(scheduledDays(`w.${WEEK}.a.1`), [NEXT]);
  eq(texts(NEXT).focus, ['B'], 'el foco semanal entra al foco del día');
  setWeekDone(WEEK, 'a', 1, true);
  eq(S.d[NEXT].k[0].c, true);
  toggleWeekDay(WEEK, 'a', 1, NEXT);
  eq(scheduledDays(`w.${WEEK}.a.1`), []);
  eq(v1Accepts(S), true);
});
test('semana: una tarea programada de lunes a viernes se marca por día y no se duplica al moverla', () => {
  load(fixture());
  const MON = WEEK, days = [0, 1, 2, 3, 4].map(n => shiftDate(MON, n)), [, TUE, WED, , FRI] = days, SAT = shiftDate(MON, 5);
  addWeekTask(WEEK, 'b', 'Gimnasio');
  const i = weekTasks(WEEK, 'b').find(x => x.row.t === 'Gimnasio').i, path = `w.${WEEK}.b.${i}`;
  for (const d of days) toggleWeekDay(WEEK, 'b', i, d);
  const key = d => +Object.entries(S.d[d].k).find(([, r]) => r?.source === path)[0];
  const copies = d => Object.values(S.d[d]?.k || {}).filter(r => r?.source === path || r?.t === 'Gimnasio');
  eq(scheduledDays(path), days, 'cinco días');
  setDone(MON, key(MON), true);
  eq(days.map(d => S.d[d].k[key(d)].c), [true, false, false, false, false], 'marcar el lunes no marca los demás');
  eq(weekTasks(WEEK, 'b').find(x => x.i === i).row.c, false, 'la semanal sigue pendiente');
  eq(weekTasks(WEEK, 'b').find(x => x.i === i).done, [MON], 'el lunes queda hecho');
  // El martes no se hizo y al cerrar el día se pasa lo pendiente a mañana: el miércoles ya la tiene.
  const r = movePendingTo(TUE, WED);
  eq([copies(TUE).length, copies(WED).length], [0, 1], 'no se duplica en el miércoles');
  restore(r.undo);
  // Pasarla a mano al día siguiente, igual.
  eq(moveTask(TUE, key(TUE), WED).merged, true, 'aviso de que ya estaba');
  eq(copies(WED).length, 1);
  // Al sábado (no programado) sí se mueve, con su vínculo; a otra semana pierde el vínculo.
  moveTask(FRI, key(FRI), SAT);
  eq(scheduledDays(path).includes(SAT) && !scheduledDays(path).includes(FRI), true, 'pasa al sábado');
  const NEXT_MON = shiftDate(MON, 7);
  moveTask(SAT, key(SAT), NEXT_MON);
  eq([copies(NEXT_MON).length, Object.values(S.d[NEXT_MON].k)[0].source], [1, undefined], 'en otra semana queda suelta');
  // Traer desde «Pendientes» a un día que ya la tiene: queda una sola.
  const pending = overdue(WED).filter(x => x.row.source === path);
  bringOverdue(WED, pending);
  eq(copies(WED).length, 1, 'traer no duplica');
  // Todas hechas → la semanal queda hecha; marcarla en Plan marca todas.
  // El sábado salió pendiente a la otra semana: aunque se hagan todas las copias que quedan, la
  // semanal no se da por hecha sola (ese trabajo no se hizo en su semana). Marcarla en Plan, sí.
  for (const d of scheduledDays(path)) setDone(d, key(d), true);
  eq(weekTasks(WEEK, 'b').find(x => x.i === i).row.c, false, 'parte salió de la semana: sigue pendiente');
  setWeekDone(WEEK, 'b', i, true);
  eq(weekTasks(WEEK, 'b').find(x => x.i === i).row.c, true, 'marcarla en Plan la da por hecha');
  setWeekDone(WEEK, 'b', i, false);
  eq(scheduledDays(path).map(d => S.d[d].k[key(d)].c).some(Boolean), false, 'desmarcar en Plan desmarca todas');
  toggleWeekDay(WEEK, 'b', i, FRI);
  eq(S.d[FRI].k[key(FRI)].c, false, 'un día nuevo llega pendiente');
  eq(v1Accepts(S), true);
});
test('semana: eliminarla de la semana la quita de los días donde está pendiente; lo hecho queda', () => {
  load(fixture());
  S.d = {}; S.w = {};
  addWeekTask(WEEK, 'b', 'Gimnasio');
  const MON = WEEK, TUE = shiftDate(WEEK, 1), WED = shiftDate(WEEK, 2), path = `w.${WEEK}.b.0`;
  for (const d of [MON, TUE, WED]) toggleWeekDay(WEEK, 'b', 0, d);
  addTask(TUE, 'Otra cosa');
  setDone(MON, +Object.entries(S.d[MON].k).find(([, r]) => r?.source === path)[0], true);
  const undo = snapshot(Object.keys(S.d));
  eq(deleteWeekTask(WEEK, 'b', 0).removed, 2, 'martes y miércoles');
  eq(weekTasks(WEEK, 'b').length, 0);
  eq([dayTasks(MON).focus.concat(dayTasks(MON).rest).map(x => [x.row.t, x.row.c, x.row.source]), dayTasks(TUE).rest.map(x => x.row.t), dayTasks(WED).rest.length],
    [[['Gimnasio', true, undefined]], ['Otra cosa'], 0], 'la hecha queda suelta; las demás tareas no se tocan');
  restore(undo);
  eq([scheduledDays(path), weekTasks(WEEK, 'b').length], [[MON, TUE, WED], 1], 'deshacer');
});
test('semana: eliminar o mover entre listas actualiza los vínculos de los días', () => {
  load(fixture());
  addWeekTask(WEEK, 'a', 'B');
  toggleWeekDay(WEEK, 'a', 1, NEXT);
  removeWeekTask(WEEK, 'a', 0); // «Estudiar»: su copia del día queda sin vínculo
  eq(S.d[DAY].k[1].source, undefined);
  eq(weekTasks(WEEK, 'a').map(x => x.row.t), ['B']);
  eq(scheduledDays(`w.${WEEK}.a.0`), [NEXT], 'B pasó al índice 0 con su vínculo');
  toggleWeekFocus(WEEK, 'a', 0);
  eq(weekTasks(WEEK, 'b').map(x => x.row.t), ['B']);
  eq(scheduledDays(`w.${WEEK}.b.0`), [NEXT]);
  renameWeekTask(WEEK, 'b', 0, 'B2');
  eq([scheduledDays(`w.${WEEK}.b.0`), Object.values(S.d[NEXT].k).find(r => r.source === `w.${WEEK}.b.0`).t], [[NEXT], 'B2'], 'renombrar mantiene el vínculo y cambia el día');
  eq(v1Accepts(S), true);
});

test('semana: pasar a la próxima semana quita las copias pendientes y se puede deshacer', () => {
  load(fixture());
  const NEXT_WEEK = shiftDate(WEEK, 7), FRI = shiftDate(WEEK, 4);
  addWeekTask(WEEK, 'b', 'Llamar al banco');
  addWeekTask(WEEK, 'b', 'Otra');
  toggleWeekDay(WEEK, 'b', 0, NEXT);
  toggleWeekDay(WEEK, 'b', 0, FRI);
  const doneCopy = Object.values(S.d[FRI].k).find(r => r.source === `w.${WEEK}.b.0`);
  doneCopy.c = true; // copia ya hecha ese día: se conserva
  const undo = snapshot(Object.keys(S.d));
  eq(moveWeekTaskToNext(WEEK, 'b', 0).week, NEXT_WEEK);
  eq(weekTasks(WEEK, 'b').map(x => x.row.t), ['Otra']);
  eq(weekTasks(NEXT_WEEK, 'b').map(x => [x.row.t, x.days]), [['Llamar al banco', []]], 'llega sin día asignado');
  eq(Object.values(S.d[NEXT]?.k || {}).some(r => r.t === 'Llamar al banco'), false, 'copia pendiente quitada');
  const kept = Object.values(S.d[FRI].k).find(r => r.t === 'Llamar al banco');
  eq([kept?.c, kept?.source], [true, undefined], 'copia hecha queda sin vínculo');
  eq(scheduledDays(`w.${WEEK}.b.0`), [], '«Otra» no hereda vínculos');
  for (let n = 0; n < 5; n++) addWeekTask(NEXT_WEEK, 'a', `F${n}`);
  addWeekTask(WEEK, 'a', 'Sin espacio');
  const i = weekTasks(WEEK, 'a').find(x => x.row.t === 'Sin espacio').i;
  eq(!!moveWeekTaskToNext(WEEK, 'a', i).error, true, 'la próxima semana llena no la recibe');
  setWeekDone(WEEK, 'b', 0, true); // «Otra», ya hecha, también se puede pasar
  eq(!!moveWeekTaskToNext(WEEK, 'b', 0).error, false);
  const D = weekTasks(shiftDate(WEEK, 7), 'b').find(x => x.row.t === 'Otra');
  eq(D?.row.c, false, 'llega pendiente');
  restore(undo);
  eq(weekTasks(WEEK, 'b').map(x => x.row.t), ['Llamar al banco', 'Otra'], 'deshacer');
  eq(scheduledDays(`w.${WEEK}.b.0`), [NEXT, FRI]);
  eq(v1Accepts(S), true);
});

test('eventos de varios días y rituales terminados: se ven en cada día, se validan y la versión anterior los acepta', () => {
  load(fixture());
  S.ev['2026-11-13'] = [{ t: 'Playa', h: '', c: -1, to: '2026-11-15' }, { t: 'Cena', h: '20:00', c: 1 }];
  eq(eventsOn('2026-11-14').map(x => [x.e.t, x.start, x.i]), [['Playa', '2026-11-13', 0]]);
  eq(eventsOn('2026-11-13').map(x => x.e.t), ['Playa', 'Cena'], 'varios días primero');
  eq(eventsOn('2026-11-16').length, 0);
  S.d[DAY] = { ...(S.d[DAY] || {}), closed: { m: true, e: true } };
  checkedState(JSON.parse(JSON.stringify(S)));
  eq(v1Accepts(S), true);
  for (const bad of [{ to: '2026-11-13' }, { to: '2026-11-12' }, { to: '2028-01-01' }, { to: 'mañana' }]) {
    const copy = JSON.parse(JSON.stringify(S)); Object.assign(copy.ev['2026-11-13'][0], bad);
    let failed = false; try { checkedState(copy); } catch { failed = true; }
    eq(failed, true, `fin inválido ${bad.to}`);
  }
  const copy = JSON.parse(JSON.stringify(S)); copy.d[DAY].closed = { m: 'sí' };
  let failed = false; try { checkedState(copy); } catch { failed = true; }
  eq(failed, true, 'cierre inválido');
  const W = '2026-11-09';
  eq(['2026-11-12T12:00', '2026-11-15T00:00', '2026-11-16T02:59', '2026-11-16T03:00', '2026-11-08T23:00'].map(t => reviewState(W, new Date(t))), ['ready', 'ready', 'ready', 'ready', 'future'], 'revisión: se puede terminar cualquier día de su semana o después, sin límite de hora');
  S.w[W] = { r: { 0: 'Bien' }, closed: true };
  eq(reviewState(W, new Date('2026-11-15T10:00')), 'done');
  eq([reopenReview(W), reviewState(W, new Date('2026-11-20T10:00'))], [true, 'ready'], '«Editar» vuelve a abrir la revisión');
  S.w[W].closed = true;
  eq(v1Accepts(S), true);
  const badW = JSON.parse(JSON.stringify(S)); badW.w[W].closed = 'sí';
  let badFailed = false; try { checkedState(badW); } catch { badFailed = true; }
  eq(badFailed, true, 'cierre de revisión inválido');
  // Intención de la semana: como «Empieza tu día»; se da por definida y «Editar» la reabre.
  eq([intentState(W), canEditIntent(W), hasIntent(W)], ['open', true, false]);
  S.w[W].i = 'Calma';
  const undoIntent = finishIntent(W);
  eq([intentState(W), canEditIntent(W), S.w[W].started], ['done', false, true], 'intención definida queda para leer');
  checkedState(JSON.parse(JSON.stringify(S)));
  eq(v1Accepts(S), true);
  undoIntent();
  eq([intentState(W), S.w[W].started], ['open', undefined], 'deshacer');
  finishIntent(W);
  eq([reopenIntent(W), intentState(W), reopenIntent(W)], [true, 'open', false], '«Editar» la vuelve a abrir');
  const badI = JSON.parse(JSON.stringify(S)); badI.w[W].started = 1;
  let badIFailed = false; try { checkedState(badI); } catch { badIFailed = true; }
  eq(badIFailed, true, 'intención terminada inválida');
  // Rituales: se escriben el mismo día o después, sin límite de hora; un día futuro, todavía no.
  const R = '2026-11-11', at = t => new Date(t);
  delete S.d[R];
  eq(['2026-11-11T08:00', '2026-11-12T04:00', '2026-12-01T10:00', '2026-11-10T23:00'].map(t => ritualState(R, 'e', at(t))), ['open', 'open', 'open', 'future'], 'sin límite de hora');
  S.d[R] = { r: 'Buen día' };
  finishRitual(R, 'e');
  eq([ritualState(R, 'e', at('2026-11-11T22:00')), canEditRitual(R, 'e', at('2026-11-11T22:00')), canEditRitual(R, 'm', at('2026-11-11T22:00'))], ['done', false, true], 'terminado queda para leer');
  eq([reopenRitual(R, 'e'), canEditRitual(R, 'e', at('2026-11-13T09:00')), S.d[R].closed], [true, true, undefined], '«Editar» lo vuelve a abrir');
});

test('registro cerrado: los días de hace más de 7 días y las semanas que terminaron hace más de 7', () => {
  const now = new Date('2026-11-26T10:00:00');
  eq(['2026-11-19', '2026-11-18', '2026-11-26', '2026-10-01'].map(d => isLockedDay(d, now)), [false, true, false, true], 'días');
  // La semana del 9 al 15 terminó hace 11 días; la del 16 al 22, hace 4.
  eq([isLockedWeek('2026-11-09', now), isLockedWeek('2026-11-16', now), isLockedWeek('2026-11-23', now)], [true, false, false], 'semanas');
});

test('foco del mes y lo mejor del mes: «Listo» los deja para leer, «Editar» los reabre y se validan', () => {
  load(fixture());
  const M = '2026-11';
  eq([monthDone(M, 'p'), hasMonthText(M, 'p')], [false, false]);
  S.m[M] = { ...(S.m[M] || {}), p: { 0: 'Lanzar la beta' } };
  const undo = finishMonth(M, 'p');
  eq([monthDone(M, 'p'), monthDone(M, 'h'), S.m[M].closed], [true, false, { p: true }], 'foco listo, lo mejor no');
  checkedState(JSON.parse(JSON.stringify(S)));
  eq(v1Accepts(S), true);
  undo();
  eq([monthDone(M, 'p'), S.m[M].closed], [false, undefined], 'deshacer');
  finishMonth(M, 'h');
  eq([reopenMonth(M, 'h'), monthDone(M, 'h'), reopenMonth(M, 'h')], [true, false, false], '«Editar» lo reabre');
  for (const bad of [{ p: 1 }, { x: true }, 'sí']) {
    const copy = JSON.parse(JSON.stringify(S)); copy.m[M].closed = bad;
    let failed = false; try { checkedState(copy); } catch { failed = true; }
    eq(failed, true, `cierre del mes inválido: ${JSON.stringify(bad)}`);
  }
});

test('la antigua lista «Algún día» pasa a un día como tareas normales y se sigue validando', () => {
  load(fixture());
  S.nd = [{ t: 'Renovar el pasaporte', from: DAY }, { t: 'Llamar al dentista' }];
  checkedState(JSON.parse(JSON.stringify(S))); // respaldos antiguos se siguen aceptando
  for (const bad of [{ nd: 'x' }, { nd: [{ t: 3 }] }, { nd: [{ t: 'a', from: 'ayer' }] }]) {
    let failed = false; try { checkedState({ ...JSON.parse(JSON.stringify(S)), ...bad }); } catch { failed = true; }
    eq(failed, true, 'inválido ' + JSON.stringify(bad));
  }
  const before = dayTasks(NEXT).rest.length;
  eq(undatedToDay(NEXT), 2);
  eq(dayTasks(NEXT).rest.slice(before).map(x => x.row.t), ['Renovar el pasaporte', 'Llamar al dentista']);
  eq(S.nd, undefined, 'la lista desaparece');
  eq(undatedToDay(NEXT), 0, 'no repite');
  eq(v1Accepts(S), true);
});

test('semana: si una copia pendiente sale de su semana, la semanal no se marca hecha sola', () => {
  load(fixture());
  const MON = WEEK, FRI = shiftDate(MON, 4), NEXT_MON = shiftDate(MON, 7);
  addWeekTask(WEEK, 'a', 'Informe');
  const i = weekTasks(WEEK, 'a').find(x => x.row.t === 'Informe').i, path = `w.${WEEK}.a.${i}`;
  toggleWeekDay(WEEK, 'a', i, MON);
  toggleWeekDay(WEEK, 'a', i, FRI);
  const key = d => +Object.entries(S.d[d].k).find(([, r]) => r?.source === path)[0];
  const weekly = () => S.w[WEEK].a[i];
  setDone(MON, key(MON), true);
  // Traer los pendientes al lunes siguiente: el viernes se va y solo queda el lunes, hecho.
  const r = bringOverdue(NEXT_MON, overdue(NEXT_MON).filter(x => x.row.source === path));
  eq([weekly().c, weekly().moved], [false, true], 'traer pendientes a otra semana');
  eq(checkedState(S).w[WEEK].a[i].moved, true, 'se valida');
  restore(r.undo);
  eq([weekly().c, weekly().moved], [false, undefined], 'deshacer');
  // Pasar el viernes a la semana (sin día): sigue pendiente, aunque el lunes esté hecho.
  taskToWeek(FRI, key(FRI), MON);
  eq([weekly().c, weekly().moved], [false, true], 'a la semana sin día: sigue pendiente');
  // Volver a programarla en su semana la deja completarse sola otra vez.
  toggleWeekDay(WEEK, 'a', i, FRI);
  setDone(FRI, key(FRI), true);
  eq([weekly().c, weekly().moved], [true, undefined], 'programada de nuevo y hecha');
  // Pasar una copia dentro de la misma semana no cuenta como salir.
  load(fixture());
  addWeekTask(WEEK, 'b', 'Llamar');
  const j = weekTasks(WEEK, 'b').find(x => x.row.t === 'Llamar').i, p2 = `w.${WEEK}.b.${j}`;
  toggleWeekDay(WEEK, 'b', j, MON);
  moveTask(MON, +Object.entries(S.d[MON].k).find(([, r]) => r?.source === p2)[0], FRI);
  setDone(FRI, +Object.entries(S.d[FRI].k).find(([, r]) => r?.source === p2)[0], true);
  eq(S.w[WEEK].b[j].c, true, 'dentro de la semana se completa sola');
  let bad = structuredClone(S); bad.w[WEEK].b[j].moved = 'sí';
  let failed = false; try { checkedState(bad); } catch { failed = true; }
  eq(failed, true, 'moved inválido se rechaza');
});
test('semana: objetivo (sin días) quita las copias pendientes, se marca a mano y se puede deshacer', () => {
  load(fixture());
  const MON = WEEK, TUE = shiftDate(MON, 1), WED = shiftDate(MON, 2);
  addWeekTask(WEEK, 'a', 'Avanzar tesis');
  const i = weekTasks(WEEK, 'a').find(x => x.row.t === 'Avanzar tesis').i, path = `w.${WEEK}.a.${i}`;
  for (const d of [MON, TUE, WED]) toggleWeekDay(WEEK, 'a', i, d);
  setDone(MON, +Object.entries(S.d[MON].k).find(([, r]) => r?.source === path)[0], true);
  const undo = snapshot(Object.keys(S.d));
  eq(setWeekGoal(WEEK, 'a', i, true).removed, 2, 'quita las dos pendientes');
  eq(scheduledDays(path), [], 'sin días vinculados');
  eq(dayTasks(MON).focus.map(x => [x.row.t, x.row.c, x.row.source]), [['Avanzar tesis', true, undefined]], 'la hecha queda como registro, suelta');
  eq([S.w[WEEK].a[i].goal, S.w[WEEK].a[i].c], [true, false], 'es objetivo y sigue pendiente (no la marca la copia hecha que queda)');
  eq(toggleWeekDay(WEEK, 'a', i, TUE).error !== undefined, true, 'un objetivo no se reparte en días');
  setWeekDone(WEEK, 'a', i, true);
  eq(S.w[WEEK].a[i].c, true, 'se marca a mano');
  eq(checkedState(S).w[WEEK].a[i].goal, true, 'se valida');
  const bad = structuredClone(S); bad.w[WEEK].a[i].goal = 1;
  let failed = false; try { checkedState(bad); } catch { failed = true; }
  eq(failed, true, 'goal inválido se rechaza');
  // Pasar a la próxima semana: sigue siendo objetivo.
  setWeekDone(WEEK, 'a', i, false);
  moveWeekTaskToNext(WEEK, 'a', i);
  const NEXT = shiftDate(WEEK, 7);
  eq(weekTasks(NEXT, 'a').map(x => [x.row.t, x.row.goal]), [['Avanzar tesis', true]]);
  restore(undo);
  eq([scheduledDays(path).length, S.w[WEEK].a[i].goal], [3, undefined], 'deshacer');
  // Volver a repartir en días.
  setWeekGoal(WEEK, 'a', i, true);
  setWeekGoal(WEEK, 'a', i, false);
  eq(toggleWeekDay(WEEK, 'a', i, TUE).added, true, 'se vuelve a llevar a días');
  eq(v1Accepts(S), true);
});
const keyOfText = (d, t) => +Object.entries(S.d[d].k).find(([, r]) => r?.t === t)[0];
test('un día → la semana (sin día)', () => {
  load(fixture());
  const T = today(), thisWeek = weekForDay(T, T), lastWeekDay = shiftDate(thisWeek, -3), nextWeekDay = shiftDate(thisWeek, 9);
  eq([weekForDay(lastWeekDay, T), weekForDay(nextWeekDay, T)], [thisWeek, shiftDate(thisWeek, 7)], 'un día pasado sube a esta semana; uno futuro, a la suya');
  S.d = {}; S.w = {}; delete S.nd;
  // Tarea normal del día: va a «También esta semana»; la del foco, al foco de la semana.
  addTask(T, 'Foco', { focus: true });
  addTask(T, 'Resto');
  const r1 = taskToWeek(T, 1, T);
  eq([r1.list, weekTasks(thisWeek, 'b').map(x => x.row.t), dayTasks(T).rest.length], ['b', ['Resto'], 0]);
  eq(taskToWeek(T, 0, T).list, 'a');
  eq(weekTasks(thisWeek, 'a').map(x => x.row.t), ['Foco']);
  restore(r1.undo);
  eq(dayTasks(T).rest.map(x => x.row.t), ['Resto'], 'deshacer');
  // Foco de la semana lleno: una tarea del foco del día va a «También esta semana».
  S.w = {}; S.d = {};
  for (let n = 0; n < 5; n++) addWeekTask(thisWeek, 'a', 'a' + n);
  addTask(T, 'Del foco', { focus: true });
  eq(taskToWeek(T, keyOfText(T, 'Del foco'), T).list, 'b', 'foco lleno: va a «También»');
  // Copia de una tarea de esa misma semana: solo se quita del día y la semanal queda pendiente.
  S.w = {}; S.d = {};
  addWeekTask(thisWeek, 'b', 'Gimnasio');
  const MON = thisWeek, TUE = shiftDate(MON, 1), path = `w.${thisWeek}.b.0`;
  toggleWeekDay(thisWeek, 'b', 0, MON); toggleWeekDay(thisWeek, 'b', 0, TUE);
  const k = d => +Object.entries(S.d[d].k).find(([, r]) => r?.source === path)[0];
  setDone(MON, k(MON), true);
  const r2 = taskToWeek(TUE, k(TUE), T);
  eq([r2.unscheduled, scheduledDays(path), weekTasks(thisWeek, 'b').length, S.w[thisWeek].b[0].c], [true, [MON], 1, false], 'sin duplicar y sin darla por hecha');
  eq(v1Accepts(S), true);
});
test('pendientes de más de 21 días se sueltan solos y quedan en su día', () => {
  load(fixture());
  const T = today(), old = shiftDate(T, -22), recent = shiftDate(T, -21);
  S.d = {}; delete S.nd;
  addTask(old, 'Vieja');
  addTask(old, 'Hecha');
  setDone(old, 2, true);
  addTask(old, 'Soltada');
  dropTask(old, 3);
  addTask(recent, 'Reciente');
  eq(dropOldOverdue(T), 1, 'solo la pendiente vieja');
  eq(dayTasks(old).rest.map(x => [x.row.t, !!x.row.c, !!x.row.drop]), [['Vieja', false, true], ['Hecha', true, false], ['Soltada', false, true]], 'todas quedan en su día');
  eq(overdue(T).map(x => x.row.t), ['Reciente'], 'la de hace 21 días sigue como aviso');
  eq(dropOldOverdue(T), 0, 'no repite');
});
test('días pasados: se pueden añadir, renombrar y borrar tareas', () => {
  load(fixture());
  const past = shiftDate(today(), -10);
  const k = addTask(past, 'Olvidé anotarla');
  setDone(past, k, true);
  renameTask(past, k, 'La anoté después');
  eq(dayTasks(past).rest.map(x => [x.row.t, x.row.c]), [['La anoté después', true]]);
  removeTask(past, k);
  eq(dayTasks(past).rest.length, 0);
});

test('repetir mañana: copia pendiente, al foco si cabe; con el foco lleno, al resto', () => {
  load(fixture());
  S.d = {}; S.w = {};
  const T = today(), M = shiftDate(T, 1);
  addTask(T, 'Leer 20 páginas', { focus: true });
  addTask(T, 'Regar plantas');
  setDone(T, 0, true);
  const r = repeatTask(T, 0, M);
  eq([r.focus, dayTasks(M).focus.map(x => [x.row.t, x.row.c])], [true, [['Leer 20 páginas', false]]], 'del foco al foco, pendiente');
  eq(dayTasks(T).focus[0].row.c, true, 'la original sigue hecha');
  restore(r.undo);
  eq(S.d[M], undefined, 'deshacer');
  for (const t of ['A', 'B', 'C']) addTask(M, t, { focus: true });
  const r2 = repeatTask(T, 0, M);
  eq([r2.focus, r2.wasFocus, dayTasks(M).rest.map(x => x.row.t)], [false, true, ['Leer 20 páginas']], 'foco lleno: va al resto');
  repeatTask(T, keyOfText(T, 'Regar plantas'), M);
  eq(dayTasks(M).rest.map(x => x.row.t), ['Leer 20 páginas', 'Regar plantas'], 'una sin foco va al resto');
});
test('«¿Cuándo?»: esta semana o la próxima, sin día', () => {
  load(fixture());
  S.d = {}; S.w = {};
  const T = today(), thisWeek = weekForDay(T, T), next = shiftDate(thisWeek, 7);
  addTask(T, 'Ordenar bodega');
  eq(taskToWeek(T, 1, T, next).week, next);
  eq([weekTasks(next, 'b').map(x => x.row.t), weekTasks(thisWeek, 'b').length, dayTasks(T).rest.length], [['Ordenar bodega'], 0, 0]);
});

test('fin de semana: lo pendiente del viernes se lleva al lunes', () => {
  // 2026-11-27 es viernes; 28 sábado; 29 domingo; 30 lunes.
  eq([isWeekend('2026-11-27'), isWeekend('2026-11-28'), isWeekend('2026-11-29')], [false, true, true]);
  eq([nextMonday('2026-11-27'), nextMonday('2026-11-28'), nextMonday('2026-11-29'), nextMonday('2026-11-30')], ['2026-11-30', '2026-11-30', '2026-11-30', '2026-12-07']);
  eq(['2026-11-26', '2026-11-27', '2026-11-28', '2026-11-29'].map(offerMonday), [false, true, true, false], 'al cerrar viernes o sábado');
  load(fixture());
  S.d = {}; S.w = {};
  addTask('2026-11-27', 'Informe para el jefe');
  addTask('2026-11-27', 'Llamar a proveedor');
  const items = overdue('2026-11-28');
  const r = bringOverdue(nextMonday('2026-11-28'), items);
  eq([r.count, dayTasks('2026-11-30').rest.map(x => x.row.t), dayTasks('2026-11-27').rest.length], [2, ['Informe para el jefe', 'Llamar a proveedor'], 0]);
});

test('todos los archivos de la app se pueden leer (sin errores de sintaxis)', () => {
  // Las pruebas no cargan todos los módulos (algunos necesitan el navegador): un error de sintaxis
  // en ellos impediría abrir la app entera sin que ninguna otra prueba lo note.
  const files = ['public/app.js', 'public/store.js', ...readdirSync('public/js').filter(f => f.endsWith('.js')).map(f => 'public/js/' + f),
    ...readdirSync('public/js/views').filter(f => f.endsWith('.js')).map(f => 'public/js/views/' + f)];
  const bad = files.filter(f => spawnSync(process.execPath, ['--input-type=module', '--check'], { input: readFileSync(f, 'utf8') }).status !== 0);
  eq(bad, [], 'archivos con errores');
});

// ——— Hábitos ———
test('hábitos por días: racha amable (hoy sin marcar no la rompe) y constancia', () => {
  load(fixture());
  const T = today(), h = saveHabit({ name: 'Leer', color: 2, days: [0, 1, 2, 3, 4, 5, 6] });
  h.createdOn = shiftDate(T, -10);
  toggle(h, shiftDate(T, -1));
  toggle(h, shiftDate(T, -2));
  eq(streak(h, T).n, 2);
  toggle(h, T);
  eq(streak(h, T).n, 3);
  ok(consistency(h, T) > 0 && consistency(h, T) <= 100);
});
test('hábitos: cambiar la frecuencia no reescribe la racha ni la constancia pasadas', () => {
  load(fixture());
  const T = today(), h = saveHabit({ name: 'Correr', color: 1, days: [0, 1, 2, 3, 4, 5, 6] });
  h.createdOn = shiftDate(T, -30);
  // Hecho todos los días de los últimos 10 (sin hoy).
  for (let b = 1; b <= 10; b++) toggle(h, shiftDate(T, -b));
  eq(streak(h, T).n, 10);
  // Pasa a un solo día de la semana que no es ninguno de los ya marcados... la historia no cambia.
  const other = (weekdayOf(T) + 1) % 7;
  saveHabit({ id: h.id, name: 'Correr', color: 1, days: [other] });
  eq([h.past.length, h.past[0].to, h.past[0].days.length], [1, shiftDate(T, -1), 7], 'se guarda la frecuencia anterior');
  eq(isDue(h, shiftDate(T, -1)), true, 'ayer regía la frecuencia anterior');
  eq(isDue(h, T), weekdayOf(T) === other, 'hoy rige la nueva');
  eq(streak(h, T).n, 10, 'la racha no se pierde');
  // Varios cambios el mismo día cuentan como uno.
  saveHabit({ id: h.id, name: 'Correr', color: 1, days: [0, other] });
  eq(h.past.length, 1);
  // Cambiar a veces por semana: la racha cuenta desde el cambio.
  saveHabit({ id: h.id, name: 'Correr', color: 1, perWeek: 3 });
  eq([h.past.length, isDue(h, shiftDate(T, -3))], [1, true]);
  eq(checkedState(S).h.find(x => x.id === h.id).past.length, 1, 'se valida');
  const bad = structuredClone(S); bad.h.find(x => x.id === h.id).past = [{ to: 'ayer' }];
  let failed = false; try { checkedState(bad); } catch { failed = true; }
  eq(failed, true, 'frecuencia anterior inválida se rechaza');
  eq(v1Accepts(S), true);
});
test('hábitos semanales: cuentan en cualquier día y la versión anterior los ve como diarios', () => {
  load(fixture());
  const T = today(), h = saveHabit({ name: 'Nadar', color: 0, perWeek: 2 });
  ok(isDue(h, T) && h.days === undefined);
  toggle(h, T);
  eq(weekCount(h, T), 1);
  eq(v1Accepts(S), true);
});

const parseDateT = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
test('revisión semanal: tres preguntas, y las semanas con la cuarta antigua la conservan', () => {
  load(fixture());
  S.w[WEEK] = { r: { 0: 'Bien' } };
  eq(weekQuestions(WEEK).length, 3);
  S.w[WEEK].r[3] = 'Dormir más';
  eq(weekQuestions(WEEK).length, 4, 'versión anterior');
});
test('recordatorios: cerrar la semana (domingo 18:00 a lunes 12:00) y «Lo mejor del mes»', () => {
  load(fixture());
  S.w = {}; S.m = {}; S.d = {};
  const at = (s, h) => { const d = parseDateT(s); d.setHours(h); return d; };
  eq([reviewReminder(at('2026-11-22', 18)), monthReminder(at('2026-12-01', 10))], [null, null], 'sin uso en esa semana o ese mes, no se pregunta');
  S.d['2026-11-18'] = { k: { 1: { t: 'Algo' } } };
  // 2026-11-22 es domingo; 2026-11-16, su lunes.
  eq(reviewReminder(at('2026-11-22', 17)), null, 'domingo antes de las 18');
  eq(reviewReminder(at('2026-11-22', 18)), '2026-11-16', 'domingo en la tarde: esta semana');
  eq(reviewReminder(at('2026-11-23', 9)), '2026-11-16', 'lunes en la mañana: la semana pasada');
  eq(reviewReminder(at('2026-11-23', 12)), null, 'lunes desde mediodía, ya no');
  eq(reviewReminder(at('2026-11-20', 20)), null, 'otro día, no');
  S.w['2026-11-16'] = { closed: true };
  eq(reviewReminder(at('2026-11-22', 20)), null, 'cerrada, no se recuerda');
  eq(monthReminder(at('2026-11-30', 17)), null, 'último día antes de las 18');
  eq(monthReminder(at('2026-11-30', 19)), '2026-11', 'último día en la tarde');
  eq(monthReminder(at('2026-12-01', 10)), '2026-11', 'día 1: el mes anterior');
  eq(monthReminder(at('2026-12-02', 22)), '2026-11', 'día 2, igual');
  eq(monthReminder(at('2026-12-03', 10)), null, 'día 3, ya no');
  eq(monthReminder(at('2026-11-15', 20)), null, 'mitad de mes, no');
  S.m['2026-11'] = { h: { 0: 'El viaje' } };
  eq(monthReminder(at('2026-11-30', 19)), null, 'escrito, no se recuerda');
});
test('cerrar el día: cada pendiente a mañana, a la próxima semana o en su día', () => {
  load(fixture());
  const T = today();
  S.d = {}; S.w = {};
  for (const t of ['Mañana', 'Próxima', 'Queda']) addTask(T, t);
  const to = { Mañana: 'tomorrow', Próxima: 'nextweek', Queda: 'drop' };
  const { focus, rest } = dayTasks(T);
  const r = settleOverdue(T, [...focus, ...rest].map(({ row }) => ({ date: T, row, to: to[row.t] })));
  eq([r.counts.tomorrow, r.counts.nextweek, r.counts.drop, r.failed], [1, 1, 1, 0]);
  eq(texts(shiftDate(T, 1)).rest, ['Mañana']);
  eq(Object.values(S.w[nextMonday(T)]?.b || {}).map(x => x.t), ['Próxima']);
  eq(Object.values(S.d[T].k).find(x => x.t === 'Queda').drop, true, 'queda en su día y no vuelve como pendiente');
});
test('«Ofrecer organizar mañana»: apagada por defecto y se enciende en Ajustes', () => {
  load(fixture());
  delete S.cfg.today?.tomorrow;
  eq(tomorrowCard(), false, 'apagada por defecto');
  S.cfg.today = { ...(S.cfg.today || {}), tomorrow: true }; S.cfg.planHour = 20;
  eq(tomorrowCard(), true);
  checkedState(JSON.parse(JSON.stringify(S)));
});
test('«Ofrecer organizar mañana»: de madrugada (hasta las 4:00) ofrece «Ayer | Hoy»', () => {
  load(fixture());
  const at = h => new Date(2026, 11, 24, h, 30);
  delete S.cfg.today?.tomorrow;
  eq(lateNight(at(1)), false, 'apagada: nada');
  S.cfg.today = { ...(S.cfg.today || {}), tomorrow: true };
  eq([0, 1, 2, 3, 4, 5, 12, 23].map(h => lateNight(at(h))), [true, true, true, true, false, false, false, false]);
});
test('Semana: el foco del mes es el del mes en curso, aunque la semana empiece en el mes anterior', () => {
  load(fixture());
  const T = today(), thisWeek = weekKey(T), ym = T.slice(0, 7), prev = shiftDate(`${ym}-01`, -1).slice(0, 7);
  Object.assign(U, { tab: 'week', week: thisWeek });
  S.m = { [prev]: { p: { 0: 'Lo del mes pasado' } } };
  let html = planView();
  ok(!html.includes('Lo del mes pasado'), 'no muestra el foco del mes pasado');
  ok(html.includes('Aún no lo defines'), 'avisa que el mes en curso no tiene foco');
  S.m[ym] = { p: { 0: 'Lo de este mes' } };
  html = planView();
  ok(html.includes('Lo de este mes') && !html.includes('aún no defines'));
});
test('bienvenida: se guarda en la cuenta y las pistas vistas se validan', () => {
  const ok = fixture(); ok.cfg.welcomed = true; ok.cfg.tips = ['week', 'month']; checkedState(ok);
  for (const bad of [d => { d.cfg.welcomed = 'sí'; }, d => { d.cfg.tips = 'week'; }, d => { d.cfg.tips = ['<script>']; }, d => { d.cfg.tips = [3]; }]) {
    const data = fixture(); bad(data);
    let failed = false; try { checkedState(data); } catch { failed = true; }
    ok && eq(failed, true, 'se rechaza');
  }
});
test('primer día: sin uso en días anteriores', () => {
  load(fixture());
  S.d = { '2026-12-01': { i: 'Con calma' } };
  eq(firstDay('2026-12-01'), true, 'lo de hoy no cuenta');
  S.d['2026-11-30'] = { k: { 1: { t: '' } } };
  eq(firstDay('2026-12-01'), true, 'una tarea vacía no es uso');
  S.d['2026-11-30'].k[1].t = 'Comprar pan';
  eq([firstDay('2026-12-01'), usedBetween('2026-11-30', '2026-11-30')], [false, true]);
});
test('revisión semanal: cumplimiento de hábitos de la semana', () => {
  load(fixture());
  S.h = []; S.hl = {};
  const mon = '2026-11-16', T = '2026-11-22';
  const daily = saveHabit({ name: 'Leer', color: 1, days: [0, 1, 2, 3, 4, 5, 6] }); daily.createdOn = '2026-11-01';
  const twice = saveHabit({ name: 'Nadar', color: 2, perWeek: 2 }); twice.createdOn = '2026-11-01';
  for (const d of ['2026-11-16', '2026-11-17', '2026-11-18']) toggle(daily, d);
  toggle(twice, '2026-11-19');
  eq(weekHabitRate(mon, T), Math.round((3 + 1) / (7 + 2) * 100), '3 de 7 días y 1 de 2 veces');
  eq(weekHabitRate('2026-11-30', T), null, 'semana futura');
  S.h = [];
  eq(weekHabitRate(mon, T), null, 'sin hábitos');
});

test('eventos: cambiar el día al crear o editar, conservando la duración', () => {
  load(fixture());
  S.ev = {};
  putEvent('2026-11-24', null, '2026-11-27', { t: 'Médico', h: '10:00', c: -1 });
  eq(Object.keys(S.ev), ['2026-11-27'], 'nuevo: queda en el día elegido');
  putEvent('2026-11-27', null, '2026-11-27', { t: 'Cumpleaños', h: '', c: 2 });
  putEvent('2026-11-27', 0, '2026-11-27', { t: 'Médico', h: '11:00', c: -1 });
  eq(S.ev['2026-11-27'].map(e => e.t + e.h), ['Médico11:00', 'Cumpleaños'], 'mismo día: se edita en su lugar');
  putEvent('2026-11-27', 0, '2026-11-30', { t: 'Médico', h: '11:00', c: -1 });
  eq([S.ev['2026-11-27'].map(e => e.t), S.ev['2026-11-30'].map(e => e.t)], [['Cumpleaños'], ['Médico']], 'otro día: sale del anterior');
  putEvent('2026-11-27', 0, '2026-11-28', { t: 'Cumpleaños', h: '', c: 2 });
  eq('2026-11-27' in S.ev, false, 'el día que queda sin eventos no se guarda vacío');
  eq([shiftEnd('2026-12-12', '2026-12-10', '2026-12-17'), shiftEnd('2026-12-02', '2026-11-30', '2026-11-28'), shiftEnd('', '2026-11-30', '2026-12-01')],
    ['2026-12-19', '2026-11-30', ''], 'el «Hasta» se corre igual (también entre meses)');
  checkedState(JSON.parse(JSON.stringify(S)));
});

test('buscador del Diario: el fragmento siempre muestra la palabra, aunque esté al final', () => {
  const long = 'Hoy fue un día largo. '.repeat(20) + 'Al final decidí soltar el control del proyecto y pedir ayuda a mi equipo. ' + 'Mañana sigo. '.repeat(10);
  const s = snippet(long, 'soltar');
  ok(s.includes('soltar') && s.startsWith('…') && s.endsWith('…') && s.length < 200, s);
  eq(snippet('Texto corto con Sóltar adentro', 'soltar'), 'Texto corto con Sóltar adentro', 'texto corto: entero');
  ok(snippet('a'.repeat(300) + ' ÁRBOL ' + 'b'.repeat(300), 'arbol').includes('ÁRBOL'), 'sin importar tildes ni mayúsculas');
});

// ——— Frases ———
test('cada frase tiene autor y la del día es estable', () => {
  ok(QUOTES.length >= 30 && QUOTES.every(([q, a]) => q.trim() && a.trim()));
  eq(quoteFor(DAY), quoteFor(DAY));
});

test('frases: español e inglés alineados y un autor no vuelve en los 3 días siguientes', () => {
  eq(QUOTES_EN.length, QUOTES.length);
  const n = QUOTES.length, HM = ['Ryan Holiday', 'Mark Manson'];
  QUOTES.forEach(([, a], i) => {
    for (let d = 1; d <= 3; d++) ok(QUOTES[(i + d) % n][1] !== a, `${a} se repite en las frases ${i} y ${(i + d) % n}`);
    const b = QUOTES[(i + 1) % n][1];
    ok(!(a !== b && HM.includes(a) && HM.includes(b)), `Holiday y Manson seguidos en ${i}`);
  });
});

// ——— Vistas ———
test('las cinco vistas se dibujan con datos y vacías', () => {
  for (const data of [fixture(), { h: [], hl: {}, m: {}, ev: {}, w: {}, d: {}, cfg: { acc: 0, hide: {}, days: {} } }]) {
    load(data);
    Object.assign(U, { date: DAY, week: WEEK, month: '2026-10', calDay: DAY, journalMonth: '2026-10' });
    ok(todayView().includes('Tareas'));
    ok(planView().includes('Foco de la semana') && !planView().includes('cal-swipe'), 'Semana, sin el calendario del mes');
    ok(monthPage().includes('Foco del mes') && monthPage().includes('cal-swipe') && !monthPage().includes('Foco de la semana'), 'Mes, sin la semana');
    ok(!planView().includes('data-a="planmode"'), 'sin el selector «Semana | Mes»');
    ok(habitsView().includes('Hábitos'));
    ok(journalView().includes('Diario'));
  }
});
test('navegación única (días vecinos asomados y flechas fijas); las cuentas con la antigua tarjeta «organizar mañana» se siguen aceptando', () => {
  load(fixture());
  Object.assign(U, { date: DAY, week: WEEK, month: '2026-10', calDay: DAY, journalMonth: '2026-10' });
  const html = todayView();
  const prevSun = shiftDate(WEEK, -1), nextMon = shiftDate(WEEK, 7);
  ok(html.includes(`data-a="shiftweek" data-n="-1" data-k="${prevSun}"`) && html.includes(`data-a="shiftweek" data-n="1" data-k="${nextMon}"`), 'los días vecinos llevan a ese mismo día (domingo anterior, lunes siguiente)');
  ok(!html.includes('swipe-hint'), 'sin pista de texto');
  ok(planView().includes('range-nav') && planView().includes('data-swipe="plan"') && journalView().includes('range-nav'), 'flechas y deslizado en Plan y Diario');
  ok(!html.includes('plan-switch'), 'sin la tarjeta «¿Qué día quieres organizar?»');
  // Datos guardados con la tarjeta (cfg.today.tomorrow, cfg.planHour, cfg.nav) se siguen aceptando.
  S.cfg.nav = 'arrows'; S.cfg.planHour = 20; S.cfg.today = { ...(S.cfg.today || {}), tomorrow: false };
  checkedState(JSON.parse(JSON.stringify(S)));
});
test('Hoy: rituales plegados por defecto y texto escapado', () => {
  const data = fixture();
  data.d[DAY].k = { 0: { t: '<img src=x onerror=alert(1)>' } };
  load(data);
  Object.assign(U, { date: DAY, morning: false, evening: false });
  const html = todayView();
  ok(!html.includes('id="f-intent"') && !html.includes('id="f-refl"'), 'plegados');
  ok(html.includes('&lt;img') && !html.includes('<img'), 'escapado');
});

test('punto final al leer lo escrito en los rituales, sin cambiar lo guardado', () => {
  eq(withPeriod('Con calma'), 'Con calma.');
  eq(withPeriod('Con calma.'), 'Con calma.');
  eq(withPeriod('Con calma   '), 'Con calma.');
  for (const t of ['¿Qué aprendí?', '¡Bien!', 'Seguir…', 'Esto:', 'Hola 🙂', 'Leí «Meditaciones»', '(ver luego)', 'https://estoico.cl', 'uno,'])
    eq(withPeriod(t), t, t);
  eq(withPeriod('Mi familia\nEl sol\n\nUn buen café!'), 'Mi familia.\nEl sol.\n\nUn buen café!');
  eq(withPeriod(''), '');
  eq(withPeriod(undefined), '');
});

export function run() {
  return tests.map(({ name, fn }) => {
    try { fn(); return { name, ok: true }; } catch (error) { return { name, ok: false, error: error.message }; }
  });
}

if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('unit.mjs')) {
  const results = run();
  for (const r of results) console.log(`${r.ok ? '✓' : '✗'} ${r.name}${r.ok ? '' : ' — ' + r.error}`);
  const failed = results.filter(r => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} pruebas aprobadas`);
  process.exitCode = failed ? 1 : 0;
}
