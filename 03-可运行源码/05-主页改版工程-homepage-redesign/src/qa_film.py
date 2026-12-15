import asyncio
from playwright.async_api import async_playwright
async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch(channel='chrome')
        for name, vp in [('d', {'width':1440,'height':900}), ('m', {'width':390,'height':844})]:
            pg = await (await b.new_context(viewport=vp, is_mobile=name=='m')).new_page()
            errs=[]; pg.on('pageerror', lambda e: errs.append(str(e)))
            await pg.goto('http://127.0.0.1:8792/'); await pg.wait_for_timeout(1500)
            for f in (.2, .8):
                y = await pg.evaluate(f"(()=>{{const e=document.getElementById('m3');return e.getBoundingClientRect().top+scrollY+(e.offsetHeight-innerHeight)*{f}}})()")
                await pg.evaluate(f'scrollTo(0,{int(y)})'); await pg.wait_for_timeout(2500)
                await pg.screenshot(path=f'qa/film-{name}-{int(f*100)}.png')
            st = await pg.evaluate("(()=>{const v=document.getElementById('filmPreview');return {src:v.currentSrc.slice(-30),paused:v.paused,on:v.classList.contains('on'),t:v.currentTime}})()")
            await pg.click('#filmPlay'); await pg.wait_for_timeout(2500)
            st2 = await pg.evaluate("(()=>{const v=document.getElementById('filmVideo');return {src:v.currentSrc.slice(-30),t:v.currentTime,muted:v.muted,hidden:v.hidden}})()")
            print(name, 'preview', st, 'play', st2, errs)
            await pg.goto('http://127.0.0.1:8792/film.html'); await pg.wait_for_timeout(1500)
            await pg.screenshot(path=f'qa/filmpage-{name}.png', full_page=True)
        await b.close()
asyncio.run(main())
