# How Sakura Fantasy works

This document explains how the app works: how the valley is built, how a frame is drawn, and the decisions that keep
it smooth. The code is plain JavaScript modules on top of three.js. It has no framework and no engine, and the only
runtime dependency is three.js.

```
src/
├── enter.js       which way in: the live river, or its film, on a phone or until the river is ready
├── main.js        boot, the frame loop, input, the glue between systems
├── film/          the page round the film: title, season cards, the slip; and the last night of the year (vigil.js)
├── core/          renderer passes (pipeline.js), post chain (post.js), shared uniforms, textures
├── env/           time of day, season and weather → the shared uniforms
├── world/         valley layout, terrain, water, trees, grass, buildings, props, boat, people, sky
├── fx/            petals, leaves, snow, rain, fireflies, wisps, sky lanterns, fireworks
├── joya/          the page of the last night (/joya/, in three languages) and the note one can send from it
├── journey/       the voyage, the year (year.js), its end (musubi.js), touch, the camera director, the poems
├── audio/         the generative score and soundscape
└── ui/            loader, title, chapter cards, kanji dock, About, photo mode
```

## 1 · One set of uniforms

Every material reads the same uniforms (`core/shared.js`):
- sun and moon direction and colour;
- sky and ambient colours;
- fog and mist;
- a wind vector with a gust phase;
- **season weights** (`uSeason`: spring, summer, autumn, winter);
- snow, wetness, rain;
- night, the lightning flash, and up to ten point lamps.

`env/environment.js` owns time, season and weather. When something changes, it eases toward the new targets. Then,
once per frame, it writes the uniforms.

Because nothing is per-material, a change in season or weather reaches the whole frame:
- trees blend between their blossom, leaf, autumn and bare atlases;
- the ground grows snow on upward-facing surfaces;
- roofs darken when wet;
- the water picks up rain rings;
- the fog turns warm toward the sun.

There are five weathers (clear, mist, rain, storm, snow). Each is a set of targets, not a switch.

## 2 · A frame

```mermaid
flowchart LR
  S[Shadow map<br/>2048²] --> R[Planar reflection<br/>half res, LOD trees]
  R --> O[Opaque scene<br/>HDR half-float, MSAA]
  O --> C[Copy colour + depth]
  C --> W[Water<br/>refraction · reflection · wake]
  W --> F[Transparent FX<br/>petals · snow · lanterns]
  F --> B[Bloom<br/>13-tap down / tent up]
  F --> SH[Sun shafts<br/>quarter res]
  B --> P[Composite → canvas<br/>tone map · white balance · grade · grain · sharpen]
  SH --> P
```

`core/pipeline.js` runs the passes in order. Three choices shape it:

- **The water draws after the opaque scene, from a copy of it.**
  - Refraction samples the copied colour and depth, so the river shows the stones and logs actually beneath it. The
    water absorbs light along the true optical path, not a fixed tint.
  - Reflection is a separate half-resolution pass. It is read along each pixel's reflected ray, not at a shifted
    screen position, so ripples stretch reflections downward and break them the way real water does.
  - Ripples too fine for a pixel are not dropped. Their slope variance becomes roughness, which blurs the reflection
    mostly toward the viewer, by about 1/sin of the grazing angle. Far water reads as a rippled sheet, not a mirror.
    The blur is a single anisotropic fetch from the reflection's mip chain, its footprint set to that ellipse.
  - Roughness varies: gust patches drift downwind, the main current is rougher than the slack water by the banks,
    and the open lake mixes glassy and darker patches.
  - On top come the boat's Kelvin wake and bow wave, foam where the water meets the shore, bubble lines in the fast
    current, petals resting on the surface, and glint columns under every lantern and firework.
- **The reflection pass draws a cheaper world.** Trees reflect with their far LOD and grass is skipped (layer
  `LAYER_NOREFL`). Ripples hide the difference, and the pass costs a fraction of the main one. Effects that glow
  (lanterns, wisps, fireflies, fireworks) are on `LAYER_FXREFL` and draw in it too.
- **Post is one composite pass.**
  - Bloom is physically based: a 13-tap downsample chain, then a tent-filter upsample.
  - Sun shafts render at quarter resolution.
  - One shader to the canvas does tone mapping, white balance by time of day, a split grade, vignette, film grain,
    and a sharpening upscale from the render scale.

