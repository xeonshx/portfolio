// ─────────────────────────────────────────────────────────────
// THE REEL: curated order, strongest work first. No menus:
// every section is stacked on the page as the client scrolls.
// Videos are YouTube (Unlisted) embeds, listed in assets/videos.json —
// edit that file (e.g. straight in GitHub's web UI) to swap clips,
// no code changes needed. Keys must match SECTIONS[].key below.
// ─────────────────────────────────────────────────────────────
const SECTIONS = [
  { key: 'ugc', num: '01', title: 'UGC ADS', videos: [] },
  { key: 'hype', num: '02', title: 'HYPE & ANIMATION', videos: [] },
  { key: 'podcast-ai', num: '03', title: 'AI ENGINEERED ADS', videos: [] },
  { key: 'saas', title: 'SAAS ANIMATION ASSETS',
    sub: 'SaaS launch videos, X thread animations and animated product demos.',
    videos: [] },
  { key: 'vsl', num: '04', title: 'VSL', videos: [] },
  { key: 'voiceover', num: '05', title: 'PODCAST & BILINGUAL',
    sub: "A translated ad usually sounds translated. I write and voice EN/中文 versions myself, so both land like the original, not a dub.",
    videos: [] },
];

const reel = document.getElementById('reel');
const players = {}; // youtube video id -> YT.Player
let ytApiReady = false;
const pendingPlayers = [];

const ICONS = {
  play: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>',
  pause: '<svg viewBox="0 0 24 24" width="16" height="16" fill="currentColor"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>',
  unmute: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3z"/><path d="M15.5 12a3.5 3.5 0 00-2-3.16v6.32a3.5 3.5 0 002-3.16z"/></svg>',
  mute: '<svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M3 9v6h4l5 5V4L7 9H3z"/><path d="M19.5 8.5l-1-1-2.5 2.5-2.5-2.5-1 1L15 11l-2.5 2.5 1 1L16 12l2.5 2.5 1-1L17 11z"/></svg>',
};

// YouTube's "hqdefault" thumbnail frequently returns a 3-frame contact-sheet
// image for Shorts instead of one clean frame (a known platform quirk) —
// that's the "split/stitched" look. maxresdefault is a genuine single frame
// but doesn't exist for every video (YouTube returns a tiny 120x90 grey
// placeholder instead of a real 404 when it's missing, so we detect that
// and fall back down the chain rather than trusting a plain <img onerror>).
function setThumb(el, videoId, isBackground) {
  const chain = ['maxresdefault', 'sddefault', 'hqdefault'].map(size => `https://img.youtube.com/vi/${videoId}/${size}.jpg`);
  let i = 0;
  const tryNext = () => {
    const probe = new Image();
    probe.onload = () => {
      if (probe.naturalWidth <= 120 && i < chain.length - 1) { i++; tryNext(); return; }
      if (isBackground) el.style.backgroundImage = `url('${chain[i]}')`;
      else el.src = chain[i];
    };
    probe.onerror = () => { if (i < chain.length - 1) { i++; tryNext(); } };
    probe.src = chain[i];
  };
  tryNext();
}

function loadYouTubeApi() {
  if (window.YT || document.getElementById('yt-iframe-api')) return;
  const tag = document.createElement('script');
  tag.id = 'yt-iframe-api';
  tag.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(tag);
}
window.onYouTubeIframeAPIReady = () => {
  ytApiReady = true;
  pendingPlayers.forEach(mount => mount());
  pendingPlayers.length = 0;
};

function mountPlayer(el, videoId, tileEl) {
  if (!el) return;
  let readyTimer = null;
  const create = () => {
    players[el.id] = new YT.Player(el.id, {
      videoId,
      // No loop/playlist params here on purpose: setting them makes YouTube
      // treat the embed as a real playlist and show its own title/channel/
      // prev-next overlay even with controls:0. We loop manually instead
      // (see onStateChange below) to keep the embed completely chrome-free.
      playerVars: { mute: 1, autoplay: 1, controls: 0, rel: 0, playsinline: 1, modestbranding: 1, cc_load_policy: 0, iv_load_policy: 3 },
      events: {
        // Belt-and-suspenders: some browsers ignore the autoplay param on
        // first paint, leaving YouTube's own branded "not playing yet" card
        // visible. Forcing play here fixes that — BUT only for tiles that
        // are actually supposed to be playing right now: filmstrip tiles
        // (no tileEl/not gated) always autoplay, reel tiles only autoplay
        // if their section is currently on screen (tracked by the
        // IntersectionObserver below via dataset.visible).
        onReady: (e) => {
          e.target.mute();
          const shouldPlay = !tileEl || tileEl.dataset.gated !== 'true' || tileEl.dataset.visible === 'true';
          if (!shouldPlay) return;
          e.target.playVideo();
          // Autoplay can silently no-op when several iframes all initialize
          // in the same tick (common with the filmstrip). Nudge it again
          // shortly after if it still hasn't actually started.
          setTimeout(() => {
            if (e.target.getPlayerState?.() !== YT.PlayerState.PLAYING) e.target.playVideo();
          }, 1200);
        },
        onStateChange: (e) => {
          if (e.data === YT.PlayerState.ENDED) {
            e.target.seekTo(0);
            e.target.playVideo();
          }
          // YouTube turns its own captions on for muted autoplay; keep the
          // edit's burned-in captions as the only ones on screen.
          if (e.data === YT.PlayerState.PLAYING) { try { e.target.unloadModule('captions'); e.target.unloadModule('cc'); } catch (_) {} }
          if (!tileEl) return;
          const playing = e.data === YT.PlayerState.PLAYING;
          tileEl.classList.toggle('is-playing', playing);
          const playBtn = tileEl.querySelector('.ctl-play');
          if (playBtn) playBtn.innerHTML = playing ? ICONS.pause : ICONS.play;
          // Only reveal the real video once it's been stably playing for a
          // beat — the first PLAYING event can still flicker through a
          // buffering state, which is when YouTube's own branded title
          // card and play/pause icon can flash. Waiting skips past that.
          clearTimeout(readyTimer);
          if (playing) readyTimer = setTimeout(() => tileEl.classList.add('is-ready'), 700);
        },
      },
    });
  };
  ytApiReady ? create() : pendingPlayers.push(create);
}

// Play/pause (hover-revealed) and mute/unmute (always visible) per reel tile.
// Filmstrip tiles don't get these — they're decorative and always playing.
function wireControls(tileEl, embedId) {
  const playBtn = tileEl.querySelector('.ctl-play');
  const muteBtn = tileEl.querySelector('.ctl-mute');
  playBtn.innerHTML = ICONS.play;
  muteBtn.innerHTML = ICONS.mute;
  playBtn.onclick = (ev) => {
    ev.stopPropagation();
    const p = players[embedId];
    if (!p) return;
    p.getPlayerState() === YT.PlayerState.PLAYING ? p.pauseVideo() : p.playVideo();
  };
  muteBtn.onclick = (ev) => {
    ev.stopPropagation();
    const p = players[embedId];
    if (!p) return;
    const nowMuted = !p.isMuted();
    nowMuted ? p.mute() : p.unMute();
    muteBtn.classList.toggle('is-muted', nowMuted);
    muteBtn.innerHTML = nowMuted ? ICONS.mute : ICONS.unmute;
  };
}

