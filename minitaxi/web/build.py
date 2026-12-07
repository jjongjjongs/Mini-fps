#!/usr/bin/env python3
"""Mini-Taxi 를 앱 파일로 묶는다. 게임은 서울 실제 지도(real/)에서 한다. 옛 픽셀 도시는 없앴다(git 기록에만 남아 있다).

    python3 minitaxi/web/build.py             -> minitaxi/src/main/assets/index.html (앱이 여는 파일) 과 real.js, seoul/
    python3 minitaxi/web/build.py --artifact  -> minitaxi/web/out/mini-taxi.html (브라우저 미리보기용, 지도 파일은 옆에 따로)

index.html = real/real.html 에 three.js(r128), src/pix.js·cars.js(차 모형), real/region.js(지도 칸 불러오기),
real/biz.js(제목 화면·손님·요금·저장)를 넣은 것. real.js(도로·교통·그림)는 region.js 가 지도를 모은 뒤 읽는다.
서울 지도 칸(seoul/, tools/seoul_tiles.py·seoul_marks.py 가 만든 gzip JSON)은 그대로 옆에 복사한다. 안드로이드 빌드는
assets 의 .gz 를 풀고 이름에서 .gz 를 떼므로 region.js 가 둘 다 읽는다.
"""
import pathlib, shutil, sys
here = pathlib.Path(__file__).resolve().parent
art = '--artifact' in sys.argv
three = 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js' if art else 'three.min.js'
font = 'https://cdn.jsdelivr.net/npm/galmuri@2.40.3/dist/Galmuri11-Bold.woff2' if art else 'Galmuri11-Bold.woff2'
out = here / 'out' / 'mini-taxi.html' if art else here.parent / 'src' / 'main' / 'assets' / 'index.html'
out.parent.mkdir(parents=True, exist_ok=True)
if not art:
    for old in ('real.html',):   # the old test page's name, from before the game moved to Seoul
        if (out.parent / old).exists(): (out.parent / old).unlink()
    shutil.copyfile(here / 'vendor' / 'three.min.js', out.parent / 'three.min.js')
    if (out.parent / 'city-ambience.mp3').exists(): (out.parent / 'city-ambience.mp3').unlink()   # the street recording, taken out (0.51)
    shutil.copyfile(here / 'vendor' / 'Galmuri11-Bold.woff2', out.parent / 'Galmuri11-Bold.woff2')   # the pixel font (SIL OFL 1.1, vendor/Galmuri-OFL.md)
    shutil.copyfile(here / 'real' / 'real.js', out.parent / 'real.js')
    sd = out.parent / 'seoul'
    if sd.exists(): shutil.rmtree(sd)   # the real map's tiles: no longer shipped (0.70: the game is in the made-up 한빛시)
    cd = out.parent / 'city'
    if cd.exists(): shutil.rmtree(cd)
    shutil.copytree(here / 'city', cd)   # 한빛시 (tools/fake_city.py)
rh = (here / 'real' / 'real.html').read_text(encoding='utf-8')
lib = '\n'.join('<script>\n%s\n</script>' % (here / 'src' / n).read_text(encoding='utf-8') for n in ('pix.js', 'cars.js'))
own = '\n'.join('<script>\n%s\n</script>' % (here / 'real' / n).read_text(encoding='utf-8') for n in ('region.js', 'biz.js', 'sound.js', 'career.js', 'stars.js', 'drive.js', 'walk.js'))
rh = rh.replace('Galmuri11-Bold.woff2', font).replace('<!--SCRIPTS-->', '<script src="%s"></script>\n%s\n%s' % (three, lib, own))
out.write_text(rh, encoding='utf-8'); print('wrote', out, len(rh.encode('utf-8')), 'bytes')
