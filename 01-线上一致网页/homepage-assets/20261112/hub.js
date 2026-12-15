/* hubcoord.cn homepage motion · 2026-11-12
   Scroll-scrubbed frames rendered from the real Nanjing South 3D model,
   plus one parallax idea per module. No dependencies. */
(() => {
  'use strict';
  const BASE = (document.currentScript && document.currentScript.src)
    ? new URL('./seq/', document.currentScript.src).href
    : './homepage-assets/20261112/seq/';
  const doc = document.documentElement;
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const range = (p, a, b) => clamp((p - a) / (b - a));
  const smooth = t => t * t * (3 - 2 * t);
  const outCubic = t => 1 - Math.pow(1 - t, 3);
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  let vw = innerWidth, vh = innerHeight, mobile = vw < 861;

  /* ---------- frame sequence on canvas ---------- */
  class Seq {
    constructor(canvas, names) {
      this.c = canvas; this.ctx = canvas.getContext('2d');
      this.names = names; this.imgs = new Array(names.length); this.ok = new Array(names.length).fill(false);
      this.want = 0; this.blend = null; this.started = false;
      this.size();
    }
    size() {
      const dpr = Math.min(devicePixelRatio || 1, 2);
      const w = this.c.clientWidth, h = this.c.clientHeight;
      this.c.width = Math.round(w * dpr); this.c.height = Math.round(h * dpr);
      this.res = this.c.width > 900 ? 1600 : 800;
      this.draw(this.want, this.blend);
    }
    order() { // coarse-to-fine so scrubbing works before everything arrives
      const n = this.names.length, seen = new Set(), out = [];
      for (const step of [Math.max(1, n >> 2), Math.max(1, n >> 3), 4, 2, 1])
        for (let i = 0; i < n; i += step) if (!seen.has(i)) { seen.add(i); out.push(i); }
      if (!seen.has(n - 1)) out.push(n - 1);
      return out;
    }
    start() {
      if (this.started) return; this.started = true;
      const queue = this.order(); let active = 0;
      const next = () => {
        while (active < 6 && queue.length) {
          const i = queue.shift(); active++;
          const im = new Image(); im.decoding = 'async';
          im.onload = () => { this.ok[i] = true; active--; if (Math.abs(i - this.want) < 3 || i === this.blend?.i) this.draw(this.want, this.blend); next(); };
          im.onerror = () => { active--; next(); };
          im.src = `${BASE}${this.names[i]}-${this.res}.webp`;
          this.imgs[i] = im;
        }
      };
      next();
    }
    nearest(i) {
      for (let d = 0; d < this.names.length; d++) {
        if (this.ok[i - d]) return i - d;
        if (this.ok[i + d]) return i + d;
      }
      return -1;
    }
    draw(i, blend = null) {
      this.want = i; this.blend = blend;
      const k = this.nearest(Math.round(i));
      const { ctx, c } = this;
      ctx.clearRect(0, 0, c.width, c.height);
      if (k >= 0) { ctx.globalAlpha = 1; ctx.drawImage(this.imgs[k], 0, 0, c.width, c.height); }
      if (blend && this.ok[blend.i] && blend.a > 0) {
        ctx.globalAlpha = blend.a; ctx.drawImage(this.imgs[blend.i], 0, 0, c.width, c.height); ctx.globalAlpha = 1;
      }
    }
  }
  const names = (prefix, n) => Array.from({ length: n }, (_, i) => `${prefix}-${String(i).padStart(2, '0')}`);
  const heroSeq = new Seq($('#heroSeq'), names('hero', 48));
  const turnSeq = new Seq($('#turnSeq'), [...names('turn', 36), 'turn-actors']);
  heroSeq.start();
  new IntersectionObserver((es, o) => { if (es.some(e => e.isIntersecting)) { turnSeq.start(); o.disconnect(); } },
    { rootMargin: '150% 0px' }).observe($('#m5'));

  /* ---------- progress helpers ---------- */
  const pinP = el => { const r = el.getBoundingClientRect(); return clamp(-r.top / Math.max(1, r.height - vh)); };
  const passP = el => { const r = el.getBoundingClientRect(); return clamp((vh - r.top) / (vh + r.height)); };
  const visible = el => { const r = el.getBoundingClientRect(); return r.bottom > -vh * .2 && r.top < vh * 1.2; };
  const win = (p, a, b, f = .035) => Math.min(range(p, a, a + f), 1 - range(p, b - f, b));

  /* ---------- hero ---------- */
  const H = {
    el: $('#top'), grid: $('.hero-grid'), mark: $('.hero-mark'), intro: $('.hero-intro'), fade: $('.hero-fadeout'),
    t1: $('.hero-mark .t1'), t2: $('.hero-mark .t2'), t3: $('.hero-mark .t3'), node: $('.hero-mark .nodeg'),
    canvas: $('#heroSeq'), rail: $$('.hero-rail li'), railBox: $('.hero-rail'), caps: $$('.hero-captions .cap'),
    title: $('.hero-title'), kicker: $('.hero-title .kicker'), lines: $$('.hero-title .ln'),
  };
  function hero(p) {
    const a = outCubic(range(p, 0, .15));
    const fadeMark = 1 - range(p, .03, .1);
    H.mark.style.opacity = fadeMark;
    H.t1.style.transform = `translateY(${-a * 70}px) scale(${1 + a * .55})`;
    H.t2.style.transform = `translateY(${a * 30}px) scale(${1 + a * 1.1})`;
    H.t3.style.transform = `translateY(${a * 130}px) scale(${1 + a * 1.9})`;
    H.node.style.transform = `translateY(${-a * 60}px) scale(${1 - a * .4})`;
    H.intro.style.opacity = 1 - range(p, .0, .06);
    H.intro.style.transform = `translateY(${-range(p, 0, .08) * 40}px)`;
    H.fade.style.opacity = 1 - range(p, 0, .04);
    H.grid.style.transform = `translateY(${-p * 140}px)`;

    const c = smooth(range(p, .07, .17));
    const T = smooth(range(p, .76, .92));
    const k = range(p, .08, .80);
    heroSeq.draw(k * 47);
    const s = (.84 + .16 * c) * (mobile ? 1 - T * .12 : 1 + T * .04);
    const sx = mobile ? 0 : T * Math.min(vw * .25, 390);
    const sy = mobile ? -T * vh * .17 : 0;
    H.canvas.style.opacity = c;
    H.canvas.style.transform = `translate(-50%, -50%) translate(${sx}px, ${sy}px) scale(${s})`;

    const capRanges = [[.10, .32], [.32, .54], [.54, .78]];
    H.caps.forEach((el, i) => {
      const v = win(p, ...capRanges[i]);
      el.style.opacity = v; el.style.transform = `translateY(${(1 - v) * 16}px)`;
    });
    H.railBox.style.opacity = range(p, .09, .14) * (1 - range(p, .74, .8));
    const step = p < .32 ? 0 : p < .54 ? 1 : 2;
    H.rail.forEach((li, i) => li.classList.toggle('on', i === step));

    const kv = smooth(range(p, .74, .83));
    H.kicker.style.opacity = kv; H.kicker.style.transform = `translateY(${(1 - kv) * 24}px)`;
    H.lines.forEach((ln, i) => {
      const v = smooth(range(p, .76 + i * .022, .86 + i * .022));
      ln.style.opacity = v; ln.style.transform = `translateY(${(1 - v) * 44}px)`;
    });
    H.title.classList.toggle('live', T > .6);
  }

  /* ---------- generic parallax: [data-speed] inside normal sections ---------- */
  const speedSections = $$('.m1, .m2, .m7, .contents').map(sec => ({ sec, items: $$('[data-speed]', sec) }));
  const rot = { 'c-back': -7, 'c-front': 6 };
  function speeds() {
    const amp = mobile ? 110 : 240;
    for (const { sec, items } of speedSections) {
      if (!visible(sec)) continue;
      const p = passP(sec);
      for (const el of items) {
        const y = (p - .5) * parseFloat(el.dataset.speed) * amp;
        const key = Object.keys(rot).find(c => el.classList.contains(c));
        const r = key ? rot[key] * (1 - smooth(range(p, .15, .55))) : 0;
        el.style.transform = `translate3d(0, ${y.toFixed(1)}px, 0)${r ? ` rotate(${r.toFixed(2)}deg)` : ''}`;
      }
    }
  }

  /* ---------- 01 phase line ---------- */
  const m1 = { el: $('#m1'), fill: $('.phase-fill') };
  function mod1() { if (visible(m1.el)) m1.fill.style.transform = `scaleX(${smooth(range(passP(m1.el), .28, .62))})`; }

  /* ---------- 02 counter-drifting wall ---------- */
  const m2 = { el: $('#m2'), cols: $$('.wall .col') };
  m2.cols.forEach(col => { // repeat tiles so the drifting columns never run dry
    Array.from(col.children).forEach(t => { const c = t.cloneNode(true); c.setAttribute('aria-hidden', 'true'); c.tabIndex = -1; c.querySelector('img').alt = ''; col.appendChild(c); });
  });
  function mod2() {
    if (!visible(m2.el)) return;
    const p = passP(m2.el), amp = mobile ? 160 : 300;
    m2.cols.forEach(col => { col.style.transform = `translate3d(0, ${((p - .5) * parseFloat(col.dataset.drift) * amp).toFixed(1)}px, 0)`; });
  }

  /* ---------- 03 cinema expand ---------- */
  const m3 = { el: $('#m3'), frame: $('#filmFrame'), poster: $('.film-poster'), copy: $('.film-copy'), title: $('.film-title') };
  function filmBox() { // final 16:9 box leaves room for the caption row underneath
    const g = Math.max(16, Math.min(64, vw * .042)), top = 64 + (mobile ? 24 : 28);
    const copyH = mobile ? 210 : 120;
    let w = Math.min(vw - 2 * g, (vh - top - copyH - 24) * 16 / 9, 1500), h = w * 9 / 16;
    return { x: (vw - w) / 2, y: mobile ? Math.max(top, (vh - h - copyH) / 2) : top, w, h };
  }
  function mod3() {
    if (!visible(m3.el)) return;
    const p = pinP(m3.el);
    const e = smooth(range(p, .04, .58));
    const B = filmBox();
    const w0 = B.w * (mobile ? .72 : .5), h0 = w0 * 9 / 16, x0 = (vw - w0) / 2, y0 = vh * (mobile ? .5 : .52);
    const w = w0 + (B.w - w0) * e, h = h0 + (B.h - h0) * e, x = x0 + (B.x - x0) * e, y = y0 + (B.y - y0) * e;
    m3.frame.style.width = `${w}px`; m3.frame.style.height = `${h}px`;
    m3.frame.style.transform = `translate(${x}px, ${y}px)`;
    m3.frame.style.borderRadius = `${6 - 3 * e}px`;
    m3.poster.style.transform = preview.style.transform = `scale(${1.12 - .12 * e})`;
    m3.title.style.transform = `translateY(${-e * 70}px) scale(${1 - e * .08})`;
    m3.title.style.opacity = 1 - range(p, .25, .5);
    const q = smooth(range(p, .52, .7));
    m3.copy.style.left = `${B.x}px`; m3.copy.style.width = `${B.w}px`; m3.copy.style.top = `${B.y + B.h + 22}px`;
    m3.copy.style.opacity = q; m3.copy.style.transform = `translateY(${(1 - q) * 24}px)`;
    m3.copy.classList.toggle('live', q > .5);
  }
  const video = $('#filmVideo'), preview = $('#filmPreview');
  // muted loop preview of the short film plays inside the expanding frame
  new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) {
      if (!preview.src) { preview.src = preview.dataset.src; preview.addEventListener('playing', () => preview.classList.add('on'), { once: true }); }
      if (video.hidden && !reduce) preview.play().catch(() => {});
    } else preview.pause();
  }), { rootMargin: '25% 0px' }).observe(m3.el);
  $('#filmPlay').addEventListener('click', () => {
    if (!video.src) video.src = (vw * (devicePixelRatio || 1) > 1300) ? video.dataset.src : video.dataset.srcSmall;
    preview.pause();
    video.hidden = false; m3.copy.style.visibility = 'hidden';
    video.currentTime = 0;
    video.play().catch(() => {});
    video.focus();
  });
  video.addEventListener('ended', () => { video.hidden = true; m3.copy.style.visibility = ''; preview.play().catch(() => {}); });

  /* ---------- 04 clause scrub + tilt ---------- */
  const m4 = { el: $('#m4'), claims: $$('.claims span'), steps: $$('.steps li'), browser: $('.browser') };
  function mod4() {
    if (!visible(m4.el)) return;
    const pinned = !mobile && !reduce;
    const p = pinned ? pinP(m4.el) : passP(m4.el);
    const th = pinned ? [.12, .36, .6] : [.3, .4, .5];
    m4.claims.forEach((s, i) => s.classList.toggle('on', p >= th[i]));
    m4.steps.forEach((s, i) => s.classList.toggle('on', p >= th[i]));
    const t = smooth(range(p, pinned ? 0 : .1, pinned ? .55 : .45));
    m4.browser.style.transform = `perspective(1400px) rotateX(${(1 - t) * 16}deg) translateY(${(1 - t) * 50}px) scale(${.94 + t * .06})`;
  }

  /* ---------- 05 model turntable ---------- */
  const m5 = { el: $('#m5'), canvas: $('#turnSeq'), lg: $$('.legend .lg') };
  function mod5() {
    if (!visible(m5.el)) return;
    const p = pinP(m5.el);
    const k = range(p, .03, .74);
    const a = smooth(range(p, .76, .9));
    turnSeq.draw(k * 35, { i: 36, a });
    m5.canvas.style.transform = `translate(-50%, -50%) scale(${.94 + k * .06})`;
    m5.lg[0].classList.toggle('on', a < .5);
    m5.lg[1].classList.toggle('on', a >= .5);
  }

  /* ---------- 06 slat assembly + branching path ---------- */
  const m6 = { el: $('#m6'), img: $('.slats-img'), slats: $$('.slat'), paths: $$('.b-path'), steps: $$('.branch-steps li') };
  const setSlatImg = () => { const u = m6.img.currentSrc || m6.img.src; m6.slats.forEach(s => s.style.setProperty('--img', `url("${u}")`)); };
  if (m6.img.complete) setSlatImg(); else m6.img.addEventListener('load', setSlatImg);
  // load the slat image early enough (it is lazy and fully transparent)
  m6.img.loading = 'eager';
  function mod6() {
    if (!visible(m6.el)) return;
    const p = passP(m6.el);
    m6.slats.forEach((s, i) => {
      const o = 1 - smooth(range(p, .12 + i * .035, .36 + i * .035));
      s.style.transform = `translate3d(0, ${((i % 2 ? -1 : 1) * o * (mobile ? 70 : 140)).toFixed(1)}px, 0)`;
      s.style.opacity = 1 - o * .9;
    });
    const d = range(p, .42, .72);
    m6.paths.forEach((pa, i) => { pa.style.strokeDasharray = '1'; pa.style.strokeDashoffset = String(1 - range(d, i * .2, 1)); });
    m6.steps.forEach((s, i) => s.classList.toggle('on', p >= [.44, .54, .64][i]));
  }

  /* ---------- contents rows ---------- */
  const tocObs = new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) { e.target.classList.add('in'); tocObs.unobserve(e.target); }
  }), { rootMargin: '0px 0px -8% 0px' });
  $$('.toc li').forEach((li, i) => { li.style.transitionDelay = `${(i % 7) * 70}ms`; tocObs.observe(li); });

  /* ---------- nav ---------- */
  const nav = $('#nav'), bar = $('#navBar');
  const navLinks = $$('.nav-links a');
  const mods = $$('.mod');
  const darkZones = $$('.night, .m3, .foot');
  function navUpdate() {
    const y = scrollY;
    nav.classList.toggle('on', y > H.el.offsetHeight - vh * .5);
    bar.style.transform = `scaleX(${clamp(y / Math.max(1, doc.scrollHeight - vh))})`;
    const probe = 32;
    nav.classList.toggle('dark', darkZones.some(z => { const r = z.getBoundingClientRect(); return r.top <= probe && r.bottom > probe; }));
    let cur = -1;
    mods.forEach((m, i) => { const r = m.getBoundingClientRect(); if (r.top <= vh * .45 && r.bottom > vh * .45) cur = i; });
    navLinks.forEach((a, i) => a.classList.toggle('cur', i === cur));
  }

  /* ---------- loop ---------- */
  let ticking = false;
  function frame() {
    ticking = false;
    if (!reduce) {
      if (visible(H.el)) hero(pinP(H.el));
      speeds(); mod1(); mod2(); mod3(); mod5(); mod6();
    }
    mod4();
    navUpdate();
  }
  const req = () => { if (!ticking) { ticking = true; requestAnimationFrame(frame); } };
  addEventListener('scroll', req, { passive: true });
  addEventListener('resize', () => {
    vw = innerWidth; vh = innerHeight; mobile = vw < 861;
    heroSeq.size(); turnSeq.size(); req();
  });

  if (reduce) { // static, readable states
    heroSeq.draw(47); turnSeq.start();
    const sh = () => { turnSeq.draw(18); };
    setTimeout(sh, 600); setTimeout(sh, 2000);
    m6.slats.forEach(s => s.style.display = 'none');
    $$('.claims span, .steps li, .branch-steps li').forEach(e => e.classList.add('on'));
  }
  requestAnimationFrame(() => { doc.classList.add('ready'); frame(); });
})();
