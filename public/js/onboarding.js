// Bienvenida: «Vive tu primer día».
// No es un manual ni un recorrido de flechas sobre la interfaz: en cinco pasos breves la persona entiende
// la idea de Focus (un ciclo diario: empezar con una intención → enfocarse en lo que importa → cerrar el
// día) y, de paso, deja hecho lo esencial de verdad: escribe su intención y elige su foco. Al terminar
// llega a Hoy con lo suyo ya puesto (y el anillo de las celebraciones sobre «Empieza tu día»): aprende
// usándolo. Lo demás se descubre en su momento con pistas breves de una sola vez (tipCard en
// views/common.js: Semana, Mes, Diario y los gestos de las tareas).
//
// Se abre sola la primera vez que se entra a una cuenta y se puede omitir en cualquier paso. Se guarda
// en la cuenta (cfg.welcomed; las pistas vistas en cfg.tips), así no vuelve a aparecer en ningún
// dispositivo. Ajustes › «Cómo funciona Focus» la vuelve a abrir (y vuelve a mostrar las pistas).
import { S, save } from './state.js';
import { addTask, dayTasks } from './tasks.js';
import { finishRitual, hasContent } from './rituals.js';
import { showToday, toast } from './ui.js';
import { render } from './render.js';
import { celebrate } from './celebrate.js';
import { enablePush, pushState } from './push.js';
import { icon } from './icons.js';
import { tr } from './i18n.js';
import { esc, today } from './util.js';

const MAX_FOCUS = 3;
let step = 0, draft = null, dlg = null;

