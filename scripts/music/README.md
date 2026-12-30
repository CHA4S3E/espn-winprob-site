# The songs, on real instruments

Makes a finished recording of a song from `docs/desk-songs.js`, played on recorded instruments. The site plays the ones in `docs/songs`; the rest it still plays from their notes.

1. `node export.js front-page` writes the song's notes and how the site plays it now.
2. `MUSIC_DIR=folder python3 front-page.py` plays and mixes it (`numpy`, `scipy`, `soundfile`).
3. When it's right: `LONG=1 python3 front-page.py` makes the full version, and `publish.py front-page` puts it on the site.
4. `ship.py front-page` makes the old and new mp3s, both at the same measured loudness (-16 LUFS).
5. `check.py` compares each instrument with the written notes, and the parts with each other. `check-held.py` measures the average pitch of long notes with vibrato.

`lib.py` reads the recordings, `setup.py` holds the timing and touch, `parts.py` the players, `drums.py` the drummer, `mixdown.py` the mix. Each song has its own file saying who plays what.

The recordings aren't kept here. All are public domain (CC0), cloned from GitHub into `MUSIC_DIR`:

| Folder | From | For |
| --- | --- | --- |
| `vsco` | sgossner/VSCO-2-CE | piano, strings, brass, bells, cymbals, tambourine |
| `karoryfer_big-rusty-drums` | sfzinstruments/karoryfer.big-rusty-drums | drums |
| `karoryfer_growlybass` | sfzinstruments/karoryfer.growlybass | bass guitar |
| `karoryfer_shinyguitar` | sfzinstruments/karoryfer.shinyguitar | acoustic guitar |
| `karoryfer_black-and-green-guitars` | sfzinstruments/karoryfer.black-and-green-guitars | electric guitar |
| `dsmolken_double-bass` | sfzinstruments/dsmolken.double-bass | upright bass |
| `karoryfer_emilyguitar` | sfzinstruments/karoryfer.emilyguitar | electric guitar, for tunes |
| `vcsl` | sgossner/VCSL | harmonica, ocarina, strumstick, marimba, vibraphone, cajon, claps, shaker |
| `fp` | freepats: lately-bass, sweep-pad, synth-crystal, synth-strings-1, synth-brass-2, synth-calliope, synth-bass-lead, synthesizer-percussion | synths and a drum machine |

`menu.py` is for the groove and ambient pieces (`lineup-card.py`, `stand-by.py`): they write their own notes instead of taking them from the songbook.

The ambient set loops, in pairs: a base and a layer of the same length on the same chords (`stand-by.py` and `lineup-card.py`, `early-window.py` and `whip-around.py`, `floodlights.py` and `final-drive.py`, `porch-light.py` and `full-house.py`, `backyard.py` and `block-party.py`, `string-lights.py` and `past-bedtime.py`, `first-snow.py` and `sleigh-lane.py`, `candlelight.py` and `carolers.py`, `midnight-hall.py` and `trick-or-treat.py`, `golden-hour.py` and `second-helping.py`, `last-light.py` and `midnight-toast.py`, `one-night.py` and `hoist.py`, `front-row.py` and `victory-lap.py`, `neutral-site.py` and `road-win.py`, `red-carpet.py` and `standing-ovation.py`; `night-shift.py` and `small-hours.py` are alone). Run the base first, then the layer, then `publish-pairs.py`. `SET.from` in `docs/desk-songs.js` is when the set goes on the air.

The newer ones start from `loop.py`.

The recaps have the band: the recorded songs from the songbook. The holiday ones (`deck-the-halls.py`, `jingle-bells.py`, `god-rest-ye.py`, `sleigh-to-the-stadium.py`, `mountain-king.py`, `midnight-graveyard-shift.py`, `simple-gifts.py`, `long-table.py`) share `band.py`. `green-room.py` plays while a recap's being made.
