"""Render scroll-scrub frame sequences from the real Nanjing South 3D model.
Needs: python3 -m http.server 8768 --bind 127.0.0.1  (cwd = nanjing-scroll-story)
Usage: python3 src/render_model.py [hero|turn|all] [--test]
"""
import math, sys, json
from pathlib import Path
from playwright.sync_api import sync_playwright
OUT = Path(__file__).resolve().parent / 'render'
W, H = 1600, 1000
FULL = {'roof':180,'waiting':115,'rail':55,'arrival':0,'parking':-46,'metro':-86,'site':0,'connections':0,'access':0,'context':0}

def lerp(a,b,t): return a+(b-a)*t
def ease(t): return t*t*(3-2*t)
def sph(r, az, el, ty=0):
    az, el = math.radians(az), math.radians(el)
    return [[r*math.cos(el)*math.sin(az), ty + r*math.sin(el), r*math.cos(el)*math.cos(az)], [0, ty, 0]]
def keyed(keys, k):
    """keys: list of (t, dict) ; piecewise eased interpolation"""
    for (t0,a),(t1,b) in zip(keys, keys[1:]):
        if k <= t1:
            u = ease((k-t0)/(t1-t0) if t1>t0 else 1)
            return {n: lerp(a[n], b[n], u) for n in a}
    return dict(keys[-1][1])

HERO = [  # plan view far -> oblique overview -> layers lift apart
  (0.00, dict(r=1500, az=0,  el=89.0, ty=0,  lift=0)),
  (0.50, dict(r=1150, az=26, el=40,   ty=8,  lift=0)),
  (0.62, dict(r=1150, az=38, el=28,   ty=12, lift=0)),
  (1.00, dict(r=1380, az=50, el=22,   ty=40, lift=1)),
]
TURN = [  # governance districts turntable -> actors
  (0.00, dict(r=1750, az=-35, el=46, ty=0)),
  (1.00, dict(r=1450, az=95,  el=30, ty=0)),
]

INIT = """
window.__THREE_DEVTOOLS__ = new EventTarget();
window.__OBS__ = [];
window.__THREE_DEVTOOLS__.addEventListener('observe', e => window.__OBS__.push(e.detail));
"""
CSS = """*,*::before,*::after{background:transparent!important;box-shadow:none!important}
.hub-scene *:not(canvas){visibility:hidden!important}.hub-scene canvas{visibility:visible!important}"""

def prep(pg):
    pg.goto('http://127.0.0.1:8768/media/depth-render.html')
    pg.wait_for_function('window.__STORY_MODEL__ && window.__HUB_TEST__ && document.querySelector(".hub-app[data-ready=true]")', timeout=180000)
    pg.add_style_tag(content=CSS)
    pg.wait_for_timeout(2500)
    info = pg.evaluate("""() => {
      const o = window.__OBS__||[]; let s=0, r=0;
      for (const x of o) {
        if (x && x.isScene) { x.background = null; x.fog = null; s++; }
        if (x && x.isWebGLRenderer) { x.setClearColor(0x000000, 0); x.setClearAlpha && x.setClearAlpha(0); r++; }
      }
      return {scenes:s, renderers:r, total:o.length};
    }""")
    print('observed', info, flush=True)

def set_pose(pg, pose, settle=350):
    pg.evaluate("p => { window.__HUB_DEBUG__ = {raw:true, noShadows:true, pose:p}; }", pose)
    pg.wait_for_timeout(settle)

def render_hero(pg, n, test=False):
    pg.evaluate("() => { const a = window.__HUB_TEST__; a.setRunning(false); a.setView('exploded'); }")
    pg.wait_for_timeout(800)
    idx = [0, n//3, 2*n//3, n-1] if test else range(n)
    for i in idx:
        k = i/(n-1); c = keyed(HERO, k)
        lifts = {kk: v*c['lift'] for kk, v in FULL.items()}
        pg.evaluate("l => Object.assign(window.__STORY_LIFTS__, l)", lifts)
        set_pose(pg, sph(c['r'], c['az'], c['el'], c['ty']), 1700 if i else 2500)
        pg.screenshot(path=str(OUT/f'hero-{i:02d}.png'), omit_background=True)
        print('hero', i, flush=True)

def render_turn(pg, n, test=False):
    gov = lambda lens: f"""() => {{ const a=window.__HUB_TEST__; a.setRunning(false); a.setView('governance');
      a.setGovernance({{lens:'{lens}',district:'all',districts:['yuhuatai','jiangning','qinhuai'],districtMode:'multiple',opacity:.24,space:'all',category:'all',actorId:null,query:'',evidence:'case_text',cutaway:false}}); }}"""
    pg.evaluate(gov('districts')); pg.wait_for_timeout(1500)
    idx = [0, n//2, n-1] if test else range(n)
    for i in idx:
        k = i/(n-1); c = keyed(TURN, k)
        set_pose(pg, sph(c['r'], c['az'], c['el'], c['ty']), 500 if i else 2000)
        pg.screenshot(path=str(OUT/f'turn-{i:02d}.png'), omit_background=True)
        print('turn', i, flush=True)
    # end state: actors lens at final pose
    pg.evaluate(gov('actors')); pg.wait_for_timeout(2000)
    pg.screenshot(path=str(OUT/'turn-actors.png'), omit_background=True)

if __name__ == '__main__':
    what = sys.argv[1] if len(sys.argv) > 1 else 'all'
    test = '--test' in sys.argv
    OUT.mkdir(exist_ok=True)
    with sync_playwright() as p:
        b = p.chromium.launch(headless=True, args=['--use-angle=metal','--enable-gpu','--ignore-gpu-blocklist'])
        pg = b.new_page(viewport={'width':W,'height':H}, device_scale_factor=1)
        pg.add_init_script(INIT)
        prep(pg)
        if what in ('hero','all'): render_hero(pg, 48, test)
        if what in ('turn','all'):
            prep(pg); render_turn(pg, 36, test)
        b.close()