// Tear a player fully down (frees the whole iframe/browser-context, not
// just a pause) and reset the tile so it can be cleanly re-mounted later.
function unmountPlayer(tileEl) {
  const id = tileEl.dataset.embed;
  const p = players[id];
  if (p) { try { p.destroy(); } catch (e) {} delete players[id]; }
  tileEl.dataset.mounted = 'false';
  tileEl.classList.remove('is-ready', 'is-playing');
  const wrap = tileEl.querySelector('.ytwrap');
  if (wrap) wrap.innerHTML = `<div id="${id}"></div>`; // fresh mount point
  const playBtn = tileEl.querySelector('.ctl-play');
  if (playBtn) playBtn.innerHTML = ICONS.play;
}

// Two observers, so RAM stays capped to what's actually near the viewport:
//
// lifeIO (wide margin) — CREATES the heavy YouTube embed as a tile gets
// close, and DESTROYS it once it's scrolled well away. Without the destroy
// half, scrolling through every section would accumulate all ~17 embeds and
// they'd never be freed — that was the real memory growth. Now only tiles
// near the viewport hold a live embed at any moment.
const lifeIO = new IntersectionObserver(entries => {
  entries.forEach(e => {
    const t = e.target;
    if (e.isIntersecting && t.dataset.mounted !== 'true') {
      t.dataset.mounted = 'true';
      t.classList.add('in');
      mountPlayer(t.querySelector('.ytwrap > div'), t.dataset.videoId, t);
    } else if (!e.isIntersecting && t.dataset.mounted === 'true') {
      unmountPlayer(t);
    }
  });
}, { rootMargin: '400px 0px', threshold: 0 });

// playIO (tight margin) — plays a mounted tile only while it's genuinely
// on screen, pauses it the moment it isn't. This is also what actually
// kicks off playback (YouTube defers autoplay until visible), so a tile
// mounted early by lifeIO doesn't start until it's really in view.
const playIO = new IntersectionObserver(entries => {
  entries.forEach(e => {
    const t = e.target;
    t.dataset.visible = e.isIntersecting ? 'true' : 'false';
    const p = players[t.dataset.embed];
    if (e.isIntersecting) p?.playVideo?.();
    else p?.pauseVideo?.();
  });
}, { rootMargin: '0px', threshold: 0.3 });

let tileSeq = 0;

const niceTitle = t => t.toLowerCase().replace(/^\S/, m => m.toUpperCase())
  .replace(/\b(ugc|ai|vsl)\b/gi, w => w.toUpperCase()).replace(/\bsaas\b/gi, 'SaaS');

function render() {
  reel.innerHTML = '';
  SECTIONS.forEach(sec => {
    // A section with no clips yet (e.g. a brand-new one) stays hidden
    // instead of showing "loading soon" placeholders on the live site.
    if (!sec.videos.length) return;
    const s = document.createElement('section');
    s.className = 'block';
    s.dataset.key = sec.key;
    s.innerHTML = `
      <div class="block-head">
        <h2 class="block-title">${niceTitle(sec.title)}</h2>
        ${sec.sub ? `<p class="block-sub">${sec.sub}</p>` : ''}
      </div>`;
    const grid = document.createElement('div');
    grid.className = 'grid';
    if (!sec.videos.length) {
      for (let i = 0; i < 3; i++) {
        const d = document.createElement('div');
        d.className = 'tile empty in';
        d.innerHTML = '<p>REEL<br>LOADING SOON</p>';
        grid.appendChild(d);
      }
    } else {
      sec.videos.forEach(item => {
        const d = document.createElement('div');
        d.className = item.ratio === '16:9' ? 'tile wide' : 'tile';
        const embedId = `yt-${tileSeq++}`;
        const cap = item.brand || item.title
          ? `<div class="vcap"><span>${item.brand || item.title}</span>${item.format ? `<small>${item.format}</small>` : ''}</div>`
          : '';
        d.dataset.embed = embedId;
        d.dataset.videoId = item.id;
        d.dataset.gated = 'true'; // reel tiles only play while their section is on screen
        d.innerHTML = `
          <div class="ytwrap"><div id="${embedId}"></div></div>
          <div class="cover"></div>
          <button class="ctl ctl-play" aria-label="Play or pause"></button>
          <button class="ctl ctl-mute is-muted" aria-label="Mute or unmute"></button>
          ${cap}`;
        setThumb(d.querySelector('.cover'), item.id, true);
        wireControls(d, embedId);
        // Player is created lazily (lifeIO) as the tile nears the viewport
        // and destroyed once it's far away; playIO starts/pauses playback
        // only while it's genuinely on screen.
        lifeIO.observe(d);
        playIO.observe(d);
        if (item.trend) {
          // A clip that went viral gets its own row: the video big, with
          // the real proof (X's trending story it led) beside it.
          const t = item.trend;
          const row = document.createElement('div');
          row.className = 'trend';
          row.appendChild(d);
          const X = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.9-6.4L6.3 22H3.2l7.3-8.3L1 2h6.3l4.4 5.8L18.9 2zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20z"/></svg>';
          const chip = document.createElement('a');
          chip.className = 'x-chip';
          chip.href = t.url; chip.target = '_blank'; chip.rel = 'noopener';
          chip.innerHTML = `${X}<b>Trending</b><span>${t.views} views</span>`;
          d.appendChild(chip);
          const ban = document.createElement('a');
          ban.className = 'x-banner';
          ban.href = t.url; ban.target = '_blank'; ban.rel = 'noopener';
          ban.innerHTML = `${X}<span class="xb-tag">Trending on X</span><span class="xb-date">${t.date}</span>
            <span class="xb-head">“${t.headline}”</span>
            <span class="xb-views">${t.views}<small>views</small></span><span class="xb-go">See it on X ↗</span>`;
          row.insertBefore(ban, d);
          s.appendChild(row);
          return;
        }
        grid.appendChild(d);
      });
    }
    s.appendChild(grid);
    reel.appendChild(s);
  });
}