/** Los pasos. `body` devuelve el HTML del paso; los textos, breves: una idea por pantalla. */
const STEPS = () => [
  {
    key: 'idea',
    body: () => `<div class="ob-hero">
        <svg class="ob-ring" viewBox="17 17 66 66" aria-hidden="true"><path d="M77.57 45.14A28 28 0 1 1 54.86 22.43"/><circle cx="69.8" cy="30.2" r="6.5"/></svg>
        <h2 id="ob-title" class="ob-title">${tr('Un día <em>a la vez.</em>', 'One day <em>at a time.</em>')}</h2>
        <p class="ob-lead">${tr('Focus te acompaña en un ciclo simple, todos los días:', 'Focus walks you through a simple cycle, every day:')}</p>
      </div>
      <ol class="ob-cycle">
        <li><span class="ob-node">${icon('sunrise')}</span><div><strong>${tr('Empieza', 'Start')}</strong><span>${tr('con una intención para el día.', 'with an intention for the day.')}</span></div></li>
        <li><span class="ob-node">${icon('star')}</span><div><strong>${tr('Enfócate', 'Focus')}</strong><span>${tr('en hasta tres cosas que de verdad importan.', 'on up to three things that truly matter.')}</span></div></li>
        <li><span class="ob-node">${icon('moon')}</span><div><strong>${tr('Cierra', 'Close')}</strong><span>${tr('el día con una línea sobre cómo te fue.', 'the day with one line on how it went.')}</span></div></li>
      </ol>
      <p class="ob-note">${tr('Te toma un par de minutos al día. Vivamos el primero juntos.', 'It takes a couple of minutes a day. Let’s live the first one together.')}</p>`,
    next: tr('Vivir mi primer día', 'Live my first day'),
  },
  {
    key: 'intent',
    body: () => `<p class="ob-step">${icon('sunrise')}${tr('Empieza tu día', 'Start your day')}</p>
      <h2 id="ob-title" class="ob-title">${tr('¿Cómo quieres vivir hoy?', 'How do you want to live today?')}</h2>
      <p class="ob-lead">${tr('Una palabra o una frase que te guíe. Cada mañana, Focus te lo pregunta.', 'A word or a phrase to guide you. Every morning, Focus asks you this.')}</p>
      <textarea class="ob-input serif" id="ob-intent" rows="2" maxlength="300" enterkeyhint="next" placeholder="${tr('Con calma, presente…', 'Calm, present…')}">${esc(draft.intent)}</textarea>
      <div class="ob-chips" aria-label="${tr('Ideas', 'Ideas')}">${[tr('Con calma', 'Calmly'), tr('Presente', 'Present'), tr('Con energía', 'With energy'), tr('Un paso a la vez', 'One step at a time')]
        .map(t => `<button type="button" class="ob-chip" data-ob="chip">${t}</button>`).join('')}</div>`,
  },
  {
    key: 'focus',
    body: () => {
      const full = draft.tasks.length >= MAX_FOCUS;
      return `<p class="ob-step">${icon('star')}${tr('Tu foco', 'Your focus')}</p>
      <h2 id="ob-title" class="ob-title">${tr('¿Qué es lo más importante hoy?', 'What matters most today?')}</h2>
      <p class="ob-lead">${tr('Hasta tres tareas, marcadas con ★. Si todo es prioridad, nada lo es: lo demás va en tu lista, sin estrella.', 'Up to three tasks, marked with ★. If everything is a priority, nothing is: the rest goes on your list, without a star.')}</p>
      <ul class="ob-tasks">${draft.tasks.map((t, i) => `<li>${icon('star', 'icon ob-star')}<span>${esc(t)}</span><button type="button" class="icon-btn" data-ob="untask" data-i="${i}" aria-label="${tr('Quitar', 'Remove')}">${icon('close')}</button></li>`).join('')}</ul>
      ${full ? `<p class="ob-note">${tr('Listo: tu foco está completo.', 'Done: your focus is set.')}</p>`
        : `<form class="ob-add" data-ob="addform"><input class="ob-input" id="ob-task" maxlength="200" autocomplete="off" enterkeyhint="done" placeholder="${draft.tasks.length ? tr('Otra más (opcional)', 'Another one (optional)') : tr('Por ejemplo: preparar la presentación', 'For example: prepare the presentation')}"><button type="submit" class="ob-plus" aria-label="${tr('Añadir', 'Add')}">${icon('plus')}</button></form>`}`;
    },
  },
  {
    key: 'map',
    body: () => `<p class="ob-step">${icon('week')}${tr('Tu tiempo, en orden', 'Your time, in order')}</p>
      <h2 id="ob-title" class="ob-title">${tr('Hoy es el centro. Lo demás lo alimenta.', 'Today is the center. The rest feeds it.')}</h2>
      <ul class="ob-map">
        <li><span class="ob-node">${icon('today')}</span><div><strong>${tr('Hoy', 'Today')}</strong><span>${tr('Tu intención, tu foco, tus hábitos y el cierre del día.', 'Your intention, focus, habits and closing the day.')}</span></div></li>
        <li><span class="ob-node">${icon('week')}</span><div><strong>${tr('Semana', 'Week')}</strong><span>${tr('Lo que quieres lograr estos días. Llévalo a un día con un toque.', 'What you want to get done this week. Send it to a day with a tap.')}</span></div></li>
        <li><span class="ob-node">${icon('month')}</span><div><strong>${tr('Mes', 'Month')}</strong><span>${tr('Tu calendario y tus eventos.', 'Your calendar and events.')}</span></div></li>
        <li><span class="ob-node">${icon('habits')}</span><div><strong>${tr('Hábitos', 'Habits')}</strong><span>${tr('Lo que quieres sostener. Constancia, no perfección.', 'What you want to keep up. Consistency, not perfection.')}</span></div></li>
        <li><span class="ob-node">${icon('journal')}</span><div><strong>${tr('Diario', 'Journal')}</strong><span>${tr('Todo lo que escribes, para releerlo cuando quieras.', 'Everything you write, to read again anytime.')}</span></div></li>
      </ul>`,
  },
  {
    key: 'close',
    body: () => {
      const push = pushState(), on = draft.reminders === 'on';
      const reminder = push === 'ok'
        ? (on ? `<p class="ob-ok">${icon('check')}${tr('Listo: te avisaremos a las 8:00 y a las 21:00, solo si aún no lo hiciste.', 'Done: we’ll remind you at 8:00 and 21:00, only if you haven’t yet.')}</p>`
          : `<button type="button" class="btn quiet ob-remind" data-ob="remind">${icon('bell')}${tr('Recordármelo cada día', 'Remind me every day')}</button>`)
        : push === 'install' ? `<p class="ob-note">${tr('Para recibir recordatorios en el iPhone, agrega Focus a tu pantalla de inicio (Compartir › «Agregar a inicio»).', 'To get reminders on iPhone, add Focus to your Home Screen (Share › “Add to Home Screen”).')}</p>` : '';
      return `<p class="ob-step">${icon('moon')}${tr('Cierra tu día', 'Close your day')}</p>
      <h2 id="ob-title" class="ob-title">${tr('Esta noche, cierra el día.', 'Tonight, close the day.')}</h2>
      <p class="ob-lead">${tr('Cómo te sentiste y una línea sobre el día. Lo que quede pendiente lo decides en un toque: mañana, esta semana o dejarlo ahí.', 'How you felt and one line about the day. Whatever is left you decide in a tap: tomorrow, this week, or leave it.')}</p>
      <p class="ob-lead">${tr('Así, cada día empieza con intención y termina con un momento para mirar cómo lo viviste.', 'That way, every day starts with intention and ends with a moment to look at how you lived it.')}</p>
      ${reminder}`;
    },
    next: tr('Ir a mi día', 'Go to my day'),
  },
];

