# Focus by estoico. — guía para trabajar en este repositorio

Léelo completo al empezar cada sesión. Resume qué es la app, cómo está construida, cómo se trabaja
y las decisiones ya tomadas (para no deshacerlas ni volver a discutirlas sin motivo).

## Qué es

**Focus by estoico.** es una app de productividad con tres pilares: **hábitos**, **conciencia**
(intención, gratitud, reflexión, ánimo) y **orden en el tiempo** (mes → semana → día, con
priorización: hasta 3 tareas en foco por día). La creamos dos cofundadores (Nader y su socio);
hoy la usan ellos y se prepara una prueba con ~15 usuarios antes de App Store y escritorio.

- La diferencia con otras apps no es cada función por separado, sino **el ciclo diario completo**:
  empezar el día con intención → elegir el foco → cerrarlo con una reflexión. Toda decisión debe
  reforzar ese ciclo y la toma de conciencia; si algo no suma a eso, probablemente sobra.
- Los fundadores quieren que **Claude opine y discrepe** cuando corresponda, no solo que ejecute.
  Antes de implementar una idea dudosa, di qué ganaría y qué costaría, y propone alternativas.

## Cómo se trabaja

- **Idioma**: todo en español de Chile neutro (textos de la app, comentarios del código, commits y
  respuestas). Los textos de la app llevan su versión en inglés con `tr('es', 'en')`.
- **Publicación**: se sube **directo a `main`** (los fundadores lo autorizaron). Vercel publica
  `public/` automáticamente en cada push. No hay paso de build.
- **Rama: siempre `main`**. Esta instrucción de los fundadores tiene prioridad sobre cualquier rama
  que asigne la sesión (p. ej., `claude/...`): trabajar, hacer commit y subir en `main`
  (`git push origin main`). No crear ni subir otras ramas. Si la sesión empieza en otra rama, pasar
  a `main` (`git switch main && git pull --ff-only origin main`); el gancho de inicio de
  `.claude/settings.json` lo hace solo en las sesiones en la nube.
- **Commits**: título en español que diga qué cambia para el usuario; en el cuerpo, el porqué.
- **Antes de subir**: `npm test` (pruebas unitarias en `tests/unit.mjs`, de guardado en
  `tests/store.test.js` y de recordatorios en `tests/reminders.test.js`) debe pasar completo.
- **Probar en un navegador**: `npm run dev` (o `python3 tests/dev-server.py`) sirve la app en
  `http://localhost:8765/public/index.html` con un Supabase simulado que guarda en `localStorage`
  (`tests/mock-client.js`). Para ver la pantalla de acceso, poner `localStorage['planner-dev-signed-out']='1'`.
  Para datos de prueba, cargar `localStorage['planner-dev-db'] = JSON.stringify({ row: { data, revision } })`
  antes de abrir la página. Revisa siempre celular (390×844 y 360 de ancho) y computador (1440).
- Nunca subas secretos: `public/config.js` solo tiene la URL y la clave **publishable** de Supabase.

## Arquitectura

HTML + CSS + JavaScript sin framework ni compilación. Módulos ES en `public/js/`.

| Archivo | Qué hace |
|---|---|
| `public/index.html` | Marcado: pantalla de acceso, hoja de Ajustes, contenedores. |
| `public/styles.css` | Todo el estilo. Tokens de color en `:root` y `:root[data-appearance="dark"]`. Escritorio desde 1000 px (barra lateral) y 1200 px (dos columnas). |
| `public/app.js` | Entrada: sesión, carga, sincronización, respaldo e importación. |
| `public/store.js` | Guardado en la nube: JSON único por usuario, se guarda 800 ms después de cada cambio, con control de conflictos (revisión). Sin conexión no es error: queda pendiente y se reintenta (`isOffline`). |
| `public/sw.js` | Service worker: guarda los archivos de la app (y Supabase del CDN) para abrir sin conexión. Primero la red; la copia si no hay red o tarda más de 3 s. Nunca guarda datos ni llamadas a la nube. |
| `public/js/state.js` | Forma de los datos, validación estricta (`checkedState`) y acceso por rutas. |
| `public/js/tasks.js` | Reglas de tareas del día y de la semana. Sin DOM (se prueba aislado). |
| `public/js/rituals.js` | Empieza/Cierra tu día y revisión semanal. |
| `public/js/habits.js` | Hábitos, rachas y constancia. |
| `public/js/interactions.js` | Eventos: acciones `data-a`, teclado, arrastrar, deslizar, hojas. |
| `public/js/sheets.js` | Hojas inferiores (menús, mover tarea, pendientes, hábitos, eventos, atajos). |
| `public/js/views/*.js` | Pantallas: `today.js` (Hoy), `week.js` (Plan: semana y mes), `habits.js`, `journal.js` (Diario), `notes.js` (editor de notas). |
| `public/js/ui.js` | Estado de la interfaz (no se guarda), avisos, tema. |
| `public/js/onboarding.js` | Recorrido guiado «Cómo funciona Focus» sobre la interfaz real (foco de luz y tarjeta) para cuentas nuevas; las pistas de una sola vez están en `tipCard` (`views/common.js`). |
| `public/js/back.js` | Volver deslizando desde el borde izquierdo (camino de vuelta y gesto). |
| `sql/01-schema.sql` | Base en Supabase: tabla `planner_states` (un JSON por usuario) y RPC `save_planner`. |
| `public/js/push.js` | Recordatorios: Ajustes › Recordatorios, suscripción Web Push y abrir la tarjeta al tocar la notificación. |
| `supabase/functions/send-reminders/index.ts` | Edge Function (un solo archivo): reglas, cifrado Web Push y envío; la llama pg_cron cada 5 min. |
| `sql/02-recordatorios.sql`, `sql/03-…` | Tablas `push_subscriptions` y `notification_log`, sus RPC, y el reloj (pg_cron). |
| `public/herramientas/claves.html` | Genera las claves VAPID y el `CRON_SECRET` en el navegador. |
| `marca/` | Logos, símbolo e íconos (SVG y PNG) y los scripts que los generan (`marca/herramientas/`). Guía en `docs/marca.md`. |

### Datos (`state.js`)

Un solo objeto JSON por usuario: `h` hábitos · `hl` registros de hábitos · `m` meses · `ev` eventos ·
`w` semanas (`a` foco de la semana, máx. 5; `b` «También esta semana», sin límite práctico: 100) · `d` días (`k` tareas: claves 0, 501,
502 = foco; 1…500 = resto; `i` intención, `g` gratitud, `r` reflexión, `mood`, `n`/`nRich` notas,
`closed`) · `cfg.notify`/`cfg.tz` recordatorios · `w.started`/`w.closed` intención y revisión de la semana terminadas · `nd` antigua lista «Algún día», retirada (se acepta y se pasa a hoy al abrir) · `cfg` preferencias. Cualquier campo nuevo debe validarse en
`checkedState` y tener prueba. Las preferencias de la cuenta van en `cfg`; lo que es solo del
dispositivo, en `localStorage`.

**Sin conexión** (`app.js`): el diario también se guarda en el dispositivo (`localStorage`,
`focus-local:<id>`: estado, revisión, operación pendiente y si hay cambios sin subir; y
`focus-last-user`). Al abrir se muestra al instante desde esa copia y después se pone al día: si
aquí hay cambios sin subir, se suben (si también cambió la nube, aparece el aviso de conflicto de
siempre, sin mezclar); si no, se toma la versión de la nube. Sin conexión se usa con normalidad
(«Sin conexión · se guardará al volver», punto amarillo en Ajustes) y lo pendiente se sube solo al
volver la conexión. Si recuperar la sesión tarda más de 3 s o no hay red, se abre con la última
cuenta de este dispositivo. Un dispositivo nuevo necesita conectarse una vez. Cerrar sesión borra
la copia; «Cargar la versión de la nube» (en un conflicto) también. La copia no está cifrada
(como la sesión de Supabase en el mismo dispositivo).

## Decisiones ya tomadas (no deshacer sin conversarlo)

**Navegación y cabeceras**
- Íconos de Mes y Semana: **calendario** (Mes, con los días como puntos) y **franja de días** (Semana,
  como la de Hoy): se distinguen por la forma. Antes: el mismo calendario con detalles distintos (no se
  diferenciaban), cuadrícula y tres columnas, y calendario con un 7; los fundadores eligieron este par.
