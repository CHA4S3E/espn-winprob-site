// upset-watch.js -- the Upset Watch state machine, shared by the main site (app.js) and the TV
// desk (desk-data.js / desk.js), so both call exactly the same games upsets. Moved out of app.js
// unchanged. Plain globals (classic script): load before app.js / desk-data.js.
//
// Retuned for the calibrated win % (Nov 2026), kept deliberately rare: over
// weeks 1-11, arming at 82% and triggering on a 33-point drop flags 23 games,
// and the underdog won 15 of them (65%). The old 85%/25 settings on the
// calibrated numbers flag about as many (24) but only 13 come true (54%).
const UPSET_ARM = 82; // was 85 on the old (overconfident) scale. lowered from 90 -- a team peaking at 85-89% was previously excluded entirely, even from a genuine, dramatic collapse, since arming never happened at all below 90
const UPSET_ARM_TRIGGER_GAP = 33; // was 25 on the old scale; same gap size as the old fixed 90-to-65 pairing, now measured from wherever the armed side ACTUALLY peaked rather than always from a flat 90 -- so a 99% peak needs to fall further to trigger than an 85% peak does, matching how much more dominant it actually was
const UPSET_CLEAR = 70; // the challenger's OWN threshold reaching this clears the watch -- unchanged, this is about the NEW favorite's own established dominance, unrelated to the original favorite's peak
const UPSET_CLEAR_HYSTERESIS_BUFFER = 5; // the old system's own implicit 65-to-70 gap. With a FIXED trigger floor this fell out automatically; with a dynamic one it doesn't -- a peak above 95% pushes the dynamic trigger floor (peak-25) ABOVE the flat 70% clear line, which would let the alert clear while still technically below its own trigger threshold and flicker on ordinary noise. This buffer guarantees the gap between trigger and the favorite's own reclaim floor is always at least 5 points, at any peak height.

// sortedHomeWinProbs: home's win_prob values in ascending ts order.
// Returns the state as of the LAST value (for live card display) plus
// every distinct triggered episode across the whole sequence (for the
// weekly recap, which cares about the most dramatic moment of the whole
// game, not just wherever things ended up).
//
// onStep, if given, is called once per input value with the `watch` state
// and `upsetSide` as of THAT point -- used to build a hover-over-history
// lookup (see getUpsetWatchHistory) without duplicating this whole state
// machine.
function walkUpsetState(sortedHomeWinProbs, onStep, resets) {
  let armed = null; // 'home' | 'away' | null
  let peak = null; // the armed side's peak favorite % reached
  let watch = false;
  let upsetSide = null; // the side currently threatening the upset, while watch is true
  let currentEpisode = null;
  const episodes = [];

  for (let idx = 0; idx < sortedHomeWinProbs.length; idx++) {
    const hp = sortedHomeWinProbs[idx];
    // A lineup-driven jump (see upsetResetFlags) isn't a collapse in play, so
    // forget any arming/watch built on the old baseline and start fresh from
    // this value. Episodes already recorded are kept.
    if (resets && resets[idx]) {
      armed = null; peak = null; watch = false; upsetSide = null; currentEpisode = null;
      if (resets[idx] === 'skip') { if (onStep) onStep(false, null); continue; } // nothing has scored yet
    }
    if (hp >= UPSET_ARM) {
      if (armed !== 'home') {
        armed = 'home'; peak = hp;
        currentEpisode = { favoriteSide: 'home', peakFavoritePct: hp };
      } else {
        peak = Math.max(peak, hp);
        currentEpisode.peakFavoritePct = peak;
      }
      watch = false; upsetSide = null;
    } else if (hp <= 100 - UPSET_ARM) {
      if (armed !== 'away') {
        armed = 'away'; peak = 100 - hp;
        currentEpisode = { favoriteSide: 'away', peakFavoritePct: peak };
      } else {
        peak = Math.max(peak, 100 - hp);
        currentEpisode.peakFavoritePct = peak;
      }
      watch = false; upsetSide = null;
    } else {
      // Dynamic trigger floor: how far the armed side has to fall from
      // its OWN peak, not a flat number every team is measured against
      // regardless of how dominant they actually were.
      const triggerFloor = peak !== null ? peak - UPSET_ARM_TRIGGER_GAP : null;
      if (armed === 'home' && !watch && triggerFloor !== null && hp < triggerFloor) {
        watch = true; upsetSide = 'away';
        episodes.push({ ...currentEpisode, upsetSide: 'away' });
      } else if (armed === 'away' && !watch && triggerFloor !== null && (100 - hp) < triggerFloor) {
        watch = true; upsetSide = 'home';
        episodes.push({ ...currentEpisode, upsetSide: 'home' });
      }
      // Clear: the CHALLENGER'S own threshold (UPSET_CLEAR, flat 70) is
      // unchanged either way. The FAVORITE'S OWN reclaim floor, though,
      // has to track its own trigger floor plus the hysteresis buffer
      // (see UPSET_CLEAR_HYSTERESIS_BUFFER above) rather than also being
      // a flat 70 -- otherwise a very high peak makes the dynamic trigger
      // floor exceed 70, and the alert could clear while still below its
      // own trigger line.
      //   - If the side that reclaims is the SAME side that was already
      //     armed, that team already proved it could reach the arm
      //     threshold earlier in this exact stretch -- surviving a scare
      //     and climbing back doesn't erase that, so it stays armed with
      //     its peak intact, only the scare itself (watch) clears. It
      //     does NOT need to re-earn arming by climbing all the way back.
      //   - If the side that reclaims is the OTHER side (the one that was
      //     threatening), that's a genuine changeover -- a different team
      //     is now in charge, so the old arm status no longer applies and
      //     that team must earn its own by reaching the arm threshold
      //     itself.
      if (watch) {
        const favoriteReclaimFloor = Math.max(UPSET_CLEAR, triggerFloor + UPSET_CLEAR_HYSTERESIS_BUFFER);
        const favoritePct = armed === 'home' ? hp : 100 - hp;
        const favoriteReclaimed = favoritePct >= favoriteReclaimFloor;
        const challengerReclaimed = (100 - favoritePct) >= UPSET_CLEAR;
        if (favoriteReclaimed || challengerReclaimed) {
          const reclaimingSide = favoriteReclaimed ? armed : (armed === 'home' ? 'away' : 'home');
          watch = false; upsetSide = null;
          if (reclaimingSide !== armed) {
            armed = null; peak = null; currentEpisode = null;
          }
        }
      }
    }
    if (onStep) onStep(watch, upsetSide);
  }

  return { armed, peak, watch, upsetSide, episodes };
}

window.UpsetWatch = { walk: walkUpsetState, ARM: UPSET_ARM, GAP: UPSET_ARM_TRIGGER_GAP, CLEAR: UPSET_CLEAR };