// Filmstrip under the hero: static thumbnails only. Confirmed (including
// in Incognito, ruling out extensions) that live embeds here just don't
// autoplay reliably — the reel's per-tile IntersectionObserver approach
// works fine, but the strip's container-level trigger doesn't, and it's
// not worth shipping a "live" tile that actually just sits frozen. Zero
// RAM cost here; the real playback experience is the reel below.
function renderStrip() {
  const track = document.getElementById('stripTrack');
  track.innerHTML = '';
  const make = (item) => {
    const t = document.createElement('div');
    if (!item) {
      t.className = 'strip-tile empty';
      t.innerHTML = '<p>REEL<br>SOON</p>';
      return t;
    }
    t.className = 'strip-tile';
    t.innerHTML = `<img alt="" loading="lazy">`;
    setThumb(t.querySelector('img'), item.id, false);
    return t;
  };
  const picks = SECTIONS.flatMap(s => s.videos.slice(0, 2));
  const items = picks.length ? picks : Array(8).fill(null);
  const tileWidth = 210 + 12;
  const setsNeeded = Math.max(2, Math.ceil((window.innerWidth * 2.2) / (items.length * tileWidth)));
  const repeated = Array.from({ length: setsNeeded }, () => items).flat();
  repeated.forEach(item => track.appendChild(make(item)));
  track.style.setProperty('--sets', setsNeeded);
}

// Pull the video list from assets/videos.json — edit that file (even via
// GitHub's web UI on a phone) to swap clips; the site re-fetches it fresh
// on every load, no rebuild or code change required.
async function loadVideos() {
  try {
    const res = await fetch('assets/videos.json', { cache: 'no-store' });
    const data = await res.json();
    SECTIONS.forEach(sec => {
      sec.videos = (data[sec.key] || []).filter(v => v.id);
    });
  } catch (e) {
    console.warn('Could not load assets/videos.json', e);
  }
  loadYouTubeApi();
  render();
  renderStrip();
  renderIndex();
  buildRail();
  kineticAll();
}

// ── EDIT / BUILD mode tabs ──
const MODES = {
  edit: {
    pitch: 'I cut ads that <em>sell.</em>',
    roles: 'UGC ADS · AI ADS · VSL · ANIMATION · AI COACHING',
  },
  build: {
    pitch: 'I build things that <em>work.</em>',
    roles: 'DASHBOARDS · WORDPRESS · AUTOMATION',
  },
};

// Hero chip label -> where it should scroll to, per mode. EDIT chips map
// to a SECTIONS key (jumps to that reel block) or an element id (AI
// COACHING). BUILD chips all point at the single "what I ship" block
// since those three are rows within it, not separate sections.
const CHIP_TARGETS = {
  edit: { 'UGC ADS': 'ugc', 'ANIMATION': 'hype', 'AI ADS': 'podcast-ai', 'VSL': 'vsl', 'AI COACHING': '#coaching' },
  build: { 'DASHBOARDS': '#ship', 'WORDPRESS': '#ship', 'AUTOMATION': '#ship' },
};
function scrollToChipTarget(mode, label) {
  const target = CHIP_TARGETS[mode]?.[label];
  if (!target) return;
  const el = target.startsWith('#')
    ? document.querySelector(target)
    : document.querySelector(`#reel .block[data-key="${target}"]`);
  el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// Fill the BUILD terminal's `ship <args>` line once — each arg is a
// clickable span that jumps to the WHAT I SHIP block, mirroring the way
// the EDIT chips scroll to their sections.
function renderBuildStack() {
  const stack = document.getElementById('buildStack');
  if (!stack) return;
  const args = MODES.build.roles.split('·').map(r => r.trim().toLowerCase());
  stack.innerHTML = args.map(a => `<span class="arg">${a}</span>`).join(' ');
  stack.querySelectorAll('.arg').forEach(a => {
    a.onclick = () => document.getElementById('ship')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
}

function setMode(mode) {
  document.documentElement.dataset.mode = mode; // drives .edit-only / .build-only gating
  document.querySelectorAll('.mtab, .bnav-mode').forEach(b => b.classList.toggle('on', b.dataset.mode === mode));
  document.getElementById('world-edit').hidden = mode !== 'edit';
  document.getElementById('world-build').hidden = mode !== 'build';
  const pitch = document.getElementById('pitch');
  pitch.innerHTML = MODES[mode].pitch;
  // retrigger the rise-in on the swapped text
  pitch.classList.remove('swap'); void pitch.offsetWidth; pitch.classList.add('swap');
  if (location.hash !== '#' + mode) history.replaceState(null, '', '#' + mode);
  // pause any playing edit-world videos when leaving
  if (mode !== 'edit') Object.values(players).forEach(p => p?.pauseVideo?.());
  if (typeof buildRail === 'function') buildRail();
}
renderBuildStack();
document.querySelectorAll('.mtab').forEach(b => b.onclick = () => setMode(b.dataset.mode));
setMode(location.hash === '#build' ? 'build' : 'edit');

// ── Services index ──
// Big italic rows, one per service. Hovering a row brings up a frame of
// that work which trails the cursor with ease-out lag and tilts with the
// cursor's speed, pivoting on an After Effects style anchor point. Touch
// screens get a small thumbnail on each row instead. Every row jumps to
// its section.
const EXTRA_ROWS = [
  { title: 'Social media', target: '.socialops', img: 'assets/img/social-tiktok.png', meta: 'TikTok + Meta' },
  { title: 'AI coaching', target: '#coaching', img: 'assets/img/coaching-bg.jpg', meta: '1:1 live' },
];
let indexReady = false;

function renderIndex() {
  const list = document.getElementById('indexList');
  if (!list) return;
  const nice = niceTitle;
  const rows = SECTIONS.filter(s => s.videos.length).map(s => ({
    title: nice(s.title),
    vids: s.videos,
    target: `#reel .block[data-key="${s.key}"]`,
    videoId: s.videos[0].id,
    wide: s.videos[0].ratio === '16:9',
    meta: `${s.videos.length} ${s.videos.length === 1 ? 'clip' : 'clips'}`,
    trend: s.videos.some(v => v.trend),
  })).concat(EXTRA_ROWS);
  rows.unshift({ title: 'Rough cuts', target: '#roughcut', img: 'assets/video/roughcut-scrub.jpg', wideImg: true },
    { title: 'Making the Wall Street shot', target: '#breakdown', img: 'assets/breakdown/poster.jpg', wideImg: true });

  list.innerHTML = '';
  rows.forEach(r => {
    const li = document.createElement('li');
    li.className = 'ix-row';
    li.innerHTML = `<a href="#"><span class="ix-name"></span><span class="ix-meta"></span><img class="ix-thumb" alt=""></a>`;
    li.querySelector('.ix-name').textContent = r.title;
    // The right side shows the work itself: a few real thumbnails.
    const meta = li.querySelector('.ix-meta');
    if (r.vids) {
      r.vids.slice(0, 3).forEach(v => {
        const im = document.createElement('img'); im.alt = ''; im.loading = 'lazy';
        if (v.ratio === '16:9') im.className = 'wide';
        setThumb(im, v.id, false); meta.appendChild(im);
      });
      if (r.vids.length > 3) meta.insertAdjacentHTML('beforeend', `<span class="ix-more">+${r.vids.length - 3}</span>`);
    } else {
      const im = document.createElement('img'); im.alt = ''; im.loading = 'lazy'; im.src = r.img; if (r.wideImg) im.className = 'wide'; meta.appendChild(im);
    }
    if (r.trend) li.querySelector('.ix-meta').insertAdjacentHTML('afterbegin',
      '<span class="ix-trend"><svg viewBox="0 0 24 24"><path d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.9-6.4L6.3 22H3.2l7.3-8.3L1 2h6.3l4.4 5.8L18.9 2zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20z"/></svg><span>Trending</span></span>');
    const thumb = li.querySelector('.ix-thumb');
    if (r.videoId) setThumb(thumb, r.videoId, false); else thumb.src = r.img;
    li.querySelector('a').onclick = e => {
      e.preventDefault();
      document.querySelector(r.target)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };
    li.dataset.wide = r.wide ? '1' : '';
    list.appendChild(li);
  });
  indexReady = true;
}

function initIndexFloat() {
  const list = document.getElementById('indexList');
  const float = document.getElementById('indexFloat');
  const img = document.getElementById('indexImg');
  if (!list || !float || !matchMedia('(hover: hover)').matches) return;
  // #world-edit animates a transform on load, and a transformed ancestor
  // turns position:fixed into "fixed to that ancestor", so the frame would
  // land far from the cursor. Living on <body> keeps it viewport-fixed.
  document.body.appendChild(float);
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let x = 0, y = 0, tx = 0, ty = 0, rot = 0, raf = null, on = false;

  function tick() {
    const k = reduce ? 1 : 0.13;             // ease-out follow
    const vx = (tx - x) * k;
    x += vx; y += (ty - y) * k;
    rot += (Math.max(-9, Math.min(9, vx * 0.35)) - rot) * 0.12; // tilt from speed
    float.style.transform = `translate3d(${x}px, ${y}px, 0) rotate(${rot}deg)`;
    if (on || Math.abs(tx - x) > 0.3 || Math.abs(rot) > 0.05) raf = requestAnimationFrame(tick);
    else raf = null;
  }
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };

  list.addEventListener('pointermove', e => {
    tx = e.clientX; ty = e.clientY;
    if (!on) { on = true; x = tx; y = ty; }
    kick();
  });
  list.addEventListener('pointerover', e => {
    const row = e.target.closest('.ix-row');
    if (!row) return;
    list.querySelectorAll('.ix-row').forEach(r => r.classList.toggle('hot', r === row));
    list.classList.add('hovering');
    const src = row.querySelector('.ix-thumb').src;
    if (src && img.src !== src) img.src = src;
    float.classList.toggle('wide', row.dataset.wide === '1');
    float.classList.add('show');
  });
  list.addEventListener('pointerleave', () => {
    on = false;
    list.classList.remove('hovering');
    list.querySelectorAll('.ix-row').forEach(r => r.classList.remove('hot'));
    float.classList.remove('show');
    kick();
  });
}

// ── Kinetic titles ──
// Section titles cut in letter by letter as they scroll into view, each
// letter rising out of its own word mask on an expo ease, the way an AE
// text animator with a stagger offset builds a title.
const titleIO = new IntersectionObserver(entries => {
  entries.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('kin-in');
    titleIO.unobserve(e.target);
  });
}, { threshold: 0.4 });