### The governor

The canvas is drawn at a **render scale** between 0.5 and 1.0 of device pixels. On a 4K screen at 2×, resolution
is most of what reads as sharpness, so the governor (in `pipeline.js`) keeps the scale as high as frames allow. It
judges full 1.5 s windows of frame times, by their p90 and their share of missed frames:
- Behind the loader or the film it times the opening view at full size and at the smallest. The two tell what goes by the
  pixel and what does not: on this river three quarters of a frame go into shapes (10 to 14 million triangles with the
  mirror and the shadows), so a slow machine gains little from fewer pixels.
- Over 22 ms at the smallest size, `lighten()` leaves shapes out instead: lighter trees nearer by, shadows every sixth
  frame, the mirror every second one. Side by side the two pictures can hardly be told apart.
- Still over 70 ms after that, timed three times over five seconds because the machine may only have been busy, the
  river does not take over: the film plays on to its end. `?live` insists on the river.
- Behind the film the river draws one frame every 0.6 s, so what comes down reaches the graphics card and the film stays smooth.
- It then waits 6 s, while shaders compile and the GPU raises its clocks.
- When p90 is over budget it steps the scale down by 12%; when only a few frames miss, by 5%, so it settles just under
  what the GPU holds instead of well below it.
- After a run of clean frames, it probes back up. A probe that fails halves the next step and doubles the wait, so
  the scale settles instead of oscillating.
- It ignores lone stalls (a shader compiling, a texture uploading) and the frames its own resizes cost.

High-density screens get 2× MSAA instead of 4×: at 2× device pixels the two cannot be told apart, and the GPU time
goes to resolution instead. The composite upscales with a 5-tap Catmull-Rom filter, clamped to its neighbours so
bright edges do not ring, and sharpens more as the scale drops. On the M4 Max at 4K the cherry avenue, the heaviest
stretch, holds 0.85–0.95 and the rest of the river 1.0.

## 3 · The valley

`world/layout.js` defines:
- the river: control points become a centreline with a width and slope at every z;
- the lake (r 188 m) and its island;
- the flattened **pads** under every building;
- the seven **places** of the journey.

The terrain height function is pure, so the same code runs on the main thread and in workers.

**World generation runs off the main thread.** `world/generate.js` splits the valley's z range across a pool of
module workers (up to 10). Each worker builds terrain chunks (120 m, with columns dense at the water and stretching
out to the ridges) and places trees and ground cover. The results are transferred back and merged. Placement is
deterministic, so every visit grows the same valley.

| z (m) | Place | |
|---|---|---|
| +60 … −250 | 朝霧の瀬 Shallows of Morning Mist | wide, reeds and stones, heavy dawn mist |
| −250 … −620 | 桜並木 The Cherry Avenue | banks lined with sakura, petal rafts |
| ≈ −700 | 朱の太鼓橋 The Vermilion Drum Bridge | the boat passes under a vermilion arch |
| −800 … −1120 | 五重塔の里 Village of the Five-Storey Pagoda | pagoda, hall, belfry, houses, stone embankment |
| −1220 … −1560 | 竹林峡 The Bamboo Gorge | narrow, cliffs, bamboo walls, a waterfall |
| −1660 … −1900 | 千本鳥居 A Thousand Gates | a straight channel under ~50 vermilion gates |
| −2050 … | 御神木の湖 Lake of the Sacred Tree | the island's giant sakura, a torii standing in the water |

## 4 · Vegetation

### Atlases

Leaves and flowers are alpha cards textured from **atlases baked from CC0 photogrammetry scans** of real Japanese
plants (see [`pipeline/`](../pipeline)). The trees themselves are generated (`world/trees.js`): a few variants per
species, built once and instanced. The species are:
- sakura, momiji and broadleaf;
- black pine and sugi;
- bamboo;
- cheap far-hill forms.

Each atlas has a colour map and a camera-space normal map. The leaf shader lights the cards as a volume:
- wrap lighting;
- translucency toward the sun;
- the crown's own shade on its inner leaves.

Seasons blend per card, so a tree comes into leaf branch by branch, not all at once.

### Draw calls

