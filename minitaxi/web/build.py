#!/usr/bin/env python3
"""Mini-Taxi 를 한 장짜리 HTML 로 묶는다.

    python3 minitaxi/web/build.py             -> minitaxi/src/main/assets/index.html (앱이 여는 파일)
    python3 minitaxi/web/build.py --artifact  -> minitaxi/web/out/mini-taxi.html (브라우저 미리보기용)

src/head.html 의 <!--SCRIPTS--> 자리에 three.js(r128, vendor/) 와 src/*.js 를 아래 순서대로 넣는다. 앱은 네트워크를 쓰지 않으므로
three.min.js 는 assets 에 같이 넣고, 미리보기는 같은 판을 CDN 에서 읽는다.
"""
import pathlib, shutil, sys
here = pathlib.Path(__file__).resolve().parent
ORDER = ['pix.js', 'city.js', 'highway.js', 'sprites.js', 'cars.js', 'world3d.js', 'game.js', 'ui.js', 'sound.js', 'career.js']
head = (here / 'src' / 'head.html').read_text(encoding='utf-8')
js = '\n'.join('<script>\n// ---- %s ----\n%s\n</script>' % (n, (here / 'src' / n).read_text(encoding='utf-8')) for n in ORDER)
art = '--artifact' in sys.argv
three = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js' if art else 'three.min.js'
font = 'https://cdn.jsdelivr.net/npm/galmuri@2.40.3/dist/Galmuri11-Bold.woff2' if art else 'Galmuri11-Bold.woff2'
head = head.replace('Galmuri11-Bold.woff2', font)
html = head.replace('<!--SCRIPTS-->', '<script src="%s"></script>\n' % three + js)
if art:
    out = here / 'out' / 'mini-taxi.html'
else:
    out = here.parent / 'src' / 'main' / 'assets' / 'index.html'
out.parent.mkdir(parents=True, exist_ok=True)
if not art:
    shutil.copyfile(here / 'vendor' / 'three.min.js', out.parent / 'three.min.js')
    shutil.copyfile(here / 'vendor' / 'city-ambience.mp3', out.parent / 'city-ambience.mp3')   # the street recording (CC BY-SA 4.0, vendor/SOUNDS.md)
    shutil.copyfile(here / 'vendor' / 'Galmuri11-Bold.woff2', out.parent / 'Galmuri11-Bold.woff2')   # the pixel font (SIL OFL 1.1, vendor/Galmuri-OFL.md)
out.write_text(html, encoding='utf-8')
# the real-roads test (real/): OpenStreetMap data inlined beside its code, as real.html
rh = (here / 'real' / 'real.html').read_text(encoding='utf-8')
rdata = (here / 'real' / 'gwh.json').read_text(encoding='utf-8')
rarrows = (here / 'real' / 'arrows.json').read_text(encoding='utf-8')   # Seoul's road arrows (OA-15536, 공공누리 1유형)
rlines = (here / 'real' / 'lines.json').read_text(encoding='utf-8')   # Seoul's painted lines (OA-15537, 공공누리 1유형)
rjs = (here / 'real' / 'real.js').read_text(encoding='utf-8')
rlib = '\n'.join('<script>\n%s\n</script>' % (here / 'src' / n).read_text(encoding='utf-8') for n in ('pix.js', 'cars.js'))   # the game's car models
rh = rh.replace('Galmuri11-Bold.woff2', font).replace('<!--SCRIPTS-->', '<script src="%s"></script>\n%s\n<script>window.OSMDATA=%s;window.SEOULARROWS=%s;window.SEOULLINES=%s;</script>\n<script>\n%s\n</script>' % (three, rlib, rdata, rarrows, rlines, rjs))
rout = out.parent / ('real.html' if not art else 'real-roads.html')
rout.write_text(rh, encoding='utf-8'); print('wrote', rout, len(rh.encode('utf-8')), 'bytes')
print('wrote', out, len(html.encode('utf-8')), 'bytes')
