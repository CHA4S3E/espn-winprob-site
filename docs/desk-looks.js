// desk-looks.js -- who each team is, by its permanent id and never by its name, and how it looked in past seasons.
//
//   DeskLooks.design(id)             -> the name its stadium, land, end zone, celebration, bowl and town go by
//   DeskLooks.was(id, year, now)     -> { name, logo, color, design } in that season, or null: it looked as it does now
//                                       (design: with old, "'24", the same stadium the way it was dressed then)
//
// A team that changes its name keeps everything here. For a whole new identity: design the new stadium, give it a design
// name of its own, and put that name in TEAMS; the seasons it already played keep the old one (`design` in ERAS).
//
// ERAS lists a season only when the look began to be different: a season that isn't listed looks like the next one that
// is, and a season after the last one looks the way the team does now. At the end of a season, add that year here for any
// team about to change (its logo saved in team-looks/), so the old look is still around.
(function () {
  const TEAMS = {
    dc7c7d80: 'The Howling Hurricanes', fbde0d2f: 'Raiderz', '352d6490': 'Lady and the Champs', '073f8314': 'Bababooey', db198b3c: 'Branford Crabs', '55c0d10f': 'The All-Star Aces',
    aebd2919: 'Joe Buck Yourself', edc07345: 'Stony Creek Gunners', '8c5ba255': 'Just End The Season', '05d9258f': 'Gary and the Conquerors', '5ec4a999': "Jamie's Finest Team", '13fb241e': 'The Oscar Dynasty',
    '2da5771f': "Chase's Crusaders", b1369e7b: "Brittany's Ball Stealers", '1795509a': 'Branford Blast', '6056e782': "Tina's Touchdown", '35d9e167': 'Little Jommy and the Jackasses', ba590964: "Megatron's Army",
    '14ea4df2': "Eff's Ball Saxs", '79cf7a97': "Abby's Aqua Army", e62a85d6: "Sasa's Stormtroopers", d1646220: "Jason's Scary Team",
    // no longer in the league (their stadiums, and what older looks had: desk-past.js)
    aaa1390b: "Erika's Valkyrie Vanguard", '75f817e1': 'The Hotchkiss Hoplites', '6e10e5a9': 'Kenny GollaGoats', '263ecd34': 'The Team', a524fdd9: "Erika's Elite Enforcers",
  };
  const ERAS = {
    dc7c7d80: { 2024: { logo: 'hurricanes-2024', old: "'24" }, 2025: { name: 'The Blizzard Blitzkriegs', logo: 'hurricanes-2025', color: '#3f8fd0', design: 'The Blizzard Blitzkriegs' }, 2026: { name: 'The Howling Hurricanes', logo: 'hurricanes-2026', color: '#007ec8' } },
    fbde0d2f: { 2024: { logo: 'raiderz-2024', old: "'24", color: '#f2b90f' }, 2026: { name: 'Raiderz', logo: 'raiderz-2026', color: '#804747' } },
    '55c0d10f': { 2025: { logo: 'aces-2024', old: "'24", color: '#a34557' }, 2026: { name: 'The All-Star Aces', logo: 'aces-2026', color: '#a5141e' } },
    db198b3c: { 2024: { logo: 'crabs-2024', old: "'24", color: '#3f93ad' }, 2026: { name: 'Branford Crabs', logo: 'crabs-2026', color: '#00695c' } },
    edc07345: { 2024: { logo: 'gunners-2024', old: "'24" }, 2026: { name: 'Stony Creek Gunners', logo: 'gunners-2026', color: '#000000' } },
    '352d6490': { 2026: { name: 'Lady and the Champs', logo: 'champs-2026', color: '#daa520' } },
    '073f8314': { 2026: { name: 'Bababooey', logo: 'bababooey-2026', color: '#ff6600' } },
    aebd2919: { 2026: { name: 'Joe Buck Yourself', logo: 'joebuck-2026', color: '#e6192a' } },
    '8c5ba255': { 2026: { name: 'Just End The Season', logo: 'endseason-2026', color: '#106100' } },
    '05d9258f': { 2026: { name: 'Gary and the Conquerors', logo: 'conquerors-2026', color: '#33eb00' } },
    '5ec4a999': { 2026: { name: "Jamie's Finest Team", logo: 'finest-2026', color: '#d27314' } },
    '13fb241e': { 2026: { name: 'The Oscar Dynasty', logo: 'oscar-2026', color: '#8b4501' } },
    '2da5771f': { 2024: { logo: 'crusaders-2024', old: "'24", color: '#ffca05' }, 2026: { name: "Chase's Crusaders", logo: 'crusaders-2026', color: '#19375a' } },
    b1369e7b: { 2026: { name: "Brittany's Ball Stealers", logo: 'stealers-2026', color: '#eb7d14' } },
    '1795509a': { 2025: { logo: 'blast-2024', old: "'24", color: '#ff6a00' }, 2026: { name: 'Branford Blast', logo: 'blast-2026', color: '#eb2323' } },
    '6056e782': { 2026: { name: "Tina's Touchdown", logo: 'touchdown-2026', color: '#e13791' } },
    '35d9e167': { 2026: { name: 'Little Jommy and the Jackasses', logo: 'jackasses-2026', color: '#b99b37' } },
    ba590964: { 2026: { name: "Megatron's Army", logo: 'megatron-2026', color: '#464646' } },
    '14ea4df2': { 2024: { logo: 'ballsaxs-2024', old: "'24", color: '#776aad' }, 2026: { name: "Eff's Ball Saxs", logo: 'ballsaxs-2026', color: '#693c19' } },
    '79cf7a97': { 2026: { name: "Abby's Aqua Army", logo: 'aqua-2026', color: '#00afd7' } },
    e62a85d6: { 2026: { name: "Sasa's Stormtroopers", logo: 'stormtroopers-2026', color: '#6491be' } },
    d1646220: { 2026: { name: "Jason's Scary Team", logo: 'scary-2026', color: '#732891' } },
    // (these are history whatever the year: nothing they look like now but this)
    '75f817e1': { 2024: { logo: 'hoplites-2024', old: "'24" } }, '263ecd34': { 2024: { logo: 'team-2024', old: "'24" } }, '6e10e5a9': { 9999: { logo: 'gollagoats' } },
  };
  const key = (id) => String(id == null ? '' : id).replace(/^legacy:/, '').slice(0, 8), past = (id) => /^legacy:/.test(String(id));
  const design = (id) => TEAMS[key(id)] || '';
  const file = (l) => new URL('team-looks/' + l + '.webp?v=1', document.baseURI).href;
  // The name comes along even in a season where only the logo was different, so an old logo never sits next to a name the
  // team took later: it's the one on record for the first season from there that has a name.
  function was(id, year, now) {
    const e = ERAS[key(id)]; if (!e) return null; const ys = Object.keys(e).map(Number).sort((a, b) => a - b), y0 = past(id) && year == null ? Infinity : Number(year); if (Number.isNaN(y0) || (!past(id) && !(y0 < now))) return null;
    const y = ys.find((q) => q >= y0) || (past(id) && ys.includes(9999) ? 9999 : null); if (!y || (!past(id) && y >= now)) return null;
    const pick = (k) => { if (e[y][k] !== undefined) return e[y][k]; if (k === 'name' && e[y].name === undefined) { const q = ys.find((z) => z > y && e[z].name && !e[z].design) || 0; return q && q < now ? e[q].name : undefined; } return undefined; };
    return { year: y, name: pick('name'), logo: e[y].logo ? file(e[y].logo) : undefined, color: e[y].color, design: e[y].design || design(id) + (e[y].old ? ' ' + e[y].old : '') };
  }
  window.DeskLooks = { design, was, _teams: TEAMS, _eras: ERAS };
})();