Instances are grouped per **240 m chunk** and species variant, and close to the river per 80 m of it. Each group is one
`InstancedMesh`, so frustum culling stays coarse but cheap. Two chunks at a time, 480 m of the valley, also exist as a
single mesh per species and variant. Beyond 345 m that one is drawn in their place, and past 700 m it has no trunks.

### Level of detail

The tier is chosen first by distance from the water, which is where the camera always is.

| Distance from the river | Wood | Leaf cards |
|---|---|---|
| < 36 m | full branching | all |
| 36 – 80 m | twigs under 3 cm radius dropped, fewer sides | every 2nd card, scaled ×1.4 |
| > 80 m | twigs under 7 cm dropped | every 4th card, scaled ×1.85 |
| reflection | the > 80 m tier | every 4th card |

And whatever its tier, a group takes the lighter one while the camera is far up or down the river: the middle tier from
95 m, the lightest from 210 m, measured to its nearest tree. Before that rule the avenue drew 32 million triangles a
frame, a third of them bamboo and oaks more than 500 m away, and no render scale could buy those back.

These distances are for a picture 1,200 pixels high. They are divided by the height actually drawn, so a small window or a
lowered render scale takes the lighter trees sooner, where the difference is under a pixel. The mirror leaves out trunks more
than 220 m away.

The camera can leave the boat. Photo mode and the follow camera can be orbited and zoomed out over the bank, so a far group swaps to full
detail when the camera comes within 30 m of one of its trees, and back at 34 m. The check is a bounding sphere per
group, then a short loop over its instances.

Ground cover (`world/grass.js`) is placed in the same workers and drawn as one instanced mesh per 60 m chunk and
kind:
- meadow clumps;
- reeds in the shallows;
- nanohana in spring, higanbana in autumn;
- susuki that plumes silver in autumn.

## 5 · The boat and the people

The **tomabune** is a built model, assembled plank by plank by `pipeline/boat/build.py`. Its parts:
- hull, nails and fittings;
- the reed *toma* canopy and the cargo;
- the *ro* (a sculling oar);
- a paper bow lantern.

The water shader cuts the river surface out of the hull using the waterline half-widths printed by the build.

The **boatman** and the **passenger** are MPFB bodies. Their clothes are built in code and skinned to a game rig:
- he wears a hanten and sugegasa;
- she wears a furisode and holds a janome wagasa.

The boatman sculls with two-bone IK. His hands stay on the *ro* through the stroke, while the ro's yaw and the
boat's surge follow the same phase. The fabrics are drawn in `world/figures.js`:
- the furisode's dyed and gold-worked sakura;
- a brocade obi;
- oiled hair;
- a wagasa that glows red when the sun is behind it.

## 6 · Night

The lanterns on the water are built things (`world/toro.js`): instanced washi boxes on wooden floats, carried by the
current, that the hull pushes aside. The five nearest are lamps, so they light the water and the boat. The shadows on the
lit shoji (`world/shades.js`) are the passenger's own model, drawn once from four sides into a small texture.

After dark, `fx/fx.js` adds a fantasy layer. All motion runs in vertex shaders; the CPU sets a few weights per frame.
The layer includes:
- foxfire wisps;
- the sacred tree's glow;
- sky lanterns rising from the island;
- summer fireworks with their sound delayed by distance at 343 m/s. Every burst's flash reaches the banks, the
  haze and the sky, and the three brightest are lights the ripples glint with, as wide as the burst itself.

Lit windows and lantern fireboxes in `world/architecture.js` glow through a per-vertex flag once the lamps come on.

## 7 · The journey and the camera

`journey/journey.js` moves the boat along the centreline. You can steer within the channel and change speed. The
route enters the lake through the floating torii, circles the island, and starts the next season's journey.
Arriving at each place shows a chapter card with a classical haiku chosen for that place and season
(`journey/haiku.js`).

### The year

The opening voyage runs through a whole year, and the river is one season ahead of its banks. `journey/year.js` holds the
hours, the weather, the speed and the free camera as tables along the river, each read through a monotone cubic by
distance run. The hours come from *The Pillow Book*, so most of each day goes by at a threshold: under the bridge the sun
crosses the sky.

