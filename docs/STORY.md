# Four photoreal worlds in the browser, built over a weekend: what made them look real

![The four worlds](media/four.jpg)

- **Sakura Fantasy:** a boat down a Japanese river valley, through four seasons, any hour and five kinds of weather. https://sakura.billpwchan.art/?ref=story-en
- **Neon Zenith:** a rain-soaked Kowloon in 2077, 9,373 buildings, which you can drive or fly, up to a 1,418 m spire. https://zenith.billpwchan.art/?ref=story-en
- **Halcyon:** one day on a tropical atoll, with an FFT ocean, a 330 m peak built from real lidar, 43,000 scanned plants and 370,000 coral colonies. https://halcyon.billpwchan.art/?ref=story-en
- **Utsuroi:** a house and garden in Kyoto's Kitayama, from dawn to night, where scrolling is the clock. https://utsuroi.billpwchan.art/?ref=story-en

All four are plain three.js r186, with no game engine and nothing to install. Three run on WebGL2. Neon Zenith runs on the WebGPU renderer, with every material written in TSL and a WebGL2 fallback.

The core build ran from Friday 2 October, 3 a.m., to Sunday night, as four Claude Code sessions in parallel on one M4 Max. I typed 59 messages into those sessions, all plain sentences in Chinese, with no code. The model wrote the rest: about 38,000 lines of JavaScript in `src/`, another 12,500 lines of asset pipelines, Blender bake scripts and tooling, every shader, and the deploys. Performance work and docs carried on in short bursts until mid-November.

None of that is the interesting part. The interesting part is what actually moved the picture from "obviously a demo" to something that holds up as a still, because most of it carries over to any real-time 3D project, with an agent or without one.

## How the work was split

Every session opened the same way: here is a reference, study it deeply, design something that goes further than it, then deploy it to my server. The references were Meng To's *Sakura River Valley* for Sakura and his *Seijaku* for Utsuroi, Dan Greenheck's *TIDEWATER* for Halcyon, and threejspunk.com for Neon Zenith. Sakura's reference bundle has no licence, so it was studied and not reused; Halcyon is an independent implementation with no shared code.

After that, the split was consistent.

| I decided | The model did |
|---|---|
| The reference and the bar ("top-tier", "high-precision models") | Studied the reference and wrote down where it stopped and how to go past it |
| Verdicts in plain words: "looks like a collage", "a bit blurry", "the water looks like a flat plane", "the buildings are all the same" | Found the cause, chose the technique, built it, measured it |
| Aesthetic vetoes, such as a mountain shape that "makes no sense" | Found the replacement and checked it against the frame |
| Access: an asset-store key, a Mixamo login, licences, the call to open-source | Read every licence before going public; files that could not ship were gitignored with stand-ins |
| How to work: "you can talk to each other", "batch the changes and measure performance at the end" | Headed screenshots and frame timing, frozen-time A/B tests, a shared GPU lock, deploys |

The model also checked its own work: after a change, it took a screenshot and looked. I looked at the live sites and answered in a sentence.

## 1. Beat a live reference inside its own frame

Feature lists are easy to win. Sakura ended up with seasons, named places, a night layer, its own rower and boat, scanned plants and a composed score, none of which the reference has. Ten hours in, it still looked worse than the reference. My note then: *compare it again; its overall texture, background and materials feel richer, and I want one step beyond it.*

The response was to put the reference's live page and ours in the same viewport and compare them as pictures. On that test Sakura won on seasons, UI and sound, and lost on texture, background and material richness. Utsuroi did the same against *Seijaku*, which is how its interiors got brighter even after the exposure had been fixed once.

## 2. "It looks like a collage" is a system problem

On the first night I sent Halcyon and Utsuroi the same sentence within a minute: *it still looks fake, the details aren't finished anywhere, it's like the cheap collaged 3D from decades ago; rethink it from the root.*

Swapping in better models would not have fixed it. Assets from different sources only sit together when they share the same light, the same material response and the same density of detail. So Halcyon's rework touched the whole frame at once:

