"""Genera los SVG de la marca (símbolo, ícono, logos) con el texto convertido en trazos.

Uso (desde la raíz del repositorio):
  pip install fonttools brotli uharfbuzz
  python3 marca/herramientas/generar.py      # SVG en marca/
  node marca/herramientas/rasterizar.mjs     # PNG en marca/ y public/icons/
Las fuentes salen de public/fonts (Outfit y Cormorant Garamond, licencia OFL).
"""
import io, os
import uharfbuzz as hb
from fontTools.ttLib import TTFont

RAIZ = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
SALIDA = os.path.join(RAIZ, 'marca')

# Paleta: papel, pino y noche (las mismas de la app, ver :root en public/styles.css).
TEMAS = {
    'papel':  dict(fondo='#F4F1EB', tinta='#1E2321', suave='#4A504C', punto='#8A6212'),
    'pino':   dict(fondo='#2F5D4E', tinta='#F4F1EB', suave='#D7E3DC', punto='#E2B567'),
    'noche':  dict(fondo='#111413', tinta='#ECE8E1', suave='#C3C1B9', punto='#F2C94C'),
}

# El anillo: un día que se cierra; el punto, en la abertura, es el mismo de «estoico.».
# Caja de 100 × 100; el anillo ocupa de 17 a 83.
ANILLO = 'M77.57 45.14A28 28 0 1 1 54.86 22.43'
def anillo(t, x=0, y=0, s=1):
    return (f'<g transform="translate({x:.2f} {y:.2f}) scale({s:.4f})">'
            f'<path d="{ANILLO}" fill="none" stroke="{t["tinta"]}" stroke-width="10" stroke-linecap="round"/>'
            f'<circle cx="69.8" cy="30.2" r="6.5" fill="{t["punto"]}"/></g>')

class Pluma:
    """Recibe los trazos de HarfBuzz y los escribe como ruta SVG (y anota la caja de tinta)."""
    def __init__(s, dx, base, k):
        s.d, s.dx, s.base, s.k = [], dx, base, k
        s.x0 = s.y0 = 1e9; s.x1 = s.y1 = -1e9
    def p(s, x, y):
        X, Y = s.dx + x * s.k, s.base - y * s.k
        s.x0, s.x1, s.y0, s.y1 = min(s.x0, X), max(s.x1, X), min(s.y0, Y), max(s.y1, Y)
        return f'{X:.2f} {Y:.2f}'
    def moveTo(s, a): s.d.append('M' + s.p(*a))
    def lineTo(s, a): s.d.append('L' + s.p(*a))
    def qCurveTo(s, *a):
        for i in range(0, len(a) - 1, 2):  # HarfBuzz entrega una curva por llamada
            s.d.append('Q' + s.p(*a[i]) + ' ' + s.p(*a[i + 1]))
    def curveTo(s, *a): s.d.append('C' + ' '.join(s.p(*q) for q in a))
    def closePath(s): s.d.append('Z')
    def endPath(s): pass

_fuentes = {}
def fuente(nombre, peso):
    clave = (nombre, peso)
    if clave not in _fuentes:
        t = TTFont(os.path.join(RAIZ, 'public', 'fonts', nombre))
        buf = io.BytesIO(); t.flavor = None; t.save(buf)
        f = hb.Font(hb.Face(buf.getvalue()))
        f.set_variations({'wght': peso})
        _fuentes[clave] = (f, t['head'].unitsPerEm)
    return _fuentes[clave]

def texto(trozos, tam, x, base):
    """trozos: [(texto, archivo, peso, color[, escala])]. Devuelve (svg, caja de tinta, x final)."""
    partes, caja = [], [1e9, 1e9, -1e9, -1e9]
    for txt, archivo, peso, color, *esc in trozos:
        f, upem = fuente(archivo, peso)
        k = tam * (esc[0] if esc else 1) / upem
        b = hb.Buffer(); b.add_str(txt); b.guess_segment_properties()
        hb.shape(f, b, {'kern': True, 'liga': True})
        pl = Pluma(x, base, k)
        for info, pos in zip(b.glyph_infos, b.glyph_positions):
            pl.dx = x + pos.x_offset * k
            f.draw_glyph_with_pen(info.codepoint, pl)
            x += pos.x_advance * k
        partes.append(f'<path fill="{color}" d="{"".join(pl.d)}"/>')
        caja = [min(caja[0], pl.x0), min(caja[1], pl.y0), max(caja[2], pl.x1), max(caja[3], pl.y1)]
    return ''.join(partes), caja, x