function kinetic(el) {
  if (!el || el.dataset.kin) return;
  el.dataset.kin = '1';
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let i = 0;
  const walk = node => {
    [...node.childNodes].forEach(child => {
      if (child.nodeType === 3) {
        const frag = document.createDocumentFragment();
        child.textContent.split(/(\s+)/).forEach(part => {
          if (!part) return;
          if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
          const word = document.createElement('span');
          word.className = 'kin-w';
          [...part].forEach(ch => {
            const l = document.createElement('span');
            l.className = 'kin-l';
            l.style.setProperty('--i', i++);
            l.textContent = ch;
            word.appendChild(l);
          });
          frag.appendChild(word);
        });
        child.replaceWith(frag);
      } else if (child.nodeType === 1) {
        walk(child);
      }
    });
  };
  walk(el);
  el.classList.add('kin');
  titleIO.observe(el);
}

function kineticAll() {} // letter-by-letter headline reveal removed: titles just sit there

// ── Mobile bottom bar ── appears once the top tabs have scrolled away
(() => {
  const bnav = document.getElementById('bnav');
  const tabs = document.querySelector('.mode-tabs');
  if (!bnav || !tabs) return;
  bnav.querySelectorAll('.bnav-mode').forEach(b => {
    b.onclick = () => { setMode(b.dataset.mode); window.scrollTo({ top: 0, behavior: 'smooth' }); };
  });
  new IntersectionObserver(([e]) => bnav.classList.toggle('show', !e.isIntersecting)).observe(tabs);
})();

loadVideos();
document.getElementById('year').textContent = new Date().getFullYear();

