import asyncio, sys
from playwright.async_api import async_playwright
OUT = sys.argv[1]
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width':1440,'height':900}, device_scale_factor=2)
        pg = await ctx.new_page()
        await pg.goto('https://hubcoord.cn/studio/', wait_until='networkidle', timeout=90000)
        await pg.wait_for_timeout(2500)
        await pg.screenshot(path=f'{OUT}/studio.png')
        await pg.goto('https://hubcoord.cn/portfolio.html', wait_until='load', timeout=180000)
        await pg.wait_for_timeout(3000)
        ids = await pg.evaluate("[...document.querySelectorAll('section[id]')].map(s=>s.id+':'+Math.round(s.getBoundingClientRect().top+scrollY)+':'+(s.querySelector('h2,h1')?.textContent||'').trim().slice(0,30))")
        print('\n'.join(ids))
        H = await pg.evaluate('document.documentElement.scrollHeight')
        for i,f in enumerate([0.05,0.15,0.25,0.35,0.45,0.55,0.65,0.75,0.85]):
            await pg.evaluate(f'window.scrollTo(0,{int(H*f)})')
            await pg.wait_for_timeout(1500)
            await pg.screenshot(path=f'{OUT}/pf-{i}.png')
        await b.close()
asyncio.run(main())