- **Barra del celular: las cinco secciones juntas y del mismo tamaño** (Diario · Hábitos · Mes · Semana ·
  Hoy). Se probó el Diario aparte, a la izquierda, en un círculo solo con su ícono (como el buscador de
  Apple TV, para que la barra no se viera colapsada) y los fundadores lo descartaron: preferían la barra
  pareja. En el computador se funden en la lista de la barra lateral (`.nav-group` con `display: contents`).
- La sombra de la sección activa es **una sola pieza que se desliza** de una sección a otra, como en
  WhatsApp, también al pasar el pulgar por la barra (`placeTabPill` en `render.js`, `.tab-pill`).
- Pestañas (5): **Hoy, Semana, Mes, Hábitos, Diario**. Antes eran 4 con «Plan» y un selector «Semana |
  Mes»; se separaron para que cada horizonte de tiempo esté a un toque (el mes quedaba escondido).
  En el celular, de izquierda a derecha: Diario · Hábitos · Mes · Semana · Hoy (Hoy junto al
  pulgar; los horizontes juntos, del más cercano al más lejano; Diario y Hábitos se intercambiaron a
  pedido de los fundadores). En computador, de arriba abajo: Hoy, Semana, Mes, Diario, Hábitos. Internamente las pestañas son `today`, `week`, `month`, `habits`,
  `journal` (`TABS` en `render.js`; `planView`/`monthPage` en `views/week.js`); ya no existe `weekMode`.
  Al quitar el selector, Semana y Mes quedan con espacio libre bajo la fecha: los fundadores
  prefirieron mantener **la misma altura de cabecera en las cinco** antes que acortarla en esas dos.
  Antes: Hoy, Plan, Hábitos, Diario. En celular, barra inferior flotante **siempre del mismo
  tamaño**, con íconos y nombres, pegada abajo (sobre la raya de inicio del iPhone: unos 22 px del
  borde) para dejar más pantalla a la vista. Se probó achicarla al bajar (solo íconos, volvía a los 0,4 s) y
  se descartó: ganaba 25 px y generaba movimiento constante y casos raros. En computador, barra lateral,
  con «Ajustes» (tuerca y nombre) abajo, sobre «Atajos de teclado», como en Notion, Slack o Spotify; ahí
  la tuerca de la cabecera se oculta (sola arriba a la derecha se veía suelta). En el celular sigue la tuerca.
  Levemente translúcida (fondo al 74 % con desenfoque), como en Instagram, WhatsApp y Spotify.
- Punto de aviso en la barra de secciones (como WhatsApp): un punto verde/amarillo en Hoy de 5:00 a
  12:00 si «Empieza tu día» no está terminado (no aparece si la intención y la gratitud están
  apagadas en Ajustes; la misma ventana en que se abre solo) y desde las 19:00 si el día sigue sin
  cerrar (entre medio, nada, para que nunca signifique dos cosas a la vez); en Plan, cuando toca
  cerrar la semana (`reviewReminder`). No se quita hasta que se completa, aunque estés en esa
  sección (6 px, separado del ícono); se actualiza cada minuto (`navDots` en `render.js`,
  `dueRituals` en `ui.js`). La tarjeta que hay que llenar («Empieza tu día», «Cierra tu día» o
  «Revisión semanal») lleva el mismo punto sobre su ícono y se quita junto con el de la barra: al
  terminarla, no al empezar a escribir (si no, la barra seguiría con punto sin saber por qué). Es
  para guiar, no para presionar: sin rojo, sin números y sin insistir más con las horas.
- Deslizar una tarea a la izquierda (solo con el dedo) muestra sus acciones rápidas: «Mañana» (u
  «Hoy» si es de un día pasado, o el día siguiente con su fecha) y «Eliminar»; en Plan, «Próxima» (o
  «Esta semana») y «Eliminar». Una tarea hecha solo muestra «Eliminar». Pasada la mitad queda
  abierta; tocar fuera la cierra. Usa las mismas acciones del menú ⋯ (`swipeRows`).
- Todas las cabeceras: título grande arriba, el periodo en negrita debajo y **el borde inferior
  a la misma altura en las cinco pantallas** (`min-height` de `.sticky-head`). Sin línea separadora:
  el fondo translúcido se difumina hacia abajo (como Instagram, WhatsApp, Spotify). Cualquier cambio en
  una cabecera debe mantener esa altura (medir con texto normal y «Texto más grande»).
- Deslizar para cambiar de periodo (`swipeZones` en `interactions.js`): cuando el gesto empieza más
  horizontal que vertical se le pide al navegador que no desplace la página (en el iPhone, desviar un
  poco el dedo cortaba el gesto y la semana volvía a su lugar); si igual se corta, vale hasta donde llegó
  el dedo. Deslizar otra vez antes de que termine la animación completa la anterior al instante.
- Hoy: franja de días que se desliza; en celular asoman cortados el domingo anterior y el lunes
  siguiente: tocarlos abre **ese mismo día** (el domingo anterior o el lunes siguiente: un paso
  continuo, no de lunes a lunes). Al cambiar de semana deslizando o con las flechas se abre el lunes
  (u hoy si es la actual).
- Plan abre en lo último que elegiste (Semana o Mes), guardado en el dispositivo
  (`localStorage['focus-plan-mode']`, como la apariencia). Los avisos que llevan a la revisión o a
  «Lo mejor del mes» abren la vista que corresponde sin cambiar ese recuerdo.
- Plan y Diario: flechas con recuadro fijas a la derecha de la fila de fechas; también se deslizan.
  Títulos relativos («Esta semana», «Semana pasada», «Hace 2 semanas», «Mes pasado»…). La semana se
  escribe con el mes completo («30 de noviembre al 6 de diciembre»).
- Volver al presente: un solo botón (`#back-now`) y una sola acción en Hoy, Plan y Diario, solo
  cuando se mira otro periodo. Siempre en el color de acción (verde en claro, amarillo en oscuro) y
  con la flecha curva (reflejada si el presente queda adelante) y **el nombre de lo que se recupera**:
  «Hoy» en Hoy, «Esta semana» en Semana y «Este mes» en Mes y Diario (antes decía «Hoy» en todas, como
  en los calendarios del iPhone y de Google; los fundadores prefirieron el nombre de cada una). El
  nombre completo («Volver a esta semana») va como etiqueta accesible. Se descartaron «Ir a hoy» (no
  gustó) y «Volver a hoy» visible (largo; la flecha ya dice «volver»). De noche, si «¿Qué día quieres
  organizar?» está a la vista estando en mañana, la burbuja no aparece: la tarjeta ya ofrece «Hoy». **Dos lugares, sin ajuste: se cambia arrastrándolo** (como el video flotante del
  iPhone): **arriba a la derecha**, como burbuja colgando justo bajo la cabecera fija (por defecto) o
  **abajo a la derecha**, sobre la barra de secciones. Se arrastra hacia arriba o abajo y al soltarlo
  pasa a la otra esquina si se movió unos 90 px (o se soltó en la otra mitad). Sin espera previa: el
  botón no desplaza la página (`touch-action: none`) y un toque sigue volviendo a hoy (`backNowDrag` en
  `interactions.js`; `cfg.backNow = 'bottom'`; `data-backnow`; `drawBackNow` en `render.js`). Primero
  pedía mantenerlo presionado 0,4 s y costaba demasiado. Arriba estuvo un tiempo dentro de la fila de
  la fecha (en la cabecera); los fundadores lo prefieren bajo la cabecera, aunque roce la esquina de
  la frase del día. Antes era Ajustes › «Botón para volver a hoy» con tres opciones; se retiraron la
  burbuja abajo al centro (pasa a abajo a la derecha), un ícono con el número de hoy y una píldora
  centrada arriba. El problema original: la burbuja colgaba bajo la cabecera a
  la derecha, justo en la esquina de la frase del día, y parecía un «volver a la frase de hoy».
  Se descartó un costado de la pantalla: choca con el gesto de volver desde el borde y con los ⋯.
- En el celular la cabecera va **fija a la pantalla** (`position: fixed`), con un espacio de su alto
  bajo ella (`--head-h`, `fitHead` en `render.js`): en el rebote del iPhone al tirar hacia abajo
  desde arriba, la cabecera queda quieta y se estira el espacio entre ella y el contenido, como en
  Instagram, WhatsApp y Spotify (antes rebotaba toda la página y el vacío quedaba sobre la cabecera).
  En computador sigue «pegada» (`sticky`). Es translúcida: el contenido se ve desenfocado al pasar
  por debajo, como en la barra de secciones (`backdrop-filter`, fondo al 68 %: con 86 % no se notaba).