// ── Announcement bar: jumps to the viral clip ──
document.getElementById('xbar')?.addEventListener('click', e => {
  e.preventDefault();
  document.getElementById('roughcut')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// ── Quick-scroll rail ──
// One line per section of the current mode, like a chat's jump list.
// The section in view gets the long line; hover shows names.
function buildRail() {
  const rail = document.getElementById('rail');
  if (!rail) return;
  const mode = document.documentElement.dataset.mode || 'edit';
  const name = el => (el.querySelector('h2')?.textContent || '').replace(/[.*]/g, '').trim();
  const cap = t => t.toLowerCase().replace(/(^|\s)\S/g, m => m.toUpperCase())
    .replace(/\b(Ugc|Ai|Vsl)\b/g, w => w.toUpperCase()).replace(/\bSaas\b/g, 'SaaS');
  const items = [{ el: document.querySelector('.intro'), label: 'Top' }];
  if (mode === 'edit') {
    const rc = document.getElementById('roughcut'); if (rc) items.push({ el: rc, label: 'Rough cuts' });
    const bd = document.getElementById('breakdown'); if (bd) items.push({ el: bd, label: 'Wall Street shot' });
    items.push({ el: document.getElementById('index'), label: 'Services' });
    document.querySelectorAll('#reel .block').forEach(b => items.push({ el: b, label: cap(name(b)) }));
    const so = document.querySelector('.socialops'); if (so) items.push({ el: so, label: 'Social Media' });
    const co = document.getElementById('coaching'); if (co) items.push({ el: co, label: 'AI Coaching' });
  } else {
    document.querySelectorAll('.case').forEach(c => items.push({ el: c, label: name(c) }));
    const sh = document.getElementById('ship'); if (sh) items.push({ el: sh, label: cap(name(sh)) || 'What I Ship' });
  }
  const ct = document.getElementById('contact'); if (ct) items.push({ el: ct, label: 'Contact' });
  rail.innerHTML = '';
  items.filter(i => i.el).forEach(i => {
    const b = document.createElement('button');
    b.type = 'button';
    b.innerHTML = '<i></i><span></span>';
    b.querySelector('span').textContent = i.label;
    b.onclick = () => i.el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    b._el = i.el;
    rail.appendChild(b);
  });
  railSync();
}
function railSync() {
  const btns = [...document.querySelectorAll('#rail button')];
  let on = btns[0];
  const line = innerHeight * 0.4;
  btns.forEach(b => { if (b._el.getBoundingClientRect().top <= line) on = b; });
  btns.forEach(b => b.classList.toggle('on', b === on));
}
let railTick = false;
addEventListener('scroll', () => {
  if (railTick) return;
  railTick = true;
  requestAnimationFrame(() => { railTick = false; railSync(); });
}, { passive: true });

// ── EDIT hero: the cursor cuts the dead air out of the name ──
// The name starts as a bad take, "SHA uh FIN". A Figma-style cursor razors
// both sides of the "uh", selects it, deletes it, and the clip ripples shut.
// Then the playhead plays the clean take through. Click the name to replay.
(() => {
  const clip = document.querySelector('.intro .clip');
  const h1 = clip?.querySelector('h1');
  const ph = clip?.querySelector('.playhead');
  if (!h1 || !ph) return;
  h1.setAttribute('aria-label', 'SHAFIN');
  const accent = h1.querySelector('.accent');
  h1.innerHTML = '<span class="rl">SHA</span><span class="rl filler"><span>uh</span></span><span class="rl rest">FIN</span>';
  h1.appendChild(accent);
  const filler = h1.querySelector('.filler'), rest = h1.querySelector('.rest');
  const cur = document.createElement('span');
  cur.className = 'razor';
  cur.setAttribute('aria-hidden', 'true');
  cur.innerHTML = '<svg viewBox="0 0 16 20"><path d="M1 1l13 7.2-5.6 1.6L6 16z" fill="#e8480a" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg><em>Shafin</em><kbd>Delete</kbd>';
  clip.appendChild(cur);
  clip.classList.add('razor-on');

  const X = el => el.getBoundingClientRect().left - clip.getBoundingClientRect().left;
  const R = el => el.getBoundingClientRect().right - clip.getBoundingClientRect().left;
  const go = (x, ms, who = [ph, cur]) => who.forEach(el => { el.style.setProperty('--d', ms + 'ms'); el.style.setProperty('--x', x + 'px'); });
  const click = () => { cur.classList.add('click'); setTimeout(() => cur.classList.remove('click'), 170); };
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let running = false;

  async function take() {
    if (running) return;
    running = true;
    filler.classList.remove('gone', 'sel', 'done', 'cut'); rest.classList.remove('cut');
    filler.style.maxWidth = '';
    clip.classList.remove('played', 'rest');
    go(0, 0); await wait(1300);
    go(X(filler), 900); await wait(1050); click(); filler.classList.add('cut');      // razor in
    go(R(filler), 700); await wait(850); click(); rest.classList.add('cut');         // razor out
    go((X(filler) + R(filler)) / 2, 500, [cur]); await wait(650); click();
    filler.classList.add('sel'); await wait(500);                                     // select the dead air
    cur.classList.add('key'); await wait(700); cur.classList.remove('key');           // hit Delete
    filler.style.maxWidth = filler.scrollWidth + 'px'; void filler.offsetWidth;
    filler.classList.add('gone'); rest.classList.remove('cut'); filler.classList.remove('cut');
    await wait(900);                                                                  // ripple closes under the cursor
    filler.classList.remove('sel'); filler.classList.add('done');
    go(X(rest), 400, [cur]); await wait(450);                                         // cursor settles on the new join
    go(0, 600, [ph]); await wait(650);                                               // playhead rewinds to the start
    clip.classList.add('played'); go(R(h1), 2200, [ph]); await wait(2300);           // play it back
    clip.classList.add('rest');                                                       // tools away once the take is clean
    running = false;
  }
  const clean = () => { filler.classList.add('gone', 'done'); filler.classList.remove('sel', 'cut'); rest.classList.remove('cut'); };
  const isBuild = () => document.documentElement.dataset.mode === 'build';
  let played = false;
  const start = () => {
    if (played || isBuild()) return;
    played = true;
    matchMedia('(prefers-reduced-motion: reduce)').matches ? clean() : take();
  };
  if (isBuild()) clean();
  start();
  // Opening EDIT later (from a #build link) still gets the cut once.
  new MutationObserver(() => { if (isBuild()) { if (!running) clean(); } else if (!played) { filler.classList.remove('gone', 'done'); start(); } })
    .observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });
  h1.addEventListener('click', () => { if (document.documentElement.dataset.mode !== 'build') take(); });
})();

// ── BUILD hero: a Figma cursor marquee-selects the name ──
// The blue cursor drags a selection rectangle over SHAFIN, the box and
// handles snap on, and the badge shows the layer's real size. Replays
// every time BUILD opens.
(() => {
  const clip = document.querySelector('.intro .clip');
  const sel = clip?.querySelector('.sel');
  const size = sel?.querySelector('.sel-size');
  if (!clip || !sel) return;
  const marq = document.createElement('span'); marq.className = 'marq';
  const cur = document.createElement('span'); cur.className = 'fcur'; cur.setAttribute('aria-hidden', 'true');
  cur.innerHTML = '<svg viewBox="0 0 16 20"><path d="M1 1l13 7.2-5.6 1.6L6 16z" fill="#0d99ff" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg><em>Shafin</em>';
  clip.append(marq, cur);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let run = 0;
  async function select() {
    const id = ++run;
    const w = clip.offsetWidth, hgt = clip.offsetHeight;
    const x0 = -0.04 * w, y0 = -0.06 * hgt, x1 = w * 1.03, y1 = hgt * 1.0;
    sel.classList.remove('on'); marq.style.opacity = 0;
    cur.style.transition = 'none'; cur.style.opacity = 0;
    cur.style.transform = `translate(${x0 - 60}px, ${y0 - 40}px)`;
    await wait(500); if (id !== run) return;
    cur.style.transition = ''; cur.style.opacity = 1; cur.style.transform = `translate(${x0}px, ${y0}px)`;
    await wait(950); if (id !== run) return;
    // drag the marquee
    marq.style.left = x0 + 'px'; marq.style.top = y0 + 'px'; marq.style.opacity = 1;
    const t0 = performance.now(), dur = 1100;
    await new Promise(res => {
      const step = now => {
        if (id !== run) return res();
        const k = Math.min(1, (now - t0) / dur), e = k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
        const x = x0 + (x1 - x0) * e, y = y0 + (y1 - y0) * e;
        marq.style.width = (x - x0) + 'px'; marq.style.height = (y - y0) + 'px';
        cur.style.transition = 'none'; cur.style.transform = `translate(${x}px, ${y}px)`;
        k < 1 ? requestAnimationFrame(step) : res();
      };
      requestAnimationFrame(step);
    });
    if (id !== run) return;
    marq.style.opacity = 0;
    const h1 = clip.querySelector('h1').getBoundingClientRect();
    size.textContent = `<h1>  ${Math.round(h1.width)} × ${Math.round(h1.height)}`;
    sel.classList.add('on');
    await wait(250);
    cur.style.transition = ''; cur.style.transform = `translate(${w * 1.03}px, ${hgt * 0.5}px)`;
  }
  const check = () => { if (document.documentElement.dataset.mode === 'build') select(); else run++; };
  new MutationObserver(check).observe(document.documentElement, { attributes: true, attributeFilter: ['data-mode'] });
  check();
})();

