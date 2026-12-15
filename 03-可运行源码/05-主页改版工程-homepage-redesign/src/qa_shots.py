import sys, asyncio
from playwright.async_api import async_playwright
URL = sys.argv[1] if len(sys.argv) > 1 else 'http://127.0.0.1:8792/'
OUT = sys.argv[2] if len(sys.argv) > 2 else 'qa'
async def run(p, name, vp, mobile=False):
    b = await p.chromium.launch()
    ctx = await b.new_context(viewport=vp, device_scale_factor=1, is_mobile=mobile, has_touch=mobile)
    pg = await ctx.new_page()
    errs = []
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append(str(e)))
    await pg.goto(URL, wait_until='load'); await pg.wait_for_timeout(2600)
    await pg.screenshot(path=f'{OUT}/{name}-00-load.png')
    hero = await pg.evaluate("document.querySelector('#top').offsetHeight - innerHeight")
    for f in [.12, .25, .45, .66, .86, 1.0]:
        await pg.evaluate(f'scrollTo(0,{int(hero*f)})'); await pg.wait_for_timeout(900)
        await pg.screenshot(path=f'{OUT}/{name}-hero-{int(f*100):03d}.png')
    for sid, fracs in [('contents',[.3]),('m1',[.45]),('m2',[.5]),('m3',[.1,.45,.85]),('m4',[.05,.5,.9]),('m5',[.1,.5,.92]),('m6',[.35,.6]),('m7',[.5])]:
        for f in fracs:
            y = await pg.evaluate(f"""(()=>{{const e=document.getElementById('{sid}');const t=e.getBoundingClientRect().top+scrollY;const pin=getComputedStyle(e.querySelector(':scope>.stage')||e).position==='sticky';return pin? t+(e.offsetHeight-innerHeight)*{f} : t+(e.offsetHeight)*{f}-innerHeight*.5}})()""")
            await pg.evaluate(f'scrollTo(0,{int(y)})'); await pg.wait_for_timeout(900)
            await pg.screenshot(path=f'{OUT}/{name}-{sid}-{int(f*100):03d}.png')
    await pg.evaluate('scrollTo(0,document.documentElement.scrollHeight)'); await pg.wait_for_timeout(700)
    await pg.screenshot(path=f'{OUT}/{name}-zfoot.png')
    ow = await pg.evaluate('document.documentElement.scrollWidth - innerWidth')
    print(name, 'overflowX', ow, 'errors', errs[:5])
    await b.close()
async def main():
    async with async_playwright() as p:
        await run(p, 'd', {'width':1440,'height':900})
        await run(p, 'm', {'width':390,'height':844}, True)
asyncio.run(main())