- Deslizar el pulgar por la barra de secciones (celular, como Instagram o Spotify): al pasar sobre
  otra sección se abre ahí mismo, sin levantar el dedo. Un toque simple funciona como siempre; al
  terminar un deslizamiento no se cuenta como toque (si no, la sección activa subiría al inicio)
  (`tabSlide` en `interactions.js`).
- Volver deslizando desde el borde izquierdo (como en el iPhone, `back.js`): al entrar a algo desde
  otra pantalla (un día desde Plan, Hábitos o el Diario; «Ver todo»; los avisos que llevan a Plan;
  «Cerrarlo» de ayer) se anota dónde estabas, y arrastrar desde el borde te devuelve ahí, en el mismo
  punto de la página. La pantalla sigue al dedo; pasado el 40 % (o con un movimiento rápido) vuelve.
  **No arranca sobre lo que se desliza para cambiar de periodo** (franja de días, calendario, cabecera
  de Semana, `[data-swipe]`): ahí deslizar a la derecha es «semana anterior»; antes, empezando cerca del
  borde, devolvía a la pantalla anterior (lo vieron los fundadores). Para volver desde ahí, la flecha ‹.
  Tocar la barra de secciones borra el camino de vuelta. Mientras haya a dónde volver, a la
  izquierda del título aparece una flecha «‹» en un círculo (como en Spotify) que hace lo mismo y
  sirve también con el mouse (`drawBackButton`); va dentro del título, así la cabecera no crece.
- Celebraciones sutiles (`celebrate.js`): al completar el foco del día o **el foco de la semana** (sobre
  la tarea que lo completó; antes la semana no lo tenía), marcar el último hábito que tocaba ese día, cerrar el día y cerrar la semana:
  un anillo que se cierra alrededor del ✓ de lo que se tocó y unos destellos breves (≈1 s). Sin sonido
  ni confeti; el aviso de texto de siempre se mantiene. La hoja de pendientes al cerrar el día
  espera a que termine. Se omite con «reducir movimiento» del sistema.
- Respuesta al tocar: filas y tarjetas que se tocan (cabeceras de rituales, días, resultados del
  Diario, menús, avisos, hábitos de Hoy) se oscurecen apenas al presionarlas.
- Atajos de computador: Mayús+↑/↓ (sin dar la vuelta en los extremos), N, ← →, H, Esc, ?. Se quitó 1–4.
- Cada sección y cada periodo (cada día en Hoy, cada semana o mes en Plan, cada mes en Diario)
  recuerdan dónde quedaste por 7 minutos: al volver a una sección, o a un día/semana/mes que viste
  hace poco (p. ej., ir a mañana y volver a hoy), apareces en ese punto. Un periodo que no habías
  abierto, o pasado ese tiempo, se ve desde el inicio; también si se abre un día desde Plan. Lo que
  no cambia el periodo (marcar una tarea, elegir un día del calendario del mes) deja la página
  donde está. Tocar la sección activa sube al inicio; en Hoy, si estás en otro día, vuelve a hoy
  (`rememberScroll`/`savedScroll` y `render` en `render.js`).
- Sin zoom en el celular. Sin barra de desplazamiento visible.

**Recorrido guiado (onboarding)**
- **Un recorrido por la app real, no una presentación aparte** (`onboarding.js`): la pantalla se atenúa,
  queda iluminado el elemento del que se habla (foco de luz: `.tour-hole`, con una sombra enorme) y una
  tarjeta breve flota a su lado con una flecha hacia él, sin taparlo (abajo, arriba o, junto a la barra
  lateral del computador, a la derecha; se reubica cada cuadro si la página se mueve). Lo iluminado es la
  interfaz de verdad: se toca, se escribe y se usa (lo escrito queda guardado). Si el paso pide una acción
  («Toca «Mes»»), un anillo amarillo late alrededor y el recorrido avanza solo al hacerla; si no, con
  «Siguiente». Pedido de los fundadores: el anterior explicaba qué se podía hacer, pero no enseñaba cómo.
- Orden (14 pasos contados, más bienvenida y final): **Bienvenida** (propósito; «Empezar el recorrido» o
  «Ahora no») → **Mes** (tocar la pestaña, el calendario, el foco del mes) → **Semana** (tocar la pestaña,
  el foco del mes sobre la semana, el foco de la semana) → **Hoy** (tocar la pestaña; tocar «Empieza tu
  día» y verlo abierto con intención y gratitud; las tareas, cuyo texto cambia según lo que la persona
  hace: escribir la primera → queda en foco ★ → elegir foco; «Cierra tu día») → **Hábitos** (tocar la
  pestaña y **crear el primer hábito de verdad** con «Crear un hábito» y sus ideas de un toque; creado, el
  texto pasa a «Márcalo cada día» sobre su tarjeta; al repetir el recorrido con hábitos, va directo a
  eso) → **Diario** (su pestaña, solo para mirar) → **final** («Listo. Tu día empieza ahora.», con «Recordármelo cada día» si el
  dispositivo permite recordatorios). Del mes al día, como baja el tiempo, para terminar en Hoy.
- Controles: «Anterior» (vuelve también de sección: si el paso pedía tocar una pestaña, regresa a la
  anterior), «Siguiente», «Saltar sección» (pasa a la siguiente; omitir una no impide seguir), la ✕ y
  Esc para cerrarlo en cualquier momento, y «3 de 14» con una barra de avance. Cerrar a mitad avisa
  «Puedes volver a verlo en Ajustes › «Cómo funciona Focus»».
- Durante el recorrido, fuera de lo iluminado nada responde (se intercepta en la captura de `window`,
  antes que la app) y no hay atajos de teclado; la página se puede desplazar. En los pasos de solo mirar
  (el foco del mes en Semana, «Cierra tu día», la pestaña del Diario) tampoco responde lo iluminado, para no
  salir del recorrido. Las hojas que se abran desde lo iluminado (un evento, el menú de una tarea, «Nuevo hábito»)
  funcionan encima. Si un elemento no está (p. ej., la intención y la gratitud apagadas), el paso se
  salta. Con el teclado del celular abierto sobre un campo iluminado, la tarjeta se aparta.
- Se abre sola la primera vez que se entra a una cuenta (después de la pantalla de carga) y se guarda
  **en la cuenta** (`cfg.welcomed`): no vuelve a aparecer en ningún dispositivo. Ajustes › «Cómo
  funciona Focus» (bajo «Sincronizar ahora») lo repite. Las cuentas que ya existían tienen `welcomed`.
- Lo demás se enseña **en su momento, una sola vez** (`tipCard` en `views/common.js`; «Entendido» la
  quita; vistas en `cfg.tips`): los gestos de las tareas (deslizar, mantener presionado, ⋯) bajo la lista
  de Hoy cuando ya hay tareas, y el Diario. Las pistas de Semana y Mes se dan por vistas al empezar el
  recorrido (ya las explica) y las pistas se ocultan mientras está abierto.
- Antes: «Vive tu primer día», cinco pantallas propias a pantalla completa (el ciclo, escribir la
  intención, tres tareas con ★, el mapa de secciones y el cierre); y antes, una hoja con las cuatro
  secciones y la elección de apariencia.

**Hoy**
- Orden en celular: frase del día (siempre visible) → avisos (ayer sin cerrar, pendientes, cerrar
  la semana, lo mejor del mes) →
  Empieza tu día → Tareas → Agenda → Hábitos → Cierra tu día → Notas. En pantalla amplia: frase y
  franja a todo el ancho; izquierda el recorrido del día, derecha hábitos, agenda y notas.
