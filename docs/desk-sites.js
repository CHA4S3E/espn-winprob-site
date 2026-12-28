// desk-sites.js -- bowl season: what each neutral-site bowl is called, and the selection show that hands out the stadiums.
// (Which stadium gets which game is worked out in desk-bowl.js: DeskBowl.sites.)
//
//   const S = DeskSites.make(helpers)     (desk.js passes its own)
//   S.name(L, site)     'The Crab Bowl' (a stadium's second one is 'The Crab Bowl II')
//   S.why(site)         'League champions', '4th place', 'From the draw'
//   S.due(L)            the Wild Card field is set, nothing has kicked off, and it hasn't been on today
//   S.show(L)           the show itself: 13 stadiums, from the Wild Card round up to the Super Bowl (needs the 3D stadium)
//   S.segments          bowlsites: all 13 on one screen
(function () {
  const NAMES = [[/gunner/i, 'Cannon'], [/conquer/i, 'Castle'], [/crusader/i, 'Shield'], [/raider/i, 'Longship'], [/crab/i, 'Crab'], [/aqua/i, 'Fountain'], [/hurricane/i, 'Storm'], [/champ/i, 'Golden'], [/oscar/i, 'Big Dog'], [/aces/i, 'Center Court'], [/joe buck/i, 'Broadcast'], [/bababooey/i, 'Radio'], [/end the season/i, 'Jet'], [/finest/i, 'Glass Dome'], [/blast/i, 'Fireworks'], [/touchdown/i, 'Goalpost'], [/sax/i, 'Sax'], [/megatron/i, 'Mega'], [/stormtrooper/i, 'Galaxy'], [/scary|jason/i, 'Haunted'], [/steal/i, 'Heist'], [/jackass|jommy/i, 'Barn']];
  const nth = (n) => n + (n % 100 > 10 && n % 100 < 14 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] || 'th'), ROUND = { 1: 'Wild Card', 2: 'Divisional', 3: 'Conference', 5: 'Super Bowl' }, AGAIN = 20 * 3600000;
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  function make(h) {
    const { T, icon, esc, voice, shortName, setTeam, wxAt, skyNow, filmOk, scene, sting, when } = h;
    const own = (t) => `${t.name.replace(/^The /, 'the ')}${/s$/.test(t.name) ? '’' : '’s'}`; // (mid-sentence)
    const name = (L, s) => { if (s.week === 5) return `The ${shortName(L)} Super Bowl`; const t = T(L, s.tid).name, d = T(L, s.tid).design || t, k = NAMES.find(([r]) => r.test(d)); return `The ${k ? k[1] : t.replace(/^the /i, '').split(' ').pop()} Bowl${s.nth > 1 ? ' II' : ''}`; };
    const why = (s) => (s.draw ? 'From the draw' : s.place === 1 ? 'League champions' : s.place === 2 ? 'Runners-up' : `${nth(s.place)} place`);
    const game = (s) => DeskBowl.games.find((g) => g.week === s.week && g.slot === s.slot) || null;

    // ---- the show
    const KEY = 'deskSites', seen = () => { try { return JSON.parse(localStorage.getItem(KEY) || '{}'); } catch (e) { return {}; } }, id = (L) => `${L.id}:${DeskBowl.yearFor(L)}`, aired = new Map();
    const open = () => { const w = DeskBowl.games.filter((g) => g.week === 1); return w.length === 6 && w.every((g) => g.state === 'pre'); };
    const due = (L) => filmOk() && open() && DeskBowl.sites(L).length === 13 && Date.now() - Math.max(aired.get(id(L)) || 0, seen()[id(L)] || 0) > AGAIN;
    async function show(L) {
      const pro = voice(L) === 'pro', all = DeskBowl.sites(L), el = document.createElement('div'), q = (c) => el.querySelector(c); aired.set(id(L), Date.now()); try { localStorage.setItem(KEY, JSON.stringify({ ...seen(), [id(L)]: Date.now() })); } catch (e) { /* (it may come round again) */ }
      const cell = (s, i) => `<i data-i="${i}" class="w${s.week}"></i>`; el.id = 'siteFx'; el.innerHTML = `<div class="sx-tx"><small></small><b></b><span></span></div><div class="sx-row">${[1, 2, 3, 5].map((w) => `<div><em>${ROUND[w]}</em><p>${all.map((s, i) => (s.week === w ? cell(s, i) : '')).join('')}</p></div>`).join('')}</div>`;
      const say = (k, big, sub, col) => { const tx = q('.sx-tx'), b = q('b'); tx.style.setProperty('--c', col || '#e0b23d'); q('small').textContent = k; b.textContent = big; q('span').textContent = sub; b.style.fontSize = ''; for (let f = 76; f > 50 && b.offsetWidth > 1600; f -= 6) b.style.fontSize = f - 6 + 'px'; tx.classList.remove('in', 'out'); void tx.offsetWidth; tx.classList.add('in'); }, clear = () => q('.sx-tx').classList.add('out');
      const go = (s, shot) => { const t = setTeam(L, s.tid), sky = skyNow(L, s.tid); return DeskSet.game({ home: t, away: null, title: s.week === 5 ? 'Super Bowl' : '', bowl: { name: name(L, s), round: ROUND[s.week], level: { 1: 1, 2: 2, 3: 3, 5: 4 }[s.week], neutral: true }, wp: 100, crowd: null, hs: null, as: null, sky: sky.sky, am: sky.am, wx: wxAt(L, s.tid), warm: !pro, arrive: shot }).then(() => { if (DeskSet.at() !== shot) DeskSet.shot(shot, { cut: true }); }); };
      await scene(el, async (off) => {
        sting('champIntro'); await go(all[0], 'filmHigh'); await sleep(350); say(pro ? 'Bowl season' : 'It’s bowl season!', pro ? 'The selection show' : 'Who gets a bowl?', `${all.length} bowls to hand out. The better the season, the bigger the bowl.`); await sleep(4600); clear(); await sleep(400);
        for (let i = 0; i < all.length && !off(); i++) { const s = all[i], t = T(L, s.tid), g = game(s), w = wxAt(L, s.tid), last = s.week === 5, top = s.week >= 3, first = !i || all[i - 1].week !== s.week;
          if (first) { sting(last ? 'champion' : 'bump'); }
          if (i) await go(s, top ? 'filmGate' : ['filmHigh', 'filmStar', 'filmGate'][i % 3]); if (off()) break; await sleep(last ? 1500 : 350);
          say([ROUND[s.week] + (last ? '' : ' round'), why(s)].join(' · '), name(L, s), [`At ${own(t)} stadium`, w && w.town, g && `${g.away.name} at ${g.home.name}, ${when(g.date)}`].filter(Boolean).join(' · '), t.color);
          const c = q(`[data-i="${i}"]`); c.innerHTML = icon(t); c.style.setProperty('--c', t.color); c.classList.add('on'); if (c.previousElementSibling || i) el.querySelectorAll('.now').forEach((x) => x.classList.remove('now')); c.classList.add('now');
          await sleep(top ? 3600 : 4700); if (top && !off()) { DeskSet.shot(last ? 'trophy' : 'filmBowl', { mix: true }); if (last) DeskSet.hype(t.color, null); await sleep(last ? 6500 : 4200); }
          clear(); await sleep(300); }
      });
    }

    const segments = {
      bowlsites(L) {
        if (!h.bowlOn() || !DeskBowl.ready) return null; const all = DeskBowl.sites(L); if (all.length !== 13) return null; const pro = voice(L) === 'pro', sb = all[12], c = T(L, sb.tid), next = DeskBowl.games.filter((g) => g.state !== 'post').sort((a, b) => a.date - b.date)[0];
        const cell = (s) => { const t = T(L, s.tid), g = game(s), fin = g && g.state === 'post'; return `<div class="sx-c w${s.week}${fin ? ' fin' : ''}${g && next && g.id === next.id ? ' next' : ''}" style="--c:${esc(t.color)}">${icon(t)}<div><b>${esc(name(L, s))}</b><span>${esc(t.name)}</span><em>${esc(g ? (fin ? `${g.away.abbr} ${g.away.score}, ${g.home.abbr} ${g.home.score}` : `${g.away.abbr} at ${g.home.abbr} · ${g.state === 'in' ? 'on now' : when(g.date)}`) : why(s))}</em></div></div>`; };
        const html = `<div class="sx-all">${[5, 3, 2, 1].map((w) => `<div class="sx-g g${w}"><small>${ROUND[w]}${w === 5 ? '' : ' round'}</small><div>${all.filter((s) => s.week === w).map(cell).join('')}</div></div>`).join('')}</div>`;
        return { key: 'bowlsites', title: pro ? 'Where the bowls are' : 'Who got a bowl?', html, dur: 17000, line: `${c.name} won the league, so the ${shortName(L)} Super Bowl is at ${own(c)} stadium.` };
      },
    };
    return { name, why, own, due, show, segments };
  }
  window.DeskSites = { make };
})();
