"""Draws the liveries as SVG: python livery.py hoshi|kobold -> BUILD_DIR/cars/tex/<car>.svg. In R and L u = towards the right of the viewer, v = -z; both sides are drawn so that the car looks forwards."""
import sys, random, math, base64, os, glob
import atlas
car = sys.argv[1]; WORK = os.path.join(os.environ["BUILD_DIR"], "cars"); os.makedirs(os.path.join(WORK, "tex"), exist_ok=True); random.seed(43); G = atlas.groups()
ff = lambda fam, f, w, st="normal": f"@font-face{{font-family:'{fam}';font-weight:{w};font-style:{st};src:url(data:font/woff2;base64,{base64.b64encode(open(glob.glob(os.path.join(WORK, 'node_modules/@fontsource', f))[0], 'rb').read()).decode()})}}"
CSS = ff("Russo", "russo-one/files/russo-one-latin-400-normal.woff2", 400) + ff("Barlow", "barlow-condensed/files/barlow-condensed-latin-800-normal.woff2", 800) + ff("Barlow", "barlow-condensed/files/barlow-condensed-latin-800-italic.woff2", 800, "italic") + ff("Protest", "protest-revolution/files/protest-revolution-latin-400-normal.woff2", 400) + ff("Saira", "saira-extra-condensed/files/saira-extra-condensed-latin-900-normal.woff2", 900)
T = lambda s, x, y, h, fill, fam="Russo", extra="", w=None, anchor="middle": f'<text x="{x}" y="{y}" font-family="{fam}" font-size="{h / 0.7:.1f}" fill="{fill}" text-anchor="{anchor}"' + (f' textLength="{w}" lengthAdjust="spacingAndGlyphs"' if w else "") + f" {extra}>{s}</text>"
tr = lambda x, y, inner, rot=0, sc=1: f'<g transform="translate({x},{y}) rotate({rot}) scale({sc})">{inner}</g>'


def star(x, y, r, fill, q=0.20, rot=0): return f'<polygon fill="{fill}" transform="translate({x},{y}) rotate({rot})" points="' + " ".join(f"{(r if i % 2 == 0 else r * q) * math.sin(i * math.pi / 4):.1f},{-(r if i % 2 == 0 else r * q) * math.cos(i * math.pi / 4):.1f}" for i in range(8)) + '"/>'


# ---------------------------------------------------------------- invented sponsors of the game, box = width in mm
def kestrel(x, y, w, fg="#17171a", bg="#e8b414"): h = w * .25; return f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" fill="{bg}"/>' + T("KESTREL", x, y + h * .26, h * .52, fg, "Barlow", 'font-weight="800" font-style="italic"', w * .84)
def halden(x, y, w, bg="#b01b22"): h = w * .27; return f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" rx="{h * .16}" fill="{bg}" stroke="#fff" stroke-width="{h * .08}"/>' + T("HALDEN", x, y + h * .28, h * .55, "#fff", "Barlow", 'font-weight="800"', w * .80)
def isbre(x, y, w): h = w * .33; return f'<rect x="{x - w / 2}" y="{y - h / 2}" width="{w}" height="{h}" rx="{h / 2}" fill="#f4f6f7" stroke="#4aa3d6" stroke-width="{h * .1}"/>' + T("ISBRE", x, y + h * .26, h * .52, "#0e4e84", "Russo", "", w * .66)
def nordlys(x, y, w, col="#fff"): return T("NORDLYS", x, y + w * .065, w * .13, col, "Russo", "", w)
def fjell(x, y, w, col="#fff"): return T("FJELLRADIO", x, y + w * .05, w * .10, col, "Barlow", 'font-weight="800"', w)


def plate(x, y, n, head="#10307e", s=1.0):
    """Rally plate for the door, 400 x 470 mm."""
    return tr(x, y, f'<rect x="-200" y="-235" width="400" height="470" rx="6" fill="#f2f1ec"/><path d="M-200-229q0-6 6-6h388q6 0 6 6v104h-400z" fill="{head}"/>' + T("TROLLVEI", 0, -170, 48, "#fff", "Barlow", 'font-weight="800"', 330) + T("R A L L Y", 0, -138, 17, "#fff", "Barlow", 'font-weight="800"', 180) + T(n, 0, 178, 262, "#121214", "Saira", 'font-weight="900"'), 0, s)