- 24 scanned plant species;
- half-resolution GTAO, applied only to the sky and bounce terms;
- bounce light from the sunlit ground;
- ground layers driven by the vegetation map;
- normals on the grass blades;
- a new mountain.

Each change was checked by screenshot. Utsuroi got the same treatment with a Cycles-baked lightmap. The house is generated in the page, so a second UV set is laid out the same way on every load, as 13,694 charts packed into one 4096² atlas, then baked offline for the sky, the lamps and seven sun positions.

## 3. Use real data for the landmark

Halcyon's peak started as procedural bumps plus a twin-peak scan. My note was that the two bumps "make no sense, and aren't beautiful either". The replacement is Ōlomana on O'ahu, from USGS 3DEP 1 m lidar with a 10 m DEM filling the gaps, scaled to 0.68 so the summit sits at about 330 m, with its pyramid face turned toward the pier. Noise is fine for filler terrain. The thing people look at should be real.

## 4. Measure headed, on the real display, and trust p95

A headless browser reported 60 fps on scenes that stuttered in a real window, so performance was only measured in headed Chrome at 1920×1080 at 2×, reading p50, p95 and p99 plus the share of frames over 20 ms. Halcyon's final pass, with 30-second dwells at each viewpoint, came out at p50 16.7 ms and p95 17.5–17.6 ms, with 0–3.1% of frames over 20 ms.

Four sessions on one machine also meant four sessions fighting over one GPU. Headed measurements came to require a shared lock file, and a check that no other test browser, Blender, basisu or ffmpeg was running. Even so, one bad number got through. A few days after launch, Halcyon showed a "2.7 s freeze" on entry, and a fix was written for it. On a machine with nothing else running, the freeze turned out to be contamination from another job: the original's worst frame after pressing Enter was about 190 ms. The "fix" compiled 205 programs instead of 92 and pushed ready time from 3.2–3.4 s to 4.6–6.7 s, so it never shipped.

## 5. Render scale is image quality

On Sunday I said Sakura looked "a bit blurry" and asked whether it was the LOD. It wasn't. The dynamic resolution governor was sitting at 0.5–0.7 on a 4K display. Measured as Laplacian variance, sharpness was 477 at scale 1.0, 187 at 0.7 and 120 at 0.5.

The fix had two parts, making a lower scale look better and freeing GPU time so the scale could stay high:

- a clamped 5-tap Catmull-Rom upscale, with a sharpen that strengthens as the scale drops;
- MSAA 2× instead of 4× when the device pixel ratio is 1.5 or more, which was the single biggest GPU saving.

The cherry avenue now holds 0.85–0.95 and the rest of the river 1.0, with p95 at 18.4 ms. I asked the Sakura session to pass the finding on, and the same afternoon Utsuroi and Halcyon each committed their own resolution fix. A frozen-frame A/B on Halcyon also overturned an earlier call: MSAA 2× did not hurt its alpha-to-coverage foliage.

## 6. Find the cause before cutting anything

The pattern that kept paying off: hide one group of objects at a time, count triangles one pass at a time, and only then change something.

- Halcyon's terrain splat cost 8.7 ms at 3264×1836. Sampling only layers with weight above zero, with gradients taken before the branch, brought it to about 1 ms.
- Sakura's reflection pass was redrawing every tree. Drawing only far LODs in the reflection, and no longer submitting grass past its fade distance, took it from 60M to 37M triangles a frame.
- A "yellow haze" over Neon Zenith's title shot turned out to be a hard-edged amber cylinder, 4 m in radius and 160 m tall: the start beacon of a time trial. Hiding groups in a frozen pose found it.

The first two left the picture unchanged and bought back time for things you do see. The third was the opposite case: a visible fault that only this kind of search could find.

## 7. Compile and upload everything before the first frame, and check it with real users

