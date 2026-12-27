# Kickoff roll call: changes for next season

The running list of what we decided. Read this before touching the roll call, and add to it as plans change.
Nothing here is built yet. This year's video stays as it is.

Last updated: December 26, 2026.

## What stays the same

- It is a pre-rendered video, in the highest quality we can make, with a day version and a night version.
- One smooth flight. No new kinds of moments, just an updated version of this year's.
- The Big Ten "Maps" commercial is the style to match: a detailed miniature, mostly nature, with stadiums and landmarks far bigger than real life.
- Branford part: same flight as this year past the same 12 stadiums, up to about 0:30.
- Family League part: same as this year for now.
- Team names and logos are laid over the video by the site, not baked in.
- Fall colors up north.

## What changes everywhere

- [ ] Use the detailed News Desk stadiums, without their outer parking lots.
- [ ] Leave out the made-up surroundings the News Desk gives each stadium.
- [ ] Trees and land match each real area (list below). This year's woods, pines and farm patches are scattered at random.
- [ ] Mostly nature. No neighborhoods. Thin out Branford's little street grids of houses and let trees fill in, but keep its landmarks.
- [ ] Cities are one small group of towers or one landmark.
- [ ] Fall color is strongest in Dover and fades to green going south. Orlando is fully green.
- [ ] Add the new teams, and update any team whose town changed.
- [ ] Extend the song to fit (see Timing).

### Highways

Keep the highways and every rule already built for them in `docs/desk-world.js`, and use them for the new parts too.

- [ ] I-95 ties the flight together: through Branford, down the whole coast, then I-4 branches off to Orlando. Route 1 stays in Branford. The Family League highways stay as they are.
- [ ] Bend smoothly around stadiums, skylines and the castle, never through them.
- [ ] Highways curve around lakes, with a strip of land between. This year's rules only kept highways off the coast, so this one is new.
- [ ] The one exception: **I-95 crosses the narrow south end of Lake Saltonstall on a bridge**, close to where the real one crosses. Route 1 goes around the end of the lake.
- [ ] The bridge has a deck with side walls, evenly spaced piers standing in the water, and solid ends on both shores. Cars drive over it, boats and trees stay clear, and it has soft lights at night that reflect in the lake.
- [ ] Stay inland of the beach. Any other bridge is only for a river or bay that can't be gone around, built the same way.
- [ ] Check it with numbers before the final render: no point on any road over a lake, except on the I-95 bridge.
- [ ] Join cleanly where two highways meet: no stubs, no doubled-up roads.
- [ ] Easy grades, with the land cut and filled to suit, and tunnels through tall ridges.
- [ ] Rounded curves, no sharp corners.
- [ ] Moving cars in both directions that stay on the road and drop out of sight in tunnels. Lit at night.
- [ ] No trees, houses, towers or lighthouses on the road.

### Rebuild the old structures

Use the best model available at the time. Go through everything already in the video and make each one look better, not just the new parts. Start with a close-up still of each one, old next to new, and approve them before moving on. `docs/desk-world.js` has a gallery mode that already makes the close-ups.

**Stadiums**
- [ ] All 22 existing stadiums, from the detailed News Desk versions
- [ ] Each team's props, and the marching bands, balloon releases and crowds
- [ ] Entrances, gates, scoreboards and light towers

**Branford**
- [ ] The town green, its three white churches and the town hall
- [ ] The brick and white buildings around the green
- [ ] The train station and the Shore Line train
- [ ] The Stony Creek quarry and its derrick
- [ ] The Stony Creek dock, marinas and Thimble Islands ferries
- [ ] The few houses that stay

**Family League**
- [ ] Boston: State House, cable-stayed bridge and skyline
- [ ] Springfield: Basketball Hall of Fame
- [ ] State College: Old Main
- [ ] Dover: brick mill and clock tower
- [ ] Small-town houses and white steeples
- [ ] The other city skylines
- [ ] The four lighthouses

**Everywhere**
- [ ] Highways, tunnel entrances and cars
- [ ] Trees, mountains, rocks and shorelines
- [ ] Sailboats, motorboats, ships, planes, hot air balloons and gulls
- [ ] Clouds, water and lighting

**What "better" means**
- [ ] Rounded, believable shapes with real windows, doors, roofs and materials. Nothing blocky up close.
- [ ] Structures make sense: no odd beams, floating parts or giant roofs.
- [ ] No clipping, no flicker, nothing growing through anything.
- [ ] Easy to recognize from the air, and still good if the camera gets close.
- [ ] Same style and level of detail across old and new.

### Land for each area