# ================================================================ HOSHI
def hoshi():
    Y, B, W = "#e4ff00", "#0541b4", "#f4f5f2"
    def comet(s=1.0): return f'<g fill="{Y}">' + "".join(f'<path d="{d}"/>' for d in ("M40-470C-190-770-600-985-1330-960C-880-890-420-740-150-420C-100-400 0-400 40-470Z", "M-215-385C-430-640-830-815-1760-905C-1250-775-760-600-430-330C-370-300-260-320-215-385Z", "M-490-300C-600-420-720-520-905-600C-830-500-770-420-730-292C-690-262-540-250-490-300Z")) + "</g>" + star(110, -385, 150, "#fff", .17) + star(110, -385, 62, Y, .25)
    small = lambda pts: "".join(star(x, y, r, c, .2) for x, y, r, c in pts)
    side = comet() + small([(-1560, -1010, 34, W), (-1905, -690, 40, W), (-1000, -905 + 60, 0, W), (-1990, -960, 26, Y)])
    door = plate(520, -615, "5", s=0.92) + T("HOSHI", 520, -322, 40, W, "Russo", "", 340)
    sp = kestrel(930 + 30, -800 + 40, 150, "#101014", Y) + halden(960, -708 + 20, 118) + isbre(2060 - 120, -0, 0.01)
    R = side + door + sp + kestrel(1905, -455, 0.1)
    # the left side is a mirror image, only the words are set again
    flip = lambda s: f'<g transform="scale(-1,1)">{s}</g>'
    L = flip(comet() + small([(-1560, -1010, 34, W), (-1905, -690, 40, W), (-1990, -960, 26, Y)])) + plate(-520, -615, "5", s=0.92) + T("HOSHI", -520, -322, 40, W, "Russo", "", 340) + kestrel(-960, -760, 150, "#101014", Y) + halden(-960, -688, 118)
    # plan view: u = y, v = x. Words on the bonnet are read from the front (turned by 90)
    bon = f'<g transform="translate(1700,0) rotate(-90)"><g transform="translate(330,470) scale(.60)">' + f'<g transform="translate(0,0)">{comet()}</g></g></g>'
    bon = tr(1830, 0, T("HOSHI", -300, 0, 58, W, "Russo", "", 400), -90) + tr(1590, 0, f'<g transform="translate(400,268) scale(.58,.40)">{comet()}</g>', -90)
    roof = tr(-650, 0, T("5", 0, 150, 300, Y, "Saira", 'font-weight="900"'), 90) + star(-650, 300, 90, W, .18) + star(-650, -300, 90, W, .18)
    wing = tr(-1985, 0, T("HOSHI", 0, 45, 110, Y, "Russo", "", 760), 90)
    F = kestrel(700, -572 + 100, 0.1) + "".join(star(s * 545, -385, 46, Y, .22) + "" for s in (1, -1)) + tr(-620, -578 + 0, kestrel(0, 0, 150, "#101014", Y)) + tr(620, -578, kestrel(0, 0, 150, "#101014", Y)) + f'<rect x="-620" y="-1365" width="1240" height="122" fill="#0a0c14"/>' + T("HOSHI", 0, -1277, 56, W, "Russo", "", 330) + star(-250, -1304, 44, Y) + star(250, -1304, 44, Y) + nordlys(-440, -1300, 200, Y) + nordlys(440, -1300, 200, Y)
    F += f'<rect x="-235" y="-268" width="0" height="0"/>'
    Bk = T("HOSHI", 0, -780, 74, Y, "Russo", "", 480) + T("22R  AWD", 0, -712, 30, W, "Russo", "", 190) + kestrel(-560, -540, 190, "#101014", Y) + nordlys(560, -540, 220, W) + f'<rect x="-170" y="-570" width="340" height="80" rx="6" fill="#f2f1ec"/>' + T("TR 2205", 0, -508, 44, "#121214", "Barlow", 'font-weight="800"', 270)
    we = lambda x: T("HOSHI", x, -1218, 66, Y, "Russo", "", 235)
    return B, dict(R=R, L=L, T=bon + roof, F=F, B=Bk, W=we(-1990), V=we(1990), P=T("HOSHI", 0, 2040, 105, Y, "Russo", "", 760) + star(-520, 1987, 70, W) + star(520, 1987, 70, W), S=f'<rect width="600" height="600" fill="{B}"/>')