// ── BUILD hero: vibe-coding session ──
// Replays how the two products were built: a plain-English prompt, then
// the edits, the build and the deploy. File names are the real ones.
(() => {
  const body = document.getElementById('vibeBody');
  if (!body) return;
  const SESSIONS = [
    { prompt: 'build a classroom where lessons unlock in order', steps: [
      ['Edit', 'src/app/(app)/classroom/ClassroomView.tsx'],
      ['Write', 'supabase_enrollments_migration.sql'],
      ['Bash', 'npm run build', 'compiled'],
      ['Live', 'speaksure-preview.vercel.app'] ] },
    { prompt: 'send every new lead into Google Sheets, skip duplicates', steps: [
      ['Edit', 'ops/clasp-project/Code.js'],
      ['Bash', 'clasp push', 'pushed'],
      ['Edit', 'server/chat-api/chat.php'],
      ['Live', 'abroadnetedu.com'] ] },
  ];
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const esc = s => s.replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
  const live = () => document.documentElement.dataset.mode === 'build' && body.getBoundingClientRect().bottom > 0;
  async function run() {
    for (let n = 0; ; n = (n + 1) % SESSIONS.length) {
      while (!live()) await wait(600);
      const s = SESSIONS[n];
      body.innerHTML = '';
      const p = document.createElement('p'); p.className = 'vb-p';
      p.innerHTML = '<b>&gt;</b> <span></span><i class="vb-cur"></i>';
      body.appendChild(p);
      const span = p.querySelector('span');
      for (const ch of s.prompt) { span.textContent += ch; await wait(34 + Math.random() * 40); }
      await wait(500);
      p.querySelector('.vb-cur').remove();
      for (const [verb, arg, ok] of s.steps) {
        await wait(650);
        const l = document.createElement('p'); l.className = 'vb-t';
        l.innerHTML = verb === 'Live'
          ? `● <s>Deployed</s>  <u>${esc(arg)}</u>`
          : `● <s>${verb}</s>  ${esc(arg)}${ok ? `  <span class="vb-ok">✓ ${ok}</span>` : ''}`;
        body.appendChild(l);
      }
      await wait(3200);
    }
  }
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) run();
  else body.innerHTML = '<p class="vb-p"><b>&gt;</b> build a classroom where lessons unlock in order</p>';
})();

// ── BUILD: project switcher ──
// One project open at a time, so nobody has to scroll past one product to
// find the next. Tabs, arrow keys, or a swipe on the screenshot.
(() => {
  const tabs = [...document.querySelectorAll('.ptabs button')];
  const prods = [...document.querySelectorAll('.prod')];
  if (!tabs.length) return;
  let cur = 0;
  const show = i => {
    cur = (i + prods.length) % prods.length;
    tabs.forEach((t, j) => { t.classList.toggle('on', j === cur); t.setAttribute('aria-selected', j === cur); });
    prods.forEach((p, j) => p.classList.toggle('on', j === cur));
    const top = document.querySelector('.ptabs').getBoundingClientRect().top;
    if (top < 0) document.querySelector('.ptabs').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };
  tabs.forEach((t, i) => t.onclick = () => show(i));
  document.querySelector('.ptabs').addEventListener('keydown', e => {
    if (e.key === 'ArrowRight') { show(cur + 1); tabs[cur].focus(); }
    if (e.key === 'ArrowLeft') { show(cur - 1); tabs[cur].focus(); }
  });
  prods.forEach(p => {
    const st = p.querySelector('.stage2'); let x0 = null;
    st.addEventListener('touchstart', e => { x0 = e.touches[0].clientX; }, { passive: true });
    st.addEventListener('touchend', e => {
      if (x0 === null) return;
      const dx = e.changedTouches[0].clientX - x0; x0 = null;
      if (Math.abs(dx) > 60) show(cur + (dx < 0 ? 1 : -1));
    });
  });
})();

// ── Featured rough cut ──
// The Premiere loop plays only while it is on screen.
(() => {
  const sec = document.getElementById('roughcut');
  if (!sec) return;
  const vid = sec.querySelector('.ft-scrub video');
  new IntersectionObserver(es => es.forEach(e => {
    e.isIntersecting ? vid.play().catch(() => {}) : vid.pause();
  }), { threshold: 0.3 }).observe(vid);
})();

