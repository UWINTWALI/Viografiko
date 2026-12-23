"""Bundle the editor and fonts in a portable offline HTML file.

Reads shell.html and fills in its placeholders with the stylesheet, the four
JS files and the font data, producing a single self-contained Folio.html.
Requires FontTools; the generated file does not.
"""

from pathlib import Path
from base64 import b64encode
import json
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parent


def read(name):
    """Return a project file as text."""
    return (ROOT / name).read_text(encoding="utf-8")


def b64(name):
    """Return a font from assets/ as base64."""
    return b64encode((ROOT / "assets" / name).read_bytes()).decode("ascii")


def collect_fonts():
    """Extract what the layout and PDF code need from each font.

    Keys match the font names used in layout.js. Metrics are scaled to
    1000 units per em; glyph maps code points (BMP only) to glyph ids.
    """
    fonts = {}
    for key, style in [
        ("r", "Regular"),
        ("b", "Bold"),
        ("i", "Italic"),
        ("s", "400Regular"),
        ("t", "700Bold"),
    ]:
        name = f"DMSans_{style}.ttf" if key in "st" else f"LiberationSerif-{style}.ttf"
        tt = TTFont(ROOT / "assets" / name)
        scale = 1000 / tt["head"].unitsPerEm
        head = tt["head"]
        fonts[key] = dict(
            data=b64(name),
            name=tt["name"].getDebugName(6),
            glyph={str(n): tt.getGlyphID(g) for n, g in tt.getBestCmap().items() if n <= 0xFFFF},
            w=[round(tt["hmtx"][g][0] * scale, 2) for g in tt.getGlyphOrder()],
            box=[round(scale * v) for v in (head.xMin, head.yMin, head.xMax, head.yMax)],
            ascent=round(tt["hhea"].ascent * scale),
            descent=round(tt["hhea"].descent * scale),
            cap=round(tt["OS/2"].sCapHeight * scale),
            angle=tt["post"].italicAngle,
        )
    return fonts


if __name__ == "__main__":
    fonts = collect_fonts()
    sheet = read("style.css")
    # The editor UI uses DM Sans through CSS; the documents use the FontFace
    # objects that app.js creates from the font data.
    for k, v in [("Regular", 400), ("Bold", 700)]:
        sheet += "\n@font-face{font-family:DM; font-weight:%s;src:url(data:font/ttf;base64,%s)}" % (
            v,
            b64(f"DMSans_{v}{k}.ttf"),
        )
    # License notices go in an HTML comment at the end. "--" is not allowed
    # inside a comment, so it is broken up.
    notices = "\n\n".join(read("assets/" + n) for n in ("OFL.txt", "Liberation-License.txt"))
    # Order matters: each script uses names defined by the ones before it.
    bundle = (
        read("shell.html")
        .replace("/*STYLES*/", sheet)
        .replace("/*BUNDLE*/", "\n".join(read(n + ".js") for n in ["data", "layout", "pdf", "app"]))
        .replace("/*FONTS*/", json.dumps(fonts, separators=(",", ":")))
        .replace("<!--NOTICES-->", "<!--\n" + notices.replace("--", "- -") + "\n-->")
    )
    (ROOT / "Folio.html").write_text(bundle, encoding="utf-8")