# ================================================================ KOBOLD
def kobold():
    K, W, N = "#0c0c0e", "#f1f2ef", "#4dff1a"
    def slash(o, w, col, z0=100, z1=1700, extra=""): f = lambda z: -300 + .75 * (z - 600) + o; return f'<polygon fill="{col}" {extra} points="{f(z0)},{-z0} {f(z1)},{-z1} {f(z1) + w},{-z1} {f(z0) + w},{-z0}"/>'
    def splat(x, y, r, col, n=26, spread=2.4, ang=None):
        s = f'<g fill="{col}" filter="url(#blob)"><circle cx="{x}" cy="{y}" r="{r}"/>'
        for _ in range(n): a = random.uniform(0, 2 * math.pi) if ang is None else random.gauss(ang, .5); d = r * random.uniform(.7, spread); q = r * random.uniform(.05, .28) * (1.3 - d / r / spread * .8); s += f'<ellipse cx="{x + d * math.cos(a):.0f}" cy="{y + d * math.sin(a):.0f}" rx="{q * random.uniform(1, 2.4):.1f}" ry="{q:.1f}" transform="rotate({math.degrees(a):.0f} {x + d * math.cos(a):.0f} {y + d * math.sin(a):.0f})"/>'
        return s + "</g>"
    def dots(x0, x1, y0, y1, step, grow, col, skew=.75):
        """Halftone that fades out forwards."""
        s = f'<g fill="{col}">'; n = int((x1 - x0) / step); m = int((y1 - y0) / step)
        for i in range(n):
            for j in range(m): y = y0 + j * step; x = x0 + i * step + (step / 2 if j % 2 else 0) - skew * (y - y0); r = grow * step * max(0, 1 - i / n); s += f'<circle cx="{x:.0f}" cy="{y:.0f}" r="{r:.1f}"/>' if r > 2.2 else ""
        return s + "</g>"
    brush = 'filter="url(#rough)"'
    def side(m):
        """m = 1 right side, -1 left side (mirrored field, words set again)."""
        fld = slash(-4000, 4000, K, extra=brush) + slash(60, 95, K, extra=brush) + slash(205, 40, K, extra=brush) + slash(-92, 46, N, extra=brush) + dots(170, 780, -960, -230, 44, .60, K, .75).replace('<g fill', '<g opacity=".95" transform="translate(-130,0)" fill') + splat(-560, -560, 92, N, 46, 3.2) + splat(-1610, -1075, 60, N, 30, 3.4) + splat(690, -420, 42, N, 34, 3.8) + f'<polygon fill="{K}" {brush} points="-900,-394 900,-364 900,-100 -900,-100"/><polygon fill="{N}" {brush} points="-700,-402 860,-376 860,-362 -700,-387"/>' + f'<polygon fill="{K}" {brush} points="1480,-100 2300,-100 2300,-330 1480,-325"/><polygon fill="{N}" {brush} points="1480,-326 2300,-331 2300,-350 1480,-340"/>'
        num = f'<g transform="translate({m * 330},-430) skewX(-9)">' + T("43", 20, 18, 340, N, "Protest", f'stroke="{N}" stroke-width="30"') + T("43", 0, 0, 340, W, "Protest", f'stroke="{W}" stroke-width="44"') + T("43", 0, 0, 340, K, "Protest", f'stroke="{K}" stroke-width="18"') + "</g>"
        word = T("KOBOLD", m * 170, -300, 44, W, "Russo", 'font-style="italic"', 560) + T("KOBOLD", m * -1215, -884, 46, W, "Russo", "", 340) 
        sp = kestrel(m * 690, -868, 150, K, N) + halden(m * 700, -816, 118, "#0c0c0e") 
        return (f'<g transform="scale({m},1)">{fld}</g>') + num + word + sp
    # plan view: V of slashes over the bonnet, black roof
    V = lambda a, w, c: "".join(f'<polygon fill="{c}" {brush} points="{a},{0} {a + w},{0} {a + w + 760},{s * 900} {a + 760},{s * 900}"/>' for s in (1, -1))
    bon = f'<polygon fill="{K}" {brush} points="-2300,-1000 290,-1000 330,0 290,1000 -2300,1000"/>' + V(1020, 210, K) + V(1275, 34, N) + V(1345, 70, K) + V(940, 40, N) + splat(1500, 330, 58, N, 40, 3.6) + splat(1230, -420, 46, K, 30, 3.0) + tr(1850, 0, T("KOBOLD", 0, 0, 82, K, "Russo", f'font-style="italic" stroke="{W}" stroke-width="18" paint-order="stroke"', 640), -90)
    roof = tr(-700, 0, T("43", 18, 176, 400, N, "Protest", f'stroke="{N}" stroke-width="20"') + T("43", 0, 160, 400, W, "Protest", f'stroke="{W}" stroke-width="16"'), 90) + splat(-640, 400, 50, N, 30, 3.2)
    F = f'<polygon fill="{K}" {brush} points="-1000,-100 -1000,-330 -560,-300 -430,-405 430,-405 560,-300 1000,-330 1000,-100"/><polygon fill="{N}" {brush} points="-1000,-352 -556,-318 -436,-424 436,-424 556,-318 1000,-352 1000,-338 562,-300 430,-408 -430,-408 -562,-300 -1000,-338"/>' + splat(-690, -640, 40, N, 34, 3.4) + kestrel(0, -742, 170, K, N) + halden(-560, -640, .1) + f'<rect x="-640" y="-1420" width="1280" height="140" fill="{K}"/>' + T("KOBOLD", 0, -1316, 56, W, "Russo", 'font-style="italic"', 360) + nordlys(-450, -1336, 200, N) + fjell(450, -1336, 200, N)
    Bk = f'<rect x="-1000" y="-1700" width="2000" height="1700" fill="{K}"/>' + T("KOBOLD", 0, -880, 84, W, "Russo", 'font-style="italic"', 560) + T("RX43", 0, -790, 34, N, "Russo", "", 150) + f'<polygon fill="{N}" {brush} points="-1000,-640 1000,-640 1000,-618 -1000,-618"/>' + splat(420, -960, 54, N, 34, 3.4) + kestrel(-600, -560, 190, K, N) + nordlys(600, -560, 230, W)
    we = lambda x: f'<rect x="-3000" y="-1700" width="6000" height="800" fill="{N}"/>' + T("43", x, -1420, 165, K, "Protest", f'stroke="{K}" stroke-width="9"')
    return W, dict(R=side(1), L=side(-1), T=bon + roof, F=F, B=Bk, W=we(-1650), V=we(1650), P=f'<rect x="-900" y="1300" width="1800" height="900" fill="{K}"/>' + T("KOBOLD", 0, 1690, 130, W, "Russo", 'font-style="italic"', 820), S=f'<rect width="600" height="600" fill="{K}"/>')