- Empieza tu día y Cierra tu día se ven iguales (mismo ícono y formato), también ya terminados.
  Se pueden escribir el mismo día o cualquier día pasado, sin límite de hora; terminados quedan
  para leer. Los días futuros, no. «Editar» (también en la intención y la revisión de la semana) es
  solo un modo de la pantalla (`U.editing`): lo terminado **sigue terminado**, se corrige y
  «Guardar» lo vuelve a dejar para leer. Lo escrito, para leer, va como texto sin el recuadro de fondo de los
  campos (`.ritual-read`): con recuadro parecía editable. El recuadro aparece solo con «Editar».
  «Editar» es un botón chico y discreto (borde fino, gris, sin subrayado) en la esquina derecha de la
  línea «✓ Cerraste el día…», que se alinea a la izquierda: se usa poco y no debe invitar a corregir.
  Igual en Hoy, la semana y el mes.
  **Punto final al leer** (`withPeriod` en `util.js`): lo escrito en Empieza/Cierra tu día, la intención
  y la revisión de la semana, el foco y lo mejor del mes (también en el Diario) se muestra con punto al
  final de cada línea que no lo tiene, para que se lea como algo terminado. Solo al mostrarlo: lo
  guardado no cambia y «Editar» muestra el texto tal cual. No se agrega si la línea ya termina en un
  signo (. ? ! … : ; , guion, paréntesis, comillas), un emoji o un enlace. Las notas y las tareas no lo
  llevan (son apuntes y nombres, no frases). Idea de los fundadores.
  Ese texto va justificado (bordes parejos), con guiones automáticos para que en el celular no
  queden espacios muy grandes entre palabras. Antes «Editar» reabría de verdad y, si uno salía sin
  volver a cerrar, el día quedaba abierto y pedía «Cerrar el día» otra vez.
- Al cerrar el día, la hoja «¿Pasas las pendientes a mañana?» (`carryOverSheet`) aparece solo al
  cerrar **hoy o ayer** (ayer: «Pasar a hoy»). Un día más antiguo se cierra sin preguntar: lo
  pendiente ya lo resuelve el aviso de Pendientes, y al corregir un día viejo desde el buscador
  volver a decidir sobre sus tareas molestaba. Se probó mostrar un día pasado escrito y sin cerrar
  solo para leer (sin «Cerrar el día») y se descartó: debe poder cerrarse.
- Al pasar a otro día (u otra semana en Plan), las tarjetas que estaban abiertas se pliegan y se
  sale del modo «Editar»: el periodo nuevo se ve como siempre (`U.foldsFor` en `render`).
- Semana: el foco del mes va arriba, sobre la intención: la bandera y «FOCO DE DICIEMBRE» como etiqueta
  (el mismo estilo que «FOCO DE LA SEMANA»: en tinta en claro, amarillo en oscuro) y **cada punto en su
  pastilla amarilla suave** (`.month-band`): se lee como un nivel más arriba del foco de la semana, sin
  sumar otra tarjeta. Tocarlo abre Mes en el foco. Antes era una línea gris («Foco del mes: …») y se
  perdía. Se probaron tres maquetas (franja con borde amarillo, pastillas y tarjeta amarilla); se aplicó
  primero la franja y los fundadores se quedaron con las pastillas. Muestra el foco **del mes en curso** (en la semana actual, el del
  mes de hoy: el 1 de diciembre ya es el de diciembre aunque la semana empiece en noviembre; en otras
  semanas, el del mes de su jueves, donde caen la mayoría de sus días). Si ese mes aún no tiene foco:
  «Aún no lo defines. Definirlo» (solo en la semana actual y las que
  vienen), y «Definirlo» abre Mes en ese campo (`monthfocus`). Antes se tomaba el mes del lunes y en una
  semana entre dos meses seguía mostrando el foco del mes anterior.
- Semana › **«Eventos de la semana»** (idea de los fundadores): bajo la intención y antes del foco, una
  línea por evento (punto del color de su área, «Mié 30», hora o «hasta el 2 ene» y nombre); primero se
  ve qué viene y después se eligen las prioridades. **Solo aparece si la semana tiene eventos.** Un evento
  de varios días va una vez (el día que empieza, o el lunes si viene de antes); los ya pasados, atenuados.
  Hasta 5 y «+N más» despliega el resto (`U.weekEvents`). Tocar uno abre su día (`weekEvents` en
  `views/week.js`). Se hizo porque en el celular los recuadros de «Tu semana día a día» no muestran los
  eventos; en el computador se repite con ellos y se dejó igual para que la semana sea la misma en ambos.
- Plan › Semana: «Intención de la semana» y «Revisión semanal» funcionan como «Empieza/Cierra tu
  día»: plegables con el mismo ícono y formato, botón «Listo, empezar la semana» / «Cerrar la
  semana», quedan para leer y «Editar» las reabre (`w.started` y `w.closed`). La revisión se puede
  cerrar cualquier día de su semana o después (antes solo desde el domingo); la intención, también
  de antemano para la semana siguiente.
- Revisión semanal: **tres** preguntas («¿Qué salió bien esta semana?», «¿Qué te quitó energía o
  foco?», «¿Qué cambias para la próxima semana?»); con una respuesta ya se puede
  cerrar. Las semanas con la 4.ª pregunta antigua escrita se muestran con las cuatro originales.
  Antes de preguntar **muestra la semana**: foco cumplido, días cerrados, % de hábitos y el foco
  con ✓. Se hizo porque los fundadores nunca la llenaban: pedía mucho y no devolvía nada. El foco que muestra **se puede marcar ahí mismo** (tocar la fila; la
  misma acción que en la lista, y el «3/5» se actualiza): al revisar es cuando uno ve lo que hizo y no
  marcó, y el círculo vacío invitaba a tocarlo. En una semana cerrada al registro (más de 7 días), solo se lee.
  **Revisar → planear** (idea de los fundadores: repartir la semana de una vez, dándole un día a cada
  tarea, organiza mejor que armar cada día por separado; se insta sin obligar). Cerrada la revisión, bajo
  la tarjeta plegada aparece **«Prepara la próxima semana»** (fechas · «anota lo que viene y dale un día
  a cada tarea»), en amarillo suave; si se cierra la de la semana pasada, «Prepara esta semana». Si esa
  semana ya tiene tareas con día, dice «Ver la próxima semana». Abre esa semana desde arriba con la ayuda
  «Organiza tu semana de una vez», que se va sola al darle día a la primera tarea (`planNext`, `planHint`
  en `views/week.js`; `U.planWeek`; acción `planweek`). Al cerrar, la página sube el botón sobre el aviso.
  Anotar directo en Hoy sigue igual de fácil. Otras ideas conversadas, aún sin hacer: aviso en Hoy el
  domingo y el lunes («Organiza tu semana: 4 tareas sin día»), «De tu semana, sin día» bajo las tareas de
  Hoy para traer una con un toque, y contar en Semana lo que falta repartir. No se pregunta
  por lo pendiente: eso ya lo resuelven Pendientes y «Pasar a esta semana».
- Recordatorios en Hoy (avisos, no notificaciones): cerrar la semana el domingo desde las 18:00
  hasta el lunes a mediodía (si no está cerrada) y «¿Qué fue lo mejor de noviembre?» el último día
  del mes desde las 18:00 hasta el día 2 (si está vacío). Llevan a Plan con la revisión abierta o
  al campo de «Lo mejor del mes» (`reviewReminder`/`monthReminder` en `rituals.js`).
- Usuario nuevo: los avisos de cerrar la semana y «Lo mejor del mes» solo aparecen si ese periodo
  tuvo uso (tareas, algo escrito o cerrado: `usedBetween` en `rituals.js`); antes, quien empezaba el
  1 de diciembre veía «¿Qué fue lo mejor de noviembre?». El **primer día** con la app «Empieza tu día»
  no se abre solo (queda plegado con su punto, `firstDay`): así se ve el día completo y las tareas
  quedan en la primera pantalla. Desde el segundo día, se abre en la mañana como siempre.
- Las tarjetas para llenar (Empieza/Cierra tu día, Intención y Revisión de la semana) **no dicen cuánto
  toman** («· 1 minuto», «· 2 minutos»), tampoco el aviso de cerrar la semana: los fundadores vieron que
  se leía como el tiempo que queda para completarlas.
- Rituales en primer plano (Empieza/Cierra tu día, Intención/Revisión de la semana): al abrirlos
  (o «Editar») la página los sube hasta quedar justo bajo la cabecera, el resto se atenúa y los
  otros rituales se pliegan; si están al final, se agrega espacio abajo para que suban. La
  apertura automática de la mañana o la noche no atenúa nada (`focusRitual`). Si la burbuja «Hoy» cuelga bajo la
  cabecera (mirando otro día), la tarjeta queda bajo la burbuja para que no le tape la flecha. El aviso
  «Ayer quedó sin cerrar» › «Cerrarlo» abre ayer con «Cierra tu día» abierto y a la vista (antes el
  cambio de día lo volvía a plegar y solo se veía el inicio de ayer: `U.foldsFor` en `closeyesterday`). **Lo atenuado no
  responde** (se puede desplazar, pero no marcar un hábito ni abrir nada) y **tocar fuera de la
  tarjeta la cierra**; la cabecera y la barra de secciones siguen funcionando (`ritualOutside` en
  `interactions.js`). Antes se podía marcar un hábito atenuado sin darse cuenta.
