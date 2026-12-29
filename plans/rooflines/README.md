# Where the roof lights go

`docs/desk-rooflines.json` has each building's own roof edges (eaves, gables, ridges, battlements), traced off its model, so the
holiday lights sit on the roof. If a building is changed or a new one is added, trace it again:

    node plans/rooflines/roof.js <n>      # n: the team's place in st.json; writes roof_<kit>.json here, and pictures

Then drop the points that lie on a straight line (a tolerance of 0.16 was used) and put the result in `docs/desk-rooflines.json`
under the building's name, as flat lists of x, y, z. A building that isn't in the file just has no roof lights.