function draw() {
  const steps = STEPS(), s = steps[step], last = step === steps.length - 1;
  dlg.innerHTML = `<div class="ob-frame">
    <div class="ob-top">
      ${step ? `<button type="button" class="icon-btn" data-ob="back" aria-label="${tr('Atrás', 'Back')}">${icon('left')}</button>` : '<span></span>'}
      <div class="ob-dots" aria-label="${tr(`Paso ${step + 1} de ${steps.length}`, `Step ${step + 1} of ${steps.length}`)}">${steps.map((_, i) => `<i class="${i === step ? 'on' : i < step ? 'done' : ''}"></i>`).join('')}</div>
      ${last ? '<span></span>' : `<button type="button" class="link ob-skip" data-ob="skip">${tr('Omitir', 'Skip')}</button>`}
    </div>
    <div class="ob-body" data-step="${s.key}">${s.body()}</div>
    <div class="ob-foot"><button type="button" class="btn" data-ob="next">${s.next || tr('Siguiente', 'Next')}${last ? '' : icon('right')}</button></div>
  </div>`;
  // En el computador el campo queda listo para escribir; en el celular no se abre el teclado solo
  // (taparía la explicación).
  const field = dlg.querySelector('#ob-intent, #ob-task');
  if (field && matchMedia('(hover: hover) and (pointer: fine)').matches) field.focus();
}

/** Guarda lo que se escribió en los pasos (también si se omite a mitad: no se pierde nada). */
function commit() {
  const T = today(), intent = (dlg.querySelector('#ob-intent')?.value ?? draft.intent).trim();
  const typed = dlg.querySelector('#ob-task')?.value.trim();
  if (typed && draft.tasks.length < MAX_FOCUS) draft.tasks.push(typed);
  let started = false;
  if (intent) {
    S.d[T] = S.d[T] || {};
    S.d[T].i = intent;
    // Con la intención escrita, «Empieza tu día» queda hecho: el primer logro del día.
    if (!S.d[T].closed?.m && hasContent(T, 'm')) { finishRitual(T, 'm'); started = true; }
  }
  const room = MAX_FOCUS - dayTasks(T).focus.length;
  draft.tasks.forEach((t, i) => addTask(T, t, { focus: i < room }));
  return started;
}

function close(finished) {
  if (!dlg?.open) return;
  const started = commit();
  S.cfg.welcomed = true;
  if (!Array.isArray(S.cfg.tips)) S.cfg.tips = [];
  save();
  dlg.close();
  render();
  if (finished && started && showToday('intention')) setTimeout(() => celebrate('.ritual-head[data-k="morning"] .ritual-icon'), 250);
  if (!finished) toast(tr('Puedes volver a verlo en Ajustes › «Cómo funciona Focus».', 'You can see it again in Settings › “How Focus works”.'));
}

function onClick(e) {
  const b = e.target.closest('[data-ob]');
  if (!b) return;
  const act = b.dataset.ob, count = STEPS().length;
  if (act === 'addform') return;
  e.preventDefault();
  remember();
  if (act === 'next') { if (step === count - 1) close(true); else { step++; draw(); } }
  else if (act === 'back') { step = Math.max(0, step - 1); draw(); }
  else if (act === 'skip') close(false);
  else if (act === 'chip') { draft.intent = b.textContent; draw(); }
  else if (act === 'untask') { draft.tasks.splice(+b.dataset.i, 1); draw(); }
  else if (act === 'remind') {
    b.disabled = true;
    enablePush().then(r => { if (r === 'granted') draft.reminders = 'on'; draw(); })
      .catch(err => { toast(tr('No se pudo: ', 'Couldn’t: ') + (err?.message || err)); draw(); });
  }
}
/** Anota lo escrito antes de redibujar (al avanzar, retroceder o tocar una idea). */
function remember() {
  const intent = dlg.querySelector('#ob-intent');
  if (intent) draft.intent = intent.value;
}
function onSubmit(e) {
  if (!e.target.matches('[data-ob="addform"]')) return;
  e.preventDefault();
  const input = dlg.querySelector('#ob-task'), t = input?.value.trim();
  if (!t || draft.tasks.length >= MAX_FOCUS) return;
  draft.tasks.push(t);
  draw();
  dlg.querySelector('#ob-task')?.focus();
}

/** Abre la bienvenida. `force`: desde Ajustes, aunque ya se haya visto (y vuelve a mostrar las pistas). */
export function startOnboarding({ force = false } = {}) {
  if (!force && S.cfg.welcomed) return;
  if (force) { S.cfg.tips = []; save(); }
  if (!dlg) {
    dlg = document.createElement('dialog');
    dlg.id = 'onboarding';
    dlg.className = 'onboarding';
    dlg.setAttribute('aria-labelledby', 'ob-title');
    document.body.append(dlg);
    dlg.addEventListener('click', onClick);
    dlg.addEventListener('submit', onSubmit);
    // Esc (o el gesto de cerrar del sistema) cuenta como omitir.
    dlg.addEventListener('cancel', e => { e.preventDefault(); close(false); });
  }
  const T = today();
  step = 0;
  draft = { intent: S.d[T]?.i || '', tasks: [], reminders: '' };
  draw();
  dlg.showModal();
  // La ventana se enfoca a sí misma (como las hojas): sin anillo de foco suelto sobre «Omitir».
  dlg.tabIndex = -1;
  dlg.focus();
}