| Area | Land |
|---|---|
| Branford | Oaks and maples, salt marsh, rocky shore, the Thimble Islands |
| Smithfield | Oak and pine woods, ponds |
| Boston | Harbor, river, one group of towers |
| Dover | Pines and birches, rivers, low hills, brightest fall color |
| Springfield | River valley and woods |
| State College | Long wooded ridges with farm valleys between |
| Orlando | Flat, real lakes with sandy shores, palms by the water, wide live oaks, pines, cypress in low wet spots, open grass, a few orange groves |

## New: Orlando

Two new stadiums, both in Orlando, close the Branford League part.

![Day sketch and flight map](orlando-day-and-map.jpg)

- [ ] **Turn south:** after The Oscar Dynasty, curve over the Thimble Islands and out over the water, climbing. Do not go into the clouds here anymore.
- [ ] **Down the coast:** high and just offshore, past New York City, Chesapeake Bay, the Outer Banks, the Carolinas and Georgia. Fall color fades to green. Use a quick blur like the Big Ten video does between regions. Test the speed in the rough version, since this is the part most likely to feel too fast.
- [ ] **Arrive facing west:** in from the coast and over Lake Barton. No U-turn.
- [ ] **The main shot:** both stadiums side by side at about the same size, with one landmark each: the castle behind the left one, downtown behind the right one. Land the left team's name and logo first, then the right one's.
- [ ] **Leave:** fly between the two stadiums, following the 408, then between the castle and downtown, into the clouds with the Family League title.
- [ ] **Real lakes and ground height.** The ground is nearly flat, so no Branford-style hills.
- [ ] Highways: I-4, the Turnpike, 408, 417 and 528. The 408 runs between the two stadiums toward downtown, curving around the shore of Lake Underhill.
- [ ] **No** neighborhoods.
- [ ] A clearing around each stadium, so nothing crowds or covers it.

### Switching from Branford to the travel view

Branford and the coast are two separate maps at different scales (Branford is about 25 times closer). The switch happens over Long Island Sound, in one move with no cut and no clouds.

| Time | What happens |
|---|---|
| 0:30 | Out over the water toward the Thimble Islands, low enough to see the boats |
| 0:31 | Gentle bank to the right, from east to south. Branford slides out of view behind |
| 0:32 | Only open water in the picture. It blurs softly with speed and the maps switch |
| 0:33 | The travel view clears: Long Island below, the coast curving away, New York coming up on a beat |

- [ ] Switch only while the whole picture is open water: no land, islands, boats or horizon landmarks in frame.
- [ ] Both sides match at the switch: water color, wave size on screen, light, haze, camera angle, direction and apparent speed.
- [ ] Blend the two over about half a second, then climb. The camera never stops or jumps.
- [ ] Boats, gulls and wakes are gone before the switch, and the new map's ships appear only after it.
- [ ] Night: Branford's lights are behind us, only dark water and moonlight at the switch, then New York glows ahead.
- [ ] Test this move first as a short low-quality clip, day and night. If the switch shows, fix it before building the rest of the coast.

### What the coast run shows (proposed)

About one landmark a second, each on the land side while the camera stays over the water. No name labels.

| Second | Place | What stands out |
|---|---|---|
| 1 | New York City | Skyline and the Statue of Liberty |
| 2 | Chesapeake Bay | Winding inlets, a long low bridge, sailboats |
| 3 | Outer Banks | Thin sand islands and a black-and-white striped lighthouse |
| 4 | Carolinas and Georgia | Wide beaches, a pier, marsh creeks, the first palms |
| 5 | Florida's Space Coast | A rocket standing on its launch pad, then the turn inland to Orlando |

- [ ] Fall color fades to green underneath (see the land table below), and I-95 runs alongside the whole way.
- [ ] Soft blur between landmarks, clear for a moment at each one.
- [ ] Night: cities glow, I-95 is a string of lights, the lighthouse turns slowly, moonlight on the water.

### Land down the coast

![Land types from Branford to Orlando](coast-land.jpg)

| Stretch | Land the camera sees |
|---|---|
| Connecticut and New York | Mostly orange, some gold, with pines on Long Island |
| New Jersey | Dark pines (the Pine Barrens), then tan salt marsh along the shore |
| Delaware to Chesapeake Bay | Gold and green woods, farm fields, marsh around the bay |
| Virginia and North Carolina | The last gold, then green woods and pines. Marsh behind the Outer Banks |
| South Carolina and Georgia | Pines and green oaks, a strip of marsh by the sea, the first palms on the islands |
| North Florida | Palms along the shore, pines and oaks inland |
| Space Coast to Orlando | Palms, wide oaks and pines, matching the Orlando map |

- [ ] Mix the colors in patches that change gradually. No flat stripes, and no color stopping at a state line.
- [ ] Higher ground turns earlier, so the mountains show more fall color than the coast beside them.
- [ ] Palms start on the South Carolina coast, not before, and spread inland only in Florida.
- [ ] The land at each end matches: Branford's mix at the start, Orlando's at the finish.
- [ ] Sources: EPA Level III ecoregions for the kind of woods, ESA WorldCover 2021 for marsh, fields and grass. How far fall has come is our choice, set for one moment in the season.