- Notas en modo enfoque: la tarjeta de Hoy muestra el comienzo de lo escrito y abre una ventana
  flotante con bordes redondeados que no ocupa toda la pantalla (en el celular, arriba y con margen
  a los lados; en computador, centrada), con la barra de formato arriba y el espacio para escribir.
  Arriba a la derecha, el basurero y «Guardar» (✓, en verde), que reemplazó a la ✕ (confundía:
  ¿descarta?) y al «Guardar» de abajo; no «Listo»: sonaba a terminado. Sin texto de instrucciones. Con el teclado del celular abierto, la
  ventana **no se mueve**: el teclado queda encima de su parte de abajo y la línea en que se escribe
  se mantiene a la vista. La ventana sigue a la pantalla visible (`--vv-top`): aunque el iPhone
  desplace la vista al escribir, el título y la barra de formato quedan siempre arriba. Se probó
  una ventana más baja, del alto justo para quedar sobre el teclado (quieta), y los fundadores
  prefirieron esta, más alta. Se probó una hoja a pantalla completa y achicarla sobre el teclado, y no
  gustaron (`notesSheet` en `sheets.js`). Vacía, se abre lista para escribir; con texto, para leer.
  Basurero junto a «Guardar» (solo con algo escrito) para empezarla de cero: borra al instante con
  «Nota borrada · Deshacer», sin confirmación (las confirmaciones se aceptan por reflejo).
- «¿Qué día quieres organizar? Hoy | Mañana»: **opción de Ajustes, apagada por defecto** (Qué ver en
  «Hoy» › «Ofrecer organizar mañana», con «Desde las» 12:00–23:00; 18:00 si no se elige). Encendida, de
  noche aparece sobre la frase del día; si se elige «Mañana», la app vuelve a abrir en mañana hasta la
  medianoche (en el dispositivo). `cfg.today.tomorrow === true`, `cfg.planHour`; `tomorrowCard`,
  `planningTime`, `openOnPlannedDay` en `ui.js`; `planSwitch` en `views/today.js`.
  **De madrugada (0:00 a 4:00) la misma tarjeta ofrece «Ayer | Hoy»** (sin ajuste propio: va con la
  misma opción): muchas veces se cierra el día que terminó, o se sigue organizando, pasada la
  medianoche. Elegido «Ayer», la app vuelve a abrir en ayer hasta las 4:00 (`lateNight`, `planOther`,
  `LATE_END`). Idea de los fundadores; hasta las 4:00 cubre a quien se acuesta tarde sin que a las
  6:00 la app siga ofreciendo el día anterior. Se había quitado por
  repetir la franja de días y el botón «Hoy»; los fundadores la pidieron de vuelta como opción.
- Tareas hechas bajan al final de su grupo (también las del foco; se probó subirlas y se descartó),
  como en Microsoft To Do, Google Tasks o TickTick: al marcarla se tacha, **espera ~1 s en su lugar**
  (se ve el ✓ y se puede desmarcar) y **baja con una animación** (`U.settling`, `settle`,
  `renderMoving`). Al desmarcarla vuelve a su lugar. Igual en Plan › Semana. Se probó dejarlas quietas
  hasta volver a la sección y a uno de los fundadores no le gustó: el orden cambiaba cuando ya no se
  estaba mirando, y ninguna app conocida lo hace así. No se esconden (como Todoist): lo hecho es
  registro del día.
- Menú de tarea: «Pasar a mañana» solo si el destino es mañana; en otro día, «Pasar al día
  siguiente» con la fecha debajo. «Pasar a otro día» (antes «Elegir cuándo», muy abstracto) abre la hoja «¿Cuándo?»: días, «Esta semana (sin día)» y
  «Próxima semana (sin día)» (siempre relativas a hoy). Al final, plegado, el enlace «Otra fecha…» (campo
  de fecha + «Mover»): se usa poco (posponer más de dos semanas es raro) y antes ocupaba mucho. Sin «Poner en foco»: para eso está la
  estrella.
- Foco vacío: «Marca con ★ hasta tres tareas prioritarias: las que más importa sacar adelante hoy»
  (antes «…que harían de este un buen día»: el foco es prioridad, no bienestar).
- Tarea hecha: queda como registro. No se renombra (para corregirla, se desmarca). Si era del foco
  conserva la estrella y se puede tocar para **sacarla del foco** (corregir o liberar el lugar para
  otra prioridad; antes había que desmarcarla primero); si no era del foco, no tiene estrella y no
  puede entrar al foco ya hecha (sería contar como foco cumplido algo no elegido antes). El menú ⋯ ofrece
  «Repetir mañana» (u «Hoy» si es de un día pasado, o el día siguiente con su fecha) y «Eliminar».
  Repetir crea una copia pendiente y suelta (sin vínculo a la semana); si era del foco entra al foco
  de ese día, y si ya tiene tres, al resto con aviso (`repeatTask`). Se había descartado y los
  fundadores lo pidieron de vuelta. **También las pendientes** ofrecen «Repetir mañana» (entre «Pasar a
  otro día» y «Eliminar»): copia pendiente al día siguiente y la original se queda (ícono de repetir). En Plan, igual: una tarea semanal hecha no
  se renombra ni se lleva a días (las letras quedan solo para ver cuándo se hizo) y su menú ofrece
  solo «Eliminar».
- Saludo de Hoy: «Buenos días» hasta las 12:00, «Buenas tardes» hasta las 20:00 y «Buenas noches»
  después (y antes de las 6:00). Con la app abierta cambia solo al pasar la hora (`refreshGreeting`).
- Fecha de Hoy sin coma: «Martes 24 de noviembre». Notas de hoy se titulan «Notas de hoy»; las de
  otro día, «Notas · Martes 24».
- Frase del día alineada a la izquierda, con «— Autor» debajo y las comillas decorativas arriba a la
  derecha (en computador, frase y autor en una línea, también con las comillas). Se probó centrada y sin guion, y se descartó.
- Repertorio de la frase del día (`quotes.js`): **107 frases**, en español (`QUOTES`) e inglés
  (`QUOTES_EN`) alineadas por posición; `quoteFor` las recorre todas antes de repetir. A las 40
  originales se sumaron 67 elegidas con los fundadores (diciembre de 2026): sobre todo Ryan Holiday
  (23), estoicos (Séneca, Marco Aurelio, Epicteto, Musonio Rufo, Zenón), Mark Manson (11, sin
  groserías), James Clear, Frankl y Emerson. Regla: **cada frase verificada** con su texto exacto en
  inglés y su autor real en Goodreads o Wikiquote (nada de memoria; de Wikiquote nunca las secciones
  «Misattributed»/«Disputed»; de Holiday solo sus palabras, no cuando cita a otros). Algunas son un
  recorte exacto del original. El español es traducción propia, natural, de menos de ~140
  caracteres. El orden es al azar (fijo): un autor no vuelve a aparecer en los 3 días siguientes
  (tampoco al volver a empezar la lista) y Holiday y Manson nunca van en días seguidos; lo comprueba
  una prueba. Al sumar frases, mantener esa regla (con 23 de Holiday en 107 queda poco margen). Dos frases de Holiday que propusieron los fundadores («la repetición lleva a la
  confianza…», «cuando obras por miedo… jamás irás primero») no se pudieron verificar y quedaron fuera.
- Opción «Frase en días futuros» (encendida por defecto).
- **Registro cerrado a los 7 días** (`isLockedDay`/`isLockedWeek` en `rituals.js`): un día de hace más
  de 7 días ya es parte del registro. Se lee, y lo escrito (Empieza/Cierra tu día, ánimo y Notas) se
  puede corregir, pero sus tareas (añadir, marcar, renombrar, estrella, eliminar, reordenar), eventos
  y hábitos ya no cambian: así las rachas, la constancia y la revisión muestran lo que de verdad pasó.
  Lo pendiente sí se puede sacar de ahí (⋯ o deslizar: «Pasar a hoy», «Pasar a esta semana», «Dejar
  en su día»). Arriba aparece «Este día ya es parte de tu registro…», sin candados ni errores. Una
  semana queda igual cuando terminó hace más de 7 días (sus tareas solo se pasan a esta semana; la
  intención y la revisión siguen editables). 7 días cubren los olvidos reales y el ciclo de la
  revisión semanal. Antes no había ningún bloqueo («sin limitantes»); los fundadores lo pidieron al
  crecer el uso. Dentro de esos 7 días, los días y semanas pasados se editan igual que los actuales;
  en un día pasado el menú ofrece primero «Pasar a hoy»; en una semana pasada, «Pasar a esta semana».
