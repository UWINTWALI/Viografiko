"""Bundle the editor and fonts in a portable offline HTML file."""
from pathlib import Path
from base64 import b64encode
import json
from fontTools.ttLib import TTFont

ROOT=Path(__file__).resolve().parent
def read(name):
    return (ROOT/name).read_text(encoding='utf-8')
def b64(name):
    return b64encode((ROOT/'assets'/name).read_bytes()).decode('ascii')
def collect_fonts():
    fonts={}
    for key,style in [('r','Regular'),('b','Bold'),('i','Italic'),('s','400Regular'),('t','700Bold')]:
        name=f'DMSans_{style}.ttf' if key in 'st' else f'LiberationSerif-{style}.ttf'
        tt=TTFont(ROOT/'assets'/name)
        scale=1000/tt['head'].unitsPerEm
        head=tt['head']
        fonts[key]=dict(
            data=b64(name),name=tt['name'].getDebugName(6),
            glyph={str(n):tt.getGlyphID(g) for n,g in tt.getBestCmap().items() if n<=0xffff},
            w=[round(tt['hmtx'][g][0]*scale,2) for g in tt.getGlyphOrder()],
            box=[round(scale*v) for v in (head.xMin,head.yMin,head.xMax,head.yMax)],
            ascent=round(tt['hhea'].ascent*scale),descent=round(tt['hhea'].descent*scale),
            cap=round(tt['OS/2'].sCapHeight*scale),angle=tt['post'].italicAngle)
    return fonts
if __name__=='__main__':
    fonts=collect_fonts()
    sheet=read('style.css')
    for k,v in [('Regular',400),('Bold',700)]:
        sheet+='\n@font-face{font-family:DM; font-weight:%s;src:url(data:font/ttf;base64,%s)}'%(v,b64(f'DMSans_{v}{k}.ttf'))
    notices='\n\n'.join(read('assets/'+n) for n in ('OFL.txt','Liberation-License.txt'))
    bundle=read('shell.html').replace('/*STYLES*/',sheet).replace('/*BUNDLE*/','\n'.join(read(n+'.js') for n in ['data','layout','pdf','app'])).replace('/*FONTS*/',json.dumps(fonts,separators=(',',':'))).replace('<!--NOTICES-->','<!--\n'+notices.replace('--','- -')+'\n-->')
    (ROOT/'Folio.html').write_text(bundle,encoding='utf-8')