OUTFIT, CORM = 'outfit-latin.woff2', 'cormorant-garamond-latin.woff2'
def estoico(t, tam, x, base, de_focus=True):
    # «estoi» más suave y «co.» fuerte: el énfasis va en «co.» (company). El punto, del color del producto.
    return texto([('estoi', CORM, 500, t['suave']), ('co', CORM, 700, t['tinta']),
                  ('.', CORM, 700, t['punto'] if de_focus else t['tinta'], 1.3)], tam, x, base)

def svg(ancho, alto, cuerpo, fondo=None, radio=0):
    bg = f'<rect width="{ancho:.2f}" height="{alto:.2f}" rx="{radio}" fill="{fondo}"/>' if fondo else ''
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {ancho:.2f} {alto:.2f}" '
            f'width="{ancho:.0f}" height="{alto:.0f}">{bg}{cuerpo}</svg>\n')

def escribir(ruta, contenido):
    ruta = os.path.join(SALIDA, ruta)
    os.makedirs(os.path.dirname(ruta), exist_ok=True)
    with open(ruta, 'w') as f: f.write(contenido)

M = 24  # margen alrededor de cada logo
for nombre, t in TEMAS.items():
    # Símbolo solo (fondo transparente).
    escribir(f'simbolo/focus-anillo-{nombre}.svg', svg(66, 66, anillo(t, -17, -17)))

    # Ícono de la app: cuadrado completo (el sistema redondea las esquinas) y versión redondeada.
    cuerpo = anillo(t, 13, 13, .74)
    escribir(f'icono/focus-icono-{nombre}.svg', svg(100, 100, cuerpo, t['fondo']))
    escribir(f'icono/focus-icono-{nombre}-redondeado.svg', svg(100, 100, cuerpo, t['fondo'], 22.4))

    # Logo completo: anillo | «focus» y debajo «by estoico.».
    S = 112  # alto del anillo
    p1, c1, _ = texto([('focus', OUTFIT, 300, t['tinta'])], 100, 0, 0)
    by, cb, xb = texto([('by ', OUTFIT, 400, t['suave'])], 32, 0, 0)
    p2, c2, _ = estoico(t, 44, xb, 0)
    alto1, alto2 = c1[3] - c1[1], max(cb[3], c2[3]) - min(cb[1], c2[1])
    gap = 16
    col = alto1 + gap + alto2
    H = max(S, col) + 2 * M
    y1 = M + (H - 2 * M - col) / 2 - c1[1]          # línea base de «focus»
    y2 = y1 + c1[3] + gap - min(cb[1], c2[1])        # línea base de «by estoico.»
    xt = M + S + 30
    cuerpo = (anillo(t, M - 17 * S / 66, (H - S) / 2 - 17 * S / 66, S / 66)
              + f'<g transform="translate({xt - c1[0]:.2f} {y1:.2f})">{p1}</g>'
              + f'<g transform="translate({xt - c1[0] + 3:.2f} {y2:.2f})">{by}{p2}</g>')
    W = xt - c1[0] + max(c1[2], c2[2] + 3) + M
    escribir(f'logo/focus-by-estoico-{nombre}.svg', svg(W, H, cuerpo))
    escribir(f'logo/focus-by-estoico-{nombre}-con-fondo.svg', svg(W, H, cuerpo, t['fondo']))

    # estoico. solo, en tinta (sin producto) y firmando Focus (punto de color).
    for sufijo, de_focus in (('', False), ('-punto-focus', True)):
        p, c, _ = estoico(t, 160, 0, 0, de_focus)
        W, H = c[2] - c[0] + 2 * M, c[3] - c[1] + 2 * M
        escribir(f'logo/estoico{sufijo}-{nombre}.svg',
                 svg(W, H, f'<g transform="translate({M - c[0]:.2f} {M - c[1]:.2f})">{p}</g>'))
print('SVG listos en', SALIDA)