- Pendientes y cerrar el día: **la lista de siempre** (ventana centrada, tareas agrupadas por día).
  **Tocar el círculo es «ya la hice»**: queda hecha en su día (muchas veces se hizo y no se marcó;
  vale también para días de hace más de 7, porque registrar lo que pasó es el sentido del registro).
  **⋯ por tarea** abre dos opciones según el caso («Pasar a esta semana» · «Ya no la haré»; fin de
  semana: «Pasar a hoy» · «Ya no la haré»; al cerrar un viernes o sábado: «Pasar a mañana»; domingo:
  «Pasar a la próxima semana»), y lo elegido se ve como etiqueta junto al nombre («→ Esta semana»);
  tocarlo de nuevo lo quita. Lo que no se toca va con **el botón grande, que dice lo que hará**:
  Pendientes «Pasar las 3 a hoy» (fin de semana, «al lunes»); cerrar el día «Pasar las 2 a mañana»
  (viernes y sábado, «al lunes»; al cerrar ayer, «a hoy»); con algo ya marcado, «Pasar las 2 que
  quedan a hoy», y «Listo» si ya se decidió todo. Debajo, **«Decidir después»** (al cerrar el día,
  «Decidir mañana») aplica solo lo marcado y deja el resto pendiente. Aviso con resumen y Deshacer
  («1 marcada como hecha · 1 a hoy»). `pickRow`, `overdueSheet`, `carryOverSheet`, `sheetPlan` en
  `sheets.js`; `settleOverdue` (con `to: 'done'`) en `tasks.js`. Antes había un selector por tarea
  «Hoy · Esta semana · En su día»: no decía qué pasaba, «En su día» era lenguaje interno y no había
  forma de decir que ya se hizo. Lo pendiente de más de 21 días queda solo en su día al abrir la app
  (con un aviso).

- Fin de semana → lunes: al cerrar el día un **viernes o sábado**, el botón grande pasa lo pendiente
  al lunes; en **sábado y domingo**, Pendientes también («Pasar las 3 al lunes»), con «Pasar a hoy» en
  ⋯ (`isWeekend`, `nextMonday`, `offerMonday`). Pensado para lo del trabajo que queda del viernes.

**Horizontes: un día o esta semana**
- Todo responde a «¿cuándo?»: un día o la semana (sin día). «Objetivo» no es un lugar: es una forma
  de tarea dentro de la semana. Una tarea del día pasa a su semana (o a la actual si ya pasó; las
  del foco van al foco de la semana si cabe). Si era la copia de una tarea de esa misma semana,
  solo se quita del día y la semanal queda pendiente (`moved`).
- Se probó una lista «Sin fecha» / «Algún día» y se retiró: confundía (tres lugares parecidos) y
  se volvía un cajón de olvido. Lo que no es de esta semana, se suelta o se anota cuando toque.

**Tareas semanales**
- Límites: la semana es espejo del día. El foco prioriza y tiene tope (día 3, semana 5); el resto no
  (día y «También esta semana» sin límite práctico). Se discutió quitar el tope del foco semanal
  («3 por día × 7 = 21») y se descartó: el foco de la semana es un nivel más arriba que el del día
  y sin tope deja de ser foco. Con el foco lleno, su campo se cambia por «Foco completo. Lo demás
  va en «También esta semana»», y lo que llegue igual va a «También» con un aviso (`WEEK_MAX`).
- Una tarea semanal programada en varios días crea una copia independiente por día: marcar un día
  no marca los demás; la semanal queda hecha cuando todas lo están (o al marcarla en Plan, que
  marca todas). Un día nunca tiene dos copias de la misma tarea semanal: al pasarla a un día que ya
  la tiene, queda una sola. Plan muestra ✓ en los días hechos y el avance («2/5»).
  Si una copia pendiente sale de su semana (a un día de otra semana), la semanal guarda
  `moved` y ya no se marca hecha sola; marcarla en Plan o volver a programarla en su semana lo quita.
- Renombrar: el nombre es uno solo. Cambiarlo en un día lo cambia en Plan y en los demás días donde
  está; cambiarlo en Plan, en todos sus días. El vínculo no se corta (antes sí, y la semana dejaba de
  contar ese día). Mientras el campo queda vacío no se propaga (`renameLinked`).
- Eliminar: una copia borrada en el día no toca la semana; borrar la tarea en Plan la quita también
  de los días donde está pendiente (las hechas quedan como registro, sueltas), con aviso «… y de N
  días» y deshacer (`deleteWeekTask`). Misma regla que «Convertir en objetivo» y «Pasar a la próxima».
- Ayudas en Plan › Semana: «Toca las letras bajo cada tarea para llevarla a un día.» va bajo la
  primera lista con tareas que tengan letras; bajo «Tu semana día a día» solo «Toca un día para abrirlo.».
- Objetivo (sin días): opción del menú ⋯ de una tarea semanal («Convertir en objetivo» / «Quitar
  objetivo», debajo de la opción de foco). Guarda `goal`, oculta las letras de los días y muestra
  la marca «Objetivo» como etiqueta verde en mayúsculas con bandera (estilo «EN FOCO», sin fondo para que no parezca botón); se marca a
  mano. Al convertirla se quitan sus copias pendientes de los días (las hechas quedan, sueltas) y
  se puede deshacer. Sigue siendo objetivo al pasar a otra semana. Una tarea semanal **ya hecha**
  también se puede marcar como objetivo (o dejar de serlo) desde ⋯, además de eliminarla. Idea para después: mostrar los
  objetivos en «Empieza tu día» o en la revisión semanal para que no se olviden.

**Eventos**
- Áreas de los eventos: **«Vida social»** (antes «Relaciones»; el nombre cambia también en los hábitos,
  es la misma lista) va **primera** al crear o editar un evento (`EVENT_ORDER` en `categories.js`); en
  los hábitos el orden sigue igual (`CATEGORY_ORDER`). El índice guardado (5) no cambia.
- El formulario de evento tiene un campo «Día» que viene con el día que se tocó y se puede cambiar
  al crear o al editar (pasar un evento a otro día sin borrarlo). Si tiene «Hasta», se corre igual
  y conserva la duración (`putEvent`/`shiftEnd` en `events.js`). En Mes queda elegido el día nuevo.
  Se descartó arrastrar eventos en el calendario del celular (celdas chicas, choca con deslizar).
- Plan › Mes: el calendario queda a 20 px de la cabecera fija (igual que la frase del día en Hoy).
  «Foco del mes» y «Lo mejor del mes» muestran sus tres campos de una vez, con el mismo estilo que
  los campos de la intención y la revisión de la semana (fondo hundido, bordes redondeados, letra normal).
  Vacíos, muestran solo una línea y «Completar», que abre los tres campos. Como ellas, se cierran
  con «Listo» (pide algo escrito) y quedan para leer con «✓ Definiste el foco del mes · Editar»;
  «Editar» los abre con «Guardar» (`m[mes].closed = { p, h }`, `finishMonth`). «Listo»/«Guardar» es el
  mismo botón ancho de Empieza/Cierra tu día y de la semana (se probó uno chico y no era uniforme).
  Abiertos con «Completar» o «Editar», una ✕ a la izquierda sale sin guardar y deja todo como estaba
  (`U.monthSnap`, `monthcancel`): sin ella, quien abría solo para mirar no podía salir.
- Mes: **mantener presionado un día** (~0,45 s) abre «Nuevo evento» en ese día, como en los calendarios
  del celular; un toque solo lo elige y moverse antes cancela (`calendarPress` en `interactions.js`).
  Bajo el calendario, **«+ Evento» va a la izquierda** y «Abrir día» a la derecha (el evento se usa más).
- Calendario del mes: arriba, dentro de la tarjeta, el mes en mayúsculas grande y centrado («NOVIEMBRE
  2026»); se desliza con el mes. Los días con eventos llevan puntos de 6 px (uno por evento, hasta 3, del color
  de su área); el número va normal (se probó en negrita y se descartó: bastan los puntos). Se probó teñir el día, franjas para eventos de varios días y
  una vista «Ampliar» con los nombres en cada día, y los fundadores lo descartaron: vuelven los puntos.

