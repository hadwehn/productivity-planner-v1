// Piezas compartidas por las vistas.
import { S, get } from '../state.js';
import { esc } from '../util.js';
import { icon } from '../icons.js';
import { tr } from '../i18n.js';

/** Campo de texto que crece con el contenido y se guarda solo (data-p = ruta en el estado). */
export const field = (path, placeholder = '', cls = '', extra = '') =>
  `<textarea data-p="${path}" rows="1" enterkeyhint="next" class="${cls}" placeholder="${esc(placeholder)}" aria-label="${esc(placeholder)}"${extra}>${esc(get(path))}</textarea>`;

export const settingsButton = () =>
  `<button class="icon-btn head-settings" data-a="settings" aria-label="${tr('Ajustes y cuenta', 'Settings and account')}" title="${tr('Ajustes y cuenta', 'Settings and account')}">${icon('settings')}<span class="sync-dot" aria-hidden="true"></span></button>`;

export const pageHead = ({ eyebrow = '', title, subtitle = '', side = settingsButton() }) =>
  `<header class="page-head"><div>${eyebrow ? `<p class="eyebrow">${eyebrow}</p>` : ''}<h1 class="title">${title}</h1>${subtitle ? `<p class="subtitle">${subtitle}</p>` : ''}</div>${side}</header>`;

/** Cabecera que queda fija arriba al desplazarse (título y controles de navegación). */
export const stickyHead = inner => `<div class="sticky-head">${inner}</div>`;

export const sectionHead = (label, right = '', cls = '') =>
  `<div class="section-head"><h2 class="label ${cls}">${label}</h2>${right}</div>`;

export const checkButton = (on, attrs, label = 'Marcar como hecha') =>
  `<button class="check${on ? ' on' : ''}" ${attrs} aria-pressed="${!!on}" aria-label="${esc(label)}">${icon('check')}</button>`;

export const segmented = (action, options, current) => `<div class="seg" role="tablist">${options.map(([k, label]) =>
  `<button role="tab" class="${k === current ? 'on' : ''}" data-a="${action}" data-k="${k}" aria-selected="${k === current}">${label}</button>`).join('')}</div>`;

/** Bloque plegable con cabecera (rituales, revisión, notas). */
/** `compact`: una sola línea discreta (ya no se usa en los rituales: terminados se ven como los demás). */
// `period` (fecha o semana): para el punto de «toca llenarla» sobre el ícono (ver navDots).
export const foldable = ({ key, open, iconName, iconCls = '', title, summary, written = false, body, compact = false, period = '' }) =>
  `<section class="card ritual${open ? ' open' : ''}${compact && !open ? ' compact' : ''}"${period ? ` data-ritual="${key}" data-period="${period}"` : ''}>
    <button class="ritual-head" data-a="fold" data-k="${key}" aria-expanded="${open}">
      <span class="ritual-icon ${iconCls}">${icon(iconName)}</span>
      <span class="ritual-text"><strong>${title}</strong><small class="${written ? 'written' : ''}">${summary}</small></span>
      <span class="chev">${icon('down')}</span>
    </button>
    ${open ? `<div class="ritual-body">${body}</div>` : ''}
  </section>`;

/**
 * Vacío del primer uso (aún no hay hábitos, o nunca se ha escrito en el Diario): ícono suave en un
 * círculo, un título corto, una invitación y, si corresponde, el botón para empezar. Solo para
 * vacíos que se ven los primeros días; los de todos los días (Agenda, Notas) siguen en una línea.
 */
export const emptyState = ({ iconName, tone = '', title, text, action = '' }) =>
  `<div class="card empty-state"><span class="empty-badge${tone ? ` ${tone}` : ''}" aria-hidden="true">${icon(iconName)}</span><h3>${title}</h3><p>${text}</p>${action}</div>`;

/**
 * Pista de una sola vez: lo que no entra en la bienvenida se enseña en su momento, la primera vez que
 * se llega ahí (Semana, Mes, Diario y los gestos de las tareas). Breve, con «Entendido» para que no
 * vuelva. Solo para quien pasó por la bienvenida (cfg.tips existe); las vistas se guardan en la cuenta.
 */
export const tipCard = (key, iconName, text) => (Array.isArray(S.cfg?.tips) && !S.cfg.tips.includes(key)
  ? `<div class="tip" role="note"><span class="tip-icon" aria-hidden="true">${icon(iconName)}</span><p>${text}</p><button type="button" class="link" data-a="tipdone" data-k="${key}">${tr('Entendido', 'Got it')}</button></div>`
  : '');
