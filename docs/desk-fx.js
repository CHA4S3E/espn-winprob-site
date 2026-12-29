// desk-fx.js -- things that make the News Desk behave like a real TV channel.
//
//  * Holiday sets: week-plan.js says which weeks wear what (Halloween,
//    Thanksgiving, Christmas, a cold snap), and the desk says which week it's on. Both
//    studios get dressed for it: accent colors (desk.html CSS), a show-name
//    tag, and leaves / bats / snow drifting behind the panels.
//  * Keeps the screen awake (Wake Lock API) for a whole game day.
//  * Notices a dropped connection, shows "Reconnecting", and refreshes the
//    moment it's back. Reloads itself once overnight so it can run for days.
(function () {
  'use strict';
  const root = document.documentElement;
  // Lighter look for low-end devices (phones, small TV sticks): no frosted-glass blur.
  try { if (!/[?&]lite=0/.test(location.search) && (/iPhone|iPod|Android.+Mobile/i.test(navigator.userAgent || '') || (navigator.deviceMemory && navigator.deviceMemory <= 4) || (navigator.hardwareConcurrency || 8) <= 4) || /[?&]lite=1/.test(location.search)) root.dataset.lite = '1'; } catch (e) { /* ignore */ }
  const HOLIDAY = {
    halloween: { tag: { pro: 'Halloween Edition', casual: 'Spooky Season' }, kind: 'bat', n: 10 },
    thanksgiving: { tag: { pro: 'Thanksgiving Special', casual: 'Turkey Day' }, kind: 'leaf', n: 30 },
    christmas: { tag: { pro: 'Holiday Special', casual: 'Holiday Couch' }, kind: 'snow', n: 90 },
    'coldsnap-pre': { tag: { pro: 'Cold Snap', casual: 'Bundle Up' }, kind: 'ice', n: 34 },
    'coldsnap-post': { tag: { pro: 'Cold Snap', casual: 'Bundle Up' }, kind: 'ice', n: 34 },
  };
  let weekIs = null; // ({ year, week }: the week the desk is on, told by the desk; until then nothing's up)
  const asked = new URLSearchParams(location.search), debug = (k) => { try { return localStorage.getItem('winProbDebug' + k + 'Week') === 'true'; } catch (e) { return false; } }, /* (the Display page's own switches, for trying a look) */ forced = asked.get('holiday') || (debug('Thanksgiving') ? 'thanksgiving' : debug('Christmas') ? 'christmas' : debug('Halloween') ? 'halloween' : debug('ColdSnapPre') || debug('ColdSnapPost') ? 'coldsnap-pre' : null), forcedDecor = asked.get('decor');
  const planned = () => (weekIs ? WeekPlan(weekIs.year, weekIs.week) : null);
  const theme = () => { if (forced) return HOLIDAY[forced] ? forced : forced === 'coldsnap' ? 'coldsnap-pre' : null; if (forcedDecor) return null; const p = planned(); return p && p.big ? (p.kind === 'coldsnap' ? 'coldsnap-pre' : p.kind) : null; };
  // Lighter set dressing for the weeks around the holidays (week-plan.js): fall gets
  // pumpkins and a few drifting leaves, winter a garland with lights, wreaths
  // and a little snow on the panels. Nothing here names a holiday -- the holiday
  // week (Halloween / Christmas) still brings its own show name, colors and FX
  // on top. ?decor=autumn|winter|off overrides the month (for testing).
  const DECOR = { autumn: { kind: 'leaf', n: 8 }, winter: { kind: 'snow', n: 26 } };
  function decor() {
    const q = new URLSearchParams(location.search).get('decor');
    if (q) return { october: 'autumn', december: 'winter' }[q] || (DECOR[q] ? q : null);
    if (forced) return forced === 'halloween' ? 'autumn' : /christmas/.test(forced) ? 'winter' : null;
    const p = planned(); return !p ? null : ['autumn', 'halloween'].includes(p.kind) ? 'autumn' : ['winter', 'christmas', 'coldsnap'].includes(p.kind) ? 'winter' : null;
  }
  const pumpkin = (x, y, r, hue, stem) => {
    const w = r * 1.25, ribs = [-0.62, -0.3, 0.3, 0.62].map((k) => `<ellipse cx="${x + k * w}" cy="${y}" rx="${w * 0.42}" ry="${r}" fill="url(#dk-pk${hue})"/>`).join('');
    return `<g>${ribs}<ellipse cx="${x}" cy="${y}" rx="${w * 0.46}" ry="${r * 1.02}" fill="url(#dk-pk${hue})"/>` +
      `<path d="M${x - 2} ${y - r + 3} q-1 ${-stem * 0.6} ${4} ${-stem}" stroke="#5b4a1c" stroke-width="${Math.max(4, r * 0.16)}" stroke-linecap="round" fill="none"/>` +
      `<ellipse cx="${x - w * 0.35}" cy="${y - r * 0.35}" rx="${w * 0.16}" ry="${r * 0.32}" fill="#fff" opacity=".14"/></g>`;
  };
  const leaf = (x, y, s, rot, c) => `<path transform="translate(${x} ${y}) rotate(${rot})" d="M0 ${-s} C${s * 0.8} ${-s * 0.4} ${s * 0.6} ${s * 0.6} 0 ${s} C${-s * 0.6} ${s * 0.6} ${-s * 0.8} ${-s * 0.4} 0 ${-s}Z" fill="${c}"/>`;
  function decorSvg(kind) {
    if (kind === 'autumn') {
      const defs = `<defs><radialGradient id="dk-pk0" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#ffab45"/><stop offset=".6" stop-color="#e8731c"/><stop offset="1" stop-color="#a5430e"/></radialGradient>
        <radialGradient id="dk-pk1" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#ffd27a"/><stop offset=".6" stop-color="#e7a43a"/><stop offset="1" stop-color="#a86a16"/></radialGradient>
        <radialGradient id="dk-pk2" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#fff4dc"/><stop offset=".65" stop-color="#e9dcc0"/><stop offset="1" stop-color="#a99c80"/></radialGradient></defs>`;
      // clusters sit on the anchor bar's top edge (y 852): a big one at the right end, a small one at the left
      const right = leaf(1722, 847, 9, -40, '#b8461f') + leaf(1868, 848, 9, 50, '#d98324') + pumpkin(1838, 833, 20, 0, 12) + pumpkin(1786, 828, 25, 0, 15) + pumpkin(1740, 838, 14, 2, 10) + pumpkin(1812, 843, 10, 1, 7);
      const left = leaf(132, 848, 9, 30, '#c65d1e') + pumpkin(86, 832, 20, 1, 13) + pumpkin(118, 840, 13, 0, 9);
      return `<svg class="dk-layer" viewBox="0 0 1920 1080" width="1920" height="1080">${defs}${left}${right}</svg>`;
    }
    // winter: a swagged garland with lights across the top, two wreaths, snow on the panel tops
    let rope = '', lights = '', n = 0;
    const cols = ['#ffd36b', '#ff6b5b', '#7fd3ff', '#9dff8a', '#ffb3e6'];
    // swags 320 wide, hung from points symmetric about the middle of the screen (960): the two wreaths
    // hang from the points at 800 and 1120, so the garland is centered (it started at -40 and ran off to the right)
    for (let x0 = -160; x0 < 2080; x0 += 320) {
      const x1 = x0 + 320, d = `M${x0} 2 Q${x0 + 160} 46 ${x1} 2`;
      rope += `<path d="${d}" stroke="#1d4d2c" stroke-width="15" fill="none" stroke-linecap="round"/><path d="${d}" stroke="#2f7a45" stroke-width="9" fill="none" stroke-dasharray="2 4" stroke-linecap="round"/>`;
      for (let k = 1; k <= 5; k++) { const t = k / 6, x = (1 - t) * (1 - t) * x0 + 2 * t * (1 - t) * (x0 + 160) + t * t * x1, y = (1 - t) * (1 - t) * 2 + 2 * t * (1 - t) * 46 + t * t * 2;
        lights += `<circle class="dk-bulb" cx="${x.toFixed(1)}" cy="${(y + 7).toFixed(1)}" r="4.6" fill="${cols[n % cols.length]}" style="animation-delay:${((n * 0.37) % 2.4).toFixed(2)}s"/>`; n++; }
    }
    const wreath = (cx, cy, r) => {
      let g = `<line x1="${cx}" y1="0" x2="${cx}" y2="${cy - r}" stroke="#b8202b" stroke-width="3"/>`;
      for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2, rr = r * (0.82 + (i % 3) * 0.07);
        g += `<ellipse cx="${(cx + Math.cos(a) * rr).toFixed(1)}" cy="${(cy + Math.sin(a) * rr).toFixed(1)}" rx="${r * 0.32}" ry="${r * 0.15}" transform="rotate(${(a * 180 / Math.PI + 90 + (i % 2 ? 30 : -30)).toFixed(0)} ${(cx + Math.cos(a) * rr).toFixed(1)} ${(cy + Math.sin(a) * rr).toFixed(1)})" fill="${i % 2 ? '#2f7a45' : '#1f5c35'}"/>`; }
      for (let i = 0; i < 7; i++) { const a = (i / 7) * Math.PI * 2 + 0.4; g += `<circle cx="${(cx + Math.cos(a) * r * 0.86).toFixed(1)}" cy="${(cy + Math.sin(a) * r * 0.86).toFixed(1)}" r="${r * 0.09}" fill="#d62835"/>`; }
      return g + `<path d="M${cx} ${cy + r * 0.78} l${-r * 0.42} ${-r * 0.2} v${r * 0.4}z M${cx} ${cy + r * 0.78} l${r * 0.42} ${-r * 0.2} v${r * 0.4}z" fill="#c4202c"/><circle cx="${cx}" cy="${cy + r * 0.78}" r="${r * 0.11}" fill="#9e1822"/>`;
    };
    const cap = (x, y, w) => { let d = `M${x} ${y + 2}`; for (let i = 0; i <= 24; i++) { const xi = x + (w * i) / 24, bump = (i % 2 ? 7 : 3) + ((i * 7) % 5); d += ` Q${(xi - w / 48).toFixed(1)} ${y - bump} ${xi.toFixed(1)} ${y + 1}`; } return `<path${y < 400 ? ' class="dk-cap"' : ''} d="${d} L${x + w} ${y + 9} Q${x + w * 0.7} ${y + 14} ${x + w * 0.45} ${y + 9} Q${x + w * 0.2} ${y + 15} ${x} ${y + 9}Z" fill="#f4f8ff" opacity=".93"/>`; };
    return `<svg class="dk-layer dk-under" viewBox="0 0 1920 1080" width="1920" height="1080">${theme() === 'christmas' ? rope + lights : ''}</svg>` +
      `<svg class="dk-layer" viewBox="0 0 1920 1080" width="1920" height="1080">${wreath(800, 54, 30)}${wreath(1120, 54, 30)}${cap(56, 131, 1190)}${cap(1298, 131, 566)}${cap(56, 853, 1808)}</svg>`;
  }
  let decorBuilt = null;
  function applyDecor(d) {
    root.dataset.decor = d || '';
    const as = d + '|' + (theme() || ''); if (decorBuilt === as) return;
    decorBuilt = as;
    document.querySelectorAll('.dk-layer').forEach((el) => el.remove());
    const frame = document.getElementById('frame');
    if (!d || !frame) return;
    const tmp = document.createElement('div'); tmp.innerHTML = decorSvg(d);
    for (const el of [...tmp.children]) { if (el.classList.contains('dk-under')) frame.insertBefore(el, frame.firstChild); else frame.appendChild(el); }
  }

  // ---------------------------------------------------------------- holiday particles
  let cv = null, raf = 0, parts = [], kind = null;
  const LEAF = ['#c65d1e', '#d98324', '#8a3b12', '#e0a940', '#9c4a1a', '#b8461f'];
  let W = 1920, H = 1080;
  function resize(w, h) { W = Math.round(w); H = Math.round(h); if (cv) { cv.width = W; cv.height = H; } }
  function mk(init) {
    if (kind === 'bat') return { x: init ? Math.random() * W : -40, y: 60 + Math.random() * 500, v: 1 + Math.random() * 1.6, s: 18 + Math.random() * 16, ph: Math.random() * 6 };
    return { x: Math.random() * W, y: init ? Math.random() * H : -20, v: kind === 'leaf' ? 0.7 + Math.random() * 0.9 : 0.5 + Math.random() * 1.2, s: kind === 'leaf' ? 9 + Math.random() * 9 : kind === 'ice' ? 5 + Math.random() * 6 : 2 + Math.random() * 3.5,
      sw: 10 + Math.random() * 30, ph: Math.random() * 6, r: Math.random() * 360, vr: (Math.random() - 0.5) * 2, c: LEAF[Math.floor(Math.random() * LEAF.length)], a: 0.5 + Math.random() * 0.5 };
  }
  function frame(ts) {
    raf = requestAnimationFrame(frame);
    const x = cv.getContext('2d'), t = ts / 1000, light = root.dataset.daypart !== 'night';
    x.clearRect(0, 0, W, H);
    for (const p of parts) {
      if (kind === 'bat') {
        p.x += p.v; p.y += Math.sin(t * 1.3 + p.ph) * 0.6; if (p.x > W + 60) Object.assign(p, mk(false));
        const f = 0.5 + 0.5 * Math.sin(t * 9 + p.ph), w = p.s * (0.8 + f * 0.6);
        x.save(); x.translate(p.x, p.y); x.globalAlpha = 0.6; x.fillStyle = light ? '#2a2238' : '#5b4a80';
        x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(-w * 0.5, -p.s * 0.6, -w, 0); x.quadraticCurveTo(-w * 0.5, p.s * 0.15, 0, 0);
        x.quadraticCurveTo(w * 0.5, -p.s * 0.6, w, 0); x.quadraticCurveTo(w * 0.5, p.s * 0.15, 0, 0); x.fill(); x.restore();
        continue;
      }
      p.y += p.v; p.x += Math.sin(t * 0.6 + p.ph) * p.sw * 0.012; p.r += p.vr;
      if (p.y > H + 20) Object.assign(p, mk(false));
      x.save(); x.globalAlpha = p.a * 0.75; x.translate(p.x, p.y); x.rotate(p.r * Math.PI / 180);
      if (kind === 'leaf') { const s = p.s; x.fillStyle = p.c; x.beginPath(); x.moveTo(0, -s); x.bezierCurveTo(s * 0.8, -s * 0.4, s * 0.6, s * 0.6, 0, s); x.bezierCurveTo(-s * 0.6, s * 0.6, -s * 0.8, -s * 0.4, 0, -s); x.fill(); }
      else if (kind === 'ice') { x.strokeStyle = light ? '#5b9bd5' : '#cfe8ff'; x.lineWidth = 1.4; for (let i = 0; i < 3; i++) { x.rotate(Math.PI / 3); x.beginPath(); x.moveTo(0, -p.s); x.lineTo(0, p.s); x.stroke(); } }
      else { x.fillStyle = light ? '#7fa7e8' : '#ffffff'; x.beginPath(); x.arc(0, 0, p.s, 0, 7); x.fill(); }
      x.restore();
    }
  }
  function applyHoliday() {
    const th = theme(), dc = decor(), h = HOLIDAY[th] || DECOR[dc];
    root.dataset.holiday = HOLIDAY[th] ? th.replace(/-.*/, '') : '';
    applyDecor(dc);
    cancelAnimationFrame(raf); parts = [];
    if (cv) cv.style.display = 'none';
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (!h || reduce) return;
    if (!cv) { cv = document.createElement('canvas'); cv.id = 'holidayFx'; cv.width = W; cv.height = H; const tv = document.getElementById('tv'); tv.insertBefore(cv, tv.firstChild); }
    cv.style.display = '';
    kind = h.kind; parts = Array.from({ length: h.n }, () => mk(true));
    raf = requestAnimationFrame(frame);
    if (window.DeskFx.onHoliday) window.DeskFx.onHoliday();
  }
  new MutationObserver(applyHoliday).observe(root, { attributes: true, attributeFilter: ['data-seasonal-theme'] });

  // ---------------------------------------------------------------- stay awake
  let lock = null;
  async function wake() {
    try { if ('wakeLock' in navigator && document.visibilityState === 'visible' && !lock) { lock = await navigator.wakeLock.request('screen'); lock.addEventListener('release', () => { lock = null; }); } } catch (e) { /* not allowed (e.g. battery saver) */ }
  }
  document.addEventListener('visibilitychange', wake);
  addEventListener('click', wake);

  // ---------------------------------------------------------------- connection
  let banner = null, fails = 0;
  function showBanner(on, text) {
    if (!banner) { banner = document.createElement('div'); banner.id = 'netBanner'; document.body.appendChild(banner); }
    banner.textContent = text || 'Reconnecting…';
    banner.classList.toggle('show', !!on);
  }
  addEventListener('offline', () => showBanner(true, 'Connection lost — reconnecting…'));
  addEventListener('online', () => { showBanner(false); if (window.DeskFx.onOnline) window.DeskFx.onOnline(); });
  function refreshResult(ok) { fails = ok ? 0 : fails + 1; showBanner(fails >= 2 || navigator.onLine === false, fails >= 2 ? 'Data feed interrupted — retrying…' : undefined); }

  // Reload once overnight (4-5am local) when nothing is live, so it can run for days.
  const loadedAt = Date.now();
  setInterval(() => {
    const h = new Date().getHours();
    const live = window.DeskData && window.DeskData.anyLive && window.DeskData.anyLive();
    if (!live && h === 4 && Date.now() - loadedAt > 3 * 3600 * 1000) location.reload();
  }, 10 * 60 * 1000);

  // ---------------------------------------------------------------- weather on the set
  // Snow or rain falling softly inside the segment box (behind its content) while the box is about a game being
  // played in it -- the desk decides which. Its own canvas, so it never fights the holiday decor; off in lite
  // mode and reduced motion.
  let wcv = null, wraf = 0, wkind = null, wparts = [];
  // host: the element it falls in (the field view on the side). Called again with the same weather and a new host
  // (the card was redrawn), it just moves the canvas there.
  let whost = null;
  function weather(kind, host) {
    const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
    kind = kind === 'snow' || kind === 'rain' ? kind : null;
    if (kind === wkind && (!kind || host === whost)) return;
    wkind = kind; whost = host || null;
    cancelAnimationFrame(wraf); wparts = [];
    if (wcv) wcv.style.opacity = '0';
    if (!kind || reduce || !host) return;
    const box = host;
    const CW = box.clientWidth || 560, CH = box.clientHeight || 110;
    if (!wcv) { wcv = document.createElement('canvas'); wcv.id = 'weatherFx'; }
    box.insertBefore(wcv, box.firstChild);
    wcv.width = CW; wcv.height = CH;
    wcv.style.opacity = '1';
    const k = Math.max(0.35, Math.min(1, CH / 300)); // (smaller and slower on a small field)
    const mk = (top) => kind === 'snow' ? { x: Math.random() * CW, y: top ? Math.random() * CH : -10, v: (0.35 + Math.random() * 0.7) * (0.6 + k * 0.4), s: (0.9 + Math.random() * 1.6) * (0.7 + k * 0.3), ph: Math.random() * 6, a: 0.45 + Math.random() * 0.45 }
      : { x: Math.random() * (CW + 80) - 40, y: top ? Math.random() * CH : -20, v: (8 + Math.random() * 5) * (0.6 + k * 0.4), l: (7 + Math.random() * 8) * (0.6 + k * 0.4), a: 0.25 + Math.random() * 0.25 };
    wparts = Array.from({ length: Math.round((kind === 'snow' ? 70 : 85) * Math.max(0.5, CW * CH / 400000)) }, () => mk(true));
    const x = wcv.getContext('2d');
    const frame = (ts) => {
      const t = ts / 1000, light = root.dataset.daypart !== 'night';
      x.clearRect(0, 0, CW, CH);
      for (const p of wparts) {
        if (kind === 'snow') { p.y += p.v; p.x += Math.sin(t * 0.7 + p.ph) * 0.4; if (p.y > CH + 10) Object.assign(p, mk(false)); x.globalAlpha = p.a; x.fillStyle = light ? '#9db8e0' : '#ffffff'; x.beginPath(); x.arc(p.x, p.y, p.s, 0, 7); x.fill(); }
        else { p.y += p.v; p.x -= p.v * 0.18; if (p.y > CH + 40) Object.assign(p, mk(false)); x.globalAlpha = p.a; x.strokeStyle = light ? '#6f8fb8' : '#bcd4ff'; x.lineWidth = 1.2; x.beginPath(); x.moveTo(p.x, p.y); x.lineTo(p.x + p.l * 0.18, p.y - p.l); x.stroke(); }
      }
      x.globalAlpha = 1;
      wraf = requestAnimationFrame(frame);
    };
    wraf = requestAnimationFrame(frame);
  }

  window.DeskFx = {
    weather,
    holidayTag: (studio) => { const h = HOLIDAY[theme()]; return h ? h.tag[studio === 'casual' ? 'casual' : 'pro'] : ''; },
    // what the stadiums are dressed for: the holiday in its own week, and the season the rest of the month
    party: () => { const th = theme(), d = decor(); if (HOLIDAY[th]) return { kind: th.replace(/-.*/, ''), big: true }; return d === 'winter' ? { kind: 'winter', big: false } : d === 'autumn' ? { kind: 'autumn', big: false } : null; },
    // the week whose games are next or on now (the desk says)
    week(year, week) { if (weekIs && weekIs.year === year && weekIs.week === week) return; weekIs = { year, week }; applyHoliday(); if (window.DeskFx.onHoliday) window.DeskFx.onHoliday(); },
    holiday: theme, applyHoliday, wake, resize, refreshResult, onOnline: null, onHoliday: null,
  };
  applyHoliday(); wake();
})();
