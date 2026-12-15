import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome')
        pg = await (await b.new_context(viewport={'width':1440,'height':900})).new_page()
        bad=[]
        pg.on('response', lambda r: bad.append(f'{r.status} {r.url}') if r.status>=400 else None)
        pg.on('pageerror', lambda e: bad.append(str(e)))
        await pg.goto('https://hubcoord.cn/', wait_until='load'); await pg.wait_for_timeout(3000)
        await pg.screenshot(path='qa/live-load.png')
        await pg.evaluate("scrollTo(0, document.querySelector('#top').offsetHeight - innerHeight)"); await pg.wait_for_timeout(1500)
        await pg.screenshot(path='qa/live-hero-end.png')
        y = await pg.evaluate("(()=>{const e=document.getElementById('m3');return e.getBoundingClientRect().top+scrollY+(e.offsetHeight-innerHeight)*.85})()")
        await pg.evaluate(f'scrollTo(0,{int(y)})'); await pg.wait_for_timeout(1200)
        await pg.click('#filmPlay'); await pg.wait_for_timeout(5000)
        st = await pg.evaluate("(()=>{const v=document.getElementById('filmVideo');return {hidden:v.hidden,t:v.currentTime,rs:v.readyState,src:v.currentSrc.slice(-60),err:v.error&&v.error.code}})()")
        print('video', st)
        await pg.screenshot(path='qa/live-video.png')
        print('bad', bad[:10])
        await b.close()
asyncio.run(main())