- **The season has a front.** Every material reads its season through one function (`sfSeason` in `core/shared.js`) that
  asks how far the place is from where the next season came ashore (`uRise`). Behind the front it is one season, ahead of
  it another, so a tree can be in blossom to the waist.
- **The water has its own year.** `journey/mirror.js` keeps a second environment (season, hour, weather, light) and draws
  the mirror pass with it. While the whole river shows one season that is still one mirror pass; two are needed only while
  a ring is open, and a machine short of time then draws them turn about.
- **It opens on still water.** For three seconds the surface is glass and mirrors at almost full strength, so blossom fills
  the picture as if the eye were turned up into a tree. Then a drop falls, and behind its ring the river is a river
  (`uStill` in `world/water.js`).
- **`journey/tides.js` says where** the river turns and where the land follows. The river waits a few seconds for a hand;
  if none comes, the oar opens the ring.
- **What falls comes from the trees it falls from.** When spring or autumn ends, `fx.js` hangs sixteen thousand petals or
  leaves on the crowns ahead and lets each go as the front reaches it.

`journey/reel.js` sails it as a film: some dozen composed shots, each with a wide and an upright framing. The passenger is never
shown from in front: her umbrella comes between (`world/boat.js`), in every shot and for a free camera too. The moment
somebody drags, scrolls or steers, the camera is theirs; after 14 idle seconds the next shot takes it back. A photograph
keeps the framing of the shot it was entered from, until a hand turns it round whatever the shot was looking at.

`journey/musubi.js` is the end, in one shot. The boat runs down to rest at the berth, off a bare tree that stands in the
water in full flower. A slip is drawn, the eye goes ashore with it, and once it is tied:
- The sacred tree's cards carry their centres, and one uniform (`uOpen`: a point and a radius) opens them. Here the point
  is four hundred metres down, so the front is all but level and the flowers climb out of the water.
- Petals lift off the water round the island and wind in to the crown. One in thirty turns out to be a butterfly, after
  Moritake's haiku.
- The hour is measured, not chosen: the ridge toward the sunrise stands fifteen degrees high, and the sun clears it at
  7:16. `main.js` marches the terrain toward the sun a few steps a frame, so there is no path of light on the water without
  a sun to lay it.
- The rack of cords is placed first and the tree is grown round it (`world/knots.js`), so twigs hang just beyond the slip
  and none in front of it.
- The other slips are real. A tie sends one line to the server, `deploy/ties.sh` counts them, and the page hangs that many,
  in a fixed order from the middle outward.

`journey/touch.js` turns a tap into a ray against the water, the crowns near the river and the belfry. A touched tree
sheds what its season has put there, from a pool of four small bursts, and shakes: `uJolt` (where, when, how hard) goes into
the same wind function that moves every branch and its shadow.

### The camera

`journey/camera.js` has four modes, and the camera always stays above ground and water:
- an orbitable follow camera, which is what a hand gets when it takes the year's film over;
- the passenger's seat;
- a cinematic director that cuts between composed shots;
- a photo mode: an orbit camera, interface hidden, that exports PNGs.

## 8 · Loading

The app loads in two tiers:
- **Quick tier, enough for the first frame.**
  - Textures are WebP.
  - Props are simplified GLBs.
  - The boat is 1K ETC1S KTX2.
- **Full tier, streamed in afterwards on desktop-class pointers.**
  - The boat is 2K UASTC.
  - Props are full-geometry scans with KTX2 textures and meshopt compression.

Touch devices stay on the quick tier (`?tier=lo` forces it).

## 9 · The film

A phone has to fetch about 46 MB before it can sail, and most visitors on one had left by then. So `enter.js` gives phones,
and machines without WebGL 2 or with a software renderer, a film of the same year that starts at once (`?live` asks for the
river anyway). Only the picture and the sound are recorded. The title, the season cards and the poem slip are the site's
own interface over the video, and a slip tied there counts like any other.

- `shoot.mjs` takes over the page's clock, steps the whole voyage a thirtieth of a second at a time, encodes the canvas with
  WebCodecs, and notes when the site would have put up its cards.
- `sound.mjs` sails the same voyage in real time and records the mixer.
- `cut.mjs` lays the sound under the picture and writes `cut.json`, the times the page needs. Every cut is made in AV1, HEVC and H.264, about 65, 75
  and 110 MB for the whole film, and has file names of its own, so a release never changes a film somebody is watching.