// ── Shot breakdown ──
// One viewer for every stage of the shot. The final plays underneath as
// the clock; synced stages jump to the same frame, so switching keeps the
// same moment. Skin wipes previz to Seedance, Comp wipes Seedance to the
// final. It plays itself like a breakdown reel until someone clicks or
// drags, then it's theirs.
(() => {
  const view = document.getElementById('bdView');
  if (!view) return;
  const base = view.querySelector('.bd-base');
  const layers = {};
  view.querySelectorAll('.bd-layer').forEach(l => { layers[l.dataset.stage] = l; });
  const tabs = [...document.querySelectorAll('#bdRail button')];
  const tagL = document.getElementById('bdTagL');
  const tagR = document.getElementById('bdTagR');
  const note = document.getElementById('bdNote');
  const tc = document.getElementById('bdTc');
  const handle = document.getElementById('bdHandle');
  const INFO = {
    key: { l: 'Studio take', r: 'Keyed', split: true, text: 'I key the studio take in Corridor Key, hair and all, so he can stand anywhere.' },
    location: { l: 'Google Earth Studio', text: 'I scout the real block and plan the aerial path in Google Earth Studio, so every frame sits in a real place.' },
    previz: { l: 'Blender previz', text: 'I block out the street, the money and the camera move in Blender. Grey shapes, exact timing, the plan for every frame.' },
    skin: { l: 'Melius node graph, live', text: 'In Melius I wire my previz (purple) and reference frames (orange) into Seedance, and it renders real-looking footage on my exact camera move. The nodes are playing live.' },
    comp: { l: 'Before: Blender previz', r: 'After: final comp', text: 'From the grey previz to the finished shot. I comp him back in, match his colour and light to the street, add his shadow, fix the bills on the tower and drop in real clouds. Drag to compare.' },
  };
  const ORDER = ['key', 'location', 'previz', 'skin', 'comp'];
  const LOGOS = { key: ['corridorkey.png'], location: ['earth.png'], previz: ['blender.png'], skin: ['melius.png', 'seedance.png'], comp: ['corridorkey.png', 'earth.png', 'blender.png', 'melius.png', 'seedance.png', 'python.png', 'premiere.png'] };   // the comp is where every tool comes together
  const tag = (el, text, logos) => {
    el.innerHTML = (logos || []).map(f => `<img class="ti" src="assets/breakdown/tools/${f}" alt="">`).join('');
    el.appendChild(document.createTextNode(text));
  };
  const HOLD = { key: 5000, location: 4800, previz: 6000, skin: 9000, comp: 11000 };
  // Where each stage starts on the clock: the open street at the top of the
  // shot is where previz, Seedance and the final differ the most.
  const START = { key: 4.0, previz: 0.2, skin: 2.6, comp: 0.2 };
  const started = {};
  const FPS = 24;
  let cur = 'comp', auto = false;   // no auto walkthrough: it opens on Comp and visitors click through the steps
  let inView = false, loaded = false, raf = null, stageStart = performance.now(), lastSync = 0, intro = true;

  const vidsOf = s => layers[s] ? [...layers[s].querySelectorAll('video')] : [];
  const setW = v => {
    const w = Math.max(0, Math.min(100, v));
    view.style.setProperty('--w', w + '%');
    handle.setAttribute('aria-valuenow', Math.round(w));
  };
  const jump = v => { try { v.currentTime = base.currentTime; } catch (_) {} };
  const ease = k => k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;

  function load() {
    if (loaded) return;
    loaded = true;
    // Images and the final load now; each stage's videos load when that
    // stage opens. Preloading every clip at once queued them behind the
    // browser's per-server connection limit and some never started.
    view.querySelectorAll('img[data-src]').forEach(el => { el.src = el.dataset.src; });
    base.preload = 'auto';
    base.src = base.dataset.src;
  }
  function playCurrent() {
    if (!inView) return;
    load();
    base.play().catch(() => {});
    vidsOf(cur).forEach(v => {
      if (!v.src && v.dataset.src) { v.preload = 'auto'; v.src = v.dataset.src; }
      if (v.hasAttribute('data-sync')) jump(v); else v.currentTime = 0;
      v.play().catch(() => {});
    });
  }
  function show(s) {
    cur = s;
    stageStart = performance.now();
    tabs.forEach(t => {
      const on = t.dataset.stage === s;
      t.classList.toggle('on', on);
      t.setAttribute('aria-selected', on);
      t.style.setProperty('--p', auto ? '0%' : '100%');
      // On phones the row scrolls sideways: keep the current stage in it.
      const rail = t.parentElement;
      if (on && rail.scrollWidth > rail.clientWidth) rail.scrollTo({ left: t.offsetLeft - rail.offsetLeft - 16, behavior: 'smooth' });
    });
    Object.entries(layers).forEach(([k, l]) => {
      l.classList.toggle('on', k === s);
      if (k !== s) l.querySelectorAll('video').forEach(v => v.pause());
    });
    const wipe = !!INFO[s].r && !INFO[s].split;
    view.classList.toggle('wiping', wipe);
    view.classList.toggle('panels', !!INFO[s].split);   // key: one label inside each panel
    setW(wipe ? (auto ? 80 : 50) : 100);
    if (START[s] != null && base.readyState > 0 && !started[s]) { try { base.currentTime = START[s]; } catch (_) {} }
    started[s] = true;   // after the first visit the clock keeps running, so each pass shows new footage
    // On phones the before/after labels shorten so the logos fit beside them.
    const narrow = matchMedia('(max-width: 760px)').matches && INFO[s].r && !INFO[s].split;
    tag(tagL, narrow ? 'Before' : INFO[s].l, INFO[s].r ? null : LOGOS[s]);   // single views carry their tool logos
    tag(tagR, narrow ? 'After' : (INFO[s].r || ''), INFO[s].r ? LOGOS[s] : null);  // wipes put them on the 'after' side
    note.textContent = INFO[s].text;
    playCurrent();
  }
  function take() {                       // the visitor takes over: stop the reel
    intro = false;
    if (!auto) return;
    auto = false;
    tabs.forEach(t => t.style.setProperty('--p', '100%'));
  }
  function tick(now) {
    if (!inView) { raf = null; return; }
    const t = base.currentTime || 0;
    const sec = Math.floor(t), fr = Math.floor((t - sec) * FPS);
    tc.textContent = `00:00:${String(sec).padStart(2, '0')}:${String(fr).padStart(2, '0')}`;
    // Resync at most twice a second, and only once a layer has data and
    // isn't mid-seek, or the correction itself keeps it from ever playing.
    if (now - lastSync > 500) {
      lastSync = now;
      vidsOf(cur).forEach(v => {
        if (v.hasAttribute('data-sync') && !v.paused && !v.seeking && v.readyState >= 3 && Math.abs(v.currentTime - t) > 0.12) jump(v);
      });
    }
    const el = now - stageStart;
    if (intro) {                            // the finished shot first, untouched
      if (auto && el > 3500) { intro = false; show('key'); }
    } else if (auto) {
      const p = Math.min(1, el / HOLD[cur]);
      const tab = tabs.find(b => b.dataset.stage === cur);
      if (tab) tab.style.setProperty('--p', (p * 100) + '%');
      // Comp: the split swings gently between 75% and 25% so both sides stay
      // in view the whole time (a one-way sweep hid the Seedance side after
      // 3 s, so the reel only ever showed its first few seconds).
      if (INFO[cur].r && !INFO[cur].split) setW(50 + 25 * Math.cos((el / HOLD[cur]) * Math.PI * 2));
      if (p >= 1) show(ORDER[(ORDER.indexOf(cur) + 1) % ORDER.length]);
    }
    raf = requestAnimationFrame(tick);
  }

  tabs.forEach(t => t.addEventListener('click', () => { take(); started[t.dataset.stage] = false; show(t.dataset.stage); }));   // a click always opens on the stage's best frame

  // Wipe: drag the handle, or click the picture with a mouse.
  let dragging = false;
  const fromX = x => { const r = view.getBoundingClientRect(); setW((x - r.left) / r.width * 100); };
  view.addEventListener('pointerdown', e => {
    if (!view.classList.contains('wiping')) return;
    if (e.target.closest('.bd-handle') || e.pointerType === 'mouse') {
      take(); dragging = true; fromX(e.clientX);
      view.setPointerCapture(e.pointerId);
    }
  });
  view.addEventListener('pointermove', e => { if (dragging) fromX(e.clientX); });
  const stop = () => { dragging = false; };
  view.addEventListener('pointerup', stop);
  view.addEventListener('pointercancel', stop);
  handle.addEventListener('keydown', e => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault(); take();
    const w = parseFloat(view.style.getPropertyValue('--w')) || 50;
    setW(w + (e.key === 'ArrowRight' ? 5 : -5));
  });

  // Only load and play while the section is on screen.
  new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) load();
  }), { rootMargin: '600px 0px' }).observe(view);
  new IntersectionObserver(es => es.forEach(e => {
    inView = e.isIntersecting;
    if (inView) {
      stageStart = performance.now();
      playCurrent();
      if (!raf) raf = requestAnimationFrame(tick);
    } else {
      base.pause();
      Object.values(layers).forEach(l => l.querySelectorAll('video').forEach(v => v.pause()));
    }
  }), { threshold: 0.25 }).observe(view);

  // Open on Comp: the previz against the finished shot, split down the middle.
  intro = false;
  show('comp');
})();

