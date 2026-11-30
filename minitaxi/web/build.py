#!/usr/bin/env python3
"""Mini-Taxi 를 한 장짜리 HTML 로 묶는다.

    python3 minitaxi/web/build.py             -> minitaxi/src/main/assets/index.html (앱이 여는 파일)
    python3 minitaxi/web/build.py --artifact  -> minitaxi/web/out/mini-taxi.html (브라우저 미리보기용)

src/head.html 의 <!--SCRIPTS--> 자리에 src/*.js 를 아래 순서대로 넣는다. 외부 라이브러리는 쓰지 않는다(캔버스 2D).
"""
import pathlib, sys
here = pathlib.Path(__file__).resolve().parent
ORDER = ['pix.js', 'city.js', 'sprites.js', 'game.js', 'ui.js']
head = (here / 'src' / 'head.html').read_text(encoding='utf-8')
js = '\n'.join('<script>\n// ---- %s ----\n%s\n</script>' % (n, (here / 'src' / n).read_text(encoding='utf-8')) for n in ORDER)
html = head.replace('<!--SCRIPTS-->', js)
if '--artifact' in sys.argv:
    out = here / 'out' / 'mini-taxi.html'
else:
    out = here.parent / 'src' / 'main' / 'assets' / 'index.html'
out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(html, encoding='utf-8')
print('wrote', out, len(html.encode('utf-8')), 'bytes')
