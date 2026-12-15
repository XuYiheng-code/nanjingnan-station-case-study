"""Build homepage-assets/20261112 from real project material (re-runnable)."""
from pathlib import Path
from PIL import Image, ImageEnhance
import shutil
ROOT = Path(__file__).resolve().parent.parent
PROJ = ROOT.parent.parent
OUT = ROOT / 'site/homepage-assets/20261112'; OUT.mkdir(parents=True, exist_ok=True)
SCR = Path('/private/tmp/claude-501/-Users-xuyiheng--claude-spares-spare-3OmLnd/75279b07-8f1e-4df4-abdf-9c750cbd9b53/scratchpad')
SHOTS = ROOT / 'src/shots'

def save(im, name, widths, q=80):
    im = im.convert('RGB')
    for w in widths:
        r = im if im.width <= w else im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
        r.save(OUT / f'{name}-{w}.webp', 'WEBP', quality=q, method=6)

# hero aerial: 1080p film frame, crop away overlays (left headline + bottom subtitle)
src = SCR / 'frames/aer-10.8.png'
if src.exists():
    im = Image.open(src).crop((560, 40, 1920, 880))
    im = ImageEnhance.Brightness(im).enhance(1.18)
    im = ImageEnhance.Contrast(im).enhance(1.06)
    save(im, 'aerial', [1360, 800], 82)

photos = PROJ / '南雍治道-调研照片记录'
save(Image.open(photos / '南雍治道-南京南站入口.jpg'), 'field-entrance', [1400, 700])
save(Image.open(photos / '南雍治道-南京南站进站堵车现场.jpg'), 'field-traffic', [1400, 700])

depth = PROJ / 'nanjing-scroll-story/media/depth'
for i in range(9):
    save(Image.open(depth / f'explode-{i}.png'), f'explode-{i}', [1440, 800], 78)
for n in ['model-districts', 'model-actors']:
    save(Image.open(depth / f'{n}.png').resize((1440, 1000), Image.LANCZOS), n, [1440, 800], 78)

save(Image.open(SHOTS / 'studio.png'), 'studio', [1440, 720], 80)
# portfolio tiles: (file, box in 2x px) — main column only, no sidebar
tiles = {
  'pf-overview': ('pf-1.png', (480, 380, 2880, 1800)),
  'pf-decision': ('pf-2.png', (480, 380, 2880, 1800)),
  'pf-teaching': ('pf-3.png', (480, 0, 2880, 1240)),
  'pf-platform': ('pf-4.png', (480, 0, 2880, 1500)),
  'pf-review':   ('pf-7.png', (480, 0, 2880, 1600)),
  'pf-library':  ('pf-5.png', (480, 900, 2880, 1800)),
}
for name, (f, box) in tiles.items():
    save(Image.open(SHOTS / f).crop(box), name, [960], 78)

old = SCR / 'live/a'
for n in ['presentation', 'portfolio', 'game', 'assistant', 'model', 'film']:
    for w in (720, 1440):
        p = old / f'{n}-{w}.webp'
        if p.exists(): shutil.copy(p, OUT / p.name)
shutil.copy(SCR / 'live/a/nanyong-mark.svg', OUT / 'mark.svg')
total = sum(p.stat().st_size for p in OUT.iterdir())
print(len(list(OUT.iterdir())), 'files', round(total/1024), 'KB')
# presentation shot: drop the page's top bar
for w in (1440, 720):
    p = OUT / f'presentation-{w}.webp'
    im = Image.open(p); k = im.width / 1440
    im.crop((0, round(92*k), im.width, im.height)).save(p, 'WEBP', quality=80, method=6)