**Hábitos y Diario**
- Diario › Escritos: buscador arriba («Buscar en tu diario»). Desde 2 letras busca en todo lo escrito
  (intención, gratitud, reflexión y notas), en cualquier mes, sin importar tildes ni mayúsculas;
  resalta lo encontrado y muestra la fecha completa. La búsqueda no se guarda (`journalEntries`).
  Cada resultado muestra solo los campos donde está lo buscado, con el fragmento que lo contiene
  («…decidí **soltar** el control…», `snippet`), para que la palabra siempre se vea aunque esté al
  final de una nota larga. Hasta 60 resultados, con «Mostrando los 60 más recientes de N». No busca
  en lo escrito en Plan (intención/revisión de la semana, foco y lo mejor del mes): quedó pendiente.
  Tocar un resultado abre el día en la tarjeta donde está lo buscado (intención o gratitud →
  Empieza tu día; reflexión → Cierra tu día; notas → la tarjeta de Notas), a la vista y para leer.
- Ideas de hábitos: en «Nuevo hábito», bajo el nombre, «¿Sin ideas? Ver hábitos para empezar»
  despliega unas 22 ideas en cuatro grupos (Cuerpo, Mente, Descanso y pantallas, Orden y personas;
  `habitIdeas.js`). Elegir una rellena nombre, frecuencia y área, que se pueden ajustar antes de
  crear. No se muestran las que ya son hábitos. Al crear en el celular no se abre el teclado solo,
  para que se vean las ideas.
- Vacíos del primer uso (sin hábitos, en Hábitos y en la tarjeta de Hoy; Diario sin nada escrito
  nunca): ícono suave en un círculo, título, invitación y botón (`emptyState` en `common.js`). Los
  vacíos de todos los días (Agenda, Notas, un mes sin escritos) siguen en una línea: una tarjeta
  grande que aparece a diario se vuelve ruido.
- Hábitos en Hoy: siempre en el **orden de la sección Hábitos**, marcados o no (ese orden lo elige la
  persona, p. ej., de la mañana a la noche, y es parte de su rutina; así lo hacen Streaks o Loop). Se
  probó juntar los marcados al final y se descartó.
- Hábitos: franja de la semana con un anillo de avance por día; tarjetas con ⋯ arriba y la racha
  abajo. El orden se cambia **solo** desde «Reordenar» (bajo la cabecera, con 2+ hábitos; ícono ≡):
  una ventana centrada (como Notas, `center-sheet`) con una fila compacta por hábito (color, nombre,
  ≡). Se arrastra la fila y las demás se corren en vivo para hacerle espacio (como la app Bolsa), sin
  flechas. El orden es un borrador que queda fijo al tocar ✓ arriba a la derecha (no hay ✕); cerrar
  de otra forma no cambia nada. Las tarjetas ya no se arrastran (`habitOrderSheet`, `orderDrag`). Cambiar la frecuencia guarda la anterior en `h.past` para no reescribir la racha ni la
  constancia pasadas; si cambia el tipo (días ↔ veces por semana), la racha cuenta desde el cambio. Diario: pestañas «Resumen | Escritos». Con código, el Diario muestra solo el teclado
  (sin cabecera). El código es un candado en pantalla, **no cifra** (los datos son legibles en
  Supabase); si se promete privacidad real, hay que cifrar.

**Estilo**
- Estrellas del foco: **amarillas y sólidas, sin borde**, en claro y en oscuro (relleno y contorno del
  mismo color). Se probó un borde de tinta en claro por contraste y no gustó: se veía feo e incoherente
  con el oscuro; rellena, el amarillo se distingue bien sobre el papel. «EN FOCO» sigue en tinta.
- **Teclado del celular**: al enfocar un campo y cada vez que el teclado cambia el alto visible, la
  página sube lo justo para que el campo quede sobre el teclado y bajo la cabecera; mientras está
  abierto se agrega su alto como espacio al final (`--kb-room`), para que los campos de abajo del todo
  (p. ej., «Lo mejor del mes») también puedan subir (`keepFieldVisible` en `interactions.js`). Las
  ventanas (hojas) tienen su propio ajuste.
  Al cerrarse el teclado, si el iPhone deja la vista corrida (la cabecera fuera de la pantalla y la barra
  de secciones a media altura, visto por los fundadores en diciembre de 2026), la página se lleva a lo
  que se está viendo y la vista vuelve a alinearse (`realign`: `visualViewport.offsetTop` > 0 sin
  teclado; también al volver a la app y cuando la página queda quieta tras desplazarla, nunca con el dedo
  encima). Volvió a pasar estando abajo del todo: la vista quedaba más allá del final de la página (el
  espacio del teclado ya quitado) y no había hacia dónde moverla. Por eso: al cerrarse el teclado, primero
  se lleva la página al nuevo final y después se quita `--kb-room`; y si igual queda corrida al final, se
  agrega abajo el espacio que falta (`--vv-spare`, que se quita cuando deja de verse). Una corrección por
  vez, para que la página no crezca sin fin si el navegador no responde. **Nunca durante el rebote del iPhone** (arriba o abajo
  del todo) ni mientras la página sigue deslizándose tras soltar el dedo (600 ms): frenaría el rebote en
  seco (los fundadores notaron el final de la página «de golpe», sin la elasticidad de Spotify). La app no
  apaga el rebote (`overscroll-behavior` solo en el editor de notas).
- **Enter**: en una tarea (día o semana) termina de escribir y sale del campo. En lo que se escribe en
  los rituales pasa al campo siguiente solo en el celular (la tecla dice «Siguiente»); en el
  computador también solo termina (saltar al elemento siguiente molestaba). Mayús+Enter salta de línea.
- Ajustes: arriba, a la vista, lo corto (Idioma, Apariencia, Tamaño del texto: selectores).
  Lo largo va en **filas plegables** que muestran lo elegido a la derecha («Tipografía · Actual ›»):
  Qué ver en «Hoy» («6 de 7»), Recordatorios («8:00 · 21:00» o
  «Apagados»), Privacidad y Tus datos (`<details class="fold">`; el valor se pone en `drawSettings` y
  en `drawNotify`). Ajustes se abre siempre con todo plegado. Antes medía unos 2.500 px en el celular.
- Apariencia (Automática / Clara / Oscura): es **de cada dispositivo** (`localStorage`), no de la
  cuenta; por defecto «Automática», que sigue el modo claro u oscuro del celular o computador.
- Tareas **siempre como lista** (filas dentro de una tarjeta), en Hoy y Semana (`data-tasks="list"` en
  `<html>`, fijo en `render`). Se probaron «Píldoras» y «Tarjetas» (cada tarea su propia tarjeta), con
  una opción en Ajustes; los fundadores quitaron la opción y volvieron a la lista. Los estilos de
  tarjetas siguen en `styles.css` (`data-tasks="cards"`) por si se retoman; `cfg.taskStyle` antiguo se acepta.
- **Tipografía: Geométrica** (Outfit en todo, Newsreader en lo escrito; `data-type="geometric"` fijo en
  `render`). Los fundadores la eligieron entre cinco estilos que se probaron desde Ajustes (Actual,
  Editorial, Geométrica, Contemporánea y Clásica estoica); la opción se quitó. Los bloques de los otros
  estilos siguen en `styles.css` (`data-type`) por si se retoman; `cfg.typeStyle` antiguo se acepta.
- Tareas (del día y de la semana) y hábitos en MAYÚSCULAS del mismo tamaño que las etiquetas
  («TAREAS», 12 px), sin negrita y en color de tinta, para que todo se vea uniforme (decisión de los
  fundadores tras probar versalitas, mayúsculas más grandes y minúsculas). Se guardan tal como se
  escriben (`text-transform`); «Añadir tarea» se ve en texto normal.