Sakura's first frame linked about 100 shader programs and uploaded about 140 textures in one go, which froze an M4 Max for 2.8 s. Real visitors had it worse: Cloudflare's real-user data showed an INP of 15–22 seconds.

The fix, `warmShaders`, compiles per light set with `compileAsync`, uploads textures one at a time with a yield between them, and pre-draws in eight visible slices. Every main-thread task now stays under about 120 ms.

Neon Zenith had the WebGPU version of the same problem: a 1.7 s freeze on the first frame. `compileAsync` was missing the post-processing variants because the render context key includes the call depth and `compileAsync` only checks depth zero. Synchronous pipeline builds at startup went from 294 (1,655 ms) to 8 (23 ms). The measurements went into three.js issue #34681.

## 8. Make the seed actually deterministic

The same seed gave a different Neon Zenith on every load. The cause was `sort(() => rng() - 0.5)`. V8 called the comparator four times 98% of the time and five times otherwise, so every random number after it shifted. It is now a seeded Fisher–Yates, and each new feature draws from its own stream, `rngFor(seed, salt)`, so adding one thing never reshuffles the city.

## Sound, from a model that can't hear

Sakura's first score was generative koto and shakuhachi in the miyako-bushi mode. My verdict was "very ordinary", and it was replaced wholesale with real instrument samples and field recordings from Kyoto.

Since the model cannot listen, every check was a measurement:

- the running app was recorded through a `MediaStreamDestination`;
- loudness was measured at −20 to −23 LUFS, with peaks under −2 dBFS;
- onset detection confirmed the notes, apart from the bends, fall inside the mode.

The koto is a Vietnamese đàn tranh sample library, EQ'd to the long-term spectrum of a real koto recording. Its pitch labels turned out to be an octave off, which was found by measuring each sample. The shō chords are tuned to gagaku's A=430 and corrected by about 40 cents in the engine.

## What got thrown away

- Halcyon's procedural canopy shell for distant forest read as fish scales.
- Utsuroi's uniform Voronoi moss read as camouflage, and its bathroom panorama read as clouds or a pool. It is a procedural bamboo grove now.
- Neon Zenith's soft cloud-top haze turned towers into flat lavender columns.
- An early 8-tap blur for Sakura's water cost 2 ms. A single anisotropic mip fetch replaced it at 0.6 ms.
- In three of the worlds, the early asset passes decimated too hard. In Sakura a jizō scan went from 149K faces to 7.5K and a komainu's textures from 4K to 1K. That is now written down as a mistake, not a saving.

## If you try this

- **Say what's wrong, not how to fix it.** "The water looks like a flat plane" led to reflections sampled along the perturbed reflection vector, with sub-pixel ripple variance turned into blur. That is a better fix than any I would have specified.
- **Push back on questions.** When a session stopped with a list of questions, my answer was: *are these issues really that important? Think it through, then push all of it through in one go.*
- **Let parallel sessions share findings,** one short message per real finding, sent only to the sessions it affects.
- **Batch, then measure.** On the second night I told the Halcyon session, and asked it to pass this on to the others: *performance doesn't need testing that often; batch a lot of changes, test at the end, and watch the token use.*
- **Set the bar in words and keep it there.** "Top-tier" was said on day one, and every verdict after that was measured against it.

## Notes on the numbers

The 59 messages come from Claude Code's local input history, from Friday 3:04 a.m. to Sunday 11 p.m. At least four more went in through remote control and are not in that log. The four build transcripts are no longer on disk, so this piece gives no counts of model calls or screenshots. Line counts are from `git ls-files` in mid-November. "Over a weekend" covers the core build. Performance and docs work continued in short sessions afterwards.

This write-up was drafted with Claude from those records.

All four are open source:

- https://github.com/billpwchan/sakura-fantasy
- https://github.com/billpwchan/neon-zenith
- https://github.com/billpwchan/halcyon
- https://github.com/billpwchan/utsuroi

They are best on a desktop with a decent GPU, and on phones they lower quality on their own to stay smooth.
