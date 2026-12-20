// Pala landing site: scroll scenes, reveals, accordions, menu and the cursor label.
// Plain ES module, no dependencies. Every effect has a static fallback for reduced motion.

const root = document.documentElement;
root.classList.add('js');

const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)');
const finePointer = matchMedia('(hover: hover) and (pointer: fine)');
const wideScreen = matchMedia('(min-width: 981px)');

const NAV_PILL_AFTER_PX = 80;
const HERO_GROW_END = 0.55; // share of the hero scroll spent growing the card
const HERO_CAPTION_AT = 0.62;
const COUNT_MS = 1600;
const CLOCK_TICK_MS = 15000;
const IST = 'Asia/Kolkata';

const $ = (sel, el = document) => el.querySelector(sel);
const $$ = (sel, el = document) => Array.from(el.querySelectorAll(sel));
const clamp01 = (n) => Math.min(1, Math.max(0, n));
const easeOutCubic = (t) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/* ---------- Split headings into words that rise in turn ---------- */
function splitWords(el) {
  let index = 0;
  const walk = (node) => {
    Array.from(node.childNodes).forEach((child) => {
      if (child.nodeType === Node.TEXT_NODE) {
        const parts = child.textContent.split(/(\s+)/);
        if (!parts.some((p) => p.trim())) return;
        const frag = document.createDocumentFragment();
        parts.forEach((part) => {
          if (!part) return;
          if (!part.trim()) { frag.append(document.createTextNode(part)); return; }
          const outer = document.createElement('span');
          const inner = document.createElement('span');
          outer.className = 'w';
          inner.className = 'w__i';
          inner.style.setProperty('--i', String(index++));
          inner.textContent = part;
          outer.append(inner);
          frag.append(outer);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === Node.ELEMENT_NODE && !child.matches('svg, .dot')) {
        walk(child);
      }
    });
  };
  // Words stay real inline text, so screen readers read the sentence as before.
  walk(el);
}

/* ---------- Count-up numbers ---------- */
function countUp(el) {
  const target = Number(el.dataset.count);
  const decimals = Number(el.dataset.decimals || 0);
  if (!Number.isFinite(target)) return;
  const format = (n) => n.toFixed(decimals);
  if (reduceMotion.matches) { el.textContent = format(target); return; }
  const start = performance.now();
  const step = (now) => {
    const t = clamp01((now - start) / COUNT_MS);
    el.textContent = format(target * easeOutCubic(t));
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/* ---------- Reveal on scroll ---------- */
function initReveals() {
  $$('[data-split]').forEach(splitWords);
  const targets = $$('[data-split], [data-reveal], [data-phone], [data-count]');
  if (!('IntersectionObserver' in window)) {
    targets.forEach((el) => el.classList.add('is-in'));
    return;
  }
  const io = new IntersectionObserver((entries) => {
    entries.forEach((entry) => {
      if (!entry.isIntersecting) return;
      const el = entry.target;
      el.classList.add('is-in');
      if (el.hasAttribute('data-count')) countUp(el);
      io.unobserve(el);
    });
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.15 });
  targets.forEach((el) => io.observe(el));
}

/* ---------- Navigation: bar becomes a pill; full-screen menu ---------- */
function initNav() {
  const nav = $('[data-nav]');
  const menu = $('[data-menu]');
  const opener = $('[data-menu-open]');
  if (!nav || !menu || !opener) return;

  const setPill = () => nav.classList.toggle('nav--pill', scrollY > NAV_PILL_AFTER_PX);
  setPill();
  addEventListener('scroll', setPill, { passive: true });

  const focusables = () => $$('a[href], button:not([disabled])', menu);
  const onKey = (e) => {
    if (e.key === 'Escape') { close(); return; }
    if (e.key !== 'Tab') return;
    const items = focusables();
    const first = items[0];
    const last = items[items.length - 1];
    if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  };
  function open() {
    menu.hidden = false;
    opener.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKey);
    const firstLink = $('[data-menu-link]', menu);
    if (firstLink) firstLink.focus();
  }
  function close(returnFocus = true) {
    if (menu.hidden) return;
    menu.hidden = true;
    opener.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKey);
    if (returnFocus) opener.focus();
  }
  opener.addEventListener('click', open);
  $('[data-menu-close]', menu)?.addEventListener('click', () => close());
  $$('a', menu).forEach((a) => a.addEventListener('click', () => close(false)));
}

/* ---------- Hero: the card grows from the headline to fill the screen ---------- */
function initHero() {
  const hero = $('[data-hero]');
  if (!hero) return null;
  const slot = $('.hero__slot', hero);
  const card = $('[data-hero-card]', hero);
  const images = $$('img', card);
  const caption = $('[data-hero-cap]', hero);
  const left = $('[data-hero-left]', hero);
  const right = $('[data-hero-right]', hero);
  const kicker = $('.hero__kicker', hero);
  const serifRow = $('.hero__row--serif', hero);
  const hindiLine = $('.hero__hi', hero);
  const plates = $$('.plate', hero);
  let shown = 0;

  const show = (i) => {
    if (i === shown) return;
    images[shown]?.classList.remove('is-on');
    images[i]?.classList.add('is-on');
    shown = i;
  };

  const SLOT_RADIUS_EM = 0.12;
  const SLOT_TILT_DEG = -5;

  return function update() {
    // Reduced motion keeps the resting state: the card sits in the headline.
    const range = hero.offsetHeight - innerHeight;
    const p = reduceMotion.matches || range <= 0 ? 0 : clamp01(-hero.getBoundingClientRect().top / range);
    const e = easeInOut(clamp01(p / HERO_GROW_END));

    // The card is laid out at screen size, centred on its slot. At rest it is scaled
    // down and clipped to the slot's shape; it grows to scale 1 with no clip.
    const r = slot.getBoundingClientRect();
    const vw = card.offsetWidth || innerWidth;
    const vh = card.offsetHeight || innerHeight;
    const s0 = Math.max(r.width / vw, r.height / vh);
    const insetX = ((vw - r.width / s0) / 2) * (1 - e);
    const insetY = ((vh - r.height / s0) / 2) * (1 - e);
    const fontPx = parseFloat(getComputedStyle(slot).fontSize) || 100;
    const radius = ((SLOT_RADIUS_EM * fontPx) / s0) * (1 - e);
    const scale = s0 + (1 - s0) * e;
    const dx = innerWidth / 2 - (r.left + r.width / 2);
    const dy = innerHeight / 2 - (r.top + r.height / 2);
    card.style.transform = `translate(${dx * e}px, ${dy * e}px) scale(${scale}) rotate(${SLOT_TILT_DEG * (1 - e)}deg)`;
    card.style.clipPath = `inset(${insetY}px ${insetX}px round ${radius}px)`;
    card.style.setProperty('--shade', String(e));

    // Plates fan out and fade; words part to the sides.
    plates.forEach((plate) => {
      plate.style.setProperty('--k', String(1 + e * 6));
      plate.style.opacity = String(1 - e * 1.4);
    });
    const fade = String(clamp01(1 - e * 1.6));
    left.style.transform = `translateX(${-e * 55}vw)`;
    right.style.transform = `translateX(${e * 55}vw)`;
    kicker.style.transform = `translateY(${-e * 30}vh)`;
    serifRow.style.transform = `translateY(${e * 30}vh)`;
    if (hindiLine) hindiLine.style.transform = `translateY(${e * 36}vh)`;
    [left, right, kicker, serifRow, hindiLine].forEach((el) => { if (el) el.style.opacity = fade; });

    // After the card fills the screen, step through Pala's frames.
    const after = clamp01((p - HERO_GROW_END) / (1 - HERO_GROW_END));
    show(p < HERO_GROW_END ? 0 : Math.min(images.length - 1, Math.floor(after * images.length)));
    // The first frame carries this line already, so the caption joins from the second.
    caption?.classList.toggle('is-on', p > HERO_CAPTION_AT && shown > 0);
  };
}

/* ---------- Track: a pinned rail that scrolls sideways ---------- */
function initTrack() {
  const track = $('[data-track]');
  const rail = $('[data-track-rail]', track || document);
  const bar = $('[data-track-bar]', track || document);
  if (!track || !rail) return { update() {}, size() {} };
  let distance = 0;

  const active = () => wideScreen.matches && !reduceMotion.matches;
  const size = () => {
    if (!active()) {
      track.style.height = '';
      rail.style.transform = '';
      return;
    }
    distance = Math.max(0, rail.scrollWidth - innerWidth);
    track.style.height = `${distance + innerHeight}px`;
  };
  const update = () => {
    if (!active() || distance === 0) return;
    const p = clamp01(-track.getBoundingClientRect().top / distance);
    rail.style.transform = `translate3d(${-p * distance}px, 0, 0)`;
    if (bar) bar.style.transform = `scaleX(${p})`;
  };
  return { update, size };
}

/* ---------- Accordions; the How it works one drives a media card ---------- */
function initAccordions() {
  $$('[data-acc]').forEach((acc) => {
    const items = $$('[data-acc-item]', acc);
    const media = acc.parentElement?.querySelector('.media');
    const mediaImg = media && $('[data-media-img]', media);
    const mediaTag = media && $('[data-media-tag]', media);
    const mediaCap = media && $('[data-media-cap]', media);

    const setOpen = (item, open) => {
      const body = $('.acc__body', item);
      const btn = $('button', item);
      btn.setAttribute('aria-expanded', String(open));
      if (!body) return;
      if (open) {
        item.classList.add('is-open');
        body.style.maxHeight = `${body.scrollHeight}px`;
      } else {
        body.style.maxHeight = `${body.scrollHeight}px`;
        void body.offsetHeight; // start the collapse from the current height
        item.classList.remove('is-open');
        body.style.maxHeight = '0px';
      }
    };

    const swapMedia = (item) => {
      if (!mediaImg || !item.dataset.img) return;
      mediaImg.classList.add('is-swap');
      setTimeout(() => {
        mediaImg.src = item.dataset.img;
        media.classList.toggle('is-contain', item.hasAttribute('data-contain'));
        if (mediaTag) mediaTag.textContent = item.dataset.tag || '';
        if (mediaCap) mediaCap.textContent = item.dataset.cap || '';
        const done = () => mediaImg.classList.remove('is-swap');
        if (mediaImg.complete) requestAnimationFrame(done);
        else mediaImg.addEventListener('load', done, { once: true });
      }, reduceMotion.matches ? 0 : 220);
    };

    items.forEach((item) => {
      const isOpen = item.classList.contains('is-open');
      $('button', item).setAttribute('aria-expanded', String(isOpen));
      const body = $('.acc__body', item);
      if (body) body.style.maxHeight = isOpen ? `${body.scrollHeight}px` : '0px';

      $('button', item).addEventListener('click', () => {
        const opening = !item.classList.contains('is-open');
        items.forEach((other) => { if (other !== item && other.classList.contains('is-open')) setOpen(other, false); });
        setOpen(item, opening);
        if (opening) swapMedia(item);
      });
    });

    // Keep open panels sized correctly when text reflows.
    addEventListener('resize', () => {
      items.filter((i) => i.classList.contains('is-open')).forEach((i) => {
        const body = $('.acc__body', i);
        if (body) body.style.maxHeight = `${body.scrollHeight}px`;
      });
    });
  });
}

/* ---------- Live IST clock and the current hour of the night ---------- */
function istMinutes() {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone: IST, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .formatToParts(new Date());
  const get = (type) => Number(parts.find((p) => p.type === type)?.value || 0);
  return { h: get('hour'), m: get('minute') };
}
const toMinutes = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
};

function initClock() {
  const clocks = $$('[data-clock]');
  const hours = $$('[data-hours] [data-from]');
  const tick = () => {
    const { h, m } = istMinutes();
    const text = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
    clocks.forEach((c) => { c.textContent = text; });
    const now = h * 60 + m;
    hours.forEach((slot) => {
      const from = toMinutes(slot.dataset.from);
      let to = toMinutes(slot.dataset.to);
      if (to <= from) to += 24 * 60;
      const t = now < from ? now + 24 * 60 : now;
      slot.classList.toggle('is-now', t >= from && t < to);
    });
  };
  tick();
  setInterval(tick, CLOCK_TICK_MS);
}

/* ---------- Waveform bars get a stagger index ---------- */
function initWave() {
  $$('.wave i').forEach((bar, i) => bar.style.setProperty('--i', String(i)));
}

/* ---------- Cursor label over media ---------- */
function initCursor() {
  const el = $('[data-cursor-el]');
  const txt = $('[data-cursor-txt]');
  if (!el || !txt || !finePointer.matches || reduceMotion.matches) return;
  let x = innerWidth / 2;
  let y = innerHeight / 2;
  let cx = x;
  let cy = y;
  let running = false;
  const follow = () => {
    cx += (x - cx) * 0.2;
    cy += (y - cy) * 0.2;
    el.style.transform = `translate3d(${cx}px, ${cy}px, 0)`;
    running = el.classList.contains('is-on') || Math.abs(x - cx) > 0.5 || Math.abs(y - cy) > 0.5;
    if (running) requestAnimationFrame(follow);
  };
  addEventListener('pointermove', (e) => {
    x = e.clientX;
    y = e.clientY;
    if (!running) { running = true; requestAnimationFrame(follow); }
  }, { passive: true });
  $$('[data-cursor]').forEach((target) => {
    target.addEventListener('pointerenter', () => { txt.textContent = target.dataset.cursor; el.classList.add('is-on'); });
    target.addEventListener('pointerleave', () => el.classList.remove('is-on'));
  });
}

/* ---------- Boot ---------- */
function boot() {
  initReveals();
  initNav();
  initAccordions();
  initClock();
  initWave();
  initCursor();

  const heroUpdate = initHero();
  const track = initTrack();
  let queued = false;
  const frame = () => {
    queued = false;
    heroUpdate?.();
    track.update();
  };
  const request = () => { if (!queued) { queued = true; requestAnimationFrame(frame); } };
  const resize = () => { track.size(); request(); };

  track.size();
  frame();
  addEventListener('scroll', request, { passive: true });
  addEventListener('resize', resize);
  addEventListener('load', resize);
  [reduceMotion, wideScreen].forEach((mq) => mq.addEventListener('change', resize));
}

try {
  boot();
} catch (err) {
  // Never leave content hidden if a script error happens: show everything statically.
  root.classList.remove('js');
  console.error('Pala site script failed; showing the static page.', err);
}