- Paleta: **tres colores por modo, y el claro es el inverso del oscuro**: fondo, tinta y el MISMO
  amarillo (`#F2C94C`). Nada de mostaza ni amarillo oscuro (se probaron `#8A6212` y `#806300` y los
  fundadores los rechazaron: eran un cuarto color). El amarillo es **relleno** (botones con letra en
  tinta, casillas, día elegido, interruptores, puntos, estrella del foco con sin borde (sólida, como en oscuro), sección
  activa en un fondo amarillo suave, subrayado de «hoy» y de «a la vez.»). Lo que en oscuro es **texto o
  ícono amarillo, en claro va en tinta** (`--acc-fg`/`--gold-fg` = tinta): el amarillo como texto sobre
  papel no se lee (1,4:1). **Un solo estilo por modo, con el amarillo en ambos**: claro, «piedra» (gris frío
  sacado del tono del modo oscuro, tinta y amarillo; `data-accent="piedra"` fijo en `theme-init.js`) y
  oscuro (negro, tinta clara y amarillo). Se probaron dos por modo desde Ajustes (claro: Piedra y Pino,
  papel con verde pino; oscuro: Amarillo y Celeste `#8CC4E8`) y los fundadores se quedaron con el
  amarillo; la opción se quitó. «Papel» (papel cálido y amarillo) se había retirado antes. Los colores de las áreas (`--cat*`) y del
  ánimo son datos, no acento. Títulos, el periodo bajo el título y la franja de días de Hoy, nombres de tarjetas, títulos
  de hojas, cifras y los nombres de la barra de secciones en **Outfit** (la fuente del
  logo «focus», `--display`); la serif cursiva queda para lo que se lee con calma (frase del día, lo
  escrito en rituales y Diario, «a la vez.» del acceso). Las etiquetas («TAREAS», «AGENDA»…) siguen en
  la fuente del sistema, iguales a las tareas y hábitos en mayúsculas. Se probó a pedido de los fundadores y
  **puede que se vuelva a la serif en títulos** (la versión anterior, `--serif`): para volver, cambiar
  `--display` a `var(--serif)` y revisar pesos y tamaños en `styles.css`. Notas con editor propio (bloques, listas con «- »/«1. », título «# »).
  Enter solo salta de línea. Las notas se guardan al escribir.
- Teclado: la app **no cambia nada del teclado**; cada persona usa el suyo tal como lo tiene
  configurado en el celular (autocorrector, sugerencias, etc.). Se probó apagar las palabras
  sugeridas y el autocorrector (como Spotify), luego dejar solo el corrector ortográfico, y los
  fundadores prefirieron no intervenir. La barra ˄ ˅ OK sobre el teclado la pone Safari y no se puede
  quitar en la web: quitarla al llegar a la App Store (en Capacitor,
  `Keyboard.setAccessoryBarVisible({ isVisible: false })`).
- **Cómo se escribe el nombre** (en todo: textos de la app, avisos, notificaciones, documentos):
  **Focus**, con mayúscula inicial, como cualquier nombre propio; nunca «FOCUS» ni «focus» en un texto.
  En minúsculas solo dentro del logo dibujado. **estoico.** siempre en minúsculas y con su punto.
  Nombre completo: **Focus by estoico.** (ficha de tienda, manifiesto, pie de documentos). Donde se ve
  el nombre a secas (pestaña del navegador, pantalla de inicio, título de notificaciones): **Focus**.
- **Marca** (guía completa en `docs/marca.md`; archivos en `marca/`): **estoico.** es la marca madre
  (habrá más productos) y **Focus** es el producto, que va primero. Símbolo de Focus: **el anillo**, un
  círculo casi cerrado con el punto en la abertura (el día que se cierra; el punto es el de «estoico.»,
  y conversa con la celebración del anillo que se cierra). Logo: anillo + «focus» en minúsculas, en
  **Outfit liviana** (300, elegida entre unas 20 fuentes), y debajo, más chico, «by estoico.». Antes:
  «FOCUS» en mayúsculas con la imagen del logo antiguo (azul). «estoico.» va en Cormorant Garamond con
  **«estoi» suave y «co.» fuerte** (el énfasis en «co.», de *company*); el punto toma el color del
  producto que firma (en Focus, el amarillo, en claro y en oscuro) y va en tinta cuando estoico. va sola. Sin
  azul. Tres fondos: **papel, pino y noche**. Ícono de la app: por defecto papel en modo claro y noche en oscuro; Ajustes › «Ícono de la app» deja elegir Automático, Papel o Noche (se quitó Pino junto con el estilo pino; quien lo tenía pasa a Automático; de cada dispositivo, `localStorage['focus-icono']`; `storedIcon`/`appIcon` en `ui.js`; para verlo en el iPhone hay que volver a agregar la app a inicio)
  (`theme-init.js`, `applyTheme`). En la app el logo es HTML + SVG (`.brand`, tamaño con
  `--brand-size`), no imagen: sigue al tema solo. En los archivos de marca (`marca/`, íconos de la app) el punto también es
  el amarillo `#F2C94C` en los tres fondos (en pino era un dorado `#E2B567`, que se veía mostaza). Fuentes incluidas en `public/fonts/` porque la
  política de seguridad de `vercel.json` solo permite fuentes propias.
- **Pantalla de carga** (`#splash` y su estilo en `index.html`, `hideSplash` en `app.js`): al abrir, el
  fondo del tema y **el logo completo** al centro (el anillo y «focus», con «by estoico.» debajo, como en
  la barra lateral), con **una sola animación: el punto amarillo está quieto desde el inicio y el anillo
  crece a su alrededor hasta completar su recorrido** (≈1,1 s, una vez), como pidieron los fundadores.
  Antes: «focus» recogiéndose en «f» y volviendo a escribirse letra por letra (descartada), y antes aún
  el anillo de las celebraciones cerrándose alrededor de «focus.» (descartado). El largo del trazo va en
  medidas reales (sin `pathLength`, que Safari no respeta bien). Su estilo va **en línea
  en `index.html`** (`<style id="splash-css">`, con sus propios colores por tema y sus fuentes) y
  `styles.css` se carga **en el cuerpo, después del logo**: así el logo se dibuja apenas llega la página
  y no queda la pantalla en blanco mientras bajan los 115 KB de estilos. Queda al menos **1,8 s desde
  que empieza la animación** (no desde que se abrió la página): el anillo completo y un respiro. Luego se
  desvanece. Con «reducir movimiento», quieta. Si se cambian colores del tema, revisar también los de
  `#splash` en `index.html`.
  Abajo al centro, chico y quieto, **«Versión beta»** («Beta version» en inglés; `.splash-beta`), para la
  prueba con usuarios: quitarlo al salir de la beta. La bienvenida espera a que la pantalla de carga se
  desvanezca (`hideSplash` devuelve una promesa): como ventana modal quedaba encima y la tapaba.
- Se probó una foto de fondo en la pantalla de inicio del celular y se descartó.
- Se probó tapar la app con «Pon el celular en vertical» al girar el celular y se descartó: la app gira.

## Pendientes y criterios para lo que viene

- Ideas para reforzar «Focus» que los fundadores descartaron (no volver a proponerlas sin un motivo
  nuevo): elegir las 3 prioridades dentro de «Empieza tu día», mostrar «2 de 3 prioridades» al
  cerrar el día, preguntar qué sale del foco al marcar una cuarta estrella, una pantalla «Ahora»
  con una sola tarea y temporizador, y plegar las tareas que no son del foco. Sentían que
  entorpecían lo ya construido.

- Antes de la prueba con usuarios: definir una métrica de uso (p. ej., días cerrados por semana)
  sin leer contenido; rehacer la bienvenida para vivir un primer día; que la revisión semanal y el
  cierre del día **muestren** lo escrito antes de preguntar (hecho en la revisión semanal; falta el
  cierre del día).
- Recordatorios: **implementados** (Web Push; ver «Puesta en marcha» en `docs/notificaciones-push.md`).
  Empieza tu día 8:00, Cierra tu día 21:00 (solo si no se hizo) y «regreso amable» tras 3 días sin
  abrir (uno cada 14 días; mientras tanto no llegan los diarios). Para todos, sin admin. La función
  `supabase/functions/send-reminders/index.ts` es un solo archivo para pegar en el editor de
  Supabase; sus reglas (entre las marcas `NÚCLEO`) se prueban en `tests/reminders.test.js`.
  Lo siguiente: medir aperturas (`notification_log`) antes de sumar eventos o la revisión semanal.
  Plan completo paso a paso (Web Push + Supabase: VAPID, tablas, service worker, Edge Function,
  pg_cron, reglas por usuario, anti-molestia e ideas priorizadas) en `docs/notificaciones-push.md`.
- Hecho: la app abre y se usa sin conexión (ver «Sin conexión» en Datos).
- Datos del usuario (nombre): tabla `profiles` nueva con un `sql/02-…sql` aditivo; no reejecutar
  `01-schema.sql`.
- Agenda y «Foco/Lo mejor del mes» son candidatos a simplificar si en la prueba nadie los usa.