### Trees for each stretch

This year's video uses one pine and one leafy tree everywhere. Next year each stretch gets its own, so the shapes change along with the colors.

![Tree guide](tree-guide.jpg)

| Stretch | Pine | Other trees |
|---|---|---|
| Branford and New York | White pine: full, dark, layered | Sugar maple, wide oak, white-barked birch |
| New Jersey and Long Island | Pitch pine: short and twisted | Low scrub oak, narrow red cedar |
| Chesapeake Bay to Virginia | Loblolly pine: tall with a rounded top | Tall gold tulip tree, sweetgum in green, orange and red |
| Carolinas and Georgia | Longleaf pine: tall and bare with tufts on top | Wide live oak with hanging moss, the first cabbage palms |
| Florida and Orlando | Slash pine: thin and leaning, flat top, saw palmetto below | Cabbage palm, bald cypress by the water, wide live oak, orange trees |

- [ ] Neighbors overlap: each kind thins out as the next comes in, never a sudden swap.
- [ ] Around the Orlando stadiums, palms are what you notice first. Pines stay in small groups behind them.
- [ ] Marsh grass along the shore from New Jersey to Georgia.
- [ ] Each kind needs a close-up version and a simple far-away version with the same outline, so the switch between them doesn't show.
- [ ] Vary size, lean and shade within each kind so they don't look copied.
- [ ] They still follow the old rules: nothing on roads, in water, or through a stadium.

### The castle

- [ ] A white castle with blue roofs in the background. Moved closer and drawn much larger than real life. The real one is about 18 miles from the stand-in stadium spots.
- [ ] Just the castle: no Disney name, logo or characters.

### Night version

![Night sketch](orlando-night.jpg)

- [ ] Castle softly lit, lights on in the towers, both stadiums glowing.
- [ ] Fireworks over the castle, only in the night version: two or three bursts at a time, opening slowly and fading out. No flashing, no strobing, and the sky never lights up all at once.
- [ ] Fireworks stay behind the castle and never cross a stadium, team name or logo.

## Timing

About 14 seconds longer, which is exactly six bars of the song at 104 beats a minute. This year is about 1:15, next year about 1:29.

| Time | Part |
|---|---|
| 0:00 to 0:30 | Branford, 12 teams |
| 0:30 to 0:33 | Turn south |
| 0:33 to 0:39 | Down the coast |
| 0:39 to 0:46 | Orlando, 2 teams |
| 0:46 to 0:49 | Clouds and Family League title |
| 0:49 to 1:29 | Family League and the finish |

## Still to decide

- [ ] Final list of teams, leagues and towns. Ask before starting: some may change before then.
- [ ] Which league each Orlando team is in. The plan assumes both are in the Branford League, making 14 teams there and 10 in the Family League, so nobody sits out a week.
- [ ] The Orlando teams' names, colors and stadium designs. Orange and teal in the sketches are placeholders.
- [ ] The two stadium spots. The current ones are stand-ins.
- [ ] How big the castle should be.

## Order of work

1. Spring: confirm teams and towns, rebuild the old structures one at a time, then still pictures of each area to approve.
2. Summer: a rough, low-quality version of the whole flight to check the path and speed.
3. Mid to late August: one final render, day and night, done in sections. Only once teams and towns are final, because rendering is slow and costly.

## Notes for building it

- This year's version: `docs/desk-world.js`, `docs/cinematics/world-geo.json`, `scripts/world-spots.json`, `docs/cinematics/manifest.json`.
- Orlando stand-ins (latitude, longitude): left stadium 28.5305, -81.3229. Right stadium 28.5540, -81.3390. Downtown 28.5415, -81.379. Castle as drawn 28.479, -81.430. Real castle 28.4195, -81.5812.
- Orlando camera in the sketch: from 28.557, -81.288 at 2.3 km up, aimed at 28.5345, -81.352. In along 28.602, -81.225 and 28.573, -81.264. Out along 28.5425, -81.331, then 28.532, -81.355 and 28.510, -81.405.
- Coast route: 41.15, -72.75; 39.7, -73.35; 37.0, -74.95; 35.4, -75.0; 33.9, -76.2; 32.4, -78.4; 30.9, -79.9; 28.72, -80.75. Come in north of Orlando's latitude so the last leg faces west-southwest.
- Real lakes: U.S. Census TIGER 2024 area water, counties 12095, 12117, 12097, 12069.
- Ground height: USGS 1 arc-second, tile n29w082. The free AWS "terrarium" tiles had bad spikes here, so do not use them.
- Land cover, for reference only: ESA WorldCover 2021, tile N27W084. Taken literally it is almost all neighborhoods, which is not the look we want.
