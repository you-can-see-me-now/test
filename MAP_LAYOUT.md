# 🗺️ 3D Treasure-Hunt Map — Current Layout

The hub is an open, Bruno-Simon–style world (Three.js r128, `js/map3d.js`): a rolling
green plain threaded with **forest trails** that link **9 themed glades**. The player
walks the trails (arrow keys) and presses **Enter** to dig up a surprise at each of the
**7 section glades**. Start and Treasure book-end the hunt.

> World size: `1000 × 1000` units · Ground = displaced `PlaneGeometry` (rolling hills)
> · sparse scattered trees (~70) + a dense short-grass lawn + one cartoon lake.

---

## Top-down layout (ASCII)

Coordinates below mirror the real percent positions in `js/app.js`
(`SPOTS` / `CHEST` / `START`). North (far) is up; the camera starts at the bottom.

```
                        N (far)
   col:  0        15        30        45        60
        +-------------------------------------------+
   y24  |                                           |   ← far edge
        |                  [T] TREASURE 💎          |
   30%  |          (6)GIFTS🎁        .              |
        |                 \         .               |
   40%  |                  \   (5)CAMPFIRE🔥        |
        |                   \    /                  |
   46%  |              (4)GARDEN🌷                  |
        |                /    \                      |
   58%  |   (2)LAKE🌊---+      +---(3)CONCERT🎵      |
        |       \              /                     |
   72%  |   (0)BALLOON🎈    (1)COTTAGE🏡            |
        |            \      /                        |
   86%  |             [S] START 💕                  |
        |                                           |
        +-------------------------------------------+
                      S (camera / near)
   W (left)  ◄───────────────────────────►  E (right)
```

```
   [S] start ──┬── (0) balloon ─┐
               │                ├── (4) garden ──┬── (6) gifts ── [T] treasure
               ├── (1) cottage ─┤                │
               ├── (2) lake ────┤                ├── (5) campfire ┘
               └── (3) concert ─┘
```

> The trail graph is built procedurally (`buildTrailGraph` → `buildTrailNetwork`), so the
> exact branches vary, but every glade is reachable and the hunt runs **start → 0…6 → treasure**.

---

## How each section varies

Each glade has its **own ground tint and a unique set of props** — that's what makes the
world read as distinct "zones" rather than one flat field (`buildClearing()` in
`js/map3d.js`, `case` per theme).

| # | Glade | Ground tint | What makes it different |
|---|-------|-------------|--------------------------|
| — | **Start** 💕 | `0x6fb45a` | Welcome archway (2 posts + banner "Welcome 💕"), ring of flowers |
| 0 | **Balloon** 🎈 | `0x68c25a` | 4 floating balloon clusters around the rim + a balloon arch over the path |
| 1 | **Cottage** 🏡 | `0x7faf5a` | Ring of 4 little houses facing center + a stone well |
| 2 | **Lake** 🌊 | `0x5fae6a` | The cartoon lake (flat matte blue) + wooden dock planks + reed bushes |
| 3 | **Concert** 🎵 | `0x4f6b8f` (cooler/stage) | Raised stage, backdrop banner 🎵, 2 speaker stacks, 3 colored spotlights (glow at night) — triggers music when near |
| 4 | **Garden** 🌷 | `0x6fc257` | A 5×5 grid of flowers + a white flower trellis arch |
| 5 | **Campfire** 🔥 | `0x8a9a52` (drier) | Ring of logs around a glowing fire cone + warm point light |
| 6 | **Gifts** 🎁 | `0x6ac27a` | A scattered stack of 5 wrapped presents + 4 lanterns |
| — | **Treasure** 💎 | `0x7fae5f` | Flower ring + 4 lanterns around the final chest |

---

## Shared world layers (everywhere)

These wrap all the glades to tie the world together:

- **Ground** — one big displaced plane (`buildGround`), rolling hills via `groundY()`,
  tinted `0x4f8f3a` so any bare spots blend into the grass.
- **Grass lawn** — ~16k short, wide, vertex-colored tufts (`makeGrassTuft` +
  `scatterGroundCover`) forming a continuous carpet. A GPU shader (`onBeforeCompile`)
  makes the tips **sway in the wind** and **bend away from the walker**.
- **Sparse trees** — ~70 individual baked ez-trees (`scatterSparseTrees`) dotted between
  glades (replaces the old dense forest), plus larger **hero trees** at key glades.
- **Lake** — single cartoon-blue water disc (`buildWater`) with sandy shore, deeper bed,
  lily pads, and a footbridge.
- **Small ponds** — up to 5 little cartoon ponds (`placePonds` + `addWaterBody`) nestled in
  the grass just outside the glades, on the side facing away from the map centre so they
  never block a trail. Each gets its own sunken terrain basin, shore ring, lily pads, and
  shimmer.