base, parts = dict(hoshi=hoshi, kobold=kobold)[car]()
clip = dict(R=(atlas.U0, -atlas.ZT, atlas.U1 - atlas.U0, atlas.ZT - atlas.ZB), L=(-atlas.U1, -atlas.ZT, atlas.U1 - atlas.U0, atlas.ZT - atlas.ZB), T=(atlas.U0, -atlas.X1, atlas.U1 - atlas.U0, 2 * atlas.X1), F=(-atlas.X1, -1480, 2 * atlas.X1, 1330), B=(-atlas.X1, -1480, 2 * atlas.X1, 1330), W=(-2300, -1650, 1060, 750), V=(1250, -1650, 1060, 750), P=(-720, 1380, 1440, 800), S=(0, 0, 500, 500))
defs = "<defs><filter id='rough' x='-5%' y='-5%' width='110%' height='110%'><feTurbulence type='fractalNoise' baseFrequency='.012 .05' numOctaves='4' seed='4'/><feDisplacementMap in='SourceGraphic' scale='26' xChannelSelector='R' yChannelSelector='G'/></filter><filter id='blob' x='-60%' y='-60%' width='220%' height='220%'><feTurbulence type='fractalNoise' baseFrequency='.02' numOctaves='3' seed='9'/><feDisplacementMap in='SourceGraphic' scale='26' xChannelSelector='R' yChannelSelector='G'/></filter>" + "".join(f"<clipPath id='c{k}'><rect x='{v[0]}' y='{v[1]}' width='{v[2]}' height='{v[3]}'/></clipPath>" for k, v in clip.items()) + f"<style>{CSS}</style></defs>"
svg = f"<svg xmlns='http://www.w3.org/2000/svg' width='8192' height='8192' viewBox='0 0 8192 8192'>{defs}<rect width='8192' height='8192' fill='{base}'/>" + "".join(f"<g transform='{G[k]}'><g clip-path='url(#c{k})'>{parts[k]}</g></g>" for k in "RLTFBWVPS") + "</svg>"
open(os.path.join(WORK, "tex", car + ".svg"), "w").write(svg); print(car, len(svg) // 1024, "KB")
