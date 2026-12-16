// Íconos de línea propios (24×24, trazo 1.7). Se insertan como SVG en línea.
const P = {
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15L6 16.5Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  repeat: '<path d="M17 2.5l3 3-3 3"/><path d="M4 11.5v-1a5 5 0 0 1 5-5h11"/><path d="M7 21.5l-3-3 3-3"/><path d="M20 12.5v1a5 5 0 0 1-5 5H4"/>',
  today: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  // Mes: calendario con la cuadrícula de días (la Semana lleva líneas, como una lista).
  // Mes: el calendario (con los días como puntos); Semana: una franja de días, como la de Hoy. Se
  // distinguen por la forma (una alta, otra alargada). Antes: el mismo calendario con detalles
  // distintos, luego cuadrícula y tres columnas, luego calendario con un 7.
  month: '<rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8 2.5v4M16 2.5v4"/><path d="M7.5 13h0M10.5 13h0M13.5 13h0M16.5 13h0M7.5 16.5h0M10.5 16.5h0M13.5 16.5h0" stroke-width="2.2"/>',
  week: '<rect x="2.5" y="8" width="19" height="8" rx="2.5"/><path d="M7.1 8v8M11.8 8v8M16.5 8v8"/>',
  habits: '<path d="M12 21c-4.4-2.6-8-6-8-10.2A4.3 4.3 0 0 1 12 8a4.3 4.3 0 0 1 8 2.8C20 15 16.4 18.4 12 21Z"/>',
  journal: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H18v16H6.5A1.5 1.5 0 0 0 5 20.5v-16Z"/><path d="M5 20.5A1.5 1.5 0 0 0 6.5 22H19M9 7.5h5"/>',
  settings: '<path d="M10.44 4.56 L10.66 1.89 L13.34 1.89 L13.56 4.56 L16.16 5.64 L18.20 3.90 L20.10 5.80 L18.36 7.84 L19.44 10.44 L22.11 10.66 L22.11 13.34 L19.44 13.56 L18.36 16.16 L20.10 18.20 L18.20 20.10 L16.16 18.36 L13.56 19.44 L13.34 22.11 L10.66 22.11 L10.44 19.44 L7.84 18.36 L5.80 20.10 L3.90 18.20 L5.64 16.16 L4.56 13.56 L1.89 13.34 L1.89 10.66 L4.56 10.44 L5.64 7.84 L3.90 5.80 L5.80 3.90 L7.84 5.64Z"/><circle cx="12" cy="12" r="3.2"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z"/>',
  // Estrella tachada: «quitar del foco».
  starOff: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9L12 3.5Z"/><path d="M4 4l16 16"/>',
  more: '<circle cx="5.5" cy="12" r="1.2"/><circle cx="12" cy="12" r="1.2"/><circle cx="18.5" cy="12" r="1.2"/>',
  left: '<path d="m15 5-7 7 7 7"/>',
  right: '<path d="m9 5 7 7-7 7"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  up: '<path d="m6 15 6-6 6 6"/>',
  bars: '<path d="M4.5 8h15M4.5 12h15M4.5 16h15"/>',
  sparkle: '<path d="M12 4.5c.6 3.6 2.4 5.4 6 6-3.6.6-5.4 2.4-6 6-.6-3.6-2.4-5.4-6-6 3.6-.6 5.4-2.4 6-6Z"/><path d="M18.5 3.5v3M17 5h3"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  sunrise: '<path d="M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0M12 4v4M5 9.5l1.6 1.2M19 9.5l-1.6 1.2M8.5 6.5 9.5 8M15.5 6.5 14.5 8"/>',
  moon: '<path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"/>',
  calendar: '<rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8 2.5v4M16 2.5v4"/>',
  arrowRight: '<path d="M5 12h14m-5-5 5 5-5 5"/>',
  heading: '<path d="M5 5v14M13 5v14M5 12h8M17.5 11l2.5-1.5V19"/>',
  listBullet: '<path d="M9 6.5h11M9 12h11M9 17.5h11M4.5 6.5h.01M4.5 12h.01M4.5 17.5h.01"/>',
  listNumber: '<path d="M10 6.5h10M10 12h10M10 17.5h10M4 5l1.5-.8V9M3.8 14.6c.3-.7 2.4-.9 2.4.4 0 .9-2.4 1.7-2.4 3h2.6"/>',
  keyboard: '<rect x="2.5" y="6" width="19" height="12" rx="2.5"/><path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M6.5 14h.01M17 14h.01M9.5 14h5"/>',
  tomorrow: '<path d="M5 18v-3a7 7 0 0 1 7-7h7"/><path d="m15 4 4 4-4 4"/>',
  trash: '<path d="M4.5 7h15M10 11v6M14 11v6M6 7l1 12.5A1.5 1.5 0 0 0 8.5 21h7a1.5 1.5 0 0 0 1.5-1.5L18 7M9 7V4.5A1.5 1.5 0 0 1 10.5 3h3A1.5 1.5 0 0 1 15 4.5V7"/>',
  inbox: '<path d="M3.5 13.5 6 5h12l2.5 8.5V19a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 19v-5.5Z"/><path d="M3.5 13.5H8l1.5 2.5h5l1.5-2.5h4.5"/>',
  note: '<path d="M5 3.5h10l4 4V20a.5.5 0 0 1-.5.5h-13A.5.5 0 0 1 5 20V3.5Z"/><path d="M14.5 3.5V8H19M8.5 12h7M8.5 15.5h5"/>',
  grip: '<circle cx="9" cy="7" r="1"/><circle cx="15" cy="7" r="1"/><circle cx="9" cy="12" r="1"/><circle cx="15" cy="12" r="1"/><circle cx="9" cy="17" r="1"/><circle cx="15" cy="17" r="1"/>',
  // Flecha curva de regreso: «Volver al presente» (se refleja cuando el presente queda adelante).
  back: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  // Bandera: objetivo de la semana (sin días).
  flag: '<path d="M5.5 21V4M5.5 4.5h11l-2.5 4 2.5 4h-11"/>',
  leaf: '<path d="M5 19c0-8 5-13 15-14-1 10-6 15-14 15"/><path d="M5 19 13 11"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8.5 10.5V7.5a3.5 3.5 0 0 1 7 0v3M12 14.5v2"/>',
  edit:'<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16v4Z"/><path d="m13.5 6.5 4 4"/>',
  mood1: '<circle cx="12" cy="12" r="9"/><path d="M8.5 16.5c1-1.4 2.2-2 3.5-2s2.5.6 3.5 2"/><path d="M8.6 9.4 10 10.2M15.4 9.4 14 10.2"/>',
  mood2: '<circle cx="12" cy="12" r="9"/><path d="M8.8 15.8c1-.7 2-1 3.2-1s2.2.3 3.2 1"/><circle cx="9.2" cy="10" r=".6"/><circle cx="14.8" cy="10" r=".6"/>',
  mood3: '<circle cx="12" cy="12" r="9"/><path d="M8.8 15h6.4"/><circle cx="9.2" cy="10" r=".6"/><circle cx="14.8" cy="10" r=".6"/>',
  mood4: '<circle cx="12" cy="12" r="9"/><path d="M8.6 14c.9 1.3 2 2 3.4 2s2.5-.7 3.4-2"/><circle cx="9.2" cy="10" r=".6"/><circle cx="14.8" cy="10" r=".6"/>',
  mood5: '<circle cx="12" cy="12" r="9"/><path d="M7.8 13.2h8.4c-.5 2.3-2.2 3.8-4.2 3.8s-3.7-1.5-4.2-3.8Z"/><path d="M8.3 10.2c.4-.8 1.4-.8 1.8 0M13.9 10.2c.4-.8 1.4-.8 1.8 0"/>',
};
export const icon = (name, cls = 'icon') => `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true">${P[name] || ''}</svg>`;