- **Rocks / flowers / bushes** — scattered ground cover for texture.
- **Trails** — forest paths connecting every node (`buildTrailNetwork`).
- **Lighting / atmosphere** — hemisphere + directional sun (throttled shadows), fog,
  day→night glow on lanterns, campfire, and concert spotlights.

---

## Legend

| Symbol | Meaning |
|--------|---------|
| `[S]` | Start glade (player spawn) |
| `[T]` | Treasure glade (final chest) |
| `(n)` | Section glade `n` (dig a surprise with **Enter**) |
| `──` `\` `/` | Forest trail connecting glades |

> Tuning lives in `js/map3d.js` (grass density `GG` + cap, tuft `spread`/`blades`,
> wind strength, `MOVE_RATE`/`TURN_RATE`) and glade positions in `js/app.js`
> (`SPOTS` / `CHEST` / `START`).

---

# 🎯 Proposed layout — winding loop on an island

**Problem with the current map:** the trail graph branches straight out from `START`, so
every glade feels like its own dead-end spoke ("straight path to each"). The Bruno
reference instead has **one continuous, curving ribbon** that you follow all the way
around — the glades are *beads on a single winding road*, and the whole thing sits on an
**island ringed by water**.

## Principles (from the reference)

1. **Island, not a field** — the outer boundary is a full ring of water (a moat). The
   playable land is an organic blob inside it; you can never walk off into nothing.
2. **One winding journey** — a single S-curving main loop instead of a star of spokes.
   The hunt becomes a *route*: start → curve → glade → curve → glade → … → treasure.
3. **Glades hang off the curves** — each themed glade sits in a bulge/bay of the path, so
   you arrive, explore, and the road carries on. No backtracking down a spoke.
4. **Inner water bodies** — 2–3 ponds/a small river cut through the middle, crossed by
   footbridges, to break up the open green and echo the outer moat.

## Proposed top-down map (ASCII)

```
            ~~~~~~~~~~~~~~~~ WATER (outer moat) ~~~~~~~~~~~~~~~~
          ~~                                                  ~~
        ~~     .------(6)GIFTS🎁------.        [T]TREASURE💎    ~~
       ~      /                        \        /  ‖             ~
      ~      /     ~~~pond~~~           '--(5)🔥'   ‖            ~
      ~     |     ~~~~~~~~~~~             \         ‖            ~
      ~     |    (4)GARDEN🌷 \            |  bridge ‖            ~
      ~      \       |        \           |        ‖            ~
      ~       \      |  ~~~~~~~ \          \      (3)🎵         ~
      ~        \     | ~~river~~ '--bridge--'      /            ~
      ~         \    |  ~~~~~~~                    /             ~
      ~       (2)LAKE🌊 ‖                        /              ~
       ~          \    ‖ bridge                 /               ~
        ~          \   ‖          (1)COTTAGE🏡                 ~
         ~          '--+------.       /                        ~
          ~~             \     '------'                      ~~
            ~~          (0)BALLOON🎈                       ~~
              ~~~          \                            ~~~
                 ~~~~       [S]START💕               ~~~
                     ~~~~~~~~          ~~~~~~~~~~~~~~~
                          ~~~~ WATER (outer moat) ~~~~
```

Follow the ribbon: **`[S]` → `(0)` → `(1)` → `(3)` → `(5)` → `(6)` → `[T]`**, with
`(2)` lake and `(4)` garden sitting in side-bays off the loop, each reached by a short
spur (and a bridge where the inner river/ponds cross the path).

## Path shape (schematic)

```
   [S]
    \                       a single S-curve, not spokes:
     (0)                      • gentle left, then right
       \                      • each glade is a "bay" on the curve
        (1)---.               • inner river crossed twice by bridges
               \              • loop ends at the treasure on the far shore
                (3)
               /
        .--(5)
       /
    (6)
       \
        [T]
```

## What to change to build it

- **Outer water ring** — generalize `buildWater()` + `inWater()` + `floorY()` from the
  single circular `LAKE` to a `waters[]` array; add a big ring/annulus of water around
  the land blob (and clamp the walkable area to the island).
- **Winding main trail** — replace the straight `buildTrailGraph` edges with a single
  ordered spline through the glades (Catmull-Rom), then lay the path ribbon + forest
  framing along it so it curves.
- **Glade placement** — reposition `SPOTS` in `js/app.js` to sit along that spline as
  bays (the order above), keeping `START` on the near shore and `TREASURE` on the far one.
- **Inner water + bridges** — add 1 river + 2 ponds as extra `waters[]` entries; drop a
  `buildBridge()` everywhere the trail spline crosses water.
- **Keep** the per-glade theming, the grass lawn + wind shader, sparse trees, and the
  cone-forest hard fallback exactly as they are.

**Suggested build order:** (1) outer water ring + island clamp → (2) winding trail spline
→ (3) re-place glades on the spline → (4) inner river/ponds + bridges → (5) polish props.

> This is a **proposal only** — no code changed yet. Say the word and I'll start with the
> water ring + island (it defines the silhouette everything else hangs on).