- `stills.mjs` cuts the loader's clips and stills, the link picture and the README's moving picture out of the same reels.

The page takes the smallest format the browser says it plays and falls back one at a time. The second reel is opened by the
same tap that starts the first, or an iPhone would play it without sound. The snow goes on falling until the spring reel is
really running. A film stopped from outside, by a call or a headphone, waits for a tap.

The upright and the wide film share one sound track, so the fireworks go up from a fixed seed in every pass. An upright
picture also has framing of its own: the camera stands further off, and the fires and the man fishing are brought into it.

The files live beside the releases on the server (`/film/`), not in this repository; `deploy/deploy.sh` sends them from `.cache/film`, and
without that folder the server keeps the film it has. The cut that is online is also a
[release](https://github.com/billpwchan/sakura-fantasy/releases/tag/film-my34ok31): unpack it into `.cache/film` to serve it
yourself. A copy of the site without it sails live everywhere.

### Until the river is ready

On a computer the same film stands in for the river. Of the people who opened the page, two in three left before the 46 MB
were down and the shaders built. Now the title can be pressed as soon as the film's first seconds are here, and the voyage begins on it at
once. The river loads behind, and when it is ready it takes over at the film's next cut (`handOver` in `film/film.js`), so
nobody sees a change of picture, only the next shot. Shots and cuts come from the one table in `journey/shots.js`. A hand
on the oar before then is told that the oar is coming. If the river fails to start, the film simply goes on (`stay`).

The last night of the year has a film of its own, for everybody (`film/vigil.js`). It is one held shot of thirty seconds,
from one stroke of the bell to the next, and it goes round by the clock that counts the strokes, with the night and the
stroke as two separate sounds. The river takes over inside that shot, never within four seconds of a stroke. On a phone the
night goes on as a film: past the 108th stroke, to the greeting and the first sunrise.

- `bell.mjs` shoots the ring and the morning, `bell-sound.mjs` records the night, the morning and one stroke.
- `bell-cut.mjs` melts the ring's end into its beginning, encodes everything and decodes every file to its end again.
  They lie beside the film of the year, under names of their own for each cut, and `bell.json` tells the page which. Without
  them a still holds until the river comes.

That night also has an address of its own, `/joya/`, with `/joya/zh/` and `/joya/en/`. `joya/page.js` makes the three pages
out of `index.html` at build time: the same world with another head, the words of the night standing in the HTML
(`joya/words.js`) and their style inline, so that the page is whole before any script and without one. No year is written
anywhere; the calendar files are made for twenty years ahead and the visitor's clock picks one.

- `joya/note.js` packs a name and a line into the address after the `#`, which a browser never sends to a server, with a
  letter at the end that tells a link that was cut short. Reading one, it takes nothing on trust: control and direction
  characters, towers of marks and web addresses are dropped, the length is capped, and the rest is only ever set as text.
- `joya/sheet.js` is the ruled paper, for whoever writes and for whoever it reaches. Its two faces are whole, in the small
  slices Google Fonts cuts them into (`fonts/hand/`); a browser fetches the few a note needs.
- The pages may stand in a cache longer than the bundle they name. One that finds its bundle gone asks `/` for the new name.

## 10 · Sound

Sound lives in three modules:
- `audio/sound.js` mixes the valley. It synthesises the river, wind, rain and the oar. It places recordings made in Japan
  by place, season and hour: temple bells, garden water, shrine music, cicadas, crickets, the bush warbler.
- `audio/score.js` is a generative score for koto, shakuhachi and shō. It follows the boat.
- `audio/bank.js` loads and frees the recordings.

The design, the instruments and the measurements behind them are in [SOUND.md](SOUND.md).

## Inspiration

The project began after seeing Meng To's *Sakura River Valley* (2026). It set the bar for atmosphere: height fog, a
reflective river, dense planting. Its code was studied but not reused: that bundle has no licence, so everything
here is an original implementation. The upgrades over it are:
- four seasons;
- a journey of named places;
- the night fantasy layer;
- built figures and boat;
- scan-based vegetation;
- a composed score.
