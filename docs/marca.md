# Marca: Focus by estoico.

## Arquitectura

- **estoico.** es la marca madre: la empresa y el sello de todos los productos que vengan.
- **Focus** es el primer producto (esta app) y es lo que se muestra primero. estoico. firma debajo:
  «focus / by estoico.».
- Cada producto futuro tendrá su propio símbolo y su color de punto; estoico. se mantiene igual.

## Cómo se escribe

| Dónde | Se escribe |
|---|---|
| En cualquier texto (app, avisos, notificaciones, correos, redes) | **Focus** (mayúscula inicial, como nombre propio) |
| Nombre a secas: pestaña del navegador, pantalla de inicio, título de notificaciones | **Focus** |
| Nombre completo: ficha de tienda, manifiesto, pie de documentos | **Focus by estoico.** |
| La marca madre, siempre | **estoico.** (minúsculas y con punto, también al inicio de una frase) |
| Solo dentro del logo dibujado | «focus» en minúsculas |

Nunca «FOCUS» en mayúsculas ni «Estoico». En inglés y español se escribe igual.

## El símbolo de Focus: el anillo

Un círculo casi cerrado con un punto en la abertura. Es el ciclo del día que propone la app:
empiezas con intención, eliges tu foco y cierras el día con una reflexión. El punto es el final de
la frase, el mismo de «estoico.», y conversa con la celebración de la app (un anillo que se cierra
sobre el ✓).

- Geometría (caja de 100): arco de radio 28 y trazo 10 con puntas redondas, abierto arriba a la
  derecha (de −80° a −10°); punto de radio 6,5 en (69,8; 30,2). Ruta: `marca/herramientas/generar.py`.
- No cerrar el anillo, no girarlo, no cambiar el punto de lugar ni ponerle sombras o degradados.
- El punto siempre en el color de acento del fondo (ver tabla); el anillo, en la tinta.

## Logos

| Archivo | Uso |
|---|---|
| `marca/logo/focus-by-estoico-*.svg/png` | Logo completo: anillo + «focus» + «by estoico.». Lo principal. |
| `marca/simbolo/focus-anillo-*.svg/png` | Solo el anillo (fondo transparente): avatar, favicon, sellos. |
| `marca/icono/focus-icono-*.svg/png` | Ícono de la app (cuadrado; el sistema redondea). `-redondeado` para presentaciones. |
| `marca/logo/estoico-*.svg/png` | estoico. sola (todo en tinta): web de la empresa, documentos. |
| `marca/logo/estoico-punto-focus-*.svg/png` | estoico. con el punto de Focus: cuando firma el producto. |

Cada uno en tres versiones: **papel** (para fondos claros), **pino** (sobre verde) y **noche** (para
fondos oscuros). Los `-con-fondo` traen el fondo pintado.

## estoico.

- Cormorant Garamond (serif clásica). **«estoi» en peso 500 y color suave; «co.» en 700 y color
  tinta**: el énfasis va en «co.» (de *company*). Siempre en minúsculas.
- El punto: en tinta cuando estoico. va sola; en el color del producto cuando lo firma.
- Sin azul (el logo antiguo lo usaba; se retiró para que la marca converse con la app).

## Colores

| Fondo | Fondo | Tinta (anillo, «focus», «co») | Suave («estoi», «by») | Punto |
|---|---|---|---|---|
| Papel | `#F4F1EB` | `#1E2321` | `#4A504C` | amarillo `#F2C94C` |
| Pino | `#2F5D4E` | `#F4F1EB` | `#D7E3DC` | bronce claro `#E2B567` |
| Noche | `#111413` | `#ECE8E1` | `#C3C1B9` | amarillo `#F2C94C` |

Son los mismos de la app (`:root` en `public/styles.css`): tres colores por modo, y el claro es el
inverso del oscuro (papel, tinta y el mismo amarillo; noche, hueso y amarillo). En claro el amarillo es
relleno o marca, nunca texto: el texto va en tinta. Sin mostaza. El pino queda como fondo del ícono y
del logo, y como estilo alternativo del modo claro en Ajustes.

## Tipografía

- «focus»: **Outfit** liviana (300), en minúsculas.
- «estoico.»: **Cormorant Garamond** (500 y 700).
- «by»: Outfit 400, en el color suave. El punto de «estoico.» va un 30 % más grande que el de la
  fuente, para que se lea como punto y no como una mota.
- Ambas con licencia OFL, incluidas en `public/fonts/`.

## En la app

- Pantalla de acceso y barra lateral del computador: `.brand` (HTML + SVG en `index.html` y
  `renderNav` en `render.js`); todo se escala con `--brand-size` y sigue al tema claro u oscuro.
- Ícono: por defecto `public/icons/focus-papel-*.png` en modo claro y `focus-noche-*.png` en oscuro;
  cada dispositivo puede elegir Papel, Pino o Noche en Ajustes › «Ícono de la app» (`storedIcon`)
  (`theme-init.js` y `applyTheme` en `ui.js`); el manifiesto usa papel. Notificaciones: ícono papel e
  insignia `focus-insignia-96.png` (silueta blanca).

## Regenerar los archivos

```bash
pip install fonttools brotli uharfbuzz
python3 marca/herramientas/generar.py
node marca/herramientas/rasterizar.mjs
```

`generar.py` escribe los SVG con el texto convertido en trazos (no dependen de tener las fuentes) y
`rasterizar.mjs` los pasa a PNG (logos al doble, íconos a 1024 px) y crea los íconos de
`public/icons/`.