// ── AI coaching graph: load and play its two live nodes only on screen ──
(() => {
  const g = document.querySelector('.coach-graph');
  if (!g) return;
  const vids = [...g.querySelectorAll('video')];
  let loaded = false;
  new IntersectionObserver(es => es.forEach(e => {
    if (e.isIntersecting) {
      if (!loaded) { loaded = true; g.querySelectorAll('[data-src]').forEach(el => { el.src = el.dataset.src; }); }
      vids.forEach(v => { v.currentTime = 0; v.play().catch(() => {}); });
    } else vids.forEach(v => v.pause());
  }), { threshold: 0.2 }).observe(g);
})();

// ── Rough cuts: the view count (in millions) rolls up once when it comes into view ──
(() => {
  const el = document.querySelector('#roughcut .ft-num');
  if (!el || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const to = +el.dataset.to, fmt = n => n.toFixed(1) + 'M';   // millions, one decimal
  el.textContent = fmt(0);
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    io.disconnect();
    const t0 = performance.now(), D = 1600;
    const step = now => {
      const k = Math.min(1, (now - t0) / D);
      el.textContent = fmt(to * (1 - Math.pow(1 - k, 4)));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), { threshold: 0.6 });
  io.observe(el);
})();

// Coaching: the proof link scrolls to the breakdown and opens it on Comp
document.querySelector('.coach-proof')?.addEventListener('click', e => {
  e.preventDefault();
  document.getElementById('breakdown')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
});

// ── Social media graph: plays through the days once, stops on the best one, then drag it ──
(() => {
  const el = document.getElementById('grow');
  if (!el) return;
  const days = el.dataset.days.split(',').map(Number), n = days.length, top = Math.max(...days), best = days.indexOf(top);
  const cv = el.querySelector('canvas'), ctx = cv.getContext('2d');
  const read = el.querySelector('.grow-read'), num = read.querySelector('b'), when = read.querySelector('span');
  const css = getComputedStyle(document.documentElement), ink = css.getPropertyValue('--text').trim(), hot = css.getPropertyValue('--accent').trim();
  const date = i => { const d = new Date(el.dataset.start + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + i); return d; };
  const say = i => date(i).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  let at = best, seen = n, W = 0, H = 0, raf = 0;

  const months = el.querySelector('.grow-months');
  for (let i = 0; i < n; i++) if (date(i).getUTCDate() === 1) {
    const s = document.createElement('span');
    s.textContent = date(i).toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
    s.style.left = (i / n * 100) + '%';
    months.appendChild(s);
  }
  function draw() {
    const dpr = Math.min(2, devicePixelRatio || 1);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const step = W / n, bw = Math.max(.8, step * .62), foot = H - 1;
    for (let i = 0; i < n; i++) {
      const h = Math.max(2, days[i] / top * (H - 14));
      ctx.globalAlpha = i <= seen || i === at ? 1 : .16;
      ctx.fillStyle = i === at ? hot : ink;
      ctx.fillRect(i * step + (step - bw) / 2, foot - h, i === at ? Math.max(2, bw) : bw, h);
    }
    ctx.globalAlpha = 1;
    const x = (at + .5) * step;
    ctx.fillStyle = hot;
    const y = foot - Math.max(2, days[at] / top * (H - 14));
    ctx.beginPath(); ctx.moveTo(x - 6, y - 12); ctx.lineTo(x + 6, y - 12); ctx.lineTo(x, y - 3); ctx.fill();
    num.textContent = 'About ' + (days[at] * 1000).toLocaleString('en-US') + ' views';
    when.textContent = say(at);
    const rw = read.offsetWidth;
    read.style.transform = `translateX(${Math.max(0, Math.min(W - rw, x - rw / 2))}px)`;
    el.setAttribute('aria-valuenow', at);
    el.setAttribute('aria-valuetext', say(at) + ', about ' + days[at] * 1000 + ' views');
  }
  function size() {
    W = cv.clientWidth; H = cv.clientHeight;
    if (!W) return;
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = W * dpr; cv.height = H * dpr;
    draw();
  }
  new ResizeObserver(size).observe(cv);
  const stop = () => { cancelAnimationFrame(raf); seen = n; el.classList.add('done'); };
  const reading = on => el.classList.toggle('reading', on);
  const pick = e => {
    if (el.classList.contains('real')) return;
    stop(); reading(true);
    const r = cv.getBoundingClientRect();
    at = Math.max(0, Math.min(n - 1, Math.floor((e.clientX - r.left) / r.width * n)));
    draw();
  };
  el.addEventListener('pointerdown', pick);
  el.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' || e.buttons) pick(e); });
  el.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse') { at = best; reading(false); draw(); } });
  el.addEventListener('blur', () => { at = best; reading(false); draw(); });
  el.addEventListener('keydown', e => {
    const d = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 30, PageDown: -30 }[e.key];
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : d ? at + d : null;
    if (to === null) return;
    e.preventDefault(); stop(); reading(true); at = Math.max(0, Math.min(n - 1, to)); draw();
  });
  const real = document.getElementById('growReal'), pic = el.querySelector('.grow-real');
  real.onclick = () => {
    if (!pic.src) pic.src = pic.dataset.src;
    const on = el.classList.toggle('real');
    real.setAttribute('aria-pressed', on);
    real.textContent = on ? 'Back to the simple graph' : 'See the real TikTok graph';
  };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el.classList.add('done'); return; }
  seen = at = 0;
  const io = new IntersectionObserver(es => es.forEach(e => {
    if (!e.isIntersecting) return;
    io.disconnect();
    const t0 = performance.now(), D = 4200;
    const run = now => {
      const k = Math.min(1, (now - t0) / D);
      seen = at = Math.round(k * best);
      if (k === 1) stop();
      draw();
      if (k < 1) raf = requestAnimationFrame(run);
    };
    raf = requestAnimationFrame(run);
  }), { threshold: 0.45 });
  io.observe(el);
})();
