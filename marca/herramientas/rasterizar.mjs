// Pasa los SVG de marca/ a PNG (al doble de tamaño; los íconos a 1024 px) y genera los íconos de la
// app en public/icons/. Uso: node marca/herramientas/rasterizar.mjs (después de generar.py).
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright'); // instalado en el sistema
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const marca = join(raiz, 'marca');
const svgs = dir => readdirSync(dir).flatMap(f => statSync(join(dir, f)).isDirectory()
  ? (f === 'herramientas' ? [] : svgs(join(dir, f))) : f.endsWith('.svg') ? [join(dir, f)] : []);

const browser = await chromium.launch();
const page = await browser.newPage();
async function png(svgPath, salida, ancho) {
  const src = readFileSync(svgPath, 'utf8');
  const [, w, h] = src.match(/viewBox="0 0 ([\d.]+) ([\d.]+)"/).map(Number);
  const W = Math.round(ancho ?? w * 2), H = Math.round(W * h / w);
  await page.setViewportSize({ width: W, height: H });
  await page.setContent(`<style>html,body{margin:0;background:transparent}svg{display:block;width:${W}px;height:${H}px}</style>${src}`);
  writeFileSync(salida, await page.screenshot({ omitBackground: true, clip: { x: 0, y: 0, width: W, height: H } }));
}
for (const f of svgs(marca)) await png(f, f.replace(/\.svg$/, '.png'), f.includes('/icono/') ? 1024 : f.includes('/simbolo/') ? 512 : undefined);

// Íconos de la app: los tres fondos (por defecto papel en claro y noche en oscuro; cada dispositivo puede
// elegir otro en Ajustes › Ícono de la app, ver theme-init.js y ui.js).
const icons = join(raiz, 'public', 'icons');
for (const tema of ['papel', 'pino', 'noche']) for (const tam of [180, 192, 512])
  await png(join(marca, 'icono', `focus-icono-${tema}.svg`), join(icons, `focus-${tema}-${tam}.png`), tam);
// Insignia de las notificaciones (Android usa solo la silueta): el anillo en blanco.
const blanco = readFileSync(join(marca, 'simbolo', 'focus-anillo-noche.svg'), 'utf8').replace(/fill="#[0-9A-F]+"|stroke="#[0-9A-F]+"/gi, m => m.replace(/#[0-9A-F]+/i, '#FFFFFF'));
writeFileSync(join(raiz, 'marca', 'herramientas', '.insignia.svg'), blanco);
await png(join(raiz, 'marca', 'herramientas', '.insignia.svg'), join(icons, 'focus-insignia-96.png'), 96);
await browser.close();
console.log('PNG listos');
