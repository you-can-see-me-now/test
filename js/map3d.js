/* =========================================================
   Map3D — a real 3D treasure-hunt world built with Three.js.
   Terrain, winding trail, trees, bushes, flowers, flying birds,
   a walking explorer, surprise signposts and a treasure chest.

   Public API:
     Map3D.build(opts)   -> create / rebuild the world
       opts = {
         sections: [{key,name,icon}],
         isDone: (key)=>bool,
         spots:  [{x,y}],   // percent positions (0-100)
         chest:  {x,y},
         start:  {x,y},
         onTarget: (target)=>{}   // target: null | {type:'spot',sec} | {type:'chest'}
       }
     Map3D.move(dir)      -> 'up'|'down'|'left'|'right'
     Map3D.setFound(key)  -> mark a spot collected
     Map3D.target         -> current proximity target
   ========================================================= */

const Map3D = (() => {
  const MAPW = 1000, MAPD = 1000;  // a vast world — mostly dense forest
  const STEP = 4.5;                // walk distance per key press
  const NEAR = 5.2;                // proximity radius to open a hunt
  let LAKE = { x: 0, z: 0, r: 16 };// the lakeside clearing's water (set in build)
  let ponds = [];                  // [{ x, z, r }] small decorative ponds dotted in the scenery
  let waterAnims = [];             // [{ mesh, base, foam, cx, cz, r }] every water surface, for the wave/shimmer pass
  const WADE = 5.5;                // how far the player may wade in from any shore before deep water blocks
  const WATER_Y = -1.5;            // the water surface height (all bodies share it)
  const ISLAND_R = 430;            // the world is an island — beyond this radius is open ocean
  // a festive multi-colour palette shared by every glowing light/bulb
  const BULB_COLORS = [0xffd27f, 0xff5d8f, 0x6bcb77, 0x5aa9e6, 0xb983ff, 0xff9ff3, 0xffd166, 0x67e8f9, 0xff7a2a];
  let oceanAnim = null;            // { foam, foam2, ph } outer-shore wave rings
  const CAM_DIST = 9, CAM_H = 4.2;  // third-person follow camera (behind the player)
  const EYE_H = 2.45;              // first-person eye height above the ground
  let view = "first";             // "first" (user POV) | "third" (over-shoulder)
  const MOVE_RATE = 26;           // continuous walk speed (units / sec)
  const TURN_RATE = Math.PI * 1.15;// continuous turn speed (rad / sec)
  const input = { fwd: false, back: false, left: false, right: false };
  let footAcc = 0, lastFoot = null;// footprint spacing while walking
  let renderer, scene, camera, clock;
  let ground, trail, player, chest, birds = [], sways = [], water = null;
  let spots = [];                  // { sec, group, ring, pole, found, pos }
  let foot = { box: null, items: [], side: 1 };
  let opts = null, target = null, allFound = false;
  let raf = 0, built = false;
  let shadowFrame = 0;             // throttles the shadow pass (smooth walking)
  let _camTarget = null;           // reused per-frame to avoid GC churn
  // Low-power devices (phones / low-end mobile GPUs like many Xiaomi/Redmi)
  // can't render the full-fat scene — the heavy instanced grass + shadows tank
  // the frame rate so badly the world looks like it "never comes". Detected in
  // setup() and used to thin grass, drop shadows and lower the pixel ratio.
  let lowPower = false;
  // celebration / night-mode state
  let sun, hemi, rim, moon, moonMesh, stars = null;
  let nameStars = null;            // constellation that spells sweet names, rotating each minute
  let weather = null;   // random rain / snow particle systems, cycled ~every 1 min
  let wind = null;      // occasional wind gusts: leaves/petals stream toward the player
  let balloons = [];               // { mesh, sp, base } gentle bobbing
  let glowItems = [];              // { mat, day, night } emissive toggles
  let nightLights = [];            // PointLights only lit at night
  let chaseBulbs = [];             // { mat, phase, base, dim } garden lights that chase/blink at night
  let night = false;
  // trails / clearings — a forest threaded with paths to themed glades
  const TRAIL_HALF = 3.4;          // half-width of a walkable trail corridor
  const FOREST_BAND = 44;          // how far trees frame the trails/clearings
  let clearings = [];              // [{ x, z, r, theme, idx, baseY }]
  let trailSegs = [];              // [{ ax, az, bx, bz }] walkable corridors
  let notes = [];                  // dead-end gift boxes: { group, lid, kind, card, ... }
  let concertPos = null, concertOn = false;
  let heroTrees = [];              // procedural ez-tree feature trees (baked)
  let forestChunks = [];           // { mesh, cx, cz } instanced forest chunks (distance-culled)
  let buildings = [];              // community building groups (distance-culled)
  let buildKit = null;             // cached shared building materials + geometry
  let animals = [];                // wandering land critters (rabbits/deer/foxes)
  let herds = [];                  // [{ path[], i, f, speed }] shared deer-herd routes
  let fountains = [];              // [{ jets[], pools[] }] animated garden fountains
  let audioCtx = null;             // lazily-created WebAudio context for animal calls
  let sfxTimer = 0;                // spacing between proximity animal sounds (seconds)
  let clipAudio = {};              // lazily-loaded real recorded calls, keyed by animal kind
  let bombAudio = null;            // lazily-loaded prank-bomb explosion sound
  let beachAudio = null;           // looping ocean/beach-waves ambient bed (volume by distance)
  let grassUniforms = null;        // { uTime, uPlayer } wind-sway shader uniforms
  let bushUniforms = null;         // { uTime } gentle wind-sway for the leafy bushes
  // collision
  let colliders = [];              // { x, z, r } solid obstacles
  const PLAYER_R = 0.6;            // player's body radius
  const BRIDGE_ANG = Math.PI / 5;  // matches buildBridge rotation
  let BRIDGE_SPAN = LAKE.r * 2 + 4;

  /* ---------- helpers ---------- */
  const T = () => window.THREE;

  function toWorld(p) {
    return new (T().Vector3)((p.x / 100 - 0.5) * MAPW, 0, (p.y / 100 - 0.5) * MAPD);
  }

  // billboard sprite from an emoji / text
  function makeLabel(text, px, bg) {
    const THREE = T();
    const c = document.createElement("canvas");
    c.width = c.height = 256;
    const ctx = c.getContext("2d");
    if (bg) {
      const r = 36;
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(r, 40); ctx.arcTo(256, 40, 256, 216, r);
      ctx.arcTo(256, 216, 0, 216, r); ctx.arcTo(0, 216, 0, 40, r);
      ctx.arcTo(0, 40, 256, 40, r); ctx.closePath(); ctx.fill();
    }
    ctx.font = `${px}px ${bg ? "600 28px Poppins, sans-serif" : "serif"}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    if (bg) { ctx.fillStyle = "#fff"; ctx.font = "600 30px Poppins, sans-serif"; }
    ctx.fillText(text, 128, 128);
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    return new THREE.Sprite(mat);
  }

  /* ---------- scene setup ---------- */
  function setup(canvas) {
    const THREE = T();
    renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
      // don't let low-end / software GPUs (some Xiaomi/MIUI devices) refuse a
      // context — a slow world is far better than a blank "didn't work" screen.
      failIfMajorPerformanceCaveat: false,
    });
    // if the GPU drops the context (memory pressure on mobile, tab backgrounded
    // on MIUI), keep the app alive and rebuild the world when it comes back
    // instead of freezing on a black canvas.
    canvas.addEventListener("webglcontextlost", (e) => {
      e.preventDefault();
      const ld = document.getElementById("mapLoading");
      if (ld) { ld.style.display = ""; ld.textContent = "Reloading your world… 🌙"; }
    }, false);
    canvas.addEventListener("webglcontextrestored", () => {
      try {
        built = false;
        if (opts) build(opts);
      } catch (_) {}
    }, false);
    // Decide once whether this is a low-power device. Coarse pointer (phone /
    // tablet touch) OR very limited CPU concurrency (typical of low-end mobile
    // SoCs) → run the lighter scene so the world actually renders smoothly.
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    const fewCores = (navigator.hardwareConcurrency || 8) <= 6;
    const forced = /[?&]low=1\b/.test(location.search);
    lowPower = forced || coarse || fewCores;
    // cap at 1.25: on retina (DPR 2) full-res renders 4x the pixels and is the
    // single biggest fill-rate cost — 1.25 stays crisp but much smoother. On
    // low-power devices drop to 1.0 to save a further ~40% of the fill cost.
    renderer.setPixelRatio(Math.min(devicePixelRatio, lowPower ? 1.0 : 1.25));
    renderer.shadowMap.enabled = !lowPower;   // shadows are pure cost on mobile
    // PCF (hard-ish) is far cheaper than PCFSoft; the stylised look hides it.
    renderer.shadowMap.type = THREE.PCFShadowMap;
    // the sun follows the player, so refresh shadows manually a few times a
    // second instead of every frame — keeps walking smooth on the big map
    renderer.shadowMap.autoUpdate = false;

    scene = new THREE.Scene();
    // The hunt is always at night — start with the moonlit sky so there's no
    // daytime flash while the world builds.
    scene.background = new THREE.Color(0x0b0a24);
    scene.fog = new THREE.Fog(0x0b0a24, 45, 140);

    camera = new THREE.PerspectiveCamera(54, 1, 0.1, 1500);

    clock = new THREE.Clock();
    _camTarget = new THREE.Vector3();

    setupLights();
  }

  /* ---------- world objects ---------- */
  function buildGround() {
    const THREE = T();
    // finer subdivision so the curvy coastline carved by carveOuter renders as
    // a smooth bay/headland edge instead of a coarse, straight-looking band
    const geo = new THREE.PlaneGeometry(MAPW + 120, MAPD + 120, 240, 240);
    // gentle rolling hills + lake basin (matches groundY)
    // The plane is rotated -90° about X, which maps local +Y → world -Z. So a
    // vertex's world Z is -(local y); feed groundY the negated y so the carved
    // lake/pond basins line up with the water bodies (which use world coords).
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), y = pos.getY(i);
      pos.setZ(i, groundY(x, -y));
    }
    geo.computeVertexNormals();
    // Deep turf green (NOT bright lime). The grass blades shade darker at this
    // grazing camera angle, so a bright ground made every bare spot between
    // blades read as a "gap". A darker turf tone lets sparse blades melt into
    // one continuous lawn — any ground showing through just looks like grass.
    const mat = new THREE.MeshStandardMaterial({ color: 0x265219, roughness: 1, metalness: 0 });
    ground = new THREE.Mesh(geo, mat);
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    scene.add(ground);

    buildWater();

    // everything beyond the island shore is open ocean
    buildOuterOcean();
  }

  // The whole world sits on an island ringed by open ocean. This lays down one
  // big ocean disc at the water line (the island terrain rises above it, the
  // submerged coastal shelf carved by carveOuter lets it show past the shore),
  // a sandy beach ring at the waterline, and two foam rings that roll in toward
  // the shore so little waves are always lapping the coast.
  // The island coast is NOT a perfect circle — it wanders in and out into
  // little bays and headlands so the shoreline (and the foam that follows it)
  // reads as a natural curve, never a straight ruler edge. Integer harmonics
  // keep the wobble seamless all the way around the ring. Shared by the terrain
  // carve, the beach ring, the foam and the ocean colour gradient so they all
  // line up along the same wavy coast.
  function coastR(ang) {
    return ISLAND_R
      + Math.sin(ang * 3 + 0.6) * 26
      + Math.sin(ang * 7 + 2.1) * 13
      + Math.sin(ang * 13 + 4.3) * 6;
  }

  function buildOuterOcean() {
    const THREE = T();
    const R = MAPW * 0.72;              // out past the foggy horizon from the shore
    const segs = 200;                  // dense enough for a smooth, curvy shore

    // push a flat ring/circle geometry's vertices in and out to follow the
    // wandering coastline (keeps each band's width, just shifts it radially).
    // A plane rotated -90° about X maps local (x,y) → world (x,0,-y), so the
    // world angle for coastR is atan2(-y, x).
    const warpCoast = (g) => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const lx = p.getX(i), ly = p.getY(i);
        const rad = Math.hypot(lx, ly);
        if (rad < 1e-3) continue;
        const nr = rad + (coastR(Math.atan2(-ly, lx)) - ISLAND_R);
        const k = nr / rad;
        p.setXY(i, lx * k, ly * k);
      }
      p.needsUpdate = true;
      g.computeVertexNormals();
    };

    // dark seabed far below, so the deep water never reads as a hole
    const bed = new THREE.Mesh(
      new THREE.CircleGeometry(R + 60, segs),
      new THREE.MeshStandardMaterial({ color: 0x07304a, roughness: 1 })
    );
    bed.rotation.x = -Math.PI / 2;
    bed.position.y = WATER_Y - 2.4;
    scene.add(bed);

    // the ocean surface — vertex-coloured so it brightens to teal at the shore
    // and deepens to rich blue out to sea, matching the inner ponds' look.
    const geo = new THREE.CircleGeometry(R, segs);
    const shallow = new THREE.Color(0x46c7e6), deep = new THREE.Color(0x0a4f7d);
    const sp = geo.attributes.position, scol = [];
    for (let i = 0; i < sp.count; i++) {
      const lx = sp.getX(i), ly = sp.getY(i);
      const dist = Math.hypot(lx, ly);
      const cr = coastR(Math.atan2(-ly, lx));      // shallow band hugs the curvy coast
      const t = Math.min(1, Math.max(0, (dist - cr) / (R - cr)));
      const c = shallow.clone().lerp(deep, Math.sqrt(t));
      scol.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(scol, 3));
    const surf = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.4, metalness: 0,
        emissive: 0x0f5f8f, emissiveIntensity: 0.28,
      })
    );
    surf.rotation.x = -Math.PI / 2;
    surf.position.y = WATER_Y;
    scene.add(surf);

    // sandy beach ring lying flat on the coastal bench, just above the water
    // line — a warm tan that clearly reads as a beach under the bright sun.
    const beachGeo = new THREE.RingGeometry(ISLAND_R - 16, ISLAND_R - 0.5, segs);
    warpCoast(beachGeo);
    const beach = new THREE.Mesh(
      beachGeo,
      new THREE.MeshStandardMaterial({ color: 0xd9b878, roughness: 1 })
    );
    beach.rotation.x = -Math.PI / 2;
    beach.position.y = WATER_Y + 0.16;
    beach.receiveShadow = true;
    scene.add(beach);

    // two slim foam lines right at the waterline that roll IN toward the shore,
    // warped so they follow the curvy coast instead of forming a straight band
    const foamRing = (ri, ro, y) => {
      const fg = new THREE.RingGeometry(ri, ro, segs);
      warpCoast(fg);
      const m = new THREE.Mesh(
        fg,
        new THREE.MeshBasicMaterial({
          color: 0xf2fbff, transparent: true, opacity: 0.55, depthWrite: false,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.y = y;
      scene.add(m);
      return m;
    };
    const foam = foamRing(ISLAND_R - 2, ISLAND_R - 0.3, WATER_Y + 0.05);
    const foam2 = foamRing(ISLAND_R - 0.1, ISLAND_R + 1.6, WATER_Y + 0.04);
    oceanAnim = { foam, foam2, ph: Math.random() * 6 };
  }

  // a calm reflective lake with a sandy shore ring
  function buildWater() {
    waterAnims = [];
    // the main lakeside glade — full size, with a footbridge across it
    water = addWaterBody(LAKE.x, LAKE.z, LAKE.r, { pads: 6, bridge: true });
    // scatter of small ponds tucked into the scenery beside the glades
    for (const p of ponds) {
      addWaterBody(p.x, p.z, p.r, { pads: p.r > 5 ? 3 : 1, bridge: false });
    }
  }

  // build one stylised water disc (shore ring + deeper bed + flat toon water +
  // a few lily pads) at (cx,cz). Returns the water mesh and registers it for
  // the shimmer pass. Used for both the main lake and the small ponds.
  function addWaterBody(cx, cz, r, { pads = 4, bridge = false } = {}) {
    const THREE = T();
    const segs = r > 10 ? 64 : 36;
    // a sandy beach ring sitting JUST ABOVE the water line on the basin's beach
    // slope, so the shore actually reads as a beach (the old ring sat below the
    // water and was invisible). The basin keeps terrain under it, so it shows.
    const shore = new THREE.Mesh(
      new THREE.RingGeometry(r - 0.2, r + 2.6, segs),
      new THREE.MeshStandardMaterial({ color: 0xe9d8a8, roughness: 1 })
    );
    shore.rotation.x = -Math.PI / 2;
    shore.position.set(cx, WATER_Y + 0.08, cz);
    shore.receiveShadow = true;
    scene.add(shore);

    // deeper bed underneath so edges read as water, not a hole
    const bed = new THREE.Mesh(
      new THREE.CircleGeometry(r + 0.4, segs),
      new THREE.MeshStandardMaterial({ color: 0x0c3f57, roughness: 1 })
    );
    bed.rotation.x = -Math.PI / 2;
    bed.position.set(cx, WATER_Y - 0.8, cz);
    scene.add(bed);

    // the water surface, vertex-coloured so it deepens from a bright teal rim
    // to a rich deep blue at the centre — reads as real water, not flat paint.
    const surfGeo = new THREE.CircleGeometry(r, segs);
    const deep = new THREE.Color(0x0d6ea6), shallow = new THREE.Color(0x46c7e6);
    const sp = surfGeo.attributes.position, scol = [];
    for (let i = 0; i < sp.count; i++) {
      const d = Math.hypot(sp.getX(i), sp.getY(i)) / r;          // 0 centre → 1 rim
      const c = deep.clone().lerp(shallow, d * d);
      scol.push(c.r, c.g, c.b);
    }
    surfGeo.setAttribute("color", new THREE.Float32BufferAttribute(scol, 3));
    const surf = new THREE.Mesh(
      surfGeo,
      // Bruno-style cartoon water: opaque (no alpha-blend cost), matte (no
      // mirror metalness), vertex-coloured depth gradient + a soft glow.
      new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.4, metalness: 0,
        emissive: 0x0f5f8f, emissiveIntensity: 0.28,
      })
    );
    surf.rotation.x = -Math.PI / 2;
    surf.position.set(cx, WATER_Y, cz);
    surf.userData.base = WATER_Y;
    scene.add(surf);

    // TWO concentric foam rings that lap the shoreline — they swell outward and
    // fade on staggered cycles so the edge looks like little waves rolling in.
    // Cheap MeshBasic (no lighting/shadows), sitting just above the water.
    const foamMesh = (ri, ro, y) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(ri, ro, segs),
        new THREE.MeshBasicMaterial({
          color: 0xf2fbff, transparent: true, opacity: 0.6, depthWrite: false,
        })
      );
      m.rotation.x = -Math.PI / 2;
      m.position.set(cx, y, cz);
      scene.add(m);
      return m;
    };
    const foam = foamMesh(r - 1.4, r + 0.1, WATER_Y + 0.05);
    const foam2 = foamMesh(r - 2.6, r - 1.2, WATER_Y + 0.04);

    waterAnims.push({ mesh: surf, base: WATER_Y, foam, foam2, cx, cz, r, ph: Math.random() * 6 });

    // a few lily pads
    for (let i = 0; i < pads; i++) {
      const a = Math.random() * Math.PI * 2, rr = Math.random() * (r - 1.6);
      const pad = new THREE.Mesh(
        new THREE.CircleGeometry(0.4 + Math.random() * 0.4, 10),
        new THREE.MeshStandardMaterial({ color: 0x3f8f4d, roughness: 0.8 })
      );
      pad.rotation.x = -Math.PI / 2;
      pad.position.set(cx + Math.cos(a) * rr, WATER_Y + 0.15, cz + Math.sin(a) * rr);
      scene.add(pad);
    }

    if (bridge) buildBridge();
    return surf;
  }

  // Nestle a handful of small ponds into the scenery just OUTSIDE the glades,
  // on the side facing away from the map centre — that's the open grass the
  // trails don't run through, so the ponds decorate the world without ever
  // blocking the route between glades. Must run before buildGround() so the
  // terrain basins (rawHills) and water discs line up.
  function placePonds() {
    ponds = [];
    if (!clearings.length) return;
    let cx = 0, cz = 0;
    clearings.forEach((c) => { cx += c.x; cz += c.z; });
    cx /= clearings.length; cz /= clearings.length;

    const clear = (x, z, pad) => {
      for (const c of clearings) if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return false;
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + pad + 6) return false;
      for (const p of ponds) if (Math.hypot(x - p.x, z - p.z) < p.r + pad + 10) return false;
      return true;
    };

    // nestle a pond beside a few glades (skip the lake & start glades)
    const hosts = clearings.filter((c) => c.theme !== "lake" && c.theme !== "start");
    for (const c of hosts) {
      if (ponds.length >= 5) break;
      const ang = Math.atan2(c.z - cz, c.x - cx);   // points outward from centre
      const r = 4.5 + Math.random() * 2.5;
      const dist = c.r + 10 + r;
      const x = c.x + Math.cos(ang) * dist;
      const z = c.z + Math.sin(ang) * dist;
      if (Math.abs(x) > MAPW / 2 - 24 || Math.abs(z) > MAPD / 2 - 24) continue;
      if (!clear(x, z, 9)) continue;
      ponds.push({ x, z, r });
    }
  }

  // a little wooden footbridge across the lake
  function buildBridge() {
    const THREE = T();
    const g = new THREE.Group();
    const plankMat = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.9, flatShading: true });
    const railMat = new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.9 });
    // Span the water and rest the ends on the shore (NOT way out on the grass).
    const span = LAKE.r * 2 + 1;
    const base = 0.45;                                   // deck height ABOVE the water
    const arch = 0.5;                                    // gentle hump
    const deckY = (t) => base + Math.sin(t * Math.PI) * arch;
    const planks = 18;
    for (let i = 0; i < planks; i++) {
      const t = i / (planks - 1);
      const plank = new THREE.Mesh(new THREE.BoxGeometry(span / planks - 0.05, 0.16, 2.4), plankMat);
      const x = -span / 2 + t * span;
      plank.position.set(x, deckY(t), 0);
      plank.castShadow = true; plank.receiveShadow = true;
      g.add(plank);
    }
    // rails + posts on both sides, hugging the arched deck
    for (const side of [-1, 1]) {
      for (let i = 0; i <= planks; i += 3) {
        const t = i / planks;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 1.0, 6), railMat);
        const x = -span / 2 + t * span;
        post.position.set(x, deckY(t) + 0.42, side * 1.05);
        post.castShadow = true; g.add(post);
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(span, 0.09, 0.09), railMat);
      rail.position.set(0, base + arch * 0.55 + 0.82, side * 1.05);
      g.add(rail);
    }
    // anchor the whole bridge at the water surface so the deck floats just above it
    g.position.set(LAKE.x, WATER_Y, LAKE.z);
    g.rotation.y = Math.PI / 5;
    scene.add(g);
  }

  // a cosy low-poly cottage
  function makeHouse() {
    const THREE = T();
    const g = new THREE.Group();
    const walls = [0xf0e3d0, 0xe9d3bf, 0xdcc6f0, 0xcfe6d6, 0xf3d9c0];
    const roofs = [0xb0533f, 0x8a5a32, 0x6b4f8a, 0x3f6b55, 0xc06a3a];
    const c = (Math.random() * walls.length) | 0;
    const base = new THREE.Mesh(
      new THREE.BoxGeometry(3.2, 2.4, 2.8),
      new THREE.MeshStandardMaterial({ color: walls[c], roughness: 0.9, flatShading: true })
    );
    base.position.y = 1.2; base.castShadow = true; base.receiveShadow = true;
    g.add(base);
    const roof = new THREE.Mesh(
      new THREE.ConeGeometry(2.7, 1.7, 4),
      new THREE.MeshStandardMaterial({ color: roofs[c], roughness: 0.85, flatShading: true })
    );
    roof.position.y = 3.25; roof.rotation.y = Math.PI / 4; roof.castShadow = true;
    g.add(roof);
    const door = new THREE.Mesh(
      new THREE.BoxGeometry(0.7, 1.2, 0.1),
      new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.9 })
    );
    door.position.set(0, 0.6, 1.42); g.add(door);
    const winMat = new THREE.MeshStandardMaterial({ color: 0xffe9a8, emissive: 0xffcf6b, emissiveIntensity: 0.5 });
    for (const wx of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.6, 0.1), winMat);
      win.position.set(wx, 1.3, 1.42); g.add(win);
    }
    const chim = new THREE.Mesh(
      new THREE.BoxGeometry(0.4, 1.0, 0.4),
      new THREE.MeshStandardMaterial({ color: 0x7a5b4a, roughness: 0.9 })
    );
    chim.position.set(0.9, 3.4, -0.5); chim.castShadow = true; g.add(chim);
    return g;
  }

  // ---- trail network: a guided path threading the glades in order ----

  // `nodes` arrive in discovery order (start → … → treasure). We connect them
  // spatially so the trails fan out naturally from the start and every glade
  // gets its own short, proper path — instead of one long zig-zag that crosses
  // the whole island. A minimum spanning tree (rooted at the start) guarantees
  // every hunt is reachable by the shortest total length of trail; a couple of
  // extra short links then add a little looping variety.
  function buildTrailGraph(nodes) {
    const n = nodes.length;
    const edges = [];
    const used = new Set();
    const deg = new Array(n).fill(0);
    const dist = (i, j) => Math.hypot(nodes[i].x - nodes[j].x, nodes[i].z - nodes[j].z);
    const link = (i, j) => {
      edges.push([i, j]);
      used.add(i + "-" + j); used.add(j + "-" + i);
      deg[i]++; deg[j]++;
    };

    // ---- spine: minimum spanning tree grown outward from the START (node 0) ----
    // Prim's algorithm: repeatedly join the not-yet-connected glade that is
    // nearest to the tree built so far. The start naturally sprouts trails to
    // its closest glades, which in turn branch on toward the deeper ones, so the
    // whole map reads as paths spreading out from where the player begins.
    const inTree = new Array(n).fill(false);
    inTree[0] = true;
    for (let count = 1; count < n; count++) {
      let bi = -1, bj = -1, bd = Infinity;
      for (let i = 0; i < n; i++) {
        if (!inTree[i]) continue;
        for (let j = 0; j < n; j++) {
          if (inTree[j]) continue;
          const d = dist(i, j);
          if (d < bd) { bd = d; bi = i; bj = j; }
        }
      }
      if (bj >= 0) { link(bi, bj); inTree[bj] = true; }
    }

    // optional branches: shortest links between glades that aren't already
    // joined, so a few spots gain a second connection (a looping shortcut).
    // Cap every node at degree 3 so trails never bunch up at one glade.
    const MAX_BRANCHES = 2;
    const cand = [];
    for (let i = 0; i < n; i++)
      for (let j = i + 1; j < n; j++) {
        if (used.has(i + "-" + j)) continue;
        cand.push([i, j, dist(i, j)]);
      }
    cand.sort((a, b) => a[2] - b[2]);
    let added = 0;
    for (const [i, j] of cand) {
      if (added >= MAX_BRANCHES) break;
      if (deg[i] >= 3 || deg[j] >= 3) continue;  // never exceed 1 entry + 2 exits
      link(i, j);
      added++;
    }
    return edges;
  }

  // turn the node graph into ribbon paths + collision segments. Each edge gets
  // a jittered midpoint so the trail curves gently through the woods, and a few
  // dead-end spurs branch off so navigating the forest feels like a maze.
  function buildTrailNetwork(nodes, edges) {
    const THREE = T();
    const mat = new THREE.MeshStandardMaterial({ color: 0x5c626b, roughness: 1, metalness: 0, side: THREE.DoubleSide });
    trailSegs = [];

    // draw one winding dirt path from a list of world points. Builds a FLAT
    // ribbon whose every vertex is pinned to the terrain height, so the path
    // hugs the ground (no floating tube) and is as wide as the walkable lane.
    // Returns the sampled centre points so callers can branch spurs off it.
    function drawPath(poly, lantern) {
      let len = 0;
      for (let s = 0; s < poly.length - 1; s++) len += poly[s].distanceTo(poly[s + 1]);
      const curve = new THREE.CatmullRomCurve3(poly, false, "catmullrom", 0.5);
      const div = Math.max(24, Math.floor(len / 4));
      const pts = curve.getPoints(div);
      const HW = TRAIL_HALF * 0.82;                 // visible half-width of the lane
      const pos = [], uv = [], idx = [];
      for (let s = 0; s <= div; s++) {
        const p = pts[s];
        const a = pts[Math.max(0, s - 1)], b = pts[Math.min(div, s + 1)];
        let tx = b.x - a.x, tz = b.z - a.z;
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl; tz /= tl;
        const nx = -tz, nz = tx;                    // perpendicular to the path
        const lx = p.x + nx * HW, lz = p.z + nz * HW;
        const rx = p.x - nx * HW, rz = p.z - nz * HW;
        pos.push(lx, groundY(lx, lz) + 0.09, lz);
        pos.push(rx, groundY(rx, rz) + 0.09, rz);
        uv.push(0, s); uv.push(1, s);
      }
      for (let s = 0; s < div; s++) {
        const i0 = s * 2, i1 = i0 + 1, i2 = i0 + 2, i3 = i0 + 3;
        idx.push(i0, i2, i1, i1, i2, i3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
      geo.setIndex(idx);
      geo.computeVertexNormals();
      const ribbon = new THREE.Mesh(geo, mat);
      ribbon.receiveShadow = true;
      scene.add(ribbon);
      for (let s = 0; s < pts.length - 1; s++) {
        trailSegs.push({ ax: pts[s].x, az: pts[s].z, bx: pts[s + 1].x, bz: pts[s + 1].z });
      }
      if (lantern) {
        for (let s = 6; s < pts.length - 2; s += 9) {
          const side = (s % 18 === 6) ? 1 : -1;
          const t2 = s / (pts.length - 1);
          const tan = curve.getTangentAt(Math.min(1, t2));
          const lx = pts[s].x + (-tan.z) * side * (TRAIL_HALF + 0.8);
          const lz = pts[s].z + (tan.x) * side * (TRAIL_HALF + 0.8);
          placeLantern(lx, lz);
        }
      }
      return pts;
    }

    edges.forEach(([i, j]) => {
      const a = nodes[i], b = nodes[j];
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz) || 1;
      const nx = -dz / len, nz = dx / len;        // perpendicular
      const bow = (Math.random() - 0.5) * len * 0.18;
      // sample a draped polyline from a→b, gently bowed, riding the terrain
      const steps = Math.max(8, Math.floor(len / 14));
      const poly = [];
      for (let s = 0; s <= steps; s++) {
        const t = s / steps;
        const px = a.x + dx * t + nx * bow * Math.sin(t * Math.PI);
        const pz = a.z + dz * t + nz * bow * Math.sin(t * Math.PI);
        poly.push(new THREE.Vector3(px, groundY(px, pz) + 0.1, pz));
      }
      const sp = drawPath(poly, true);
      addDeadEnds(sp, drawPath);   // maze decoys branching off this trail
    });
  }

  // Sprinkle dead-end "false trails" off a main path so the woods feel like a
  // maze: each spur leaves the trail sideways, wanders a few turns, and stops
  // at a little love note tucked among the trees — a reward for exploring.
  function addDeadEnds(sp, drawPath) {
    const THREE = T();
    const span = sp.length;
    if (span < 12) return;
    const count = 2 + (Math.random() < 0.5 ? 1 : 0);   // 2–3 spurs per trail
    const lim = MAPW / 2 - 24;
    for (let k = 0; k < count; k++) {
      const idx = 5 + ((Math.random() * (span - 10)) | 0);
      const p = sp[idx], q = sp[Math.min(span - 1, idx + 1)];
      const tx = q.x - p.x, tz = q.z - p.z;
      const tl = Math.hypot(tx, tz) || 1;
      const side = Math.random() < 0.5 ? 1 : -1;
      let dirx = (-tz / tl) * side, dirz = (tx / tl) * side;  // perpendicular
      const poly = [new THREE.Vector3(p.x, groundY(p.x, p.z) + 0.1, p.z)];
      let cx = p.x, cz = p.z;
      // Keep the spur heading AWAY from the trail. Hold the outward direction
      // and only let it wobble within a narrow cone, so every step makes real
      // net progress out into the woods. The old version rotated the heading by
      // a cumulative random walk, so a "twisty" spur curled back on itself and
      // the note ended up a few metres off the path — visible without walking
      // there. We have a huge map, so push each dead-end far out instead.
      const baseDirx = dirx, baseDirz = dirz;
      let wander = 0;
      const turns = 8 + ((Math.random() * 4) | 0);   // 8–11 segments → a long spur
      for (let s = 0; s < turns; s++) {
        wander += (Math.random() - 0.5) * 0.5;          // gentle drift…
        wander = Math.max(-0.6, Math.min(0.6, wander)); // …kept within ±34° of outward
        const ca = Math.cos(wander), sa = Math.sin(wander);
        dirx = baseDirx * ca - baseDirz * sa;
        dirz = baseDirx * sa + baseDirz * ca;
        const stepLen = 20 + Math.random() * 12;        // longer strides (20–32)
        cx = Math.max(-lim, Math.min(lim, cx + dirx * stepLen));
        cz = Math.max(-lim, Math.min(lim, cz + dirz * stepLen));
        poly.push(new THREE.Vector3(cx, groundY(cx, cz) + 0.1, cz));
      }
      // Don't drop a box where one already sits — two spurs can wander to the
      // same patch and the big boxes would clip into each other on the trail.
      // Keep every gift alone at its own distinct dead-end (min ~14 units apart).
      let tooClose = false;
      for (let n = 0; n < notes.length; n++) {
        if (Math.hypot(notes[n].pos.x - cx, notes[n].pos.z - cz) < 14) { tooClose = true; break; }
      }
      if (tooClose) continue;
      drawPath(poly, false);
      makeGiftBox(cx, cz);         // a big gift box waiting far down the dead-end
    }
  }

  // sweet little notes hidden at the end of each false trail
  const NOTE_MESSAGES = [
    "You found me! Just like you found my heart 💕",
    "A little detour, but you're never lost to me 🌷",
    "Even the wrong path is lovely with you 💗",
    "Psst… you're my favourite adventure 🥰",
    "Lost? Good. Stay a while with me 🌸",
    "Every step you take, I love you more 💖",
    "Not the treasure — but you're mine 🎀",
    "Dead end, full heart. I adore you ❤️",
    "You wandered here just for me? 😘",
    "Keep going, my love — magic awaits ✨",
    "This path is empty, but my heart is full 💞",
    "Caught you exploring! That's why I love you 🌹",
  ];
  let noteOrder = [];

  // playful "prank bomb" gifts — a harmless burst instead of a sweet note
  const BOMB_MESSAGES = [
    "💥 Boom! Just kidding — YOU'RE the bomb 😘",
    "💣 Kaboom! Gotcha… now come here for a hug 🤗",
    "💥 Surprise blast! My love for you is explosive 💗",
    "💣 Tick tick… BOOM! Ha! I love you to bits 💞",
    "💥 Prank bomb! Your smile is the real explosion ✨",
  ];

  // Build a big wrapped GIFT BOX at a dead-end. Walk up to it to pop it open —
  // inside is either a sweet love note or a harmless "prank bomb" that bursts.
  function makeGiftBox(x, z) {
    const THREE = T();
    const y = groundY(x, z);
    const g = new THREE.Group();
    g.position.set(x, y, z);

    const wraps = [0xff5d8f, 0x8a5cff, 0x4db6ff, 0xff8a3d, 0x53d769, 0xffd23f];
    const wrap = wraps[(Math.random() * wraps.length) | 0];
    const S = 1.9;                                   // nice and big
    const boxMat = new THREE.MeshStandardMaterial({ color: wrap, roughness: 0.55, metalness: 0.05 });
    const ribMat = new THREE.MeshStandardMaterial({ color: 0xffe08a, roughness: 0.35, emissive: 0x3a2200, emissiveIntensity: 0.25 });
    const band = S * 0.17;

    // base + two crossing ribbon bands
    const base = new THREE.Mesh(new THREE.BoxGeometry(S, S * 0.82, S), boxMat);
    base.position.y = S * 0.41; base.castShadow = true; base.receiveShadow = true; g.add(base);
    const bX = new THREE.Mesh(new THREE.BoxGeometry(band, S * 0.82 + 0.02, S + 0.02), ribMat);
    bX.position.y = S * 0.41; g.add(bX);
    const bZ = new THREE.Mesh(new THREE.BoxGeometry(S + 0.02, S * 0.82 + 0.02, band), ribMat);
    bZ.position.y = S * 0.41; g.add(bZ);

    // lid (its own group so it can fly off when opened)
    const lid = new THREE.Group();
    const lidH = S * 0.24;
    const lidBox = new THREE.Mesh(new THREE.BoxGeometry(S * 1.1, lidH, S * 1.1), boxMat);
    lidBox.castShadow = true; lid.add(lidBox);
    lid.add(new THREE.Mesh(new THREE.BoxGeometry(band, lidH + 0.02, S * 1.1 + 0.02), ribMat));
    lid.add(new THREE.Mesh(new THREE.BoxGeometry(S * 1.1 + 0.02, lidH + 0.02, band), ribMat));
    // a little bow on top
    const knot = new THREE.Mesh(new THREE.SphereGeometry(S * 0.12, 10, 8), ribMat);
    knot.position.y = lidH * 0.5 + S * 0.1; lid.add(knot);
    const loopGeo = new THREE.TorusGeometry(S * 0.15, S * 0.05, 8, 16);
    const loopL = new THREE.Mesh(loopGeo, ribMat);
    loopL.position.set(-S * 0.15, lidH * 0.5 + S * 0.08, 0); loopL.rotation.y = Math.PI / 2; loopL.scale.set(1, 0.7, 1); lid.add(loopL);
    const loopR = loopL.clone(); loopR.position.x = S * 0.15; lid.add(loopR);
    lid.position.y = S * 0.82 + lidH * 0.5;
    g.add(lid);

    // a gentle bobbing sparkle above so the box catches the eye from afar
    const hint = makeLabel("✨", 120);
    hint.scale.set(1.1, 1.1, 1);
    hint.position.y = S + 1.3;
    g.add(hint);

    // decide the contents (~35% are prank bombs)
    const isBomb = Math.random() < 0.35;
    let msg;
    if (isBomb) {
      msg = BOMB_MESSAGES[(Math.random() * BOMB_MESSAGES.length) | 0];
    } else {
      if (noteOrder.length === 0) {
        noteOrder = NOTE_MESSAGES.map((_, i) => i);
        for (let i = noteOrder.length - 1; i > 0; i--) {
          const j = (Math.random() * (i + 1)) | 0;
          [noteOrder[i], noteOrder[j]] = [noteOrder[j], noteOrder[i]];
        }
      }
      msg = NOTE_MESSAGES[noteOrder.pop()];
    }

    // the reveal card (hidden until the box is opened)
    const card = makeNoteCard(msg);
    card.scale.set(6.6, 2.1, 1);
    card.position.y = S + 2.7;
    card.material.opacity = 0;
    g.add(card);

    // a bomb icon that pops up out of the box just before it bursts
    let bomb = null;
    if (isBomb) {
      bomb = makeLabel("💣", 150);
      bomb.scale.set(0.0001, 0.0001, 1);
      bomb.position.y = S * 0.7;
      bomb.visible = false;
      g.add(bomb);
    }

    // burst particles: hearts/sparkles for a note, an explosion for a bomb
    const parts = [];
    const chars = isBomb ? ["💥", "🔥", "✨", "💢", "⭐"] : ["✨", "💕", "💗", "🌟", "💖"];
    for (let i = 0; i < 12; i++) {
      const sp = makeLabel(chars[i % chars.length], 120);
      sp.scale.set(0.0001, 0.0001, 1);
      sp.position.set(0, S, 0);
      sp.visible = false;
      const ang = (i / 12) * Math.PI * 2 + Math.random() * 0.5;
      const spd = isBomb ? 1.3 + Math.random() * 1.1 : 0.6 + Math.random() * 0.5;
      sp.userData = { vx: Math.cos(ang) * spd, vy: (isBomb ? 2.2 : 1.4) + Math.random(), vz: Math.sin(ang) * spd };
      g.add(sp);
      parts.push(sp);
    }

    scene.add(g);
    notes.push({
      group: g, lid, hint, card, bomb, parts,
      kind: isBomb ? "bomb" : "note", msg,
      state: "closed", openT: 0, bombT: 0, burstT: 0,
      revealed: false, bombUp: false, boomed: false,
      lidY0: lid.position.y, pos: g.position.clone(),
    });
  }

  // pop a gift open when the explorer reaches it (once)
  function openGift(gift) {
    if (gift.state !== "closed") return;
    gift.state = "opening";
    gift.openT = 0;
    if (gift.hint) gift.hint.visible = false;
    if (typeof FX !== "undefined") FX.chime(gift.kind === "bomb" ? 300 : 740);
  }

  // fly the burst particles outward under gravity; returns true when finished
  function stepBurst(gift, dt, gravity, maxScale) {
    gift.burstT += dt;
    const k = Math.min(1, gift.burstT / 1.4);
    const pop = Math.sin(Math.min(1, k * 2.2) * Math.PI * 0.5);
    gift.parts.forEach((sp) => {
      const u = sp.userData;
      sp.position.x = u.vx * gift.burstT * 1.6;
      sp.position.y = gift.lidY0 + u.vy * gift.burstT - gravity * gift.burstT * gift.burstT;
      sp.position.z = u.vz * gift.burstT * 1.6;
      const s = 0.0001 + pop * maxScale;
      sp.scale.set(s, s, 1);
      sp.material.opacity = 1 - k;
    });
    return k >= 1;
  }

  // the prank bomb goes off: explosion particles + shake + flash + toast
  function detonate(gift) {
    gift.boomed = true;
    gift.burstT = 0;
    if (gift.bomb) gift.bomb.visible = false;
    gift.parts.forEach((sp) => { sp.visible = true; sp.position.set(0, gift.lidY0, 0); sp.material.opacity = 1; });
    gift.card.material.opacity = 1;                 // show the "Boom!" line
    if (!playBombSound() && typeof FX !== "undefined") {
      FX.chime(160); setTimeout(() => FX.chime(110), 80);   // synth fallback
    }
    if (typeof FX !== "undefined") FX.toast(gift.msg || "💥 Boom!");
    shakeMap();
    flashMap();
  }

  // play the real recorded bomb blast; returns false if audio is unavailable
  function playBombSound() {
    try {
      if (typeof Audio === "undefined") return false;
      if (!bombAudio) {
        bombAudio = new Audio("assets/audio/flutie8211-bomb-and-echo-2-540400.mp3");
        bombAudio.preload = "auto";
        bombAudio.volume = 0.7;
      }
      try { bombAudio.currentTime = 0; } catch (_) {}
      const p = bombAudio.play();
      if (p && p.catch) p.catch(() => {});
      return true;
    } catch (_) { return false; }
  }

  // advance every gift's open / burst animation
  function updateGifts(dt, t) {
    notes.forEach((gift, i) => {
      if (gift.state === "closed") {
        if (gift.hint) gift.hint.position.y = gift.lidY0 + 1.4 + Math.sin(t * 1.6 + i) * 0.14;
        gift.group.rotation.y = Math.sin(t * 0.4 + i) * 0.06;
        return;
      }
      if (gift.state === "open") return;

      // opening: the lid tumbles up and off
      gift.openT += dt;
      const to = gift.openT;
      const rise = Math.min(1, to / 0.5);
      gift.lid.position.y = gift.lidY0 + rise * 3.6;
      gift.lid.rotation.z = rise * 1.0;
      gift.lid.rotation.x = rise * 0.6;

      if (gift.kind === "note") {
        if (!gift.revealed && to >= 0.3) {
          gift.revealed = true; gift.burstT = 0;
          gift.parts.forEach((sp) => { sp.visible = true; });
        }
        if (gift.revealed) {
          gift.card.material.opacity = Math.min(1, gift.card.material.opacity + dt * 2.4);
          if (stepBurst(gift, dt, 1.6, 0.9)) gift.parts.forEach((sp) => (sp.visible = false));
          if (to >= 1.8) gift.state = "open";
        }
      } else {
        if (!gift.bombUp && to >= 0.28) { gift.bombUp = true; gift.bomb.visible = true; gift.bombT = 0; }
        if (gift.bombUp && !gift.boomed) {
          gift.bombT += dt;
          const s = Math.min(1.2, (gift.bombT / 0.35) * 1.2);
          gift.bomb.scale.set(s, s, 1);
          gift.bomb.position.y = gift.lidY0 + Math.min(0.9, gift.bombT * 1.6);
          gift.bomb.position.x = Math.sin(gift.bombT * 45) * 0.07;   // nervous jitter
          if (gift.bombT >= 0.85) detonate(gift);
        }
        if (gift.boomed) {
          if (gift.burstT > 0.9) gift.card.material.opacity = Math.max(0, gift.card.material.opacity - dt * 1.2);
          if (stepBurst(gift, dt, 1.1, 1.3)) { gift.parts.forEach((sp) => (sp.visible = false)); gift.state = "open"; }
        }
      }
    });
  }

  // briefly shake the 3D canvas (bomb impact)
  function shakeMap() {
    const el = renderer && renderer.domElement;
    if (!el) return;
    el.classList.remove("map-shake");
    void el.offsetWidth;                            // reflow to restart the animation
    el.classList.add("map-shake");
    setTimeout(() => el.classList.remove("map-shake"), 520);
  }

  // a quick red flash over the map (bomb impact)
  function flashMap() {
    const el = renderer && renderer.domElement;
    if (!el || !el.parentElement) return;
    let f = el.parentElement.querySelector(".map-boom-flash");
    if (!f) {
      f = document.createElement("div");
      f.className = "map-boom-flash";
      el.parentElement.appendChild(f);
    }
    f.classList.remove("on");
    void f.offsetWidth;
    f.classList.add("on");
  }

  // a wider word-wrapped card for the note's message text
  function makeNoteCard(text) {
    const THREE = T();
    const W = 512, H = 160;
    const c = document.createElement("canvas");
    c.width = W; c.height = H;
    const ctx = c.getContext("2d");
    const r = 26;
    ctx.fillStyle = "rgba(40,12,30,0.86)";
    ctx.beginPath();
    ctx.moveTo(r, 4); ctx.arcTo(W, 4, W, H, r);
    ctx.arcTo(W, H, 0, H, r); ctx.arcTo(0, H, 0, 4, r);
    ctx.arcTo(0, 4, W, 4, r); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(255,209,102,0.7)"; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = "#fff";
    ctx.font = "600 30px Poppins, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    // word-wrap into up to 3 lines
    const words = text.split(" ");
    const lines = []; let line = "";
    for (const w of words) {
      const test = line ? line + " " + w : w;
      if (ctx.measureText(test).width > W - 48 && line) { lines.push(line); line = w; }
      else line = test;
    }
    if (line) lines.push(line);
    const lh = 38, y0 = H / 2 - ((lines.length - 1) * lh) / 2;
    lines.forEach((ln, i) => ctx.fillText(ln, W / 2, y0 + i * lh));
    const tex = new THREE.CanvasTexture(c);
    tex.minFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false });
    return new THREE.Sprite(mat);
  }

  // A big framed photo standing on two wooden posts — a "memory board" the
  // explorer discovers dotted around the world. The photo uses an unlit
  // material so it stays bright and clear even in the night scene.
  function makePhotoBanner(x, z, src, faceAngle, caption) {
    const THREE = T();
    const g = new THREE.Group();
    g.position.set(x, groundY(x, z), z);
    g.rotation.y = faceAngle;

    const PW = 7.6, PH = 5.0, legH = 2.0, border = 0.34;
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a4a28, roughness: 0.9 });
    // two support posts sunk into the ground
    for (const sx of [-PW / 2 + 0.4, PW / 2 - 0.4]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.21, legH + PH, 8), woodMat);
      post.position.set(sx, (legH + PH) / 2, 0);
      post.castShadow = true; g.add(post);
    }
    const cy = legH + PH / 2;
    // a warm gold frame (emissive so it reads at night)
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xffdf9e, roughness: 0.45, metalness: 0.15, emissive: 0x3a2600, emissiveIntensity: 0.35 });
    const frame = new THREE.Mesh(new THREE.BoxGeometry(PW + border * 2, PH + border * 2, 0.28), frameMat);
    frame.position.set(0, cy, 0); frame.castShadow = true; g.add(frame);
    // a white "mat" board that also forms the back so it isn't see-through
    const backMat = new THREE.MeshStandardMaterial({ color: 0xfff6ec, roughness: 0.85 });
    const back = new THREE.Mesh(new THREE.BoxGeometry(PW + border, PH + border, 0.22), backMat);
    back.position.set(0, cy, -0.03); g.add(back);
    // the photo itself — unlit so it's crisp and bright day or night
    const tex = new THREE.TextureLoader().load(src);
    tex.minFilter = THREE.LinearFilter;
    tex.anisotropy = 4;
    const photoMat = new THREE.MeshBasicMaterial({ map: tex });
    const photo = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), photoMat);
    photo.position.set(0, cy, 0.16); g.add(photo);
    // a little caption plaque under the frame (a camera-facing sprite)
    if (caption) {
      const cap = makeLabel(caption, 0, "rgba(40,12,30,0.82)");
      cap.scale.set(Math.min(6.2, PW * 0.82), 1.15, 1);
      cap.position.set(0, legH - 0.3, 0.35); g.add(cap);
    }
    // a soft warm glow so the board draws the eye from across the glade
    const glow = new THREE.PointLight(0xffe6b0, 0.0, 26, 2);
    glow.position.set(0, cy, 1.4); g.add(glow);
    nightLights.push(glow);

    scene.add(g);
    addCollider(x, z, 1.4);
    return g;
  }

  // Give every hunt glade ONE big framed photo board — but set a good bit
  // away from the surprise itself and facing a RANDOM direction, so she has
  // to wander over and walk around it to discover the photo. A little secret
  // reward for exploring off the beaten path.
  function scatterPhotoBanners() {
    if (typeof CONFIG === "undefined") return;
    // build the photo pool from the dedicated `banners` config (falls back to
    // the memory photos if no banners are configured)
    const pool = [];
    const push = (src, cap) => { if (src) pool.push({ src, cap: cap || "" }); };
    if (Array.isArray(CONFIG.banners) && CONFIG.banners.length) {
      CONFIG.banners.forEach((b) => {
        if (typeof b === "string") push(CONFIG.imgPath ? CONFIG.imgPath(b) : b, "");
        else if (b) push(CONFIG.imgPath ? CONFIG.imgPath(b.img) : b.img, b.cap || b.caption || "");
      });
    }
    if (!pool.length) {
      const collect = (arr) => Array.isArray(arr) && arr.forEach((it) =>
        push(CONFIG.imgPath ? CONFIG.imgPath(it.img) : it.img, it.cap || it.title || ""));
      collect(CONFIG.timeline);
      collect(CONFIG.gallery);
    }
    if (!pool.length) return;
    // shuffle so the boards vary between visits
    for (let i = pool.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [pool[i], pool[j]] = [pool[j], pool[i]];
    }

    let si = 0;
    clearings.forEach((c) => {
      if (c.idx < 0) return;                 // only the real hunt glades (skip start/treasure)
      const item = pool[si % pool.length]; si++;
      for (let t = 0; t < 24; t++) {
        const ang = Math.random() * Math.PI * 2;
        // OUTSIDE the glade — a short walk beyond the treeline, near the hunt
        // but never inside it, so the photo stays a surprise
        const dist = c.r + 7 + Math.random() * 7;
        const bx = c.x + Math.cos(ang) * dist;
        const bz = c.z + Math.sin(ang) * dist;
        if (Math.abs(bx) > MAPW / 2 - 8 || Math.abs(bz) > MAPD / 2 - 8) continue;
        // must NOT land inside any clearing (keep it out of every hunt glade)
        let inside = false;
        for (let k = 0; k < clearings.length; k++) {
          if (Math.hypot(bx - clearings[k].x, bz - clearings[k].z) < clearings[k].r + 2) { inside = true; break; }
        }
        if (inside) continue;
        if (wadeInfo(bx, bz)) continue;                        // not in / near water
        if (distToTrails(bx, bz) < TRAIL_HALF + 1.6) continue; // don't block the path in
        // keep clear of trees, buildings, gifts and other props
        let clash = false;
        for (let k = 0; k < colliders.length; k++) {
          if (Math.hypot(bx - colliders[k].x, bz - colliders[k].z) < colliders[k].r + 3) { clash = true; break; }
        }
        if (clash) continue;
        // random facing → the photo is a surprise she has to walk around to see
        const faceAngle = Math.random() * Math.PI * 2;
        makePhotoBanner(bx, bz, item.src, faceAngle, item.cap);
        break;
      }
    });
  }

  // a lantern on a thin pole (used to light the trails at night)
  function placeLantern(x, z) {
    const THREE = T();
    const y = groundY(x, z);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.06, 0.06, 3.4, 5),
      new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.9 })
    );
    pole.position.set(x, y + 1.7, z); pole.castShadow = true;
    scene.add(pole);
    const color = BULB_COLORS[(Math.random() * BULB_COLORS.length) | 0];
    const shapes = ["round", "diamond", "gem", "box", "flame"];
    const shape = shapes[(Math.random() * shapes.length) | 0];
    const lamp = makeLantern({ color, shape });
    lamp.position.set(x, y + 3.4, z);
    scene.add(lamp);
    const pl = new THREE.PointLight(color, 0.0, 18, 2);
    pl.position.set(x, y + 3.4, z);
    nightLights.push(pl);
    scene.add(pl);
  }

  // a colourful party balloon on a string (glows at night)
  // a single balloon body (used inside a cluster)
  function makeBalloon(color, r) {
    const THREE = T();
    const rad = r || 0.6;
    const mat = new THREE.MeshStandardMaterial({
      color, roughness: 0.35, metalness: 0.0,
      emissive: color, emissiveIntensity: 0.0,
    });
    const body = new THREE.Mesh(new THREE.SphereGeometry(rad, 18, 16), mat);
    body.scale.y = 1.25; body.castShadow = true;
    glowItems.push({ mat, day: 0.0, night: 0.85 });
    return body;
  }

  // a cheerful bunch of balloons + a couple low ones to play with
  function makeBalloonCluster() {
    const THREE = T();
    const g = new THREE.Group();
    const cols = [0xff6f91, 0xffc145, 0x6bcb77, 0x5aa9e6, 0xb983ff, 0xff9ff3, 0xff5d5d];
    const bodies = [];
    const tieY = 1.25;
    const strMat = new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.4 });

    // high bunch
    const n = 5 + ((Math.random() * 3) | 0);
    for (let i = 0; i < n; i++) {
      const col = cols[(Math.random() * cols.length) | 0];
      const rr = 0.52 + Math.random() * 0.26;
      const ang = (i / n) * Math.PI * 2 + Math.random() * 0.6;
      const rad = 0.4 + Math.random() * 0.55;
      const bx = Math.cos(ang) * rad, bz = Math.sin(ang) * rad;
      const by = 4.0 + Math.random() * 1.4;
      const body = makeBalloon(col, rr);
      body.position.set(bx, by, bz);
      body.userData.base = by; body.userData.ph = Math.random() * 6;
      body.userData.amp = 0.35;            // high bunch floats freely
      bodies.push(body); g.add(body);
      // string from the balloon down to the common knot
      const len = by - tieY;
      const str = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, len, 4), strMat);
      str.position.set(bx, tieY + len / 2, bz);
      g.add(str);
    }
    // the ribbon knot that ties them together
    const tie = new THREE.Mesh(
      new THREE.SphereGeometry(0.13, 8, 8),
      new THREE.MeshStandardMaterial({ color: 0xfff3c4, roughness: 0.5 })
    );
    tie.position.y = tieY; g.add(tie);

    // a couple of low balloons resting nearby — fun to "play" with
    for (let i = 0; i < 2; i++) {
      const col = cols[(Math.random() * cols.length) | 0];
      const rr = 0.5;
      const body = makeBalloon(col, rr);
      const lx = (Math.random() - 0.5) * 2.4;
      const lz = 1.1 + Math.random() * 1.4;
      // sit clearly above the grass: half-height = rr * 1.25 (the y-stretch)
      const ly = rr * 1.25 + 0.45 + Math.random() * 0.3;
      body.position.set(lx, ly, lz);
      body.userData.base = ly; body.userData.ph = Math.random() * 6;
      body.userData.amp = 0.12;            // gentle bob so it never digs in
      body.userData.minY = rr * 1.25 + 0.12; // never sink below the ground
      bodies.push(body); g.add(body);
    }
    return { group: g, bodies };
  }

  // a wrapped gift box with a ribbon + bow
  function makeGift() {
    const THREE = T();
    const g = new THREE.Group();
    const cols = [0xff6f91, 0xffc145, 0x6bcB77, 0x5aa9e6, 0xb983ff];
    const c = cols[(Math.random() * cols.length) | 0];
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(1.1, 1.0, 1.1),
      new THREE.MeshStandardMaterial({ color: c, roughness: 0.6, flatShading: true })
    );
    box.position.y = 0.5; box.castShadow = true; box.receiveShadow = true;
    g.add(box);
    const ribMat = new THREE.MeshStandardMaterial({ color: 0xfff3c4, roughness: 0.4, emissive: 0xfff3c4, emissiveIntensity: 0.0 });
    const rx = new THREE.Mesh(new THREE.BoxGeometry(1.14, 1.04, 0.18), ribMat);
    rx.position.y = 0.5; g.add(rx);
    const rz = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.04, 1.14), ribMat);
    rz.position.y = 0.5; g.add(rz);
    const bow = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), ribMat);
    bow.position.y = 1.06; g.add(bow);
    glowItems.push({ mat: ribMat, day: 0.0, night: 0.6 });
    return g;
  }

  // a glowing paper lantern hung above the path
  function makeLantern(opts) {
    const THREE = T();
    opts = opts || {};
    const color = opts.color !== undefined ? opts.color : 0xffd27f;
    const shape = opts.shape || "round";
    let geo;
    switch (shape) {
      case "diamond": geo = new THREE.OctahedronGeometry(0.52, 0); break;   // gem
      case "gem":     geo = new THREE.IcosahedronGeometry(0.48, 0); break;  // faceted
      case "box":     geo = new THREE.BoxGeometry(0.7, 0.86, 0.7); break;   // boxy lantern
      case "flame":   geo = new THREE.ConeGeometry(0.42, 1.05, 8); break;   // teardrop
      default:        geo = new THREE.SphereGeometry(0.45, 14, 12); break;  // round bulb
    }
    const mat = new THREE.MeshStandardMaterial({
      color, roughness: 0.5,
      emissive: color, emissiveIntensity: 0.15,
      transparent: true, opacity: 0.95,
    });
    const lamp = new THREE.Mesh(geo, mat);
    if (shape === "round") lamp.scale.y = 1.15;
    glowItems.push({ mat, day: 0.15, night: 1.4 });
    return lamp;
  }

  // a tiny glowing bulb (for serial string lights) in a varied shape & colour
  function makeBulb(color, shape, size) {
    const THREE = T();
    const r = size || 0.16;
    let geo;
    switch (shape) {
      case "diamond": geo = new THREE.OctahedronGeometry(r * 1.25, 0); break;
      case "gem":     geo = new THREE.IcosahedronGeometry(r, 0); break;
      case "box":     geo = new THREE.BoxGeometry(r * 1.5, r * 1.9, r * 1.5); break;
      case "flame":   geo = new THREE.ConeGeometry(r, r * 2.4, 7); break;
      default:        geo = new THREE.SphereGeometry(r, 10, 8); break;
    }
    const mat = new THREE.MeshStandardMaterial({
      color, roughness: 0.4,
      emissive: color, emissiveIntensity: 0.3,
    });
    const m = new THREE.Mesh(geo, mat);
    if (shape === "round" || !shape) m.scale.y = 1.25;       // teardrop bulb
    glowItems.push({ mat, day: 0.3, night: 1.15 });
    return m;
  }

  // sprinkle balloons, gifts & lanterns along the trail curve
  function decorateTrail(curve) {
    const THREE = T();
    const N = 26;
    for (let i = 1; i < N; i++) {
      const u = i / N;
      const p = curve.getPointAt(u);
      const tan = curve.getTangentAt(u);
      // perpendicular offset so decor sits beside the path
      const side = (i % 2 === 0) ? 1 : -1;
      const ox = -tan.z * side, oz = tan.x * side;
      const off = 2.6 + Math.random() * 1.4;
      const x = p.x + ox * off, z = p.z + oz * off;
      const y = groundY(x, z);
      const kind = i % 3;
      if (kind === 0) {
        const c = makeBalloonCluster();
        c.group.position.set(x, y, z);
        c.bodies.forEach((b) => balloons.push(b));
        scene.add(c.group);
      } else if (kind === 1) {
        const gift = makeGift();
        gift.position.set(x, y, z);
        gift.rotation.y = Math.random() * Math.PI * 2;
        gift.scale.setScalar(0.9 + Math.random() * 0.5);
        scene.add(gift);
        addCollider(x, z, 0.7);
      } else {
        // a lantern on a thin pole beside the trail
        const pole = new THREE.Mesh(
          new THREE.CylinderGeometry(0.06, 0.06, 3.4, 5),
          new THREE.MeshStandardMaterial({ color: 0x6b4226, roughness: 0.9 })
        );
        pole.position.set(x, y + 1.7, z); pole.castShadow = true;
        scene.add(pole);
        addCollider(x, z, 0.4);
        const color = BULB_COLORS[(Math.random() * BULB_COLORS.length) | 0];
        const shapes = ["round", "diamond", "gem", "box", "flame"];
        const lamp = makeLantern({ color, shape: shapes[(Math.random() * shapes.length) | 0] });
        lamp.position.set(x, y + 3.4, z);
        scene.add(lamp);
        // a soft point light that only switches on at night
        const pl = new THREE.PointLight(color, 0.0, 16, 2);
        pl.position.set(x, y + 3.4, z);
        nightLights.push(pl);
        scene.add(pl);
      }
    }
  }

  // a field of twinkling stars, hidden by day
  function buildStars() {
    const THREE = T();
    const geo = new THREE.BufferGeometry();
    const n = 320, arr = new Float32Array(n * 3), col = new Float32Array(n * 3);
    // per-star twinkle state: random phase + speed so each glows independently
    const phase = new Float32Array(n), speed = new Float32Array(n), tint = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      // scatter them across a big high dome, well past the fog so they read as
      // distant sky (the fog would otherwise erase anything under ~140 units)
      const rad = 260 + Math.random() * 260;
      const h = 120 + Math.random() * 220;
      arr[i * 3] = Math.cos(a) * rad;
      arr[i * 3 + 1] = h;
      arr[i * 3 + 2] = Math.sin(a) * rad;
      // slight warm/cool colour variation between stars
      const warm = Math.random();
      const r = 1.0, g = 0.96 - warm * 0.12, b = 0.85 + warm * 0.15;
      tint[i * 3] = r; tint[i * 3 + 1] = g; tint[i * 3 + 2] = b;
      col[i * 3] = r; col[i * 3 + 1] = g; col[i * 3 + 2] = b;
      phase[i] = Math.random() * Math.PI * 2;
      speed[i] = 0.6 + Math.random() * 2.6;               // varied twinkle rate
    }
    geo.setAttribute("position", new THREE.BufferAttribute(arr, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));
    // fog:false so the night haze can't swallow them; sizeAttenuation:false
    // keeps each star a crisp constant-size pixel however far it sits.
    const mat = new THREE.PointsMaterial({
      size: 2.4, sizeAttenuation: false, vertexColors: true,
      transparent: true, opacity: 0.95, fog: false, depthWrite: false,
    });
    stars = new THREE.Points(geo, mat);
    stars.visible = false;
    stars.userData.twinkle = { n, phase, speed, tint };
    scene.add(stars);
  }

  // ---- NAME CONSTELLATION -------------------------------------------------
  // A billboarded field of bright stars that "align" to spell a sweet name in
  // the night sky, then rotate to the next name every minute.
  const NAME_CFG = {
    words: (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.skyNames) && CONFIG.skyNames.length)
      ? CONFIG.skyNames : ["harshini", "love", "bubu"],
    max: 170,            // star budget (upper bound on sampled glyph points)
    showTime: 15,        // seconds a name stays fully aligned before it fades out
    gapTime: 4,          // seconds the sky rests (name hidden) before the next one
    fade: 1.4,           // seconds to fade the constellation in / out
    w: 150, h: 46,       // world-unit size of the text in the sky
    y: 210, dist: 360,   // height + distance from the island centre
  };

  // Render `text` to an offscreen canvas and sample its glyph pixels into a set
  // of normalised {x,y} points (x,y in -0.5..0.5), capped to `maxPts`.
  function sampleWord(text, maxPts) {
    const cv = document.createElement("canvas");
    cv.width = 320; cv.height = 96;
    const ctx = cv.getContext("2d");
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = "#fff";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    let fs = 78;
    ctx.font = `700 ${fs}px "Playfair Display", Georgia, serif`;
    while (ctx.measureText(text).width > cv.width - 20 && fs > 14) {
      fs -= 2; ctx.font = `700 ${fs}px "Playfair Display", Georgia, serif`;
    }
    ctx.fillText(text, cv.width / 2, cv.height / 2 + 2);
    const data = ctx.getImageData(0, 0, cv.width, cv.height).data;
    const pts = [];
    const stride = 3;
    for (let y = 0; y < cv.height; y += stride) {
      for (let x = 0; x < cv.width; x += stride) {
        if (data[(y * cv.width + x) * 4 + 3] > 130) {
          pts.push({ x: x / cv.width - 0.5, y: 0.5 - y / cv.height });
        }
      }
    }
    // shuffle then trim so the star budget covers the whole word evenly
    for (let i = pts.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      const tmp = pts[i]; pts[i] = pts[j]; pts[j] = tmp;
    }
    return pts.slice(0, maxPts);
  }

  function buildNameConstellation() {
    const THREE = T();
    const n = NAME_CFG.max;
    const geo = new THREE.BufferGeometry();
    const posArr = new Float32Array(n * 3);
    const colArr = new Float32Array(n * 3);
    geo.setAttribute("position", new THREE.BufferAttribute(posArr, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(colArr, 3));
    const mat = new THREE.PointsMaterial({
      size: 3.6, sizeAttenuation: false, vertexColors: true,
      transparent: true, opacity: 0, fog: false, depthWrite: false,
    });
    const pts = new THREE.Points(geo, mat);
    const group = new THREE.Group();
    group.add(pts);
    group.position.set(0, NAME_CFG.y, -NAME_CFG.dist);
    group.visible = false;

    // per-star animation state (local text-plane coords)
    const cur = new Float32Array(n * 2);
    const tgt = new Float32Array(n * 2);
    const active = new Uint8Array(n);
    const phase = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      phase[i] = Math.random() * Math.PI * 2;
      cur[i * 2] = (Math.random() - 0.5) * NAME_CFG.w * 1.7;   // start scattered
      cur[i * 2 + 1] = (Math.random() - 0.5) * NAME_CFG.h * 3;
    }
    scene.add(group);
    // mode: "show" = aligning + holding a name; "hide" = faded out, resting
    nameStars = { group, geo, mat, n, cur, tgt, active, phase, wordIdx: -1, phaseStart: null, mode: "show", op: 0 };
    setNameWord(0);
  }

  // Scatter each star's CURRENT position so the next name "assembles" from a
  // fresh spread of dust rather than morphing out of the previous word.
  function scatterNameStars() {
    const ns = nameStars; if (!ns) return;
    for (let i = 0; i < ns.n; i++) {
      ns.cur[i * 2] = (Math.random() - 0.5) * NAME_CFG.w * 1.7;
      ns.cur[i * 2 + 1] = (Math.random() - 0.5) * NAME_CFG.h * 3;
    }
  }

  // Assign each star a target position sampled from the given word's glyphs.
  function setNameWord(idx) {
    const ns = nameStars; if (!ns) return;
    const word = NAME_CFG.words[idx % NAME_CFG.words.length];
    const samples = sampleWord(word, ns.n);
    const m = Math.min(samples.length, ns.n);
    for (let i = 0; i < ns.n; i++) {
      if (i < m) {
        ns.tgt[i * 2] = samples[i].x * NAME_CFG.w;
        ns.tgt[i * 2 + 1] = samples[i].y * NAME_CFG.h;
        ns.active[i] = 1;
      } else {
        ns.active[i] = 0;                                 // unused stars stay dark
      }
    }
    ns.wordIdx = idx;
  }

  // Per-frame: billboard toward the camera, cycle names in a 15s show / rest
  // gap, ease stars into alignment, fade in/out, and twinkle.
  // NOTE: phase timing uses the real wall clock (performance.now) rather than the
  // render loop's clamped `dt` — the heavy 3D scene can run well below 20fps, and
  // the dt clamp (0.05) would otherwise make "15 seconds" run in slow motion and
  // look like the name never switches.
  function updateNameConstellation(dt, t) {
    const ns = nameStars; if (!ns) return;

    // only ever visible in the night sky
    if (!(stars && stars.visible)) { ns.group.visible = false; return; }

    const now = (typeof performance !== "undefined" ? performance.now() : Date.now()) / 1000;
    if (ns.phaseStart == null) ns.phaseStart = now;      // first frame
    const elapsed = now - ns.phaseStart;

    if (ns.mode === "show") {
      ns.op = Math.min(1, ns.op + dt / NAME_CFG.fade);   // fade in
      if (elapsed >= NAME_CFG.showTime) { ns.mode = "hide"; ns.phaseStart = now; }
    } else {
      ns.op = Math.max(0, ns.op - dt / NAME_CFG.fade);   // fade out
      if (elapsed >= NAME_CFG.gapTime) {
        ns.mode = "show"; ns.phaseStart = now;
        setNameWord((ns.wordIdx + 1) % NAME_CFG.words.length);
        scatterNameStars();                              // reassemble the next name fresh
      }
    }

    ns.group.visible = ns.op > 0.01;
    if (!ns.group.visible) return;
    ns.mat.opacity = ns.op;
    ns.group.lookAt(camera.position);                    // always face the explorer

    const pos = ns.geo.attributes.position.array;
    const col = ns.geo.attributes.color.array;
    const k = 1 - Math.pow(0.0025, dt);                  // smooth ease toward target
    for (let i = 0; i < ns.n; i++) {
      ns.cur[i * 2] += (ns.tgt[i * 2] - ns.cur[i * 2]) * k;
      ns.cur[i * 2 + 1] += (ns.tgt[i * 2 + 1] - ns.cur[i * 2 + 1]) * k;
      pos[i * 3] = ns.cur[i * 2];
      pos[i * 3 + 1] = ns.cur[i * 2 + 1];
      pos[i * 3 + 2] = 0;
      const b = ns.active[i] ? (0.72 + 0.28 * Math.sin(t * 2.2 + ns.phase[i])) : 0;
      col[i * 3] = 1.0 * b; col[i * 3 + 1] = 0.94 * b; col[i * 3 + 2] = 0.72 * b;
    }
    ns.geo.attributes.position.needsUpdate = true;
    ns.geo.attributes.color.needsUpdate = true;
  }

  // a big glowing full moon hung high in the night sky (a camera-facing
  // billboard with soft craters + halo, unaffected by fog so it stays crisp)
  function buildMoon() {
    const THREE = T();
    const cv = document.createElement("canvas");
    cv.width = cv.height = 256;
    const ctx = cv.getContext("2d");
    const cx = 128, cy = 128, R = 96;
    // soft outer halo
    const halo = ctx.createRadialGradient(cx, cy, R * 0.7, cx, cy, 128);
    halo.addColorStop(0, "rgba(220,228,255,0.55)");
    halo.addColorStop(0.5, "rgba(190,205,255,0.16)");
    halo.addColorStop(1, "rgba(190,205,255,0)");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, 256, 256);
    // moon disc
    const disc = ctx.createRadialGradient(cx - 26, cy - 30, 16, cx, cy, R);
    disc.addColorStop(0, "#ffffff");
    disc.addColorStop(0.6, "#f3f2e6");
    disc.addColorStop(1, "#d8ddf0");
    ctx.beginPath();
    ctx.arc(cx, cy, R, 0, Math.PI * 2);
    ctx.fillStyle = disc;
    ctx.fill();
    // subtle craters
    ctx.fillStyle = "rgba(150,158,190,0.28)";
    const craters = [[-30, -18, 14], [22, -34, 9], [40, 20, 16], [-18, 34, 11], [4, 6, 8], [-46, 12, 7], [30, 48, 8]];
    craters.forEach(([dx, dy, r]) => {
      if (dx * dx + dy * dy > (R - r) * (R - r)) return;
      ctx.beginPath();
      ctx.arc(cx + dx, cy + dy, r, 0, Math.PI * 2);
      ctx.fill();
    });
    const tex = new THREE.CanvasTexture(cv);
    tex.minFilter = THREE.LinearFilter;
    const mat = new THREE.SpriteMaterial({
      map: tex, transparent: true, depthWrite: false, fog: false, opacity: 0.95,
    });
    moonMesh = new THREE.Sprite(mat);
    // hang it high and far in the sky, roughly where the moonlight comes from.
    // Pushed way out (and kept small) so it reads as a distant moon, not a
    // nearby lantern.
    moonMesh.position.set(260, 340, -560);
    moonMesh.scale.set(58, 58, 1);
    moonMesh.renderOrder = -1;
    scene.add(moonMesh);
  }

  // Random weather: two particle systems (rain streaks + snow flakes) that live
  // in a moving box above the player. They start hidden; a timer flips between
  // clear / rain / snow roughly once a minute so the sky changes on its own.
  function buildWeather() {
    const THREE = T();
    const R = 60;                 // radius of the falling-particle column
    const TOP = 46, BOT = -6;     // spawn height / recycle floor (relative to player)
    const span = TOP - BOT;

    function makeField(count, sprite, size, opacity) {
      const geo = new THREE.BufferGeometry();
      const pos = new Float32Array(count * 3);
      const vel = new Float32Array(count);           // per-particle fall speed
      const drift = new Float32Array(count * 2);      // per-particle sideways sway
      for (let i = 0; i < count; i++) {
        pos[i * 3] = (Math.random() * 2 - 1) * R;
        pos[i * 3 + 1] = BOT + Math.random() * span;
        pos[i * 3 + 2] = (Math.random() * 2 - 1) * R;
        vel[i] = 0.6 + Math.random() * 0.7;
        drift[i * 2] = Math.random() * Math.PI * 2;
        drift[i * 2 + 1] = 0.4 + Math.random() * 0.9;
      }
      geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.PointsMaterial({
        map: sprite, size, sizeAttenuation: true, transparent: true,
        opacity, depthWrite: false, fog: false,
        color: 0xffffff, blending: THREE.NormalBlending,
      });
      const pts = new THREE.Points(geo, mat);
      pts.visible = false;
      pts.frustumCulled = false;
      pts.userData = { count, vel, drift, span, TOP, BOT, R };
      scene.add(pts);
      return pts;
    }

    // round soft snowflake sprite
    const sc = document.createElement("canvas");
    sc.width = sc.height = 32;
    const sx = sc.getContext("2d");
    const sg = sx.createRadialGradient(16, 16, 0, 16, 16, 16);
    sg.addColorStop(0, "rgba(255,255,255,1)");
    sg.addColorStop(0.4, "rgba(255,255,255,0.85)");
    sg.addColorStop(1, "rgba(255,255,255,0)");
    sx.fillStyle = sg; sx.fillRect(0, 0, 32, 32);
    const snowTex = new THREE.CanvasTexture(sc);

    // thin vertical raindrop streak sprite
    const rc = document.createElement("canvas");
    rc.width = 8; rc.height = 32;
    const rx = rc.getContext("2d");
    const rg = rx.createLinearGradient(0, 0, 0, 32);
    rg.addColorStop(0, "rgba(190,214,255,0)");
    rg.addColorStop(0.5, "rgba(200,222,255,0.75)");
    rg.addColorStop(1, "rgba(220,235,255,0.05)");
    rx.fillStyle = rg; rx.fillRect(2, 0, 4, 32);
    const rainTex = new THREE.CanvasTexture(rc);

    const rain = makeField(1400, rainTex, 1.1, 0.55);
    const snow = makeField(900, snowTex, 0.9, 0.9);
    rain.userData.fall = 34;      // rain falls fast & straight
    rain.userData.sway = 0.3;
    snow.userData.fall = 7;       // snow drifts slowly
    snow.userData.sway = 1.6;

    weather = {
      rain, snow, mode: "clear",  // "clear" | "rain" | "snow"
      timer: 20 + Math.random() * 20,   // seconds until first change
    };
  }

  // pick the next weather state at random (biased toward some clear spells)
  function rollWeather() {
    if (!weather) return;
    const roll = Math.random();
    const mode = roll < 0.4 ? "clear" : roll < 0.7 ? "rain" : "snow";
    weather.mode = mode;
    weather.rain.visible = mode === "rain";
    weather.snow.visible = mode === "snow";
    weather.timer = 45 + Math.random() * 30;   // ~1 min, with variation
  }

  // advance falling particles + run the ~1-minute random weather cycle
  function updateWeather(dt, t) {
    if (!weather || !player) return;
    weather.timer -= dt;
    if (weather.timer <= 0) rollWeather();

    const active = weather.mode === "rain" ? weather.rain
      : weather.mode === "snow" ? weather.snow : null;
    if (!active) return;

    const u = active.userData;
    const arr = active.geometry.attributes.position.array;
    const px = player.position.x, pz = player.position.z, py = player.position.y;
    const fall = u.fall * dt;
    for (let i = 0; i < u.count; i++) {
      let y = arr[i * 3 + 1] - fall * u.vel[i];
      if (y < u.BOT) {
        // recycle to the top with a fresh horizontal spot around the player
        y = u.TOP;
        arr[i * 3] = (Math.random() * 2 - 1) * u.R;
        arr[i * 3 + 2] = (Math.random() * 2 - 1) * u.R;
      } else if (u.sway) {
        // gentle sideways sway (mostly for snow)
        const ph = u.drift[i * 2], sp = u.drift[i * 2 + 1];
        arr[i * 3] += Math.sin(t * sp + ph) * u.sway * dt;
      }
      arr[i * 3 + 1] = y;
      // keep particles wrapped inside the column that follows the player
      const dx = arr[i * 3], dz = arr[i * 3 + 2];
      if (dx > u.R) arr[i * 3] -= u.R * 2; else if (dx < -u.R) arr[i * 3] += u.R * 2;
      if (dz > u.R) arr[i * 3 + 2] -= u.R * 2; else if (dz < -u.R) arr[i * 3 + 2] += u.R * 2;
    }
    active.geometry.attributes.position.needsUpdate = true;
    // the whole column rides along with the explorer so it always rains overhead
    active.position.set(px, py, pz);
  }

  // Wind gusts: every so often a breeze sweeps through and a flurry of leaves /
  // petals streams across the scene toward the explorer, while the trees lean
  // and sway harder for the duration of the gust.
  function buildWind() {
    const THREE = T();
    const n = 150;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const flut = new Float32Array(n * 2);   // per-leaf flutter phase + speed
    // warm leafy / petal palette
    const palette = [
      [0.91, 0.70, 0.23], [0.42, 0.75, 0.35], [1.0, 0.62, 0.77],
      [0.88, 0.45, 0.23], [0.96, 0.90, 0.63], [0.80, 0.36, 0.55],
    ];
    for (let i = 0; i < n; i++) {
      pos[i * 3 + 1] = -999;                 // park off-screen until a gust
      const c = palette[(Math.random() * palette.length) | 0];
      col[i * 3] = c[0]; col[i * 3 + 1] = c[1]; col[i * 3 + 2] = c[2];
      flut[i * 2] = Math.random() * Math.PI * 2;
      flut[i * 2 + 1] = 2 + Math.random() * 4;
    }
    geo.setAttribute("position", new THREE.BufferAttribute(pos, 3));
    geo.setAttribute("color", new THREE.BufferAttribute(col, 3));

    // a little leaf sprite (pointed ellipse with a midrib)
    const cv = document.createElement("canvas");
    cv.width = cv.height = 32;
    const c = cv.getContext("2d");
    c.translate(16, 16); c.rotate(-0.4);
    c.beginPath();
    c.moveTo(0, -13);
    c.quadraticCurveTo(11, -1, 0, 13);
    c.quadraticCurveTo(-11, -1, 0, -13);
    c.closePath();
    const g = c.createLinearGradient(0, -13, 0, 13);
    g.addColorStop(0, "rgba(255,255,255,0.98)");
    g.addColorStop(1, "rgba(255,255,255,0.55)");
    c.fillStyle = g; c.fill();
    c.strokeStyle = "rgba(0,0,0,0.16)"; c.lineWidth = 1;
    c.beginPath(); c.moveTo(0, -12); c.lineTo(0, 12); c.stroke();
    const tex = new THREE.CanvasTexture(cv);

    const mat = new THREE.PointsMaterial({
      map: tex, size: 1.5, sizeAttenuation: true, vertexColors: true,
      transparent: true, opacity: 0, depthWrite: false, fog: true,
    });
    const pts = new THREE.Points(geo, mat);
    pts.frustumCulled = false;
    pts.visible = false;
    scene.add(pts);

    wind = {
      pts, n, flut,
      dir: new THREE.Vector3(1, 0, 0),   // horizontal gust direction
      perp: new THREE.Vector3(0, 0, 1),  // sideways axis (for the spawn band)
      active: false, t: 0, dur: 0, strength: 0, gust: 0,
      timer: 6 + Math.random() * 8,      // seconds until the first gust
      SPAWN: 34, EXIT: 26, BAND: 20,     // upwind spawn / downwind exit / band width
    };
  }

  // kick off a fresh gust from a random direction, seeding the leaf flurry in a
  // band upwind of the explorer so it sweeps over them toward the camera
  function startGust() {
    if (!wind || !player) return;
    const THREE = T();
    const a = Math.random() * Math.PI * 2;
    wind.dir.set(Math.cos(a), 0, Math.sin(a));
    wind.perp.set(-Math.sin(a), 0, Math.cos(a));
    wind.strength = 0.7 + Math.random() * 0.6;
    wind.dur = 2.6 + Math.random() * 3.4;
    wind.t = 0;
    wind.active = true;
    wind.pts.visible = true;
    const arr = wind.pts.geometry.attributes.position.array;
    const p = player.position;
    for (let i = 0; i < wind.n; i++) {
      const along = -Math.random() * wind.SPAWN;               // behind, upwind
      const side = (Math.random() * 2 - 1) * wind.BAND;
      arr[i * 3] = p.x + wind.dir.x * along + wind.perp.x * side;
      arr[i * 3 + 1] = p.y + 0.5 + Math.random() * 7.5;
      arr[i * 3 + 2] = p.z + wind.dir.z * along + wind.perp.z * side;
    }
    wind.pts.geometry.attributes.position.needsUpdate = true;
  }

  // advance the gust: fly the leaves along the wind, flutter them, and run the
  // random "now and then" gust timer. Also drives `wind.gust` (0..1) which the
  // tree-sway code reads to lean the trees while the breeze blows.
  function updateWind(dt, t) {
    if (!wind || !player) return;
    if (!wind.active) {
      wind.gust = Math.max(0, wind.gust - dt * 1.4);   // trees settle back down
      wind.timer -= dt;
      if (wind.timer <= 0) startGust();
      return;
    }
    wind.t += dt;
    const p01 = Math.min(1, wind.t / wind.dur);
    const env = Math.sin(p01 * Math.PI);               // ease in → peak → ease out
    wind.gust = env * wind.strength;

    const speed = (13 + 24 * wind.strength) * dt;
    const dir = wind.dir, perp = wind.perp;
    const arr = wind.pts.geometry.attributes.position.array;
    const p = player.position;
    const wrap = wind.SPAWN + wind.EXIT;
    for (let i = 0; i < wind.n; i++) {
      const ph = wind.flut[i * 2], sp = wind.flut[i * 2 + 1];
      // drive along the wind
      arr[i * 3] += dir.x * speed;
      arr[i * 3 + 2] += dir.z * speed;
      // flutter: gentle vertical bob + sideways drift
      arr[i * 3 + 1] += Math.sin(t * sp + ph) * 1.6 * dt;
      const sway = Math.cos(t * sp * 0.7 + ph) * 1.4 * dt;
      arr[i * 3] += perp.x * sway;
      arr[i * 3 + 2] += perp.z * sway;
      // recycle once a leaf blows past the explorer, back to the upwind edge
      const dx = arr[i * 3] - p.x, dz = arr[i * 3 + 2] - p.z;
      const along = dx * dir.x + dz * dir.z;
      if (along > wind.EXIT) {
        arr[i * 3] -= dir.x * wrap;
        arr[i * 3 + 2] -= dir.z * wrap;
        arr[i * 3 + 1] = p.y + 0.5 + Math.random() * 7.5;
      }
    }
    wind.pts.geometry.attributes.position.needsUpdate = true;
    wind.pts.material.opacity = 0.92 * env;

    if (wind.t >= wind.dur) {
      wind.active = false;
      wind.pts.visible = false;
      wind.timer = 9 + Math.random() * 13;             // pause before the next gust
    }
  }


  function applyNight(on) {
    if (!scene || night === on) return;
    night = on;
    const THREE = T();
    if (on) {
      scene.background = new THREE.Color(0x0b0a24);
      scene.fog = new THREE.Fog(0x0b0a24, 45, 140);
      if (hemi) { hemi.intensity = 0.3; hemi.color.set(0x9fb4ff); hemi.groundColor.set(0x0e1030); }
      if (sun) { sun.intensity = 0.18; sun.color.set(0x9fb0ff); }
      if (rim) { rim.intensity = 1.1; }
      if (moon) moon.intensity = 0.65;
    } else {
      scene.background = new THREE.Color(0x223a2a);
      scene.fog = new THREE.Fog(0x223a2a, 55, 165);
      if (hemi) { hemi.intensity = 0.95; hemi.color.set(0xffd9ef); hemi.groundColor.set(0x3a1f3a); }
      if (sun) { sun.intensity = 1.15; sun.color.set(0xffe6c0); }
      if (rim) { rim.intensity = 0.5; }
      if (moon) moon.intensity = 0.0;
    }
    if (stars) stars.visible = on;
    glowItems.forEach((g) => { g.mat.emissiveIntensity = on ? g.night : g.day; });
    nightLights.forEach((pl) => { pl.intensity = on ? 0.9 : 0.0; });
  }

  // The treasure hunt always takes place at night — keep the moonlit look for
  // the whole hunt, no matter how many spots have been found.
  function refreshTime() {
    if (!opts) return;
    applyNight(true);
  }

  // slightly jitter a base hex colour so no two trees look identical
  function tintGreen(base, amt) {
    const THREE = T();
    const c = new THREE.Color(base);
    const hsl = {};
    c.getHSL(hsl);
    c.setHSL(
      hsl.h + (Math.random() - 0.5) * 0.04,
      Math.min(1, hsl.s + (Math.random() - 0.5) * 0.12),
      Math.min(0.7, Math.max(0.12, hsl.l + (Math.random() - 0.5) * (amt || 0.12)))
    );
    return c;
  }

  function makeTrunk(rTop, rBot, h, color) {
    const THREE = T();
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(rTop, rBot, h, 7),
      new THREE.MeshStandardMaterial({ color: color, roughness: 1, flatShading: true })
    );
    trunk.position.y = h / 2; trunk.castShadow = true;
    return trunk;
  }

  // an angled branch growing out and up from the trunk; returns the
  // branch mesh plus the world-local tip position where leaves should sit
  function makeBranch(fromY, angle, tilt, len, thick, color) {
    const THREE = T();
    const br = new THREE.Mesh(
      new THREE.CylinderGeometry(thick * 0.5, thick, len, 5),
      new THREE.MeshStandardMaterial({ color: color, roughness: 1, flatShading: true })
    );
    // build it pointing up the +Y axis, then tip it outwards and spin around
    br.geometry.translate(0, len / 2, 0);
    br.rotation.z = tilt;
    br.rotation.y = angle;
    br.position.y = fromY;
    br.castShadow = true;
    // tip position after the two rotations
    const tx = Math.sin(tilt) * Math.cos(angle) * len;
    const tz = -Math.sin(tilt) * Math.sin(angle) * len;
    const ty = fromY + Math.cos(tilt) * len;
    return { mesh: br, tip: { x: tx, y: ty, z: tz } };
  }

  // a soft clump of overlapping leaf blobs centred at p (detail 1 = rounder)
  function makeLeafClump(p, base, r, n) {
    const THREE = T();
    const grp = new THREE.Group();
    for (let i = 0; i < n; i++) {
      const leaf = new THREE.Mesh(
        new THREE.IcosahedronGeometry(r * (0.8 + Math.random() * 0.35), 1),
        new THREE.MeshStandardMaterial({ color: tintGreen(base, 0.16), roughness: 1, flatShading: true })
      );
      // pack tight so blobs fuse into one rounded mass, not separate lumps
      leaf.position.set(
        p.x + (Math.random() - 0.5) * r * 0.8,
        p.y + (Math.random() - 0.5) * r * 0.7,
        p.z + (Math.random() - 0.5) * r * 0.8
      );
      leaf.castShadow = true;
      grp.add(leaf);
    }
    return grp;
  }

  // a rounded broadleaf canopy: a big core blob ringed by tighter ones,
  // forming a single coherent dome of foliage centred at (cx,cy,cz)
  function makeCanopy(cx, cy, cz, R, base) {
    const THREE = T();
    const grp = new THREE.Group();
    const core = new THREE.Mesh(
      new THREE.IcosahedronGeometry(R, 1),
      new THREE.MeshStandardMaterial({ color: tintGreen(base, 0.1), roughness: 1, flatShading: true })
    );
    core.position.set(cx, cy, cz); core.castShadow = true;
    grp.add(core);
    const ring = 5 + (Math.random() * 2 | 0);
    for (let i = 0; i < ring; i++) {
      const a = (i / ring) * Math.PI * 2 + Math.random() * 0.4;
      const rad = R * 0.62;
      const blob = new THREE.Mesh(
        new THREE.IcosahedronGeometry(R * (0.55 + Math.random() * 0.2), 1),
        new THREE.MeshStandardMaterial({ color: tintGreen(base, 0.18), roughness: 1, flatShading: true })
      );
      blob.position.set(
        cx + Math.cos(a) * rad,
        cy + (Math.random() - 0.35) * R * 0.5,
        cz + Math.sin(a) * rad
      );
      blob.castShadow = true;
      grp.add(blob);
    }
    return grp;
  }

  // tall layered evergreen spruce (the classic forest tree)
  function makeConifer() {
    const THREE = T();
    const g = new THREE.Group();
    const th = 2.2 + Math.random() * 0.6;
    g.add(makeTrunk(0.22, 0.4, th, 0x4a3526));
    const layers = 5 + (Math.random() * 2 | 0);
    const base = 0x2f7d44;
    for (let i = 0; i < layers; i++) {
      const t = i / (layers - 1);
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.1 - t * 1.6, 1.5, 9),
        new THREE.MeshStandardMaterial({ color: tintGreen(base, 0.14), roughness: 1, flatShading: true })
      );
      cone.position.y = 2.2 + i * 0.85;
      cone.rotation.y = Math.random() * 0.6;
      cone.castShadow = true;
      g.add(cone);
    }
    // a slim pointed topper so it isn't flat on top
    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.4, 1.2, 8),
      new THREE.MeshStandardMaterial({ color: tintGreen(base, 0.12), roughness: 1, flatShading: true })
    );
    tip.position.y = 2.2 + layers * 0.85; tip.castShadow = true;
    g.add(tip);
    g.userData.sway = Math.random() * Math.PI * 2;
    return g;
  }

  // rounded broadleaf oak — thick trunk, real branches, leaves on the tips
  function makeOak() {
    const THREE = T();
    const g = new THREE.Group();
    const th = 3.0 + Math.random() * 0.7;
    const bark = 0x6b4a30;
    // tapered trunk: thick at the base, thin where the canopy begins
    g.add(makeTrunk(0.16, 0.42, th, bark));
    const base = 0x3f8c44;
    // a short fork of limbs lifting into the crown
    const nb = 3 + (Math.random() * 2 | 0);
    for (let i = 0; i < nb; i++) {
      const ang = (i / nb) * Math.PI * 2 + Math.random() * 0.4;
      const tilt = 0.35 + Math.random() * 0.25;
      const len = 0.9 + Math.random() * 0.5;
      const br = makeBranch(th - 0.5, ang, tilt, len, 0.13, bark);
      g.add(br.mesh);
    }
    // one coherent rounded canopy sitting on top of the trunk
    const R = 1.7 + Math.random() * 0.4;
    g.add(makeCanopy(0, th + R * 0.55, 0, R, base));
    g.userData.sway = Math.random() * Math.PI * 2;
    return g;
  }

  // slim silvery birch — white bark, dark flecks, a full leafy crown
  function makeBirch() {
    const THREE = T();
    const g = new THREE.Group();
    const h = 2.9 + Math.random() * 0.6;
    const bark = 0xe8e4dc;
    g.add(makeTrunk(0.14, 0.22, h, bark));
    // a few dark bark flecks
    for (let i = 0; i < 4; i++) {
      const fl = new THREE.Mesh(
        new THREE.BoxGeometry(0.05, 0.1, 0.18),
        new THREE.MeshStandardMaterial({ color: 0x4a4640, roughness: 1 })
      );
      const a = Math.random() * Math.PI * 2;
      fl.position.set(Math.cos(a) * 0.17, h * (0.2 + Math.random() * 0.45), Math.sin(a) * 0.17);
      g.add(fl);
    }
    const base = 0x76a84a;
    // a generous lighter crown sitting low over the slim trunk
    const R = 1.45 + Math.random() * 0.3;
    g.add(makeCanopy(0, h + R * 0.15, 0, R, base));
    g.userData.sway = Math.random() * Math.PI * 2;
    return g;
  }

  // tall columnar poplar / cypress — narrow vertical accent
  function makePoplar() {
    const THREE = T();
    const g = new THREE.Group();
    g.add(makeTrunk(0.16, 0.26, 1.4, 0x4a3526));
    const base = 0x3a8a4a;
    const h = 4.5 + Math.random() * 1.5;
    const body = new THREE.Mesh(
      new THREE.ConeGeometry(1.0, h, 8),
      new THREE.MeshStandardMaterial({ color: tintGreen(base, 0.12), roughness: 1, flatShading: true })
    );
    body.position.y = 1.2 + h / 2; body.castShadow = true;
    g.add(body);
    const cap = new THREE.Mesh(
      new THREE.ConeGeometry(0.7, h * 0.5, 8),
      new THREE.MeshStandardMaterial({ color: tintGreen(base, 0.12), roughness: 1, flatShading: true })
    );
    cap.position.y = 1.2 + h * 0.75; cap.castShadow = true;
    g.add(cap);
    g.userData.sway = Math.random() * Math.PI * 2;
    return g;
  }

  // pick a tree at random (weighted), optionally forcing a kind
  function makeTree(kind) {
    if (!kind) {
      const r = Math.random();
      kind = r < 0.5 ? 'conifer' : r < 0.74 ? 'oak' : r < 0.9 ? 'birch' : 'poplar';
    }
    if (kind === 'oak') return makeOak();
    if (kind === 'birch') return makeBirch();
    if (kind === 'poplar') return makePoplar();
    return makeConifer();
  }

  // a cheap low-poly pine for the dense background forest (few meshes = fast)
  function makeForestTree() {
    const THREE = T();
    const g = new THREE.Group();
    const th = 1.8 + Math.random() * 0.6;
    const trunk = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.34, th, 6),
      new THREE.MeshStandardMaterial({ color: 0x4a3526, roughness: 1, flatShading: true })
    );
    trunk.position.y = th / 2; g.add(trunk);
    const base = Math.random() < 0.5 ? 0x2f7d44 : 0x357a4a;
    for (let i = 0; i < 3; i++) {
      const cone = new THREE.Mesh(
        new THREE.ConeGeometry(2.0 - i * 0.55, 1.8, 7),
        new THREE.MeshStandardMaterial({ color: tintGreen(base, 0.13), roughness: 1, flatShading: true })
      );
      cone.position.y = th + 0.2 + i * 1.05;
      g.add(cone);
    }
    // the dense background forest does NOT cast shadows — that shadow geometry
    // is the single biggest per-frame cost and is barely visible under the canopy
    g.userData.sway = Math.random() * Math.PI * 2;
    return g;
  }

  function makeBush() {
    const THREE = T();
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x3c8a48, roughness: 1, flatShading: true });
    for (let i = 0; i < 3; i++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(0.7 + Math.random() * 0.4, 0), mat);
      b.position.set((Math.random() - 0.5) * 1.1, 0.5, (Math.random() - 0.5) * 1.1);
      b.castShadow = true;
      g.add(b);
    }
    return g;
  }

  function makeFlower() {
    const THREE = T();
    const palette = [0xff6fa5, 0xffd166, 0xff8ac0, 0xfff0f5, 0xc77dff, 0xff5d5d, 0x8ecbff, 0xffa14a];
    const petalCol = palette[(Math.random() * palette.length) | 0];
    const stemMat = new THREE.MeshStandardMaterial({ color: 0x3f9a4e, roughness: 0.9 });
    const g = new THREE.Group();

    // curved-ish green stem
    const stemH = 0.55 + Math.random() * 0.25;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, stemH, 6), stemMat);
    stem.position.y = stemH / 2; g.add(stem);

    // a couple of leaves low on the stem
    const leafMat = new THREE.MeshStandardMaterial({ color: 0x4caf50, roughness: 0.9, flatShading: true, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), leafMat);
      leaf.scale.set(0.5, 0.12, 1.0);
      leaf.position.set(s * 0.12, stemH * 0.45, 0);
      leaf.rotation.set(0, s * 0.5, s * 0.5);
      g.add(leaf);
    }

    // flower head: a ring of petals around a yellow center, on a slight tilt
    const headY = stemH + 0.04;
    const head = new THREE.Group();
    head.position.y = headY;
    head.rotation.x = (Math.random() - 0.5) * 0.5;
    const petalMat = new THREE.MeshStandardMaterial({ color: petalCol, roughness: 0.65, flatShading: true });
    const N = 6 + ((Math.random() * 2) | 0);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      const petal = new THREE.Mesh(new THREE.SphereGeometry(0.12, 7, 6), petalMat);
      petal.scale.set(0.55, 0.28, 1.0);
      petal.position.set(Math.cos(a) * 0.18, 0, Math.sin(a) * 0.18);
      petal.lookAt(0, 0, 0);
      petal.rotateX(Math.PI / 2);
      head.add(petal);
    }
    const center = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0xffd84a, roughness: 0.55, emissive: 0x4a3a00, emissiveIntensity: 0.15 })
    );
    center.scale.y = 0.6; head.add(center);
    g.add(head);
    g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    return g;
  }

  function makeBird() {
    const THREE = T();
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x33223a, roughness: 0.6, flatShading: true });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 10), mat);
    body.scale.set(1, 0.8, 1.5);
    g.add(body);
    const wingGeo = new THREE.ConeGeometry(0.18, 0.9, 4);
    const lw = new THREE.Mesh(wingGeo, mat);
    lw.rotation.z = Math.PI / 2; lw.position.x = -0.5;
    const rw = new THREE.Mesh(wingGeo, mat);
    rw.rotation.z = -Math.PI / 2; rw.position.x = 0.5;
    g.add(lw); g.add(rw);
    g.userData = {
      lw, rw,
      cx: (Math.random() - 0.5) * MAPW * 0.7,
      cz: (Math.random() - 0.5) * MAPD * 0.7,
      r: 8 + Math.random() * 10,
      h: 12 + Math.random() * 6,
      a: Math.random() * Math.PI * 2,
      sp: 0.25 + Math.random() * 0.3,
      flap: Math.random() * 10,
    };
    return g;
  }

  /* ---------- proximity animal sounds ---------- */
  // Some animals use real recorded calls (random variation each time); every
  // other kind is synthesized with oscillators so no extra audio assets needed.
  const ANIMAL_CLIPS = {
    deer: [
      "assets/audio/freesound_community-baby-deer4-102323.mp3",
      "assets/audio/freesound_community-deer-meewing-01-31634.mp3",
    ],
    cow: [
      "assets/audio/u_jd81cxyq22-cow-mooing-343423.mp3",
    ],
  };

  // Lazily build the <audio> elements for a kind, then play a random one.
  // Returns false if the kind has no clips or audio is unavailable so the
  // caller can fall back to the synth. `vol` (0..1) scales with distance.
  function playClip(kind, vol) {
    const srcs = ANIMAL_CLIPS[kind];
    if (!srcs) return false;
    try {
      if (typeof Audio === "undefined") return false;
      if (!clipAudio[kind]) {
        clipAudio[kind] = srcs.map((src) => {
          const a = new Audio(src);
          a.preload = "auto";
          return a;
        });
      }
      const pool = clipAudio[kind];
      const a = pool[(Math.random() * pool.length) | 0];
      a.volume = Math.max(0, Math.min(1, 0.7 * (vol == null ? 1 : vol)));
      try { a.currentTime = 0; } catch (_) {}
      const p = a.play();
      if (p && p.catch) p.catch(() => {});
      return true;
    } catch (_) { return false; }
  }

  // Lazily make (and on the player's gesture, resume) a shared WebAudio context.
  function getAudioCtx() {
    if (audioCtx) return audioCtx;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return null;
      audioCtx = new Ctx();
    } catch (_) { audioCtx = null; }
    return audioCtx;
  }

  // Play a short, characteristic call for the given animal kind. Deer use real
  // recorded clips; the rest are synthesized with oscillators + envelopes.
  // `vol` (0..1, default 1) scales loudness with the player's distance.
  function animalSound(kind, vol) {
    const v = vol == null ? 1 : Math.max(0, Math.min(1, vol));
    if (playClip(kind, v)) return;   // real recorded call (deer, cow)
    const ctx = getAudioCtx();
    if (!ctx) return;
    if (ctx.state === "suspended") { try { ctx.resume(); } catch (_) {} }
    const now = ctx.currentTime + 0.01;
    const master = ctx.createGain();
    master.gain.value = 0.9 * v;
    master.connect(ctx.destination);

    // one voice: a pitch-gliding oscillator with a gain envelope, optional
    // vibrato (an LFO on its frequency) and an optional band/low-pass filter.
    const voice = (op) => {
      const o = ctx.createOscillator();
      o.type = op.type || "sawtooth";
      const g = ctx.createGain();
      let node = o;
      if (op.filter) {
        const bq = ctx.createBiquadFilter();
        bq.type = op.filter.type || "lowpass";
        bq.frequency.value = op.filter.freq || 900;
        node.connect(bq); node = bq;
      }
      node.connect(g).connect(master);
      const t0 = op.t0, dur = op.dur, gain = op.gain == null ? 0.18 : op.gain;
      o.frequency.setValueAtTime(op.f0, t0);
      if (op.f1 != null) o.frequency.exponentialRampToValueAtTime(Math.max(1, op.f1), t0 + dur);
      if (op.vibRate) {
        const lfo = ctx.createOscillator();
        const lg = ctx.createGain();
        lfo.frequency.value = op.vibRate;
        lg.gain.value = op.vibDepth || 6;
        lfo.connect(lg).connect(o.frequency);
        lfo.start(t0); lfo.stop(t0 + dur + 0.05);
      }
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(gain, t0 + 0.04);
      g.gain.setValueAtTime(gain, t0 + dur * 0.55);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      o.start(t0); o.stop(t0 + dur + 0.06);
    };

    switch (kind) {
      case "cow":   // a low, muffled "mooo" that dips then lifts
        voice({ type: "sawtooth", f0: 178, f1: 132, t0: now, dur: 0.9, gain: 0.22,
                vibRate: 6, vibDepth: 5, filter: { type: "lowpass", freq: 650 } });
        break;
      case "sheep": // a bleating "baa-aa-aa" with a fast tremolo
      case "goat":
        voice({ type: "sawtooth", f0: 392, f1: 300, t0: now, dur: 0.6, gain: 0.16,
                vibRate: 19, vibDepth: 24, filter: { type: "lowpass", freq: 1700 } });
        break;
      case "deer":  // a soft, short grunt/bleat
        voice({ type: "sawtooth", f0: 250, f1: 180, t0: now, dur: 0.34, gain: 0.14,
                vibRate: 11, vibDepth: 10, filter: { type: "lowpass", freq: 1400 } });
        break;
      case "fox":   // two quick high yips
        voice({ type: "square", f0: 720, f1: 920, t0: now, dur: 0.12, gain: 0.11,
                filter: { type: "bandpass", freq: 1200 } });
        voice({ type: "square", f0: 780, f1: 1000, t0: now + 0.19, dur: 0.12, gain: 0.11,
                filter: { type: "bandpass", freq: 1200 } });
        break;
      case "rabbit": // a tiny soft squeak
        voice({ type: "triangle", f0: 880, f1: 1150, t0: now, dur: 0.1, gain: 0.07 });
        break;
      default:
        voice({ type: "sine", f0: 300, f1: 260, t0: now, dur: 0.2, gain: 0.1 });
    }
  }

  // ── ambient ocean/beach waves: a single looping bed whose loudness rises as
  // the player nears any water (the lake, the dotted ponds or the island's
  // outer shore) and fades to silence once they wander far inland. The volume
  // is eased frame-to-frame so the surf swells and recedes smoothly. ──
  function updateBeachAmbient(px, pz) {
    // distance from the player to the EDGE of the nearest body of water
    let dist = Infinity;
    if (LAKE) dist = Math.min(dist, Math.max(0, Math.hypot(px - LAKE.x, pz - LAKE.z) - LAKE.r));
    for (let i = 0; i < ponds.length; i++) {
      const p = ponds[i];
      dist = Math.min(dist, Math.max(0, Math.hypot(px - p.x, pz - p.z) - p.r));
    }
    // the island's outer shore: how far inland the player still is from the beach
    dist = Math.min(dist, Math.max(0, ISLAND_R - Math.hypot(px, pz)));

    const HEAR = 70;                                          // start hearing the surf this far out
    const target = Math.max(0, Math.min(1, 1 - dist / HEAR)); // 0 far away → 1 right at the water

    if (target <= 0.001 && !beachAudio) return;              // never been near yet: nothing to do
    if (typeof Audio === "undefined") return;
    try {
      if (!beachAudio) {
        beachAudio = new Audio("assets/audio/soundangel1111-ocean-beach-waves-332383.mp3");
        beachAudio.loop = true;
        beachAudio.preload = "auto";
        beachAudio.volume = 0;
      }
      // ease toward the target loudness so it swells/recedes instead of jumping
      let vol = beachAudio.volume + (target - beachAudio.volume) * 0.12;
      beachAudio.volume = Math.max(0, Math.min(1, vol));
      if (target > 0.02 && beachAudio.paused) {
        const p = beachAudio.play();                          // needs a prior user gesture; retries each frame
        if (p && p.catch) p.catch(() => {});
      }
    } catch (_) {}
  }

  /* ---------- land animals ---------- */
  // Low-poly forest critters that wander the ground "here and there": rabbits
  // hop, deer & foxes trot on swinging legs. Each is a small Group with its
  // moving parts (ears / legs) stashed in userData for the animation loop.
  function makeAnimal(kind, opts) {
    const THREE = T();
    const o = opts || {};
    const g = new THREE.Group();
    const flat = (c, r = 0.7) => new THREE.MeshStandardMaterial({ color: c, roughness: r, flatShading: true });

    if (kind === "rabbit") {
      const fur = flat(0xb9a489), belly = flat(0xece3d6);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.26, 8, 8), fur);
      body.scale.set(1, 0.85, 1.35); body.position.y = 0.26; g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), fur);
      head.position.set(0, 0.42, 0.28); g.add(head);
      const earGeo = new THREE.CylinderGeometry(0.04, 0.05, 0.32, 6);
      for (const ex of [-0.07, 0.07]) {
        const ear = new THREE.Mesh(earGeo, fur);
        ear.position.set(ex, 0.62, 0.26); ear.rotation.x = -0.2; g.add(ear);
      }
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), belly);
      tail.position.set(0, 0.3, -0.34); g.add(tail);
      g.userData.legs = [];
      g.userData.kind = "rabbit";
      g.userData.foot = 0.0;
    } else if (kind === "fox") {
      const fur = flat(0xc8662a), white = flat(0xf0e4d4), dark = flat(0x2b1d16);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 8, 8), fur);
      body.scale.set(1, 0.8, 1.7); body.position.y = 0.46; g.add(body);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), fur);
      head.position.set(0, 0.56, 0.5); g.add(head);
      const snout = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.22, 6), white);
      snout.rotation.x = Math.PI / 2; snout.position.set(0, 0.52, 0.7); g.add(snout);
      for (const ex of [-0.1, 0.1]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.16, 5), fur);
        ear.position.set(ex, 0.72, 0.46); g.add(ear);
      }
      const tail = new THREE.Mesh(new THREE.ConeGeometry(0.14, 0.55, 7), fur);
      tail.rotation.x = -1.9; tail.position.set(0, 0.5, -0.55);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.12, 6, 6), white);
      tip.position.set(0, 0.66, -0.78); g.add(tail); g.add(tip);
      g.userData.legs = makeLegs(g, 0.46, 0.12, 0.6, dark);
      g.userData.kind = "fox";
    } else if (kind === "cow") {
      const hide = flat(o.coat || 0xf4f1ea), dark = flat(0x2b2622), pink = flat(0xe2a09c), horn = flat(0xe8e0cf);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.5, 9, 9), hide);
      body.scale.set(1, 0.95, 1.7); body.position.y = 1.05; g.add(body);
      // dark dairy patches dabbed over the back & flanks
      for (const [px, py, pz, ps] of [[-0.2, 1.42, 0.4, 1.0], [0.24, 1.4, -0.3, 1.2], [0.02, 1.48, 0.05, 0.8], [-0.32, 1.2, -0.5, 0.8]]) {
        const patch = new THREE.Mesh(new THREE.SphereGeometry(0.26 * ps, 7, 7), dark);
        patch.scale.set(1, 0.5, 1.2); patch.position.set(px, py, pz); g.add(patch);
      }
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 0.5, 8), hide);
      neck.position.set(0, 1.28, 0.78); neck.rotation.x = 0.7; g.add(neck);
      const head = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.4, 0.52), hide);
      head.position.set(0, 1.36, 1.05); g.add(head);
      const muzzle = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.26, 0.18), pink);
      muzzle.position.set(0, 1.27, 1.33); g.add(muzzle);
      for (const ex of [-0.2, 0.2]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.22, 5), hide);
        ear.position.set(ex, 1.5, 1.0); ear.rotation.z = ex > 0 ? -1.2 : 1.2; g.add(ear);
        const hn = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 5), horn);
        hn.position.set(ex * 0.5, 1.6, 1.02); hn.rotation.z = ex > 0 ? -0.5 : 0.5; g.add(hn);
      }
      const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.7, 5), hide);
      tail.position.set(0, 0.95, -0.86); tail.rotation.x = -0.35; g.add(tail);
      const tuft = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 6), dark);
      tuft.position.set(0, 0.62, -0.96); g.add(tuft);
      g.userData.legs = makeLegs(g, 1.05, 0.2, 0.95, dark);
      g.userData.kind = "cow";
    } else if (kind === "sheep") {
      const wool = flat(o.coat || 0xede6d8), dark = flat(0x35302c);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 9, 9), wool);
      body.scale.set(1.15, 1.0, 1.35); body.position.y = 0.78; g.add(body);
      // fluffy wool bumps so it reads as a woolly sheep, not a smooth ball
      for (const [bx, by, bz] of [[-0.3, 0.95, 0.18], [0.3, 0.95, 0.18], [0, 1.0, -0.3], [-0.22, 0.9, -0.42], [0.25, 0.92, -0.36], [0, 0.98, 0.46]]) {
        const b = new THREE.Mesh(new THREE.SphereGeometry(0.22, 7, 7), wool);
        b.position.set(bx, by, bz); g.add(b);
      }
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 8), dark);
      head.scale.set(1, 1.2, 1.25); head.position.set(0, 0.92, 0.62); g.add(head);
      for (const ex of [-0.13, 0.13]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.16, 5), dark);
        ear.position.set(ex, 0.98, 0.58); ear.rotation.z = ex > 0 ? -1.4 : 1.4; g.add(ear);
      }
      g.userData.legs = makeLegs(g, 0.72, 0.1, 0.6, dark);
      g.userData.kind = "sheep";
    } else {                          // deer (default)
      const coat = o.coat || 0xa9794a;
      const fur = flat(coat), light = flat(0xd8b489), dark = flat(0x4a3322);
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 9, 9), fur);
      body.scale.set(1, 0.92, 1.7); body.position.y = 1.05; g.add(body);
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.7, 7), fur);
      neck.position.set(0, 1.35, 0.62); neck.rotation.x = 0.6; g.add(neck);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8), fur);
      head.scale.set(1, 1, 1.4); head.position.set(0, 1.62, 0.86); g.add(head);
      const antlers = o.antlers !== false;        // bucks have antlers, does don't
      for (const ex of [-0.13, 0.13]) {
        const ear = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 5), light);
        ear.position.set(ex, 1.72, 0.82); ear.rotation.z = ex > 0 ? -0.5 : 0.5; g.add(ear);
        if (antlers) {
          // a forked antler: a main beam with two little tines
          const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.04, 0.4, 5), dark);
          beam.position.set(ex * 0.7, 1.9, 0.82); beam.rotation.z = ex > 0 ? -0.4 : 0.4; g.add(beam);
          const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.025, 0.22, 5), dark);
          tine.position.set(ex * 1.05, 2.04, 0.86); tine.rotation.z = ex > 0 ? -0.9 : 0.9; g.add(tine);
        }
      }
      const tail = new THREE.Mesh(new THREE.SphereGeometry(0.09, 6, 6), light);
      tail.position.set(0, 1.05, -0.78); g.add(tail);
      g.userData.legs = makeLegs(g, 1.05, 0.16, 1.0, dark);
      g.userData.kind = "deer";
    }
    g.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    return g;
  }

  // four upright leg cylinders pivoting from the hip — returned in
  // [frontL, frontR, backL, backR] order so the gait can swing them in pairs.
  function makeLegs(g, bodyY, thick, len, mat) {
    const THREE = T();
    const legs = [];
    const fz = len * 0.55, bz = -len * 0.55, lx = thick * 1.6;
    const spots = [[-lx, fz], [lx, fz], [-lx, bz], [lx, bz]];
    for (const [x, z] of spots) {
      const pivot = new THREE.Group();
      pivot.position.set(x, bodyY - 0.1, z);
      const leg = new THREE.Mesh(new THREE.CylinderGeometry(thick * 0.5, thick * 0.4, len, 6), mat);
      leg.position.y = -len / 2;            // hang down from the pivot
      pivot.add(leg);
      g.add(pivot);
      legs.push(pivot);
    }
    return legs;
  }

  // Scatter a handful of critters across the island, off water & off the trails
  // (so the explorer spots them grazing in the forest, not standing on a path).
  function scatterAnimals() {
    const onLand = (x, z) => {
      if (Math.hypot(x, z) > coastR(Math.atan2(z, x)) - 20) return false;   // ocean / beach
      if (LAKE && Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4) return false;
      for (let i = 0; i < ponds.length; i++) {
        const p = ponds[i];
        if (Math.hypot(x - p.x, z - p.z) < p.r + 4) return false;
      }
      return true;
    };
    // keep critters out in the forest, clear of the glades & their buildings
    const inGlade = (x, z) => {
      for (let i = 0; i < clearings.length; i++) {
        const c = clearings[i];
        if (Math.hypot(x - c.x, z - c.z) < c.r + 18) return true;
      }
      return false;
    };
    const spotOk = (x, z, gap) => {
      if (!onLand(x, z) || inGlade(x, z)) return false;
      if (distToTrails(x, z) < TRAIL_HALF + 4) return false;          // off the paths
      return !animals.some((a) => Math.hypot(a.position.x - x, a.position.z - z) < gap);
    };
    // drop one critter at (x,z) with wander state; size scales the whole body
    const spawn = (kind, x, z, opts, scale) => {
      const a = makeAnimal(kind, opts);
      const s = scale || 1;
      if (s !== 1) a.scale.setScalar(s);
      a.position.set(x, groundY(x, z), z);
      a.rotation.y = Math.random() * Math.PI * 2;
      const u = a.userData;
      u.hx = x; u.hz = z;                                   // home anchor
      u.range = 12 + Math.random() * 12;                   // how far it roams
      u.dir = a.rotation.y;
      u.speed = (kind === "rabbit" ? 1.6 : kind === "fox" ? 2.0 : 1.3) * (0.85 + Math.random() * 0.3);
      u.scale = s;
      u.ph = Math.random() * Math.PI * 2;
      u.gait = 0;                                           // distance-driven leg phase
      u.t = 0; u.turnAt = 1.5 + Math.random() * 3;
      u.pause = 0;
      scene.add(a);
      animals.push(a);
      return a;
    };

    // ── small critters dotted "here and there" ──
    const kinds = ["rabbit", "rabbit", "fox", "rabbit", "fox", "rabbit"];
    let made = 0, tries = 0;
    while (made < kinds.length && tries < 400) {
      tries++;
      const x = (Math.random() - 0.5) * MAPW * 0.78;
      const z = (Math.random() - 0.5) * MAPD * 0.78;
      if (!spotOk(x, z, 22)) continue;
      spawn(kinds[made], x, z);
      made++;
    }

    // ── several grazing HERDS of deer (up to ~50 deer across 4 herds) ──
    // One herd ambles a looping path just outside the START glade so she meets
    // it right away; three more roam their own loops elsewhere on the map. Each
    // herd walks its own closed path together in close formation.
    const startC = clearings.find((c) => c.theme === "start");
    const pathOk = (x, z) => onLand(x, z) && !inGlade(x, z) && distToTrails(x, z) > TRAIL_HALF + 3;

    // build ONE herd centred on (hx,hz): a closed loop + a formation of deer.
    // `budget` caps how many deer this herd may add (so the total stays ≤ 50).
    const buildHerd = (hx, hz, budget) => {
      // closed loop of waypoints around the home patch; pull any point that
      // lands on a trail/glade/water inward until it sits on clear ground.
      const path = [];
      const segs = 7;
      const loopR = 12 + Math.random() * 6;
      for (let i = 0; i < segs; i++) {
        const ang = (i / segs) * Math.PI * 2;
        let rr = loopR, px = hx + Math.cos(ang) * rr, pz = hz + Math.sin(ang) * rr, guard = 0;
        while (!pathOk(px, pz) && rr > 3 && guard < 6) {
          rr -= 2; px = hx + Math.cos(ang) * rr; pz = hz + Math.sin(ang) * rr; guard++;
        }
        path.push({ x: px, z: pz });
      }
      const H = { path, i: 0, f: 0, speed: 1.2 + Math.random() * 0.6, _lead: null };
      herds.push(H);

      const count = Math.min(budget, 30 + Math.floor(Math.random() * 21));   // 30..50
      const lead = path[0];
      const head0 = Math.atan2(path[1].x - lead.x, path[1].z - lead.z);
      const cosH = Math.cos(head0), sinH = Math.sin(head0);
      let placed = 0, ht = 0;
      while (placed < count && ht < count * 30) {
        ht++;
        // formation offset: spread sideways, trailing BEHIND the leader so the
        // group reads as one travelling herd in close connection. Wider/deeper
        // now that a herd can be 30-50 strong.
        let ox = (Math.random() - 0.5) * 16;               // left ↔ right
        let oz = -(1 + Math.random() * 26);                // distance behind
        const wx = lead.x + ox * cosH + oz * sinH;
        const wz = lead.z - ox * sinH + oz * cosH;
        if (!onLand(wx, wz)) continue;                     // keep them on dry land
        const scale = 0.65 + Math.random() * 0.75;         // fawns → big stags
        const buck = scale > 1.0 || Math.random() < 0.4;   // bigger ones tend to have antlers
        const coat = [0xa9794a, 0x946a3f, 0x8a6536][(Math.random() * 3) | 0];
        const a = spawn("deer", wx, wz, { antlers: buck, coat }, scale);
        const u = a.userData;
        u.herd = true;                                     // follows the shared path
        u.h = H;                                           // which herd it belongs to
        u.ox = ox; u.oz = oz;                              // its slot in the formation
        u.follow = 1.6 + Math.random() * 1.2;              // ease rate toward its slot
        a.rotation.y = head0; u.dir = head0;
        placed++;
      }
      return placed;
    };

    const TOTAL_DEER = 200;            // hard cap across all herds (4 × up to 50)
    const NUM_HERDS = 4;
    const homes = [];                  // herd centres placed so far (keep them apart)
    let deerLeft = TOTAL_DEER;

    const farFromHomes = (x, z) => homes.every((h) => Math.hypot(h.x - x, h.z - z) > 90);

    // herd #1: a short walk out from the start glade
    if (startC) {
      for (let t = 0; t < 260; t++) {
        const ang = Math.random() * Math.PI * 2;
        const dist = startC.r + 16 + Math.random() * 22;
        const x = startC.x + Math.cos(ang) * dist;
        const z = startC.z + Math.sin(ang) * dist;
        if (!onLand(x, z) || inGlade(x, z)) continue;
        if (distToTrails(x, z) < TRAIL_HALF + 8) continue;
        homes.push({ x, z });
        deerLeft -= buildHerd(x, z, Math.min(50, deerLeft));
        break;
      }
    }

    // herds #2..#4: spread across the map, each in its own clear, well-separated patch
    while (homes.length < NUM_HERDS && deerLeft > 0) {
      let found = false;
      for (let t = 0; t < 400 && !found; t++) {
        const x = (Math.random() - 0.5) * MAPW * 0.74;
        const z = (Math.random() - 0.5) * MAPD * 0.74;
        if (!onLand(x, z) || inGlade(x, z)) continue;
        if (distToTrails(x, z) < TRAIL_HALF + 14) continue;
        if (!farFromHomes(x, z)) continue;
        homes.push({ x, z });
        const isLast = homes.length === NUM_HERDS;
        const budget = isLast ? deerLeft : Math.min(50, deerLeft);
        deerLeft -= buildHerd(x, z, budget);
        found = true;
      }
      if (!found) break;               // map too crowded — stop adding herds
    }
  }

  // A little farmstead "somewhere off the trail": a fenced paddock laid on its
  // own patch of trodden earth, with a red barn at the back and cows + sheep
  // grazing penned inside. Picks an open, fairly flat spot near (but off) a path.
  function scatterFarm() {
    const THREE = T();
    const HALF = 14;                       // paddock half-size
    const CLEAR = HALF + 12;               // clearance from glades / water / houses
    const onLand = (x, z) => Math.hypot(x, z) < coastR(Math.atan2(z, x)) - 30;

    // ---- find a home for the farm ----
    let fx = 0, fz = 0, found = false, dirToTrail = 0;
    for (let t = 0; t < 700 && !found; t++) {
      const x = (Math.random() - 0.5) * MAPW * 0.62;
      const z = (Math.random() - 0.5) * MAPD * 0.62;
      if (!onLand(x, z)) continue;
      let bad = false;
      for (let i = 0; i < clearings.length; i++)
        if (Math.hypot(x - clearings[i].x, z - clearings[i].z) < clearings[i].r + CLEAR) { bad = true; break; }
      if (bad) continue;
      if (LAKE && Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + CLEAR) continue;
      for (let i = 0; i < ponds.length; i++)
        if (Math.hypot(x - ponds[i].x, z - ponds[i].z) < ponds[i].r + CLEAR) { bad = true; break; }
      if (bad) continue;
      for (let i = 0; i < buildings.length; i++)
        if (Math.hypot(buildings[i].position.x - x, buildings[i].position.z - z) < CLEAR + 6) { bad = true; break; }
      if (bad) continue;
      const dT = distToTrails(x, z);
      if (dT < TRAIL_HALF + HALF + 4) continue;   // a trail must not cut the paddock
      if (dT > 72) continue;                       // but keep it discoverable from a path
      // fairly flat ground so the fence & barn sit cleanly
      const yC = groundY(x, z);
      let flat = true;
      for (const [ox, oz] of [[HALF, 0], [-HALF, 0], [0, HALF], [0, -HALF], [HALF, HALF], [-HALF, -HALF]])
        if (Math.abs(groundY(x + ox, z + oz) - yC) > 2.4) { flat = false; break; }
      if (!flat) continue;
      // gate faces the nearest trail so the explorer walks straight in
      let bestA = 0, bestD = Infinity;
      for (let i = 0; i < 24; i++) {
        const a = (i / 24) * Math.PI * 2;
        const d = distToTrails(x + Math.sin(a) * (HALF + 3), z + Math.cos(a) * (HALF + 3));
        if (d < bestD) { bestD = d; bestA = a; }
      }
      fx = x; fz = z; dirToTrail = bestA; found = true;
    }
    if (!found) return;

    const baseY = groundY(fx, fz);
    const dirx = Math.sin(dirToTrail), dirz = Math.cos(dirToTrail);
    const gateSide = Math.abs(dirx) > Math.abs(dirz)
      ? (dirx > 0 ? "px" : "nx")
      : (dirz > 0 ? "pz" : "nz");

    // ---- the farm's own ground: a patch of trodden earth hugging the terrain ----
    const pg = new THREE.PlaneGeometry(HALF * 2, HALF * 2, 14, 14);
    pg.rotateX(-Math.PI / 2);
    const ppos = pg.attributes.position;
    for (let i = 0; i < ppos.count; i++) {
      const vx = ppos.getX(i), vz = ppos.getZ(i);
      ppos.setY(i, groundY(fx + vx, fz + vz) + 0.05);
    }
    pg.computeVertexNormals();
    const patch = new THREE.Mesh(
      pg, new THREE.MeshStandardMaterial({ color: 0x9c8a55, roughness: 1.0 })
    );
    patch.position.set(fx, 0, fz);
    patch.receiveShadow = true;
    scene.add(patch);

    // ---- the fence ----
    const fence = new THREE.Group();
    fence.position.set(fx, baseY, fz);
    const woodMat = new THREE.MeshStandardMaterial({ color: 0x7a4a28, roughness: 0.9, flatShading: true });
    const postGeo = new THREE.CylinderGeometry(0.1, 0.12, 1.4, 6);
    const GAP = 5;                                   // gate opening width
    const fenceSide = (horiz, fixed, isGate) => {
      const N = 10;
      for (let i = 0; i <= N; i++) {
        const along = -HALF + (i / N) * HALF * 2;
        if (isGate && Math.abs(along) < GAP / 2) continue;
        const lx = horiz ? along : fixed, lz = horiz ? fixed : along;
        const p = new THREE.Mesh(postGeo, woodMat);
        p.position.set(lx, groundY(fx + lx, fz + lz) - baseY + 0.55, lz);
        fence.add(p);
      }
      for (const h of [0.55, 1.05]) {
        const railGeo = (len) => horiz
          ? new THREE.BoxGeometry(len, 0.1, 0.12)
          : new THREE.BoxGeometry(0.12, 0.1, len);
        if (isGate) {
          const segLen = HALF - GAP / 2;
          for (const s of [-1, 1]) {
            const c = s * (GAP / 2 + segLen / 2);
            const rail = new THREE.Mesh(railGeo(segLen), woodMat);
            rail.position.set(horiz ? c : fixed, h, horiz ? fixed : c);
            fence.add(rail);
          }
        } else {
          const rail = new THREE.Mesh(railGeo(HALF * 2), woodMat);
          rail.position.set(horiz ? 0 : fixed, h, horiz ? fixed : 0);
          fence.add(rail);
        }
      }
    };
    fenceSide(true, HALF, gateSide === "pz");
    fenceSide(true, -HALF, gateSide === "nz");
    fenceSide(false, HALF, gateSide === "px");
    fenceSide(false, -HALF, gateSide === "nx");
    fence.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    scene.add(fence);
    buildings.push(fence);                          // distance-culled like houses
    // corner colliders so the explorer walks around the pen, not through it
    for (const [sx, sz] of [[HALF, HALF], [-HALF, HALF], [HALF, -HALF], [-HALF, -HALF]])
      addCollider(fx + sx, fz + sz, 0.8);

    // ---- the red barn at the back, facing into the paddock ----
    const back = HALF - 5;
    const bxL = gateSide === "px" ? -back : gateSide === "nx" ? back : 0;
    const bzL = gateSide === "pz" ? -back : gateSide === "nz" ? back : 0;
    const barn = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: 0xa83828, roughness: 0.85, flatShading: true });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x4a3326, roughness: 0.85, flatShading: true });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0xeae0cf, roughness: 0.8 });
    const BW = 8, BH = 4.2, BD = 6;
    const bbody = new THREE.Mesh(new THREE.BoxGeometry(BW, BH, BD), red);
    bbody.position.y = BH / 2; barn.add(bbody);
    const broof = new THREE.Mesh(makeGableRoof(BW + 0.7, BD + 0.7, 2.8), roofMat);
    broof.material.side = THREE.DoubleSide; broof.position.y = BH; barn.add(broof);
    const doors = new THREE.Mesh(new THREE.BoxGeometry(3.0, 3.0, 0.12), trimMat);
    doors.position.set(0, 1.5, BD / 2 + 0.07); barn.add(doors);
    for (const s of [-1, 1]) {                       // white X on the barn doors
      const cr = new THREE.Mesh(new THREE.BoxGeometry(0.16, 3.2, 0.06), red);
      cr.position.set(0, 1.5, BD / 2 + 0.14); cr.rotation.z = s * 0.78; barn.add(cr);
    }
    const loft = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 0.1), trimMat);
    loft.position.set(0, BH + 0.9, BD / 2 + 0.05); barn.add(loft);
    barn.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
    barn.position.set(fx + bxL, groundY(fx + bxL, fz + bzL), fz + bzL);
    barn.rotation.y = Math.atan2(-bxL, -bzL);        // front (+z) faces the paddock
    scene.add(barn);
    buildings.push(barn);
    addCollider(fx + bxL, fz + bzL, 4);

    // a couple of hay bales beside the barn for charm
    const hayMat = new THREE.MeshStandardMaterial({ color: 0xcda94e, roughness: 1.0, flatShading: true });
    for (const [hx, hz] of [[bxL + 4.2, bzL + 1.2], [bxL + 4.6, bzL - 0.6]]) {
      const hay = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 1.4, 10), hayMat);
      hay.rotation.z = Math.PI / 2;
      hay.position.set(fx + hx, groundY(fx + hx, fz + hz) + 0.7, fz + hz);
      hay.castShadow = true;
      scene.add(hay); buildings.push(hay);
    }

    // ---- penned livestock: cows + sheep grazing inside the fence ----
    const spawnFarm = (kind, lx, lz, range, scale) => {
      const a = makeAnimal(kind, {});
      if (scale !== 1) a.scale.setScalar(scale);
      const wx = fx + lx, wz = fz + lz;
      a.position.set(wx, groundY(wx, wz), wz);
      a.rotation.y = Math.random() * Math.PI * 2;
      const u = a.userData;
      u.hx = wx; u.hz = wz; u.range = range; u.dir = a.rotation.y;
      u.speed = (kind === "sheep" ? 0.55 : 0.7) * (0.8 + Math.random() * 0.4);
      u.scale = scale; u.ph = Math.random() * Math.PI * 2;
      u.gait = 0; u.t = 0; u.turnAt = 1.5 + Math.random() * 3; u.pause = 0;
      scene.add(a);
      animals.push(a);
    };
    const nCow = 3 + ((Math.random() * 2) | 0);     // 3-4 cows
    const nSheep = 4 + ((Math.random() * 3) | 0);   // 4-6 sheep
    const want = nCow + nSheep;
    const slots = [];
    let placedF = 0, ftries = 0;
    while (placedF < want && ftries < want * 50) {
      ftries++;
      const range = 3 + Math.random() * 3;
      const lim = HALF - 3 - range;                  // home + roam circle stays inside the fence
      const lx = (Math.random() * 2 - 1) * lim;
      const lz = (Math.random() * 2 - 1) * lim;
      if (Math.hypot(lx - bxL, lz - bzL) < 5.5) continue;        // clear of the barn
      if (slots.some((s) => Math.hypot(s.lx - lx, s.lz - lz) < 3)) continue;
      const cow = placedF < nCow;
      spawnFarm(cow ? "cow" : "sheep", lx, lz, range,
        cow ? 0.95 + Math.random() * 0.2 : 0.85 + Math.random() * 0.2);
      slots.push({ lx, lz });
      placedF++;
    }
  }

  // A formal ornamental GARDEN a short, easy walk from the spawn: a fenced
  // square of lawn with its own crossing stone paths, flower beds, clipped
  // hedges, a central tiered FOUNTAIN and a marble STATUE. The gate faces the
  // start glade so she wanders straight in.
  function makeGarden(startC) {
    const THREE = T();
    if (!startC) return;
    const HALF = 22;                         // garden half-size (square) — large grounds
    const CLEAR = HALF + 8;
    const onLand = (x, z) => Math.hypot(x, z) < coastR(Math.atan2(z, x)) - 30;
    const at = (x, z) => groundY(x, z);

    // a herd's looping path must not run through the garden
    const offHerds = (x, z) => herds.every((H) =>
      H.path.every((p) => Math.hypot(p.x - x, p.z - z) > HALF + 10));

    // ---- find a flat, open spot a short walk out from the start glade ----
    let gx = 0, gz = 0, found = false, gateAng = 0;
    for (let t = 0; t < 1200 && !found; t++) {
      const ang = Math.random() * Math.PI * 2;
      const dist = startC.r + HALF + 7 + Math.random() * 22;
      const x = startC.x + Math.cos(ang) * dist;
      const z = startC.z + Math.sin(ang) * dist;
      if (!onLand(x, z)) continue;
      let bad = false;
      for (let i = 0; i < clearings.length; i++)
        if (Math.hypot(x - clearings[i].x, z - clearings[i].z) < clearings[i].r + CLEAR) { bad = true; break; }
      if (bad) continue;
      if (LAKE && Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + CLEAR) continue;
      for (let i = 0; i < ponds.length; i++)
        if (Math.hypot(x - ponds[i].x, z - ponds[i].z) < ponds[i].r + CLEAR) { bad = true; break; }
      if (bad) continue;
      for (let i = 0; i < buildings.length; i++)
        if (Math.hypot(buildings[i].position.x - x, buildings[i].position.z - z) < CLEAR + 4) { bad = true; break; }
      if (bad) continue;
      if (!offHerds(x, z)) continue;
      // a trail must not cut the garden, but keep it close to spawn
      if (distToTrails(x, z) < TRAIL_HALF + HALF + 3) continue;
      // fairly flat ground so fence / paths / fountain sit cleanly
      const yC = at(x, z);
      let flat = true;
      for (const [ox, oz] of [[HALF, 0], [-HALF, 0], [0, HALF], [0, -HALF], [HALF, HALF], [-HALF, -HALF], [HALF, -HALF], [-HALF, HALF]])
        if (Math.abs(at(x + ox, z + oz) - yC) > 2.6) { flat = false; break; }
      if (!flat) continue;
      gx = x; gz = z;
      gateAng = Math.atan2(startC.x - x, startC.z - z);   // gate faces the spawn
      found = true;
    }
    if (!found) return;

    const baseY = at(gx, gz);
    const gdx = Math.sin(gateAng), gdz = Math.cos(gateAng);
    const gateSide = Math.abs(gdx) > Math.abs(gdz)
      ? (gdx > 0 ? "px" : "nx") : (gdz > 0 ? "pz" : "nz");

    // ---- lawn: a soft green patch hugging the terrain ----
    const lawnGeo = new THREE.PlaneGeometry(HALF * 2, HALF * 2, 22, 22);
    lawnGeo.rotateX(-Math.PI / 2);
    const lp = lawnGeo.attributes.position;
    for (let i = 0; i < lp.count; i++)
      lp.setY(i, at(gx + lp.getX(i), gz + lp.getZ(i)) + 0.04);
    lawnGeo.computeVertexNormals();
    const lawn = new THREE.Mesh(lawnGeo, new THREE.MeshStandardMaterial({ color: 0x5fb24e, roughness: 1 }));
    lawn.position.set(gx, 0, gz); lawn.receiveShadow = true; scene.add(lawn);

    // ---- the garden's own stone paths: a crossing "+" + a ring round the fountain ----
    const pathMat = new THREE.MeshStandardMaterial({ color: 0xd8ccab, roughness: 1 });
    const PW = 3.6;                          // path width
    for (const horiz of [true, false]) {
      const strip = new THREE.Mesh(
        horiz ? new THREE.PlaneGeometry(HALF * 2, PW) : new THREE.PlaneGeometry(PW, HALF * 2),
        pathMat);
      strip.rotation.x = -Math.PI / 2;
      strip.position.set(gx, baseY + 0.06, gz);
      scene.add(strip);
    }
    const ring = new THREE.Mesh(new THREE.RingGeometry(6.0, 8.6, 48), pathMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.set(gx, baseY + 0.07, gz);
    scene.add(ring);

    // ---- central tiered fountain (with animated water jets) ----
    const stone = new THREE.MeshStandardMaterial({ color: 0xc9c3b4, roughness: 0.85, flatShading: true });
    const water = new THREE.MeshStandardMaterial({ color: 0x4aa6dc, roughness: 0.2, metalness: 0.1, transparent: true, opacity: 0.82, emissive: 0x10384f, emissiveIntensity: 0.25 });
    const spray = new THREE.MeshStandardMaterial({ color: 0xbfe6ff, roughness: 0.1, transparent: true, opacity: 0.6, emissive: 0x2a6f9e, emissiveIntensity: 0.4 });
    const fountain = new THREE.Group();
    const fb = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.7, 0.8, 16), stone);
    fb.position.y = 0.4; fountain.add(fb);
    const pool = new THREE.Mesh(new THREE.CylinderGeometry(3.1, 3.1, 0.22, 28), water);
    pool.position.y = 0.74; fountain.add(pool);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.7, 1.9, 12), stone);
    pillar.position.y = 1.7; fountain.add(pillar);
    const basin = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.9, 0.4, 18), stone);
    basin.position.y = 2.65; fountain.add(basin);
    const pool2 = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.12, 20), water);
    pool2.position.y = 2.9; fountain.add(pool2);
    const finial = new THREE.Mesh(new THREE.SphereGeometry(0.34, 12, 12), stone);
    finial.position.y = 3.25; fountain.add(finial);

    // central jet + arcing spray droplets that pulse up and fall (animated)
    const jet = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.16, 1.4, 8), spray);
    jet.position.y = 4.0; fountain.add(jet);
    const drops = [];
    const NDROP = 10;
    for (let i = 0; i < NDROP; i++) {
      const d = new THREE.Mesh(new THREE.SphereGeometry(0.1 + Math.random() * 0.06, 7, 6), spray.clone());
      const a = (i / NDROP) * Math.PI * 2;
      d.userData = { a, ph: Math.random() * Math.PI * 2, sp: 1.4 + Math.random() * 0.6, reach: 1.3 + Math.random() * 0.5 };
      fountain.add(d); drops.push(d);
    }
    fountain.traverse((o) => { if (o.isMesh && o !== jet && !drops.includes(o)) o.castShadow = true; });
    fountain.position.set(gx, baseY, gz);
    scene.add(fountain); buildings.push(fountain);
    addCollider(gx, gz, 3.8);
    fountains.push({ jet, jetBaseY: 4.0, drops, pools: [pool, pool2] });

    // ---- a marble statue at the far end of the path (opposite the gate) ----
    const sd = HALF - 3.5;
    const stxL = gateSide === "px" ? -sd : gateSide === "nx" ? sd : 0;
    const stzL = gateSide === "pz" ? -sd : gateSide === "nz" ? sd : 0;
    const marble = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.6, flatShading: true });
    const statue = new THREE.Group();
    const ped0 = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.4, 2.0), stone);
    ped0.position.y = 0.2; statue.add(ped0);
    const ped = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.6, 1.4), stone);
    ped.position.y = 1.2; statue.add(ped);
    const robe = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.8, 12), marble);
    robe.position.y = 2.9; statue.add(robe);
    const torso = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 12), marble);
    torso.scale.set(1, 1.1, 0.8); torso.position.y = 3.7; statue.add(torso);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 14), marble);
    head.position.y = 4.3; statue.add(head);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.9, 8), marble);
      arm.position.set(s * 0.5, 3.6, 0.1); arm.rotation.z = s * 0.5; statue.add(arm);
    }
    statue.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    statue.position.set(gx + stxL, at(gx + stxL, gz + stzL), gz + stzL);
    statue.rotation.y = Math.atan2(-stxL, -stzL);   // face the fountain / gate
    scene.add(statue); buildings.push(statue);
    addCollider(gx + stxL, gz + stzL, 1.4);

    // ---- flower beds in the four quadrants ----
    const bed = HALF - 5;
    for (const qx of [-1, 1]) for (const qz of [-1, 1]) {
      const cxq = gx + qx * (bed * 0.6), czq = gz + qz * (bed * 0.6);
      for (let i = 0; i < 22; i++) {
        const fx2 = cxq + (Math.random() - 0.5) * 13, fz2 = czq + (Math.random() - 0.5) * 13;
        if (Math.hypot(fx2 - gx, fz2 - gz) < 9.0) continue;                        // keep the ring path clear
        if (Math.hypot(fx2 - gx, fz2 - gz) > HALF - 2) continue;                   // stay inside the fence
        if (Math.abs(fx2 - gx) < PW / 2 + 0.7 || Math.abs(fz2 - gz) < PW / 2 + 0.7) continue;  // keep the cross paths clear
        const f = makeFlower(); f.scale.setScalar(1.2 + Math.random() * 0.7);
        f.position.set(fx2, at(fx2, fz2), fz2); f.rotation.y = Math.random() * Math.PI * 2; scene.add(f);
      }
    }

    // ---- a low clipped hedge just inside the fence (topiary dots, gate left open) ----
    const HEDGE = HALF - 1.3;
    const NH = 15;
    const hedgeSpots = [];
    for (let i = 0; i <= NH; i++) {
      const a = -HEDGE + (i / NH) * HEDGE * 2;
      hedgeSpots.push([a, HEDGE], [a, -HEDGE], [HEDGE, a], [-HEDGE, a]);
    }
    hedgeSpots.forEach(([lx, lz]) => {
      const onGate =
        (gateSide === "pz" && lz > HEDGE - 0.1 && Math.abs(lx) < 2.8) ||
        (gateSide === "nz" && lz < -HEDGE + 0.1 && Math.abs(lx) < 2.8) ||
        (gateSide === "px" && lx > HEDGE - 0.1 && Math.abs(lz) < 2.8) ||
        (gateSide === "nx" && lx < -HEDGE + 0.1 && Math.abs(lz) < 2.8);
      if (onGate || Math.random() < 0.25) return;
      const b = makeBush(); b.scale.setScalar(0.8 + Math.random() * 0.4);
      const wx = gx + lx, wz = gz + lz;
      b.position.set(wx, at(wx, wz), wz); scene.add(b);
    });

    // ---- a pair of benches facing the fountain ----
    const benchMat = new THREE.MeshStandardMaterial({ color: 0x7a4a28, roughness: 0.9, flatShading: true });
    const placeBench = (lx, lz, face) => {
      const bg = new THREE.Group();
      const seat = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.16, 0.6), benchMat);
      seat.position.y = 0.5; bg.add(seat);
      const backr = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.6, 0.12), benchMat);
      backr.position.set(0, 0.85, -0.24); bg.add(backr);
      for (const sx of [-0.85, 0.85]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.5, 0.5), benchMat);
        leg.position.set(sx, 0.25, 0); bg.add(leg);
      }
      bg.traverse((o) => { if (o.isMesh) o.castShadow = true; });
      const wx = gx + lx, wz = gz + lz;
      bg.position.set(wx, at(wx, wz), wz); bg.rotation.y = face;
      scene.add(bg); buildings.push(bg);
      addCollider(wx, wz, 0.8);
    };
    placeBench(10.5, 0, -Math.PI / 2);
    placeBench(-10.5, 0, Math.PI / 2);
    placeBench(0, 10.5, Math.PI);
    placeBench(0, -10.5, 0);

    // ---- lanterns at the inner corners + along the path (glow at night) ----
    for (const [lx, lz] of [[HALF - 2, HALF - 2], [-(HALF - 2), HALF - 2], [HALF - 2, -(HALF - 2)], [-(HALF - 2), -(HALF - 2)], [HALF - 2, 0], [-(HALF - 2), 0], [0, HALF - 2], [0, -(HALF - 2)]])
      placeLantern(gx + lx, gz + lz);

    // ---- white picket fence with a gate toward the spawn ----
    const fence = new THREE.Group();
    fence.position.set(gx, baseY, gz);
    const white = new THREE.MeshStandardMaterial({ color: 0xeae6dc, roughness: 0.8, flatShading: true });
    const postGeo = new THREE.CylinderGeometry(0.1, 0.1, 1.5, 6);
    const capGeo = new THREE.ConeGeometry(0.14, 0.24, 6);
    const GAP = 6;
    const fenceSide = (horiz, fixed, isGate) => {
      const NN = 22;
      for (let i = 0; i <= NN; i++) {
        const along = -HALF + (i / NN) * HALF * 2;
        if (isGate && Math.abs(along) < GAP / 2) continue;
        const lx = horiz ? along : fixed, lz = horiz ? fixed : along;
        const yy = at(gx + lx, gz + lz) - baseY + 0.6;
        const p = new THREE.Mesh(postGeo, white); p.position.set(lx, yy, lz); fence.add(p);
        const cap = new THREE.Mesh(capGeo, white); cap.position.set(lx, yy + 0.87, lz); fence.add(cap);
      }
      for (const h of [0.55, 1.05]) {
        const railGeo = (len) => horiz ? new THREE.BoxGeometry(len, 0.1, 0.1) : new THREE.BoxGeometry(0.1, 0.1, len);
        if (isGate) {
          const segLen = HALF - GAP / 2;
          for (const s of [-1, 1]) {
            const cc = s * (GAP / 2 + segLen / 2);
            const rail = new THREE.Mesh(railGeo(segLen), white);
            rail.position.set(horiz ? cc : fixed, h, horiz ? fixed : cc); fence.add(rail);
          }
        } else {
          const rail = new THREE.Mesh(railGeo(HALF * 2), white);
          rail.position.set(horiz ? 0 : fixed, h, horiz ? fixed : 0); fence.add(rail);
        }
      }
    };
    fenceSide(true, HALF, gateSide === "pz");
    fenceSide(true, -HALF, gateSide === "nz");
    fenceSide(false, HALF, gateSide === "px");
    fenceSide(false, -HALF, gateSide === "nx");
    fence.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    scene.add(fence); buildings.push(fence);

    // solid fence boundary (gate gap left walkable) so she enters through the gate
    const addSide = (horiz, fixed, isGate) => {
      for (let a = -HALF; a <= HALF + 0.01; a += 3.0) {
        if (isGate && Math.abs(a) < GAP / 2 + 0.8) continue;
        const lx = horiz ? a : fixed, lz = horiz ? fixed : a;
        addCollider(gx + lx, gz + lz, 0.7);
      }
    };
    addSide(true, HALF, gateSide === "pz");
    addSide(true, -HALF, gateSide === "nz");
    addSide(false, HALF, gateSide === "px");
    addSide(false, -HALF, gateSide === "nx");
  }

  function makeExplorer() {
    const THREE = T();
    const g = new THREE.Group();
    // dress (cone)
    const dress = new THREE.Mesh(
      new THREE.ConeGeometry(0.7, 1.5, 14),
      new THREE.MeshStandardMaterial({ color: 0xff5d8f, roughness: 0.6, flatShading: true })
    );
    dress.position.y = 0.75; dress.castShadow = true;
    g.add(dress);
    // head
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 16, 16),
      new THREE.MeshStandardMaterial({ color: 0xf4c9a8, roughness: 0.7 })
    );
    head.position.y = 1.75; head.castShadow = true;
    g.add(head);
    // hair bun
    const bun = new THREE.Mesh(
      new THREE.SphereGeometry(0.2, 12, 12),
      new THREE.MeshStandardMaterial({ color: 0x3a2418, roughness: 0.8 })
    );
    bun.position.set(0, 2.05, -0.05);
    g.add(bun);
    // sun hat brim
    const brim = new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.5, 0.05, 16),
      new THREE.MeshStandardMaterial({ color: 0xffe08a, roughness: 0.8 })
    );
    brim.position.y = 1.98; g.add(brim);
    // arms
    const armMat = new THREE.MeshStandardMaterial({ color: 0xf4c9a8, roughness: 0.7 });
    const la = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.6, 8), armMat);
    la.position.set(-0.55, 1.1, 0); la.rotation.z = 0.5;
    const ra = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.6, 8), armMat);
    ra.position.set(0.55, 1.1, 0); ra.rotation.z = -0.5;
    g.add(la); g.add(ra);

    g.userData = { la, ra, walk: 0, moving: 0 };
    g.castShadow = true;
    if (USE_PLAYER_MODEL) loadPlayerModel(g);   // swap in the user's 3D model; falls back to built-in on failure
    return g;
  }

  // The user supplied a 3D avatar model — use it in place of the simple built-in
  // figure. The GLB already stands feet-at-origin (height ~1), so we just scale
  // it to a consistent height, re-centre it and drop the placeholder cones.
  // Best-effort: if the model can't load the built-in avatar is kept instead.
  const USE_PLAYER_MODEL = true;
  const PLAYER_MODEL_URL = "assets/3d-object/humordome-fairytale-3324.glb";
  const PLAYER_MODEL_HEIGHT = 2.0;        // world units the model is scaled to stand
  const PLAYER_MODEL_FACE_Y = -Math.PI / 2; // yaw so the model faces the walk direction (+Z)

  function loadPlayerModel(g) {
    const THREE = T();
    const Loader = THREE && THREE.GLTFLoader;
    if (!Loader) return;                 // loader script missing → keep built-in
    let loader;
    try { loader = new Loader(); } catch (_) { return; }
    loader.load(
      PLAYER_MODEL_URL,
      (gltf) => {
        const model = gltf.scene || (gltf.scenes && gltf.scenes[0]);
        if (!model) return;
        // scale to a consistent height, then re-centre on x/z and sit on ground
        const box = new THREE.Box3().setFromObject(model);
        const size = new THREE.Vector3(); box.getSize(size);
        const s = size.y > 0.0001 ? PLAYER_MODEL_HEIGHT / size.y : 1;
        model.scale.setScalar(s);
        const b2 = new THREE.Box3().setFromObject(model);
        model.position.x -= (b2.min.x + b2.max.x) / 2;
        model.position.z -= (b2.min.z + b2.max.z) / 2;
        model.position.y -= b2.min.y;
        model.rotation.y = PLAYER_MODEL_FACE_Y;
        // The supplied model is very high-poly (~1M tris). Casting a real shadow
        // re-renders all of it into the shadow map every frame (the dominant
        // cost), so we disable shadow-casting and drop in a cheap fake "blob"
        // shadow disc instead — keeps it grounded without the per-frame hit.
        model.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
        const blob = new THREE.Mesh(
          new THREE.CircleGeometry(0.6, 20),
          new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0.28, depthWrite: false })
        );
        blob.rotation.x = -Math.PI / 2;
        blob.position.y = 0.02;
        // swap: remove the placeholder figure, keep the walk-anim userData
        for (let i = g.children.length - 1; i >= 0; i--) g.remove(g.children[i]);
        g.add(model);
        g.add(blob);
        g.userData.la = null; g.userData.ra = null;   // no arms to swing now
        g.userData.model = model;
        if (gltf.animations && gltf.animations.length) {
          const mixer = new THREE.AnimationMixer(model);
          mixer.clipAction(gltf.animations[0]).play();
          g.userData.mixer = mixer;
        }
      },
      undefined,
      (err) => { console.warn("[player] 3D model load failed, using built-in avatar:", err); }
    );
  }

  function makeChest(pos) {
    const THREE = T();
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x7a4a2b, roughness: 0.8, flatShading: true });
    const gold = new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.35, metalness: 0.6, emissive: 0x4a3500, emissiveIntensity: 0.4 });
    const base = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.3, 1.6), wood);
    base.position.y = 0.65; base.castShadow = true; g.add(base);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(2.45, 0.7, 1.65), wood);
    lid.position.y = 1.45; lid.castShadow = true;
    lid.geometry.translate(0, 0, 0);
    g.add(lid);
    const lock = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.45, 0.12), gold);
    lock.position.set(0, 1.05, 0.82); g.add(lock);
    for (const zx of [-1, 1]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.05, 1.7), gold);
      band.position.set(zx * 0.85, 1.0, 0); g.add(band);
    }
    g.userData = { lid, glow: makeLabel("💝", 150) };
    g.userData.glow.scale.set(2.4, 2.4, 1);
    g.userData.glow.position.y = 3.4;
    g.add(g.userData.glow);
    const w = toWorld(pos);
    g.position.set(w.x, groundY(w.x, w.z), w.z);
    addCollider(w.x, w.z, 1.4);  // solid treasure chest
    return g;
  }

  // approximate terrain height to sit objects on the hills
  function rawHills(x, z) {
    let h = Math.sin(x * 0.018) * Math.cos(z * 0.018) * 1.5
          + Math.sin(x * 0.006 + 1.7) * 1.7
          + Math.cos(z * 0.009 + 0.6) * 1.1;
    // carve a proper bowl under every water body: the bed sits well BELOW the
    // water surface for the whole disc (so no grass/ground pokes through the
    // flat water), then ramps up through a beach slope to natural grade just
    // outside the shore. Shared by the lake + every pond.
    h = carveBasin(h, Math.hypot(x - LAKE.x, z - LAKE.z), LAKE.r);
    for (let i = 0; i < ponds.length; i++) {
      const p = ponds[i];
      h = carveBasin(h, Math.hypot(x - p.x, z - p.z), p.r);
    }
    // the island coast: terrain slopes down through the wandering water line
    // into a submerged seabed, so everything past the shore reads as ocean.
    h = carveOuter(h, x, z);
    return h;
  }

  // Drop terrain into the open ocean beyond the island shore. Inland of the
  // coast is normal grade; then a flat sandy BENCH sits just above the water
  // line (so the tan beach ring lies flat on it and clearly reads as sand);
  // past the waterline the bed falls away to a submerged seabed.
  function carveOuter(h, x, z) {
    const dc = Math.hypot(x, z);
    const cr = coastR(Math.atan2(z, x));  // the wandering shore radius at this bearing
    const SEA = WATER_Y - 1.9;        // seabed, well below the surface
    const BENCH = WATER_Y + 0.12;     // flat dry beach, just above the water
    const G0 = cr - 40;               // coastal strip begins easing toward the beach
    const B0 = cr - 16;               // flat sandy bench begins
    const B1 = cr - 1;                // waterline — bench ends, drop to the sea
    const S1 = cr + 9;                // fully submerged seabed by here
    if (dc <= G0) return h;
    if (dc < B0) {                    // coastal strip → bench. Clamp to the dry
      const t = (dc - G0) / (B0 - G0); // bench so low natural dips never sink the
      const e = t * t * (3 - 2 * t);   // land below the water line behind the sand
      return Math.max(h, BENCH) * (1 - e) + BENCH * e;
    }
    if (dc < B1) return BENCH;                          // flat dry sandy beach
    if (dc >= S1) return Math.min(h, SEA);
    const t = (dc - B1) / (S1 - B1);                    // bench → seabed
    const e = t * t * (3 - 2 * t);
    return BENCH * (1 - e) + Math.min(h, SEA) * e;
  }

  // Lower terrain into a water basin: a flat bed (BOTTOM) out to the shore
  // radius r, then a smooth beach ramp up to the surrounding grade. The bed is
  // kept below the water surface (WATER_Y) across the WHOLE disc so the water
  // never has ground poking through it.
  function carveBasin(h, d, r) {
    const BOTTOM = WATER_Y - 1.6;   // lake bed, ~1.6 below the water surface
    const OUTER = r + 5;            // beach ramp reaches grade by here
    if (d >= OUTER) return h;
    const floor = Math.min(h, BOTTOM);
    if (d <= r) return floor;       // fully submerged bed
    const t = (d - r) / (OUTER - r);
    const e = t * t * (3 - 2 * t);  // smoothstep beach slope
    return floor * (1 - e) + h * e;
  }

  // terrain height with clearings flattened so glades sit level
  function groundY(x, z) {
    let h = rawHills(x, z);
    for (let i = 0; i < clearings.length; i++) {
      const c = clearings[i];
      if (c.theme === "lake") continue;        // let the basin shape the lake
      const d = Math.hypot(x - c.x, z - c.z);
      const flat = c.r + 7;
      if (d < flat) {
        const k = Math.min(1, Math.max(0, (flat - d) / flat));
        const e = k * k * (3 - 2 * k);          // smoothstep
        h = h * (1 - e) + c.baseY * e;
      }
    }
    return h;
  }

  /* ---------- collision ---------- */
  function addCollider(x, z, r) { colliders.push({ x, z, r }); }

  // shortest distance from (x,z) to the line segment a-b
  function distToSeg(x, z, ax, az, bx, bz) {
    const dx = bx - ax, dz = bz - az;
    const len2 = dx * dx + dz * dz || 1e-6;
    let t = ((x - ax) * dx + (z - az) * dz) / len2;
    t = Math.max(0, Math.min(1, t));
    const px = ax + t * dx, pz = az + t * dz;
    return Math.hypot(x - px, z - pz);
  }

  function distToTrails(x, z) {
    let m = Infinity;
    for (let i = 0; i < trailSegs.length; i++) {
      const s = trailSegs[i];
      const d = distToSeg(x, z, s.ax, s.az, s.bx, s.bz);
      if (d < m) m = d;
    }
    return m;
  }

  // the player may only stand inside a clearing or on a trail corridor —
  // everything else is dense, impassable forest
  function walkable(x, z) {
    for (let i = 0; i < clearings.length; i++) {
      const c = clearings[i];
      if (Math.hypot(x - c.x, z - c.z) < c.r) return true;
    }
    return distToTrails(x, z) < TRAIL_HALF;
  }

  // is (x,z) over the footbridge? returns the walk height if so
  function onBridge(x, z) {
    const dx = x - LAKE.x, dz = z - LAKE.z;
    const c = Math.cos(BRIDGE_ANG), s = Math.sin(BRIDGE_ANG);
    const lx = dx * c - dz * s;     // along the span
    const lz = dx * s + dz * c;     // across the deck
    if (Math.abs(lz) < 1.5 && Math.abs(lx) < BRIDGE_SPAN / 2) {
      const t = (lx + BRIDGE_SPAN / 2) / BRIDGE_SPAN;
      return { on: true, height: 0.6 + Math.sin(t * Math.PI) * 0.9 };
    }
    return { on: false, height: 0 };
  }

  // how deep into a water body is (x,z)? Returns the distance PAST the shore
  // (negative = still on land), plus the body, so the player can wade in to a
  // limit and the camera can dip below the surface. Bridge deck = not wading.
  function wadeInfo(x, z) {
    let best = null, bestPen = -Infinity;
    const consider = (cx, cz, r) => {
      const pen = r - Math.hypot(x - cx, z - cz);   // >0 once inside the shore
      if (pen > 0 && pen > bestPen) { bestPen = pen; best = { cx, cz, r, pen }; }
    };
    consider(LAKE.x, LAKE.z, LAKE.r);
    for (let i = 0; i < ponds.length; i++) consider(ponds[i].x, ponds[i].z, ponds[i].r);
    // the open ocean: penetration is how far past the wandering shore you've waded
    const cr = coastR(Math.atan2(z, x));
    const outerPen = Math.hypot(x, z) - cr;
    if (outerPen > 0 && outerPen > bestPen) {
      bestPen = outerPen; best = { cx: 0, cz: 0, r: cr, pen: outerPen, outer: true };
    }
    return best;
  }

  // can the player stand at (x,z)? In this open Bruno-style world the whole
  // ground is walkable grass — solid objects and the map edge block, and you
  // may WADE into any water from the shore but deep water past WADE stops you.
  function blocked(x, z) {
    // stay inside the world
    if (Math.abs(x) > MAPW / 2 - 6 || Math.abs(z) > MAPD / 2 - 6) return true;
    // water: walk in from the shore up to WADE units; the deeper core blocks
    // (unless you're on the lake footbridge, which crosses the deep water)
    const w = wadeInfo(x, z);
    if (w && w.pen > WADE && !onBridge(x, z).on) return true;
    for (let i = 0; i < colliders.length; i++) {
      const c = colliders[i];
      if (Math.hypot(x - c.x, z - c.z) < c.r + PLAYER_R) return true;
    }
    return false;
  }

  // height the player's feet rest at: bridge deck, or terrain — but while
  // wading the feet sink toward the lake bed so the player stands IN the water.
  function floorY(x, z) {
    const b = onBridge(x, z);
    if (b.on) return b.height;
    const g = groundY(x, z);
    const w = wadeInfo(x, z);
    if (w) {
      // ease the feet down from the shore (0) to roughly knee/waist depth at
      // the wade limit, so you visibly stand in the water rather than on it
      const t = Math.min(1, w.pen / WADE);
      const wadeFloor = WATER_Y - 0.2 - t * 1.0;     // -1.7 → -2.7
      return Math.min(g, wadeFloor);
    }
    return g;
  }

  function makeSpot(sec, pos, idx, found) {
    const THREE = T();
    const g = new THREE.Group();
    const w = toWorld(pos);
    g.position.set(w.x, groundY(w.x, w.z), w.z);

    // signpost
    const post = new THREE.Mesh(
      new THREE.CylinderGeometry(0.14, 0.16, 2.2, 8),
      new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.9 })
    );
    post.position.y = 1.1; post.castShadow = true; g.add(post);

    // floating emoji sign
    const sign = makeLabel(sec.icon, 170);
    sign.scale.set(2, 2, 1);
    sign.position.y = 3.0;
    g.add(sign);

    // number badge
    const badge = makeLabel(String(idx + 1), 120, "rgba(40,12,30,0.85)");
    badge.scale.set(0.9, 0.9, 1);
    badge.position.set(0.7, 3.7, 0);
    g.add(badge);

    // name label (hidden until near)
    const label = makeLabel(sec.name, 0, "rgba(20,6,16,0.78)");
    label.scale.set(4.2, 1.1, 1);
    label.position.y = 4.4;
    label.material.opacity = 0;
    g.add(label);

    // glowing ring on the ground
    const ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.7, 0.12, 10, 40),
      new THREE.MeshStandardMaterial({ color: 0xffe08a, emissive: 0xffb84d, emissiveIntensity: 0.8, roughness: 0.4 })
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.18;
    g.add(ring);

    // a little check flag when found
    const check = makeLabel("✅", 150);
    check.scale.set(1.2, 1.2, 1);
    check.position.y = 4.4;
    check.visible = found;
    g.add(check);

    scene.add(g);
    addCollider(w.x, w.z, 0.5);  // bump the signpost, still reachable
    return { sec, group: g, ring, sign, badge, label, check, found, pos: g.position.clone() };
  }

  /* ---------- themed clearings ---------- */

  // a coloured ground patch that gives each glade its own identity
  function clearingGround(c, color) {
    const THREE = T();
    const disc = new THREE.Mesh(
      new THREE.CircleGeometry(c.r + 1.5, 40),
      new THREE.MeshStandardMaterial({ color, roughness: 1 })
    );
    disc.rotation.x = -Math.PI / 2;
    disc.position.set(c.x, c.baseY + 0.05, c.z);
    disc.receiveShadow = true;
    scene.add(disc);
  }

  function ringOf(c, count, inset, make) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + Math.random() * 0.3;
      const rad = c.r - inset - Math.random() * 2;
      const x = c.x + Math.cos(a) * rad, z = c.z + Math.sin(a) * rad;
      make(x, z, a);
    }
  }

  // Encircle a glade with big faceted boulders — a rocky cove around the hunt
  // spot. Rocks sit just outside the glade edge; any that would land on the
  // trail entrance are skipped (walkable check) so the path in stays open.
  function ringOfBigRocks(c) {
    const THREE = T();
    const mat = new THREE.MeshLambertMaterial({ color: 0x8b877e });
    const geos = [makeRock(11), makeRock(12), makeRock(13)];   // a few shapes
    const count = Math.max(14, Math.floor(c.r * 1.0));
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + (Math.random() - 0.5) * 0.16;
      const rad = c.r + 1.5 + Math.random() * 2.6;
      const x = c.x + Math.cos(a) * rad, z = c.z + Math.sin(a) * rad;
      if (walkable(x, z)) continue;            // leave the trail entrance clear
      const s = 2.4 + Math.random() * 2.4;     // big boulders
      const rock = new THREE.Mesh(geos[i % geos.length], mat);
      rock.scale.set(s, s * (0.78 + Math.random() * 0.34), s);
      rock.rotation.y = Math.random() * Math.PI * 2;
      rock.position.set(x, groundY(x, z) + s * 0.32, z);
      rock.castShadow = true; rock.receiveShadow = true;
      scene.add(rock);
      addCollider(x, z, s * 0.85);
    }
  }

  // Drape a SERIAL STRING of small connected bulbs around a glade — festoon /
  // fairy lights: short posts ring the perimeter, a sagging wire is strung
  // between each pair of posts, and many tiny colourful bulbs hang along the
  // wire (connected in series). All bulbs glow at night via glowItems.
  function stringLightsAround(c) {
    const THREE = T();
    const posts = Math.max(10, Math.round(c.r * 0.7));
    const R = c.r + 1.4;
    const postH = 3.2;
    const wireMat = new THREE.MeshStandardMaterial({ color: 0x2c2c2c, roughness: 0.85 });
    const postMat = new THREE.MeshStandardMaterial({ color: 0x5c5148, roughness: 0.9 });
    const shapes = ["round", "diamond", "gem", "box", "flame"];

    // ring of posts, each topped with a little knob the wire ties onto
    const tops = [];
    for (let i = 0; i < posts; i++) {
      const a = (i / posts) * Math.PI * 2;
      const x = c.x + Math.cos(a) * R, z = c.z + Math.sin(a) * R;
      const y = groundY(x, z);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, postH, 6), postMat);
      pole.position.set(x, y + postH / 2, z); pole.castShadow = true;
      scene.add(pole);
      addCollider(x, z, 0.32);
      tops.push(new THREE.Vector3(x, y + postH - 0.08, z));
    }

    // sagging wire + a run of bulbs between every adjacent pair of posts
    let ci = 0, si = 0;
    for (let i = 0; i < posts; i++) {
      const a = tops[i], b = tops[(i + 1) % posts];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.y -= 0.95;                                   // catenary sag
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 12, 0.025, 5, false), wireMat);
      scene.add(wire);
      const nb = 5;                                    // bulbs per span
      for (let k = 1; k <= nb; k++) {
        const p = curve.getPointAt(k / (nb + 1));
        const color = BULB_COLORS[ci++ % BULB_COLORS.length];
        const bulb = makeBulb(color, shapes[si++ % shapes.length], 0.14);
        bulb.position.set(p.x, p.y - 0.13, p.z);       // hang just under the wire
        scene.add(bulb);
        // phase = position around the ring (0..1) so the blink CHASES around it
        const phase = (i + k / (nb + 1)) / posts;
        chaseBulbs.push({ mat: bulb.material, phase, base: 1.25, dim: 0.12 });
      }
      // a soft coloured accent light every 3rd span (point lights are costly in
      // forward rendering even when dim, so keep them sparse — the bulbs glow on
      // their own via emissive); only lit at night
      if (i % 3 === 0) {
        const lp = curve.getPointAt(0.5);
        const pl = new THREE.PointLight(BULB_COLORS[i % BULB_COLORS.length], 0.0, 10, 2);
        pl.position.set(lp.x, lp.y + 0.2, lp.z);
        nightLights.push(pl); scene.add(pl);
      }
    }

    // ---- tall CENTRE POLE with strings swinging out to every perimeter post
    // (a maypole of fairy lights), in ADDITION to the perimeter festoon above.
    const cgy = groundY(c.x, c.z);
    const poleH = postH + 5.2;                          // rises well above the ring
    const centerPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.18, poleH, 8),
      new THREE.MeshStandardMaterial({ color: 0x5c5148, roughness: 0.9 })
    );
    centerPole.position.set(c.x, cgy + poleH / 2, c.z);
    centerPole.castShadow = true;
    scene.add(centerPole);
    addCollider(c.x, c.z, 0.5);
    // a glowing finial bulb crowning the pole
    const finialColor = BULB_COLORS[0];
    const finial = makeBulb(finialColor, "gem", 0.34);
    finial.position.set(c.x, cgy + poleH + 0.25, c.z);
    scene.add(finial);
    const finialLight = new THREE.PointLight(finialColor, 0.0, 16, 2);
    finialLight.position.set(c.x, cgy + poleH + 0.25, c.z);
    nightLights.push(finialLight); scene.add(finialLight);
    // radial swinging strings from the crown to each perimeter post top
    const crown = new THREE.Vector3(c.x, cgy + poleH - 0.2, c.z);
    for (let i = 0; i < tops.length; i++) {
      const a = crown, b = tops[i];
      const mid = a.clone().add(b).multiplyScalar(0.5);
      mid.y -= 1.4;                                     // deeper sag on the long span
      const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
      const wire = new THREE.Mesh(new THREE.TubeGeometry(curve, 16, 0.025, 5, false), wireMat);
      scene.add(wire);
      const nb = 7;                                    // more bulbs on the longer string
      for (let k = 1; k <= nb; k++) {
        const p = curve.getPointAt(k / (nb + 1));
        const color = BULB_COLORS[ci++ % BULB_COLORS.length];
        const bulb = makeBulb(color, shapes[si++ % shapes.length], 0.14);
        bulb.position.set(p.x, p.y - 0.13, p.z);
        scene.add(bulb);
        // phase = fraction along the string so the blink runs OUTWARD from the
        // centre pole to each pillar (0 = crown, 1 = post)
        const phase = k / (nb + 1);
        chaseBulbs.push({ mat: bulb.material, phase, base: 1.25, dim: 0.12 });
      }
    }
  }

  function buildClearing(c) {
    const THREE = T();
    const at = (x, z) => groundY(x, z);
    switch (c.theme) {
      case "start": {
        clearingGround(c, 0x6fb45a);
        // a welcome archway of two posts + a banner
        for (const sx of [-2.6, 2.6]) {
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.16, 0.18, 3.4, 7),
            new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.9 })
          );
          post.position.set(c.x + sx, at(c.x + sx, c.z + 4) + 1.7, c.z + 4);
          post.castShadow = true; scene.add(post);
          addCollider(c.x + sx, c.z + 4, 0.5);
        }
        const banner = makeLabel("Welcome 💕", 0, "rgba(40,12,30,0.82)");
        banner.scale.set(5.2, 1.3, 1);
        banner.position.set(c.x, at(c.x, c.z + 4) + 3.7, c.z + 4);
        scene.add(banner);
        ringOf(c, 8, 1.5, (x, z) => { const f = makeFlower(); f.scale.setScalar(1.1); f.position.set(x, at(x, z), z); scene.add(f); });
        break;
      }
      case "balloon": {
        clearingGround(c, 0x68c25a);
        const balCols = [0xff6f91, 0xffc145, 0x6bcb77, 0x5aa9e6, 0xb983ff, 0xff9ff3, 0xff5d5d, 0x67e8f9, 0xffd166];

        // ── a proper picket fence ringing the whole glade (gap at the trail) ──
        const FR = c.r + 0.7;                    // fence radius, just outside the glade
        const postMat = new THREE.MeshStandardMaterial({ color: 0xfff4e8, roughness: 0.7 });
        const railMat = new THREE.MeshStandardMaterial({ color: 0xf1e0cb, roughness: 0.85 });
        const segs = 60;
        const ring = [];
        for (let i = 0; i <= segs; i++) {
          const a = (i / segs) * Math.PI * 2;
          const x = c.x + Math.cos(a) * FR, z = c.z + Math.sin(a) * FR;
          ring.push({ x, z, gap: distToTrails(x, z) < TRAIL_HALF + 1.6 });
        }
        for (let i = 0; i < segs; i++) {                 // posts with pointed caps
          const p = ring[i];
          if (p.gap) continue;
          const gy = at(p.x, p.z);
          const post = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 1.7, 6), postMat);
          post.position.set(p.x, gy + 0.85, p.z); post.castShadow = true; scene.add(post);
          const cap = new THREE.Mesh(new THREE.ConeGeometry(0.17, 0.28, 6), postMat);
          cap.position.set(p.x, gy + 1.82, p.z); scene.add(cap);
          addCollider(p.x, p.z, 0.55);
        }
        for (let i = 0; i < segs; i++) {                 // two horizontal rails per span
          const p = ring[i], q = ring[i + 1];
          if (p.gap || q.gap) continue;
          const mx = (p.x + q.x) / 2, mz = (p.z + q.z) / 2;
          const len = Math.hypot(q.x - p.x, q.z - p.z) + 0.06;
          const ang = Math.atan2(q.z - p.z, q.x - p.x);
          const gy = at(mx, mz);
          for (const ry of [0.55, 1.18]) {
            const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.1, 0.07), railMat);
            rail.position.set(mx, gy + ry, mz); rail.rotation.y = -ang; scene.add(rail);
          }
        }
        // little balloons posted on top of every few fence posts
        for (let i = 0; i < segs; i += 4) {
          const p = ring[i];
          if (p.gap) continue;
          const wrap = new THREE.Group();
          wrap.position.set(p.x, at(p.x, p.z) + 1.95, p.z);
          const b = makeBalloon(balCols[i % balCols.length], 0.34);
          b.position.set(0, 0.34 * 1.25, 0);
          b.userData.base = 0.34 * 1.25; b.userData.ph = Math.random() * 6;
          b.userData.amp = 0.06; b.userData.minY = 0.34 * 1.25;
          balloons.push(b); wrap.add(b); scene.add(wrap);
        }

        // ── floating balloon clusters filling the ring ──
        const clN = 11;
        for (let i = 0; i < clN; i++) {
          const a = (i / clN) * Math.PI * 2 + 0.3;
          const rad = c.r * (0.42 + Math.random() * 0.34);
          const x = c.x + Math.cos(a) * rad, z = c.z + Math.sin(a) * rad;
          const cl = makeBalloonCluster();
          cl.group.position.set(x, at(x, z), z);
          cl.bodies.forEach((b) => balloons.push(b));
          scene.add(cl.group);
        }

        // ── balloons that stay on the ground, resting on the grass ──
        // the glade disc is FLAT at c.baseY+0.05, but groundY() dips below it
        // toward the edge — so rest balloons on the disc height, not groundY,
        // otherwise the outer ones sink and only their top half shows.
        const discY = c.baseY + 0.06;
        const groundBalloon = (x, z, col, rr) => {
          const wrap = new THREE.Group();
          wrap.position.set(x, discY, z);
          const body = makeBalloon(col, rr);
          const ly = rr * 1.25;                  // bottom rests right on the disc
          body.position.set(0, ly, 0);
          body.userData.base = ly; body.userData.ph = Math.random() * 6;
          body.userData.amp = 0.05; body.userData.minY = ly;   // barely bobs, never sinks
          balloons.push(body); wrap.add(body); scene.add(wrap);
          // a little knotted tie tucked at the bottom so it reads as a real balloon
          const knot = new THREE.Mesh(
            new THREE.ConeGeometry(rr * 0.2, rr * 0.34, 6),
            new THREE.MeshStandardMaterial({ color: col, roughness: 0.5 })
          );
          knot.position.set(0, ly - rr * 1.16, 0); knot.rotation.x = Math.PI; wrap.add(knot);
        };
        let placed = 0, tries = 0;
        while (placed < 48 && tries < 900) {
          tries++;
          const a = Math.random() * Math.PI * 2;
          const rad = 2 + Math.random() * (c.r - 3);
          const x = c.x + Math.cos(a) * rad, z = c.z + Math.sin(a) * rad;
          if (distToTrails(x, z) < TRAIL_HALF + 0.8) continue;   // keep the path clear
          const rr = 0.55 + Math.random() * 0.5;                 // bigger, clearly full
          groundBalloon(x, z, balCols[(Math.random() * balCols.length) | 0], rr);
          // often nestle one or two smaller buddies right beside it
          const buddies = 1 + ((Math.random() * 2) | 0);
          for (let b = 0; b < buddies; b++) {
            const bx = x + (Math.random() - 0.5) * 2.4, bz = z + (Math.random() - 0.5) * 2.4;
            if (distToTrails(bx, bz) >= TRAIL_HALF + 0.6)
              groundBalloon(bx, bz, balCols[(Math.random() * balCols.length) | 0], 0.4 + Math.random() * 0.28);
          }
          placed++;
        }

        // a balloon arch over the entrance path
        for (const sx of [-3, 3]) addCollider(c.x + sx, c.z, 0.4);
        break;
      }
      case "cottage": {
        clearingGround(c, 0x7faf5a);
        ringOf(c, 4, 3, (x, z) => {
          const h = makeHouse(); const sc = 1.1 + Math.random() * 0.4;
          h.scale.setScalar(sc);
          h.position.set(x, at(x, z), z);
          h.rotation.y = Math.atan2(c.x - x, c.z - z);
          scene.add(h); addCollider(x, z, 2.2 * sc);
        });
        // a little well in the middle
        const well = new THREE.Mesh(
          new THREE.CylinderGeometry(0.9, 0.9, 1.0, 12),
          new THREE.MeshStandardMaterial({ color: 0x8a8f96, roughness: 1, flatShading: true })
        );
        well.position.set(c.x, at(c.x, c.z) + 0.5, c.z); well.castShadow = true;
        scene.add(well); addCollider(c.x, c.z, 1.1);
        break;
      }
      case "lake": {
        clearingGround(c, 0x5fae6a);
        // the lake itself is built globally (buildWater); add a small dock + reeds
        const dockMat = new THREE.MeshStandardMaterial({ color: 0x8a5a32, roughness: 0.9, flatShading: true });
        for (let i = 0; i < 4; i++) {
          const plank = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.16, 0.5), dockMat);
          plank.position.set(LAKE.x, WATER_Y + 0.3, LAKE.z + LAKE.r + 1.2 - i * 0.55);
          plank.castShadow = true; scene.add(plank);
        }
        ringOf(c, 10, 1, (x, z) => {
          if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 1) return;
          const b = makeBush(); b.scale.setScalar(0.7 + Math.random() * 0.5);
          b.position.set(x, at(x, z), z); scene.add(b);
        });
        break;
      }
      case "concert": {
        clearingGround(c, 0x4f6b8f);
        concertPos = c;
        // a raised stage
        const stage = new THREE.Mesh(
          new THREE.BoxGeometry(8, 0.8, 5),
          new THREE.MeshStandardMaterial({ color: 0x3a2a4a, roughness: 0.9, flatShading: true })
        );
        stage.position.set(c.x, at(c.x, c.z) + 0.4, c.z - 3);
        stage.castShadow = true; stage.receiveShadow = true; scene.add(stage);
        addCollider(c.x, c.z - 3, 4.2);
        // backdrop banner
        const back = new THREE.Mesh(
          new THREE.BoxGeometry(8.2, 4, 0.3),
          new THREE.MeshStandardMaterial({ color: 0x2a1d3a, roughness: 1 })
        );
        back.position.set(c.x, at(c.x, c.z) + 2.8, c.z - 5.4); scene.add(back);
        const note = makeLabel("🎵", 200); note.scale.set(2.4, 2.4, 1);
        note.position.set(c.x, at(c.x, c.z) + 3.2, c.z - 5.2); scene.add(note);
        // two speaker stacks
        for (const sx of [-3.6, 3.6]) {
          const sp = new THREE.Mesh(
            new THREE.BoxGeometry(1.2, 2.4, 1.2),
            new THREE.MeshStandardMaterial({ color: 0x111018, roughness: 0.8 })
          );
          sp.position.set(c.x + sx, at(c.x + sx, c.z - 3) + 1.2, c.z - 3);
          sp.castShadow = true; scene.add(sp); addCollider(c.x + sx, c.z - 3, 0.9);
        }
        // colourful stage spotlights (glow at night)
        const spotCols = [0xff5d8f, 0x5aa9e6, 0xffd166];
        spotCols.forEach((col, i) => {
          const beam = new THREE.PointLight(col, 0.0, 26, 2);
          beam.position.set(c.x + (i - 1) * 3, at(c.x, c.z) + 5, c.z - 3);
          nightLights.push(beam); scene.add(beam);
          const bulb = new THREE.Mesh(
            new THREE.SphereGeometry(0.22, 10, 10),
            new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 0.6 })
          );
          bulb.position.copy(beam.position); scene.add(bulb);
          glowItems.push({ mat: bulb.material, day: 0.4, night: 1.4 });
        });
        break;
      }
      case "garden": {
        clearingGround(c, 0x6fc257);
        // rows of flowers
        for (let r = -2; r <= 2; r++)
          for (let cc = -2; cc <= 2; cc++) {
            const x = c.x + cc * 2.2, z = c.z + r * 2.2;
            if (Math.hypot(x - c.x, z - c.z) > c.r - 2) continue;
            const f = makeFlower(); f.scale.setScalar(1.1 + Math.random() * 0.5);
            f.position.set(x, at(x, z), z); scene.add(f);
          }
        // a flower trellis arch
        for (const sx of [-2.4, 2.4]) {
          const post = new THREE.Mesh(
            new THREE.CylinderGeometry(0.1, 0.1, 3, 6),
            new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8 })
          );
          post.position.set(c.x + sx, at(c.x + sx, c.z - 5) + 1.5, c.z - 5);
          scene.add(post);
        }
        // ring the garden with a serial string of colourful fairy-light bulbs
        stringLightsAround(c);
        break;
      }
      case "campfire": {
        clearingGround(c, 0x8a9a52);
        // a ring of logs
        ringOf(c, 6, c.r - 3.2, (x, z, a) => {
          const log = new THREE.Mesh(
            new THREE.CylinderGeometry(0.32, 0.32, 1.8, 7),
            new THREE.MeshStandardMaterial({ color: 0x6b4a30, roughness: 1, flatShading: true })
          );
          log.position.set(x, at(x, z) + 0.3, z);
          log.rotation.z = Math.PI / 2; log.rotation.y = a;
          log.castShadow = true; scene.add(log);
        });
        // the fire
        const fire = new THREE.Mesh(
          new THREE.ConeGeometry(0.7, 1.6, 8),
          new THREE.MeshStandardMaterial({ color: 0xff7a1a, emissive: 0xff5a00, emissiveIntensity: 1.1, flatShading: true })
        );
        fire.position.set(c.x, at(c.x, c.z) + 0.8, c.z); scene.add(fire);
        glowItems.push({ mat: fire.material, day: 0.9, night: 1.6 });
        const fl = new THREE.PointLight(0xff7a2a, 1.0, 18, 2);
        fl.position.set(c.x, at(c.x, c.z) + 1.4, c.z); scene.add(fl);
        addCollider(c.x, c.z, 1.0);
        // ring the whole fire-pit glade with big boulders (rocky cove)
        ringOfBigRocks(c);
        break;
      }
      case "gifts": {
        clearingGround(c, 0x6ac27a);
        // a pyramid stack of presents
        const stack = [[0, 0], [1.2, 0], [-1.2, 0], [0.6, 0], [-0.6, 0]];
        let yb = 0;
        for (let i = 0; i < 5; i++) {
          const g = makeGift();
          const x = c.x + (Math.random() - 0.5) * 2.4, z = c.z + (Math.random() - 0.5) * 2.4;
          g.position.set(x, at(x, z), z);
          g.rotation.y = Math.random() * Math.PI; g.scale.setScalar(0.9 + Math.random() * 0.5);
          scene.add(g);
        }
        addCollider(c.x, c.z, 1.6);
        ringOf(c, 4, 1.5, (x, z) => placeLantern(x, z));
        break;
      }
      case "treasure": {
        clearingGround(c, 0x7fae5f);
        ringOf(c, 8, 1.5, (x, z) => { const f = makeFlower(); f.scale.setScalar(1.2); f.position.set(x, at(x, z), z); scene.add(f); });
        ringOf(c, 4, 4, (x, z) => placeLantern(x, z));
        break;
      }
    }
  }

  /* ---------- dense forest framing every trail & glade ---------- */
  // The forest is hundreds of trees. Drawn as separate meshes that was ~2400
  // draw calls/frame (the real cause of choppy walking). We batch every tree
  // into a handful of InstancedMeshes → the whole forest costs 4 draw calls.
  function plantForest() {
    const THREE = T();
    // Prefer the procedural ez-tree forest. The old cone-tree code below now
    // only runs as a fallback when the ez-tree CDN bake isn't available.
    if (plantForestEZ()) return;
    // bounding box of everything walkable, padded by the visible forest band
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    clearings.forEach((c) => {
      minX = Math.min(minX, c.x - c.r); maxX = Math.max(maxX, c.x + c.r);
      minZ = Math.min(minZ, c.z - c.r); maxZ = Math.max(maxZ, c.z + c.r);
    });
    const pad = FOREST_BAND + 10;
    minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;

    // ---- pass 1: collect placements ----
    const trees = [];                    // { x, y, z, s, rot, base }
    const GS = 7.0;                      // grid spacing
    for (let x = minX; x <= maxX; x += GS) {
      for (let z = minZ; z <= maxZ; z += GS) {
        const jx = x + (Math.random() - 0.5) * GS * 0.8;
        const jz = z + (Math.random() - 0.5) * GS * 0.8;
        if (walkable(jx, jz)) continue;           // keep paths & glades open
        const dTrail = distToTrails(jx, jz);
        let dClear = Infinity;
        for (let i = 0; i < clearings.length; i++) {
          const c = clearings[i];
          dClear = Math.min(dClear, Math.hypot(jx - c.x, jz - c.z) - c.r);
        }
        const near = Math.min(dTrail - TRAIL_HALF, dClear);
        if (near > FOREST_BAND) continue;          // too deep — hidden by fog
        if (near > 16 && Math.random() < 0.35) continue; // thin out far edge
        trees.push({
          x: jx, y: groundY(jx, jz), z: jz,
          s: 1.0 + Math.random() * 1.3,
          rot: Math.random() * Math.PI * 2,
          base: Math.random() < 0.5 ? 0x2f7d44 : 0x357a4a,
        });
      }
    }
    const n = trees.length;
    if (!n) return;

    // ---- pass 2: build instanced geometry (fixed-shape "unit" pine) ----
    const TH = 2.1;                                 // trunk height (uniform)
    const trunkGeo = new THREE.CylinderGeometry(0.2, 0.34, TH, 6);
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3526, roughness: 1, flatShading: true });
    const coneGeo = [0, 1, 2].map((i) => new THREE.ConeGeometry(2.0 - i * 0.55, 1.8, 7));
    const coneMat = new THREE.MeshStandardMaterial({ roughness: 1, flatShading: true });
    // local Y offset of each part within the tree
    const partY = [TH / 2, TH + 0.2, TH + 0.2 + 1.05, TH + 0.2 + 2.10];
    const geos = [trunkGeo, coneGeo[0], coneGeo[1], coneGeo[2]];

    const meshes = geos.map((g, idx) => {
      const im = new THREE.InstancedMesh(g, idx === 0 ? trunkMat : coneMat, n);
      im.castShadow = false; im.receiveShadow = false;
      im.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      return im;
    });

    const m = new THREE.Matrix4();
    const local = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const euler = new THREE.Euler();
    const col = new THREE.Color();
    for (let t = 0; t < n; t++) {
      const tr = trees[t];
      pos.set(tr.x, tr.y, tr.z);
      euler.set(0, tr.rot, 0);
      quat.setFromEuler(euler);
      scl.set(tr.s, tr.s, tr.s);
      m.compose(pos, quat, scl);                   // tree → world
      col.set(tintGreen(tr.base, 0.13));
      for (let p = 0; p < 4; p++) {
        local.makeTranslation(0, partY[p], 0);
        meshes[p].setMatrixAt(t, m.clone().multiply(local));
        if (p > 0) meshes[p].setColorAt(t, col);   // cones tinted per tree
      }
    }
    meshes.forEach((im) => {
      im.instanceMatrix.needsUpdate = true;
      if (im.instanceColor) im.instanceColor.needsUpdate = true;
      scene.add(im);
    });
  }

  /* ---------- procedural feature trees (ez-tree, baked) ---------- */
  // Rebuild a baked geometry dump into an r128 BufferGeometry.
  function bakedGeo(d) {
    const THREE = T();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(d.position, 3));
    if (d.normal) g.setAttribute("normal", new THREE.BufferAttribute(d.normal, 3));
    if (d.uv) g.setAttribute("uv", new THREE.BufferAttribute(d.uv, 2));
    if (d.index) g.setIndex(new THREE.BufferAttribute(d.index, 1));
    if (!d.normal) g.computeVertexNormals();
    return g;
  }

  // Load a baked leaf texture (dataURL) into an r128 texture, or null.
  function bakedLeafTex(v) {
    if (!v.leafTex) return null;
    try { return T().TextureLoader ? new (T().TextureLoader)().load(v.leafTex) : null; }
    catch (_) { return null; }
  }

  /* ---------- ground cover: grass tufts + rocks ---------- */
  // ez-tree itself ships no grass/rock (those live only in its demo app), so
  // we generate lightweight procedural versions and scatter them along the
  // forest floor with InstancedMesh — a few thousand blades cost almost
  // nothing because each tuft is only a handful of triangles.

  // a small SOFT clump of grass blades, vertex-coloured base→tip. `variant`
  // (0..2) tweaks blade count / height / hue so scattered tufts don't all look
  // identical — placed close together the three kinds read as one lush, varied
  // lawn instead of repeating stamps. Blades are short, thin and only gently
  // leaned (not the old wide spiky fans), so the grass looks fine and grassy
  // and barely touches the screen (overdraw — and walking — stay smooth).
  function makeGrassTuft(variant) {
    const THREE = T();
    const pos = [], col = [], idx = [];
    // colours hug the ground tone (0x4f8f3a) so tufts melt into a continuous
    // carpet; each variant carries a slightly different green for natural mix.
    const V = [
      { blades: 9, hMin: 0.08, hVar: 0.06, base: 0x3f7a34, tip: 0x8fce5e }, // fine green
      { blades: 8, hMin: 0.10, hVar: 0.07, base: 0x4a7d2e, tip: 0xb8d96a }, // green-gold, a touch taller
      { blades: 7, hMin: 0.06, hVar: 0.05, base: 0x3a7338, tip: 0x84c958 }, // tiny short sprigs
    ][variant % 3];
    const base = new THREE.Color(V.base), tip = new THREE.Color(V.tip);
    let vi = 0;
    for (let b = 0; b < V.blades; b++) {
      const a = (b / V.blades) * Math.PI * 2 + Math.random() * 0.8;
      const lean = 0.04 + Math.random() * 0.07;        // GENTLE outward bend (soft, not spiky)
      const h = V.hMin + Math.random() * V.hVar;        // tiny blades
      const w = 0.04 + Math.random() * 0.025;           // blade width
      const spread = 0.08 + Math.random() * 0.18;       // wider footprint → clumps tile gap-free
      const dx = Math.cos(a), dz = Math.sin(a);
      pos.push(-dz * w + dx * spread, 0, dx * w + dz * spread); col.push(base.r, base.g, base.b);
      pos.push(dz * w + dx * spread, 0, -dx * w + dz * spread); col.push(base.r, base.g, base.b);
      pos.push(dx * (spread + lean), h, dz * (spread + lean)); col.push(tip.r, tip.g, tip.b);
      idx.push(vi, vi + 1, vi + 2);
      vi += 3;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // a small leafy bush: a rounded dome of BROAD leaves (vertex-coloured dark
  // base → bright tip). The big-leaf counterpart to the fine grass, scattered
  // sparsely "here and there" so the lawn isn't uniform. ~15 leaves ≈ 15 tris,
  // so even a hundred bushes is trivially cheap. (Distinct from makeBush(), the
  // chunky icosahedron reed clump used inside the lake glade.)
  function makeLeafBush() {
    const THREE = T();
    const pos = [], col = [], idx = [];
    const lo = new THREE.Color(0x3c7233), hi = new THREE.Color(0x7cb957);
    let vi = 0;
    const skirt = 12;
    for (let l = 0; l < skirt; l++) {
      const a = (l / skirt) * Math.PI * 2 + Math.random() * 0.6;
      const r = 0.18 + Math.random() * 0.3;            // distance of leaf base from centre
      const up = 0.55 + Math.random() * 0.55;          // leaf-tip height
      const lw = 0.3 + Math.random() * 0.22;           // BIG leaf half-width
      const reach = r + 0.35 + Math.random() * 0.25;   // tip leans outward → bushy dome
      const dx = Math.cos(a), dz = Math.sin(a);
      const px = -dz, pz = dx;                          // leaf width direction
      const bx = dx * r, bz = dz * r;                   // leaf base centre
      pos.push(bx - px * lw, 0.06, bz - pz * lw); col.push(lo.r, lo.g, lo.b);
      pos.push(bx + px * lw, 0.06, bz + pz * lw); col.push(lo.r, lo.g, lo.b);
      pos.push(dx * reach, up, dz * reach);       col.push(hi.r, hi.g, hi.b);
      idx.push(vi, vi + 1, vi + 2);
      vi += 3;
    }
    // a few upright crown leaves so the top of the dome isn't hollow
    for (let l = 0; l < 3; l++) {
      const a = Math.random() * Math.PI * 2;
      const dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx;
      const lw = 0.18 + Math.random() * 0.12;
      pos.push(-px * lw, 0.5, -pz * lw); col.push(lo.r, lo.g, lo.b);
      pos.push(px * lw, 0.5, pz * lw);   col.push(lo.r, lo.g, lo.b);
      pos.push(dx * 0.1, 1.05 + Math.random() * 0.25, dz * 0.1); col.push(hi.r, hi.g, hi.b);
      idx.push(vi, vi + 1, vi + 2);
      vi += 3;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // a low-poly boulder: an icosahedron jittered by a cheap hash for irregularity
  function makeRock(seed) {
    const THREE = T();
    let g = new THREE.IcosahedronGeometry(1, 0);
    // IcosahedronGeometry is NON-indexed (every face carries its own 3 copies of
    // each corner), so we must displace by the vertex POSITION, not the buffer
    // index — otherwise the shared copies of a corner move in different
    // directions and the faces tear apart (the "collapsed" boulder). Hashing a
    // quantised position gives every copy of a corner the SAME offset, keeping
    // the solid watertight.
    if (g.index) g = g.toNonIndexed();
    const p = g.getAttribute("position");
    const hash = (x, y, z) => {
      const s = Math.sin(x * 41.13 + y * 27.7 + z * 13.7 + seed * 7.13) * 43758.5453;
      return s - Math.floor(s);                       // 0..1
    };
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
      const qx = Math.round(x * 100) / 100,           // quantise so shared
            qy = Math.round(y * 100) / 100,           // corners hash identically
            qz = Math.round(z * 100) / 100;
      const k = 0.82 + hash(qx, qy, qz) * 0.34;       // per-corner radial wobble
      p.setXYZ(i, x * k, y * 0.78 * k, z * k);        // squash a touch on Y
    }
    p.needsUpdate = true;
    g.computeVertexNormals();                         // per-face → crisp facets
    return g;
  }

  // A huge mountain on the far horizon, built by STACKING many big boulders into
  // a craggy massif (not one rock). It sits offshore straight ahead of the entry
  // point (player spawns at z≈+360 facing -z), so it frames the very first view.
  // It is far past the playable shore + fog, so its materials disable `fog` —
  // otherwise the linear fog (far 165) would paint it solid fog-colour and hide
  // it. The camera far plane is widened (see setup) so this distant backdrop
  // still renders. No colliders/shadows: it's unreachable scenery.
  function buildBackgroundMountain() {
    const THREE = T();
    const grp = new THREE.Group();
    const MX = 0, MZ = -560;            // dead ahead of the entry view, out at sea
    const baseY = WATER_Y - 3;          // rise out of the ocean
    const geos = [makeRock(31), makeRock(32), makeRock(33), makeRock(34), makeRock(35)];
    const stone = (c) => new THREE.MeshLambertMaterial({ color: c, fog: false });
    const stoneMats = [stone(0x4a4960), stone(0x565473), stone(0x3d3c52), stone(0x615f7e)];
    const snowMat = stone(0xdfe6f4);                  // pale cap to catch the light
    // a small range: a tall central peak flanked by lower shoulders
    const peaks = [
      { dx: 0,    dz: 0,   h: 232, base: 92 },
      { dx: -104, dz: 26,  h: 156, base: 66 },
      { dx: 112,  dz: 32,  h: 178, base: 70 },
      { dx: -200, dz: 54,  h: 108, base: 50 },
      { dx: 210,  dz: 60,  h: 122, base: 54 },
    ];
    peaks.forEach((pk, pi) => {
      const layers = 8;
      for (let L = 0; L < layers; L++) {
        const t = L / (layers - 1);                   // 0 = wide base, 1 = peak
        const y = baseY + pk.h * t;
        const ringR = pk.base * (1 - t * 0.92);       // taper toward the summit
        const count = Math.max(1, Math.round((1 - t) * 6) + 1);
        for (let i = 0; i < count; i++) {
          const a = (i / count) * Math.PI * 2 + pi * 1.27 + L * 0.6;
          const rr = L === 0 ? ringR * 0.5 * Math.random() : ringR * (0.35 + Math.random() * 0.6);
          const rx = MX + pk.dx + Math.cos(a) * rr + (Math.random() - 0.5) * 10;
          const rz = MZ + pk.dz + Math.sin(a) * rr + (Math.random() - 0.5) * 10;
          const s = pk.base * 0.42 * (1 - t * 0.5) * (0.7 + Math.random() * 0.5);
          const top = t > 0.72;                        // snow on the upper crags
          const rock = new THREE.Mesh(
            geos[(L + i + pi) % geos.length],
            top ? snowMat : stoneMats[(pi + L + i) % stoneMats.length]
          );
          rock.scale.set(s, s * (1.15 + Math.random() * 0.6), s);  // taller → jagged
          rock.rotation.y = Math.random() * Math.PI * 2;
          rock.position.set(rx, y, rz);
          grp.add(rock);
        }
      }
    });
    scene.add(grp);
  }

  // Scatter grass + rocks across the forest band (and a little inside glades).
  // Independent of ez-tree, so it dresses the fallback forest too.
  function scatterGroundCover() {
    const THREE = T();
    if (!trailSegs.length) return;

    const grassSpots = [], rockSpots = [];
    const inClearing = (x, z) => {
      for (let i = 0; i < clearings.length; i++) {
        const c = clearings[i];
        if (Math.hypot(x - c.x, z - c.z) < c.r - 1) return true;
      }
      return false;
    };
    // keep grass + rocks off the water AND its sandy beach (the basin's beach
    // slope reaches ~r+2.6), so nothing pokes up through the shoreline.
    const inWater = (x, z) => {
      if (LAKE && Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 2.6) return true;
      for (let i = 0; i < ponds.length; i++) {
        const p = ponds[i];
        if (Math.hypot(x - p.x, z - p.z) < p.r + 2.6) return true;
      }
      // off the island coast (the submerged beach + ocean), following the
      // wandering shoreline so bays and headlands keep their grass margin
      if (Math.hypot(x, z) > coastR(Math.atan2(z, x)) - 18) return true;
      return false;
    };

    // ---- FULL-AREA short-grass carpet (Bruno-style lush lawn) ----
    // Cover the whole ground in a soft, even field of SHORT tufts. Because the
    // blades are low (~0.3–0.5u, well below the 2.45 eye height) they read as a
    // rich lawn yet barely touch the screen, so overdraw stays tiny and walking
    // stays smooth. A little blue-noise jitter avoids a visible grid.
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    clearings.forEach((c) => {
      minX = Math.min(minX, c.x - c.r); maxX = Math.max(maxX, c.x + c.r);
      minZ = Math.min(minZ, c.z - c.r); maxZ = Math.max(maxZ, c.z + c.r);
    });
    const GPAD = 18;
    minX -= GPAD; maxX += GPAD; minZ -= GPAD; maxZ += GPAD;

    // Spatial hash of trail segments. walkable() calls distToTrails(), which
    // loops EVERY trail segment — fine for a few thousand tree placements, but
    // the full-field grass grid runs hundreds of thousands of cells, so that
    // all-segments loop per cell froze the tab on hub entry. We bucket each
    // segment into a coarse grid (expanded by TRAIL_HALF) once, then each grass
    // cell only tests the handful of segments in its own bucket.
    const SCELL = 12;
    const segGrid = new Map();
    const segKey = (cx, cz) => cx * 100000 + cz;
    for (let i = 0; i < trailSegs.length; i++) {
      const s = trailSegs[i];
      const x0 = Math.min(s.ax, s.bx) - TRAIL_HALF, x1 = Math.max(s.ax, s.bx) + TRAIL_HALF;
      const z0 = Math.min(s.az, s.bz) - TRAIL_HALF, z1 = Math.max(s.az, s.bz) + TRAIL_HALF;
      for (let cx = Math.floor(x0 / SCELL); cx <= Math.floor(x1 / SCELL); cx++) {
        for (let cz = Math.floor(z0 / SCELL); cz <= Math.floor(z1 / SCELL); cz++) {
          const k = segKey(cx, cz);
          let arr = segGrid.get(k);
          if (!arr) { arr = []; segGrid.set(k, arr); }
          arr.push(s);
        }
      }
    }
    // fast "is (x,z) on a trail corridor?" using the bucket grid above
    const onTrail = (x, z) => {
      const arr = segGrid.get(segKey(Math.floor(x / SCELL), Math.floor(z / SCELL)));
      if (!arr) return false;
      for (let i = 0; i < arr.length; i++) {
        const s = arr[i];
        if (distToSeg(x, z, s.ax, s.az, s.bx, s.bz) < TRAIL_HALF) return true;
      }
      return false;
    };

    // FULL coverage on a CHEAP grid: the dark turf ground (buildGround) already
    // reads as lawn, so any tiny ground showing between blades looks like grass
    // — meaning we DON'T need an ultra-dense grid. A coarser grid keeps the
    // field gapless while slashing generation cost (this loop runs once on hub
    // entry; an over-tight grid froze the tab). One tuft per cell, jittered.
    const GG = 1.5;                          // grid step → cheap to build, gapless on dark ground
    for (let x = minX; x <= maxX; x += GG) {
      for (let z = minZ; z <= maxZ; z += GG) {
        const gx = x + (Math.random() - 0.5) * GG;
        const gz = z + (Math.random() - 0.5) * GG;
        // cheapest rejections first; inWater (atan2 + sines) only runs for the
        // cells that survive the cheap clearing/trail tests.
        if (inClearing(gx, gz) || onTrail(gx, gz) || inWater(gx, gz)) continue;
        grassSpots.push({ x: gx, y: groundY(gx, gz), z: gz,
          rot: Math.random() * Math.PI * 2, s: 0.6 + Math.random() * 0.5 });
      }
    }

    // dense grass + occasional rocks hugging both sides of every trail
    const STEP = 3.6, BAND = 11;
    for (let si = 0; si < trailSegs.length; si++) {
      const s = trailSegs[si];
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len, uz = dz / len, nx = -uz, nz = ux;
      for (let d = 0; d <= len; d += STEP) {
        const cx = s.ax + ux * d, cz = s.az + uz * d;
        for (let k = 0; k < 2; k++) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const off = TRAIL_HALF + 0.4 + Math.random() * BAND;
          const x = cx + nx * side * off + (Math.random() - 0.5) * 2;
          const z = cz + nz * side * off + (Math.random() - 0.5) * 2;
          if (onTrail(x, z) || inClearing(x, z) || inWater(x, z)) continue;
          grassSpots.push({ x, y: groundY(x, z), z,
            rot: Math.random() * Math.PI * 2, s: 0.55 + Math.random() * 0.6 });
        }
        if (Math.random() < 0.08) {
          const side = Math.random() < 0.5 ? -1 : 1;
          const off = TRAIL_HALF + 1 + Math.random() * BAND;
          const x = cx + nx * side * off + (Math.random() - 0.5) * 3;
          const z = cz + nz * side * off + (Math.random() - 0.5) * 3;
          if (!onTrail(x, z) && !inClearing(x, z) && !inWater(x, z)) {
            rockSpots.push({ x, y: groundY(x, z), z,
              rot: Math.random() * Math.PI * 2,
              s: 0.5 + Math.random() * 1.6, v: Math.random() < 0.5 ? 0 : 1 });
          }
        }
      }
    }

    // a light fringe of grass + a few rocks just inside each glade edge
    clearings.forEach((c) => {
      const n = Math.max(14, Math.floor(c.r * 1.6));
      for (let i = 0; i < n; i++) {
        const a = Math.random() * Math.PI * 2;
        const rr = c.r * (0.62 + Math.random() * 0.32);
        const x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
        if (inWater(x, z)) continue;
        grassSpots.push({ x, y: groundY(x, z), z,
          rot: Math.random() * Math.PI * 2, s: 0.5 + Math.random() * 0.5 });
      }
      for (let i = 0; i < 3; i++) {
        const a = Math.random() * Math.PI * 2;
        const rr = c.r * (0.55 + Math.random() * 0.3);
        const x = c.x + Math.cos(a) * rr, z = c.z + Math.sin(a) * rr;
        if (inWater(x, z)) continue;
        rockSpots.push({ x, y: groundY(x, z), z,
          rot: Math.random() * Math.PI * 2,
          s: 0.4 + Math.random() * 0.9, v: Math.random() < 0.5 ? 0 : 1 });
      }
    });

    // ---- big leafy bushes scattered "here and there" ----
    // Sparse, spread out clumps of broad leaves between the glades — the
    // big-leaf counterpart to the fine grass, so the lawn reads as varied
    // greenery rather than one uniform field.
    const bushSpots = [];
    {
      const TARGET = 95, MIN_GAP = 9;
      let tries = 0;
      while (bushSpots.length < TARGET && tries < TARGET * 25) {
        tries++;
        const x = minX + Math.random() * (maxX - minX);
        const z = minZ + Math.random() * (maxZ - minZ);
        if (onTrail(x, z) || inClearing(x, z) || inWater(x, z)) continue;
        let tooClose = false;
        for (let i = 0; i < bushSpots.length; i++) {
          if (Math.hypot(bushSpots[i].x - x, bushSpots[i].z - z) < MIN_GAP) { tooClose = true; break; }
        }
        if (tooClose) continue;
        bushSpots.push({ x, y: groundY(x, z), z,
          rot: Math.random() * Math.PI * 2, s: 0.8 + Math.random() * 0.7 });
      }
    }

    // caps (grass blades are ~4 tris each; SHORT blades barely cover screen, so
    // a full lawn is cheap — overdraw, not blade count, was what hurt before).
    // Shuffle before truncating so the cap thins evenly instead of lopping off
    // the far end of the scan-ordered grid (which would leave bald patches).
    for (let i = grassSpots.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      const t = grassSpots[i]; grassSpots[i] = grassSpots[j]; grassSpots[j] = t;
    }
    // low-power devices get a much thinner lawn — 60k instanced tufts is the
    // single biggest GPU cost and what makes the world "not come" on a phone.
    const grassCap = lowPower ? 12000 : 60000;
    if (grassSpots.length > grassCap) grassSpots.length = grassCap;
    if (rockSpots.length > 120) rockSpots.length = 120;

    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const euler = new THREE.Euler();

    // ---- grass (3 leaf variations sharing one wind material) ----
    if (grassSpots.length) {
      const grassMat = new THREE.MeshLambertMaterial({
        vertexColors: true, side: THREE.DoubleSide,
      });
      // Wind sway + "parts as you walk through it" (Bruno-style dancing grass).
      // Done in the vertex shader so every blade animates on the GPU for free.
      // Only the tip vertex (local y > 0) moves; the base stays planted.
      grassMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = { value: 0 };
        shader.uniforms.uPlayer = { value: new THREE.Vector3(0, 0, 0) };
        shader.vertexShader =
          "uniform float uTime;\nuniform vec3 uPlayer;\n" + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          "#include <project_vertex>",
          [
            "vec4 mvPosition = vec4( transformed, 1.0 );",
            "#ifdef USE_INSTANCING",
            "  mvPosition = instanceMatrix * mvPosition;",
            "#endif",
            // grass mesh has identity model matrix → mvPosition.xz is world xz
            "float tipMask = clamp(position.y / 0.3, 0.0, 1.0);",
            "float ph = mvPosition.x * 0.6 + mvPosition.z * 0.6;",
            "mvPosition.x += sin(uTime * 2.0 + ph) * 0.08 * tipMask;",
            "mvPosition.z += cos(uTime * 1.6 + ph) * 0.06 * tipMask;",
            // bend away from the walker — grass dances as the arrow keys move you
            "vec2 toV = mvPosition.xz - uPlayer.xz;",
            "float d = length(toV);",
            "float push = smoothstep(2.4, 0.0, d) * 0.4 * tipMask;",
            "mvPosition.xz += normalize(toV + vec2(0.0001)) * push;",
            "mvPosition = modelViewMatrix * mvPosition;",
            "gl_Position = projectionMatrix * mvPosition;",
          ].join("\n")
        );
        grassUniforms = shader.uniforms;
      };
      // split the spots across 3 leaf variants so neighbours differ
      const variants = [makeGrassTuft(0), makeGrassTuft(1), makeGrassTuft(2)];
      const buckets = [[], [], []];
      grassSpots.forEach((g, i) => buckets[i % 3].push(g));
      buckets.forEach((bucket, vi) => {
        if (!bucket.length) return;
        const gim = new THREE.InstancedMesh(variants[vi], grassMat, bucket.length);
        gim.castShadow = false; gim.receiveShadow = false;
        gim.frustumCulled = false;
        gim.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        bucket.forEach((g, i) => {
          pos.set(g.x, g.y, g.z);
          euler.set(0, g.rot, 0); quat.setFromEuler(euler);
          scl.set(g.s, g.s * (0.9 + Math.random() * 0.5), g.s);
          m.compose(pos, quat, scl);
          gim.setMatrixAt(i, m);
        });
        gim.instanceMatrix.needsUpdate = true;
        scene.add(gim);
      });
    }

    // ---- big leafy bushes (gentle wind, no walker-push) ----
    if (bushSpots.length) {
      const bushMat = new THREE.MeshLambertMaterial({
        vertexColors: true, side: THREE.DoubleSide,
      });
      bushMat.onBeforeCompile = (shader) => {
        shader.uniforms.uTime = { value: 0 };
        shader.vertexShader = "uniform float uTime;\n" + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace(
          "#include <project_vertex>",
          [
            "vec4 mvPosition = vec4( transformed, 1.0 );",
            "#ifdef USE_INSTANCING",
            "  mvPosition = instanceMatrix * mvPosition;",
            "#endif",
            "float tipMask = clamp(position.y / 1.2, 0.0, 1.0);",
            "float ph = mvPosition.x * 0.4 + mvPosition.z * 0.4;",
            "mvPosition.x += sin(uTime * 1.3 + ph) * 0.09 * tipMask;",
            "mvPosition.z += cos(uTime * 1.05 + ph) * 0.07 * tipMask;",
            "mvPosition = modelViewMatrix * mvPosition;",
            "gl_Position = projectionMatrix * mvPosition;",
          ].join("\n")
        );
        bushUniforms = shader.uniforms;
      };
      const bim = new THREE.InstancedMesh(makeLeafBush(), bushMat, bushSpots.length);
      bim.castShadow = false; bim.receiveShadow = false;
      bim.frustumCulled = false;
      bim.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      bushSpots.forEach((b, i) => {
        pos.set(b.x, b.y, b.z);
        euler.set(0, b.rot, 0); quat.setFromEuler(euler);
        scl.set(b.s, b.s * (0.85 + Math.random() * 0.4), b.s);
        m.compose(pos, quat, scl);
        bim.setMatrixAt(i, m);
      });
      bim.instanceMatrix.needsUpdate = true;
      scene.add(bim);
    }

    // ---- rocks (two shapes) ----
    if (rockSpots.length) {
      const rockMat = new THREE.MeshLambertMaterial({ color: 0x8b877e });
      const geos = [makeRock(1), makeRock(2)];
      const byV = [[], []];
      rockSpots.forEach((r) => byV[r.v].push(r));
      byV.forEach((list, vi) => {
        if (!list.length) return;
        const rim = new THREE.InstancedMesh(geos[vi], rockMat, list.length);
        rim.castShadow = true; rim.receiveShadow = true;
        rim.frustumCulled = false;
        rim.instanceMatrix.setUsage(THREE.StaticDrawUsage);
        list.forEach((r, i) => {
          pos.set(r.x, r.y + r.s * 0.25, r.z);
          euler.set((Math.random() - 0.5) * 0.4, r.rot, (Math.random() - 0.5) * 0.4);
          quat.setFromEuler(euler);
          scl.set(r.s, r.s * (0.7 + Math.random() * 0.4), r.s);
          m.compose(pos, quat, scl);
          rim.setMatrixAt(i, m);
        });
        rim.instanceMatrix.needsUpdate = true;
        scene.add(rim);
      });
    }
  }

  // The whole forest, built from instanced ez-tree geometry (one InstancedMesh
  // per part per variant → a handful of draw calls for hundreds of real trees).
  // Returns false if the ez-tree bake isn't ready, so plantForest() can fall
  // back to its built-in cone trees and the site never breaks.
  function plantForestEZ() {
    const TG = window.TreeGen;
    if (!TG || !TG.baked || !TG.baked.length) return false;
    const THREE = T();

    // ---- collect placements: line BOTH sides of every trail segment ----
    // We walk each corridor and drop a few receding rows of trees on the left
    // and right, so the path is framed by forest. A soft ring around every
    // clearing closes off the glades. Hundreds of spots is fine — chunked
    // frustum-culling below keeps off-screen trees free.
    const spots = [];
    const STEP = 6.5;                       // spacing along the trail
    const ROW_GAP = 7;                      // spacing between receding rows
    const OFF0 = TRAIL_HALF + 2;            // first row sits just off the path
    const MAXOFF = TRAIL_HALF + FOREST_BAND * 0.6;

    // split baked variants into tall trees vs low bushes (underbrush filler)
    const treeVars = [], bushVars = [];
    TG.baked.forEach((v, i) => (v.kind === "bush" ? bushVars : treeVars).push(i));
    if (!treeVars.length) for (let i = 0; i < TG.baked.length; i++) treeVars.push(i);

    const inClearing = (x, z) => {
      for (let i = 0; i < clearings.length; i++) {
        const c = clearings[i];
        if (Math.hypot(x - c.x, z - c.z) < c.r + 1) return true;
      }
      return false;
    };
    // pool = variant indices to pick from, hMin/hMax = world height range
    const pushSpot = (x, z, pool, hMin, hMax) => {
      if (walkable(x, z) || inClearing(x, z)) return;
      spots.push({
        x, y: groundY(x, z), z,
        rot: Math.random() * Math.PI * 2,
        h: hMin + Math.random() * (hMax - hMin),
        v: pool[Math.floor(Math.random() * pool.length)],
      });
    };

    // ---- FILL the whole forest area on a grid (kills the open-field gaps) ----
    // Everything that isn't a trail or a glade becomes dense forest. The grid
    // is the base layer; the trail-edge + clearing-ring passes below just add
    // extra framing detail. Distance culling keeps far trees free at draw time.
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    clearings.forEach((c) => {
      minX = Math.min(minX, c.x - c.r); maxX = Math.max(maxX, c.x + c.r);
      minZ = Math.min(minZ, c.z - c.r); maxZ = Math.max(maxZ, c.z + c.r);
    });
    const pad = FOREST_BAND + 24;
    minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;
    const GS = 8.5;                          // grid spacing → tight canopy
    for (let x = minX; x <= maxX; x += GS) {
      for (let z = minZ; z <= maxZ; z += GS) {
        const jx = x + (Math.random() - 0.5) * GS * 0.8;
        const jz = z + (Math.random() - 0.5) * GS * 0.8;
        // mostly trees, with the occasional bush mixed into the understory
        if (bushVars.length && Math.random() < 0.18) {
          pushSpot(jx, jz, bushVars, 1.6, 3.4);
        } else {
          pushSpot(jx, jz, treeVars, 9, 15);
        }
      }
    }

    for (let si = 0; si < trailSegs.length; si++) {
      const s = trailSegs[si];
      const dx = s.bx - s.ax, dz = s.bz - s.az;
      const len = Math.hypot(dx, dz) || 1;
      const ux = dx / len, uz = dz / len;     // unit vector along the trail
      const nx = -uz, nz = ux;                // perpendicular (left side)
      for (let d = 0; d <= len; d += STEP) {
        const cx = s.ax + ux * d, cz = s.az + uz * d;
        for (let side = -1; side <= 1; side += 2) {
          // a low bush hugging the path edge, then receding rows of tall trees
          if (bushVars.length && Math.random() < 0.5) {
            const bo = TRAIL_HALF + 0.8 + Math.random() * 2.5;
            pushSpot(
              cx + nx * side * bo + (Math.random() - 0.5) * 2.5,
              cz + nz * side * bo + (Math.random() - 0.5) * 2.5,
              bushVars, 1.6, 3.4
            );
          }
          const rows = 2 + (Math.random() * 3 | 0);     // 2–4 rows deep
          for (let r = 0; r < rows; r++) {
            const off = OFF0 + r * ROW_GAP + (Math.random() - 0.5) * 4;
            if (off > MAXOFF) break;
            if (r >= 2 && Math.random() < 0.45) continue; // thin the far rows
            pushSpot(
              cx + nx * side * off + (Math.random() - 0.5) * 3.5,
              cz + nz * side * off + (Math.random() - 0.5) * 3.5,
              treeVars, 9, 15
            );
          }
        }
      }
    }

    // a soft ring of trees just outside every clearing edge
    clearings.forEach((c) => {
      const ring = Math.max(10, Math.floor(c.r * 0.8));
      for (let i = 0; i < ring; i++) {
        const a = (i / ring) * Math.PI * 2 + Math.random() * 0.3;
        const rr = c.r + 3 + Math.random() * 10;
        pushSpot(c.x + Math.cos(a) * rr, c.z + Math.sin(a) * rr, treeVars, 9, 15);
        // scatter a few bushes right at the glade edge too
        if (bushVars.length && Math.random() < 0.4) {
          const br = c.r + 1.5 + Math.random() * 3;
          pushSpot(c.x + Math.cos(a) * br, c.z + Math.sin(a) * br, bushVars, 1.6, 3.2);
        }
      }
    });

    if (!spots.length) return false;

    // Chunked frustum-culling means off-screen trees are free, so we can
    // afford a genuinely dense forest — only the chunks in view get drawn.
    const CAP = 12000;
    if (spots.length > CAP) {
      for (let i = spots.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        const t = spots[i]; spots[i] = spots[j]; spots[j] = t;
      }
      spots.length = CAP;
    }

    // ---- build one base geometry + material per variant (uploaded once) ----
    const res = TG.baked.map((v) => {
      const bark = bakedGeo(v.bark);
      const barkMat = new THREE.MeshLambertMaterial({ color: 0x6b4a32 });
      let leaf = null, leafMat = null;
      if (v.leaf) {
        leaf = bakedGeo(v.leaf);
        const map = bakedLeafTex(v);
        leafMat = new THREE.MeshLambertMaterial({
          color: map ? 0xffffff : 0x4f9a4a, map: map || null,
          // FrontSide (not DoubleSide) → each leaf quad rasterised once, not
          // twice; in a dense canopy the missing backfaces are never noticed.
          side: THREE.FrontSide,
          // alpha CUTOUT (not blending) → opaque pass, no sorting/overdraw
          transparent: false, alphaTest: map ? 0.5 : 0,
        });
      }
      return { v, bark, barkMat, leaf, leafMat };
    });

    // A geometry that SHARES the base buffers (single GPU upload) but carries
    // its OWN boundingSphere, so each chunk can be frustum-culled correctly.
    // (Plain InstancedMesh culling uses the base geometry's sphere at the
    // origin, which is why an un-chunked forest had to disable culling.)
    const chunkGeo = (base, sphere) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", base.getAttribute("position"));
      if (base.getAttribute("normal")) g.setAttribute("normal", base.getAttribute("normal"));
      if (base.getAttribute("uv")) g.setAttribute("uv", base.getAttribute("uv"));
      if (base.index) g.setIndex(base.index);
      g.boundingSphere = sphere;
      return g;
    };

    // ---- bucket spots into spatial chunks, keyed by (chunkX, chunkZ, variant) ----
    const CHUNK = 80;
    const chunks = new Map();
    spots.forEach((s) => {
      const key = Math.floor(s.x / CHUNK) + "," + Math.floor(s.z / CHUNK) + "," + s.v;
      let bucket = chunks.get(key);
      if (!bucket) { bucket = { v: s.v, list: [] }; chunks.set(key, bucket); }
      bucket.list.push(s);
    });

    const m = new THREE.Matrix4();
    const pos = new THREE.Vector3();
    const quat = new THREE.Quaternion();
    const scl = new THREE.Vector3();
    const euler = new THREE.Euler();

    // one InstancedMesh (per part) per chunk → Three culls whole off-screen
    // chunks for free, so total tree count barely affects the framerate.
    chunks.forEach((bucket) => {
      const r = res[bucket.v];
      const list = bucket.list;
      const n = list.length;

      // tight world-space bounds for this chunk (include the canopy height)
      let bx0 = Infinity, bx1 = -Infinity, bz0 = Infinity, bz1 = -Infinity,
          by0 = Infinity, by1 = -Infinity;
      list.forEach((s) => {
        bx0 = Math.min(bx0, s.x); bx1 = Math.max(bx1, s.x);
        bz0 = Math.min(bz0, s.z); bz1 = Math.max(bz1, s.z);
        by0 = Math.min(by0, s.y); by1 = Math.max(by1, s.y + s.h);
      });
      const center = new THREE.Vector3((bx0 + bx1) / 2, (by0 + by1) / 2, (bz0 + bz1) / 2);
      const radius = Math.hypot(bx1 - bx0, by1 - by0, bz1 - bz0) / 2 + 6;

      const barkIM = new THREE.InstancedMesh(
        chunkGeo(r.bark, new THREE.Sphere(center.clone(), radius)), r.barkMat, n
      );
      barkIM.castShadow = false; barkIM.receiveShadow = false;
      barkIM.frustumCulled = true;
      barkIM.instanceMatrix.setUsage(THREE.StaticDrawUsage);

      let leafIM = null;
      if (r.leaf) {
        leafIM = new THREE.InstancedMesh(
          chunkGeo(r.leaf, new THREE.Sphere(center.clone(), radius)), r.leafMat, n
        );
        leafIM.castShadow = false; leafIM.receiveShadow = false;
        leafIM.frustumCulled = true;
        leafIM.instanceMatrix.setUsage(THREE.StaticDrawUsage);
      }

      list.forEach((s, i) => {
        const sc = s.h / (r.v.height || 10);
        pos.set(s.x, s.y - (r.v.minY || 0) * sc, s.z);
        euler.set(0, s.rot, 0);
        quat.setFromEuler(euler);
        scl.setScalar(sc);
        m.compose(pos, quat, scl);
        barkIM.setMatrixAt(i, m);
        if (leafIM) leafIM.setMatrixAt(i, m);
      });

      barkIM.instanceMatrix.needsUpdate = true;
      scene.add(barkIM);
      forestChunks.push({ mesh: barkIM, cx: center.x, cz: center.z });
      if (leafIM) {
        leafIM.instanceMatrix.needsUpdate = true;
        scene.add(leafIM);
        forestChunks.push({ mesh: leafIM, cx: center.x, cz: center.z });
      }
    });

    return true;
  }

  // Rebuilds a baked ez-tree variant using r128 geometry + materials.
  function buildBakedTree(v) {
    const THREE = T();
    const grp = new THREE.Group();

    const mkGeo = (d) => bakedGeo(d);

    const bark = new THREE.Mesh(
      mkGeo(v.bark),
      new THREE.MeshLambertMaterial({ color: 0x6b4a32 })
    );
    bark.castShadow = false; bark.receiveShadow = false;
    grp.add(bark);

    if (v.leaf) {
      let map = null;
      if (v.leafTex) { try { map = new THREE.TextureLoader().load(v.leafTex); } catch (_) {} }
      const leaf = new THREE.Mesh(
        mkGeo(v.leaf),
        new THREE.MeshLambertMaterial({
          color: map ? 0xffffff : 0x4f9a4a,
          map: map || null,
          side: THREE.DoubleSide,
          transparent: false,
          alphaTest: map ? 0.5 : 0,
        })
      );
      leaf.castShadow = false; leaf.receiveShadow = false;
      grp.add(leaf);
    }
    return grp;
  }

  // Places a few tall feature trees at key glades. Silent no-op (falls back
  // to the built-in forest) when the ez-tree bake isn't available.
  function placeHeroTrees() {
    const TG = window.TreeGen;
    if (!TG || !TG.baked || !TG.baked.length) return;
    const startC = clearings.find((c) => c.theme === "start");
    const treasureC = clearings.find((c) => c.theme === "treasure");
    const feature = clearings.filter((c) => ["balloon", "garden", "cottage"].includes(c.theme));
    const list = [startC, treasureC, ...feature].filter(Boolean);
    const TARGET_H = 18;
    list.forEach((c, i) => {
      const v = TG.baked[i % TG.baked.length];
      if (!v) return;
      const ang = i * 2.399963; // golden angle — spread around the glades
      const r = c.r + 7;
      const x = c.x + Math.cos(ang) * r;
      const z = c.z + Math.sin(ang) * r;
      const s = TARGET_H / (v.height || 10);
      const tree = buildBakedTree(v);
      tree.scale.setScalar(s);
      tree.position.set(x, groundY(x, z) - (v.minY || 0) * s, z);
      tree.rotation.y = Math.random() * Math.PI * 2;
      scene.add(tree);
      heroTrees.push(tree);
      colliders.push({ x, z, r: 1.8 }); // solid trunk
    });
  }

  // Light "trees here and there" — a sparse scatter of individual baked trees
  // instead of the dense instanced forest. A few dozen real meshes are cheap
  // (a couple hundred draw calls) and keep walking buttery-smooth, while still
  // dressing the world with greenery. Silent no-op when the bake isn't ready.
  function scatterSparseTrees() {
    const TG = window.TreeGen;
    if (!TG || !TG.baked || !TG.baked.length) return;

    // prefer tall trees; fall back to whatever was baked
    const treeVars = TG.baked.filter((v) => v.kind !== "bush");
    const pool = treeVars.length ? treeVars : TG.baked;

    const inClearing = (x, z) => {
      for (let i = 0; i < clearings.length; i++) {
        const c = clearings[i];
        if (Math.hypot(x - c.x, z - c.z) < c.r + 4) return true;
      }
      return false;
    };
    const inWaterArea = (x, z) => {
      if (Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 3) return true;
      for (let i = 0; i < ponds.length; i++) {
        const p = ponds[i];
        if (Math.hypot(x - p.x, z - p.z) < p.r + 3) return true;
      }
      if (Math.hypot(x, z) > coastR(Math.atan2(z, x)) - 18) return true;   // off the island coast
      return false;
    };

    // forest band around all the glades
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    clearings.forEach((c) => {
      minX = Math.min(minX, c.x - c.r); maxX = Math.max(maxX, c.x + c.r);
      minZ = Math.min(minZ, c.z - c.r); maxZ = Math.max(maxZ, c.z + c.r);
    });
    const pad = FOREST_BAND + 20;
    minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;

    const placed = [];
    const TARGET = 105;         // total trees scattered across the whole map
    const MIN_GAP = 9;          // keep them spread out ("here and there")
    let tries = 0;
    while (placed.length < TARGET && tries < TARGET * 30) {
      tries++;
      const x = minX + Math.random() * (maxX - minX);
      const z = minZ + Math.random() * (maxZ - minZ);
      if (walkable(x, z) || inClearing(x, z) || inWaterArea(x, z)) continue;
      let tooClose = false;
      for (let i = 0; i < placed.length; i++) {
        if (Math.hypot(placed[i].x - x, placed[i].z - z) < MIN_GAP) { tooClose = true; break; }
      }
      if (tooClose) continue;

      const v = pool[Math.floor(Math.random() * pool.length)];
      const h = 10 + Math.random() * 5;
      const s = h / (v.height || 10);
      const tree = buildBakedTree(v);
      tree.scale.setScalar(s);
      tree.position.set(x, groundY(x, z) - (v.minY || 0) * s, z);
      tree.rotation.y = Math.random() * Math.PI * 2;
      scene.add(tree);
      heroTrees.push(tree);
      colliders.push({ x, z, r: 1.4 }); // bump into the trunk
      placed.push({ x, z });
    }
  }

  /* ---------- community buildings ---------- */
  // Shared material + geometry kit so every building draws from the same small
  // palette (cheap — a handful of materials feed the whole village).
  function getBuildKit() {
    const THREE = T();
    if (buildKit) return buildKit;
    const lam = (c, r = 0.85) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0 });
    buildKit = {
      walls: [0xe8d8b8, 0xd9c2a0, 0xcf9b7a, 0xb9c2a4, 0x9fb0c0, 0xf0e6d2, 0xb5654a, 0xc9a96a, 0xd7d2c8].map((c) => lam(c)),
      roofs: [0xa6492f, 0x4a5560, 0x3f5e3a, 0x6b4a32, 0x5a6b7a, 0x36363c, 0x7a3b2a].map((c) => lam(c, 0.9)),
      plinth: lam(0x6b6660, 0.95),
      door: lam(0x5a3a22, 0.7),
      trim: lam(0xf4ece0, 0.7),
      // window glass: dark blue with a soft glow so it reads as glass by day and
      // lit windows toward dusk
      glass: new THREE.MeshStandardMaterial({ color: 0x2a3b4a, roughness: 0.25, metalness: 0.1, emissive: 0x1b2a38, emissiveIntensity: 0.5 }),
      winGeo: new THREE.BoxGeometry(1, 1, 0.12),
      doorGeo: new THREE.BoxGeometry(1.15, 2.1, 0.18),
    };
    return buildKit;
  }

  // A gable (pitched) roof as proper geometry: a triangular prism with the ridge
  // running along the z axis. Base sits at y=0, apex at y=h.
  function makeGableRoof(w, d, h) {
    const THREE = T();
    const hw = w / 2, hd = d / 2;
    const v = [
      -hw, 0, -hd, hw, 0, -hd, hw, 0, hd, -hw, 0, hd, // base 0..3
      0, h, -hd, 0, h, hd,                              // ridge 4,5
    ];
    const idx = [
      1, 2, 5, 1, 5, 4,   // right slope
      3, 0, 4, 3, 4, 5,   // left slope
      0, 1, 4,            // gable end (front)
      2, 3, 5,            // gable end (back)
    ];
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(v, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  // Build one multi-storey building from proper box / prism / cone geometry.
  // Returns { group, r, bw, bd }. Local origin is the ground-floor centre; +z is
  // the front (where the door + the entrance windows go). The whole glass facade
  // is ONE InstancedMesh so a fully-windowed tower is a single draw call.
  function makeBuilding(type) {
    const THREE = T();
    const kit = getBuildKit();
    const rnd = (a, b) => a + Math.random() * (b - a);

    // per-type silhouette parameters
    const CFG = {
      cottage:   { w: [6, 7],    d: [6, 8],    stories: 1,      story: 3.0, roof: "gable", roofH: [2.4, 3.0], chimney: true },
      house:     { w: [6, 8],    d: [7, 9],    stories: 2,      story: 3.0, roof: "gable", roofH: [2.6, 3.4], chimney: true },
      townhouse: { w: [5, 6.5],  d: [6, 7.5],  stories: 3,      story: 3.0, roof: "flat",  bands: true },
      apartment: { w: [8, 11],   d: [7, 9],    stories: [4, 5], story: 3.0, roof: "flat",  bands: true, rooftop: true },
      tower:     { w: [5, 6],    d: [5, 6],    stories: [5, 6], story: 2.9, roof: "hip",   roofH: [3.0, 4.0], bands: true },
      shop:      { w: [7, 9],    d: [6, 7.5],  stories: 2,      story: 3.2, roof: "gable", roofH: [2.0, 2.6], awning: true },
    }[type] || CFG_house_fallback();
    function CFG_house_fallback() { return { w: [6, 8], d: [7, 9], stories: 2, story: 3.0, roof: "gable", roofH: [2.6, 3.4] }; }

    const bw = rnd(CFG.w[0], CFG.w[1]);
    const bd = rnd(CFG.d[0], CFG.d[1]);
    const stories = Array.isArray(CFG.stories)
      ? CFG.stories[0] + Math.floor(Math.random() * (CFG.stories[1] - CFG.stories[0] + 1))
      : CFG.stories;
    const story = CFG.story;
    const H = stories * story;
    const grp = new THREE.Group();
    const wallMat = kit.walls[(Math.random() * kit.walls.length) | 0];
    const roofMat = kit.roofs[(Math.random() * kit.roofs.length) | 0];

    // foundation plinth — sunk a little so the house sits cleanly on slopes
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.5, 1.1, bd + 0.5), kit.plinth);
    plinth.position.y = -0.05; grp.add(plinth);

    // main body
    const body = new THREE.Mesh(new THREE.BoxGeometry(bw, H, bd), wallMat);
    body.position.y = H / 2; grp.add(body);

    // floor bands between storeys (reads as a real multi-storey building)
    if (CFG.bands) {
      for (let s = 1; s < stories; s++) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.16, 0.18, bd + 0.16), kit.trim);
        band.position.y = s * story; grp.add(band);
      }
    }

    // windows: a grid per wall, one row per storey, as a single InstancedMesh
    const dummy = new THREE.Object3D();
    const mats = [];
    const winW = 0.95, winH = 1.35;
    const placeWall = (axis, sign, wallLen) => {
      const usable = wallLen - 1.6;
      if (usable < 1) return;
      const cols = Math.max(1, Math.floor(usable / 2.0));
      for (let s = 0; s < stories; s++) {
        const cy = s * story + story * 0.5;
        for (let cI = 0; cI < cols; cI++) {
          const t = cols === 1 ? 0.5 : cI / (cols - 1);
          const along = (t - 0.5) * usable;
          // leave a gap for the front door on the ground floor
          if (sign > 0 && axis === "z" && s === 0 && Math.abs(along) < 1.2) continue;
          dummy.position.set(0, 0, 0); dummy.rotation.set(0, 0, 0);
          if (axis === "z") {
            dummy.position.set(along, cy, sign * (bd / 2 + 0.07));
            dummy.rotation.y = sign > 0 ? 0 : Math.PI;
          } else {
            dummy.position.set(sign * (bw / 2 + 0.07), cy, along);
            dummy.rotation.y = sign > 0 ? Math.PI / 2 : -Math.PI / 2;
          }
          dummy.scale.set(winW, winH, 1);
          dummy.updateMatrix();
          mats.push(dummy.matrix.clone());
        }
      }
    };
    placeWall("z", 1, bw); placeWall("z", -1, bw);
    placeWall("x", 1, bd); placeWall("x", -1, bd);
    if (mats.length) {
      const wim = new THREE.InstancedMesh(kit.winGeo, kit.glass, mats.length);
      for (let i = 0; i < mats.length; i++) wim.setMatrixAt(i, mats[i]);
      wim.instanceMatrix.needsUpdate = true;
      wim.castShadow = false; wim.receiveShadow = false; wim.frustumCulled = false;
      grp.add(wim);
    }

    // front door
    const door = new THREE.Mesh(kit.doorGeo, kit.door);
    door.position.set(0, 1.05, bd / 2 + 0.04); grp.add(door);

    // roof
    if (CFG.roof === "gable") {
      const rh = rnd(CFG.roofH[0], CFG.roofH[1]);
      const roof = new THREE.Mesh(makeGableRoof(bw + 0.7, bd + 0.7, rh), roofMat);
      roof.material.side = THREE.DoubleSide;
      roof.position.y = H; grp.add(roof);
    } else if (CFG.roof === "hip") {
      const rh = rnd(CFG.roofH[0], CFG.roofH[1]);
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.hypot(bw, bd) / 2 + 0.3, rh, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.position.y = H + rh / 2; grp.add(roof);
    } else { // flat roof with a parapet
      const slab = new THREE.Mesh(new THREE.BoxGeometry(bw + 0.4, 0.3, bd + 0.4), roofMat);
      slab.position.y = H + 0.15; grp.add(slab);
      const pH = 0.7;
      const rims = [
        [bw + 0.4, pH, 0.25, 0, bd / 2 + 0.2],
        [bw + 0.4, pH, 0.25, 0, -(bd / 2 + 0.2)],
        [0.25, pH, bd + 0.4, bw / 2 + 0.2, 0],
        [0.25, pH, bd + 0.4, -(bw / 2 + 0.2), 0],
      ];
      rims.forEach(([rw, rhh, rd, px, pz]) => {
        const rim = new THREE.Mesh(new THREE.BoxGeometry(rw, rhh, rd), kit.trim);
        rim.position.set(px, H + 0.45, pz); grp.add(rim);
      });
      if (CFG.rooftop) { // a little rooftop stairwell box
        const hut = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.8, 2.4), wallMat);
        hut.position.set(rnd(-bw * 0.18, bw * 0.18), H + 0.9, rnd(-bd * 0.18, bd * 0.18));
        grp.add(hut);
      }
    }

    // chimney
    if (CFG.chimney) {
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.8, 0.7), kit.plinth);
      ch.position.set(bw * 0.28, H + 1.1, -bd * 0.18); grp.add(ch);
    }

    // shopfront awning
    if (CFG.awning) {
      const aw = new THREE.Mesh(new THREE.BoxGeometry(bw * 0.92, 0.16, 1.6), kit.roofs[(Math.random() * kit.roofs.length) | 0]);
      aw.position.set(0, story - 0.3, bd / 2 + 0.8);
      aw.rotation.x = 0.32; grp.add(aw);
    }

    grp.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    return { group: grp, r: Math.hypot(bw, bd) / 2, bw, bd };
  }

  // friendly community names, one per glade theme — shown on a signpost at the
  // entrance so each hunt reads as arriving in its own little town.
  const COMMUNITY_NAMES = {
    start: "Heartwell",
    balloon: "Festival Heights",
    cottage: "Hearthwood",
    lake: "Lakeside",
    concert: "Harmony Square",
    garden: "Rosewood Gardens",
    campfire: "Ember Hollow",
    gifts: "Giftford",
    treasure: "Treasure Cove",
  };

  // A wooden "Welcome to ___" signpost: two posts + a board carrying the town
  // name. Placed beside the trail where it enters a glade. faceAng turns the
  // board to face the incoming path.
  function makeCommunitySign(x, z, name, faceAng) {
    const THREE = T();
    const grp = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2f, roughness: 0.9 });
    const postGeo = new THREE.CylinderGeometry(0.12, 0.14, 2.7, 7);
    for (const sx of [-1.9, 1.9]) {
      const p = new THREE.Mesh(postGeo, wood);
      p.position.set(sx, 1.35, 0); grp.add(p);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.18, 0.3, 7), wood);
      cap.position.set(sx, 2.78, 0); grp.add(cap);
    }
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(4.8, 1.4, 0.18),
      new THREE.MeshStandardMaterial({ color: 0x5a3c24, roughness: 0.85 })
    );
    board.position.set(0, 2.2, 0); grp.add(board);
    // Name painted on a wide-aspect canvas (so the text isn't stretched) and
    // mapped onto a thin plane on the board's front face — reads clean & big.
    const cw = 1024, ch = 300;
    const cv = document.createElement("canvas");
    cv.width = cw; cv.height = ch;
    const cx = cv.getContext("2d");
    cx.fillStyle = "#f4e7cf";                       // cream plaque
    const rr = 34;
    cx.beginPath();
    cx.moveTo(rr, 0); cx.arcTo(cw, 0, cw, ch, rr);
    cx.arcTo(cw, ch, 0, ch, rr); cx.arcTo(0, ch, 0, 0, rr);
    cx.arcTo(0, 0, cw, 0, rr); cx.closePath(); cx.fill();
    cx.lineWidth = 14; cx.strokeStyle = "#7a5230"; cx.stroke();   // wood border
    let fs = 150;                                    // shrink to fit long names
    cx.textAlign = "center"; cx.textBaseline = "middle";
    do {
      cx.font = `700 ${fs}px Poppins, Georgia, serif`;
      if (cx.measureText(name).width <= cw - 90) break;
      fs -= 6;
    } while (fs > 40);
    cx.fillStyle = "#3a2614";
    cx.fillText(name, cw / 2, ch / 2 + 6);
    const tex = new THREE.CanvasTexture(cv);
    tex.minFilter = THREE.LinearFilter;
    tex.anisotropy = 8;
    const plate = new THREE.Mesh(
      new THREE.PlaneGeometry(4.5, 1.18),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true })
    );
    plate.position.set(0, 2.2, 0.1); grp.add(plate);
    grp.traverse((o) => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; } });
    grp.position.set(x, groundY(x, z), z);
    grp.rotation.y = faceAng;
    scene.add(grp);
    buildings.push(grp);                       // distance-culled like the houses
    addCollider(x - 1.9 * Math.cos(faceAng), z + 1.9 * Math.sin(faceAng), 0.5);
    addCollider(x + 1.9 * Math.cos(faceAng), z - 1.9 * Math.sin(faceAng), 0.5);
    return grp;
  }

  // Scatter little communities of buildings "here and there": a few neat village
  // clusters (two rows facing a street) set back from the trails, plus a handful
  // of standalone houses dotted around the forest. All kept off trails, glades,
  // water and each other, with collision so the explorer walks around them.
  function scatterBuildings() {
    const THREE = T();
    if (!trailSegs.length) return;
    getBuildKit();

    const inClearing = (x, z, pad) => {
      for (let i = 0; i < clearings.length; i++) {
        const c = clearings[i];
        if (Math.hypot(x - c.x, z - c.z) < c.r + pad) return true;
      }
      return false;
    };
    const inWaterArea = (x, z) => {
      if (LAKE && Math.hypot(x - LAKE.x, z - LAKE.z) < LAKE.r + 4) return true;
      for (let i = 0; i < ponds.length; i++) {
        const p = ponds[i];
        if (Math.hypot(x - p.x, z - p.z) < p.r + 4) return true;
      }
      if (Math.hypot(x, z) > coastR(Math.atan2(z, x)) - 22) return true;
      return false;
    };

    // forest-band bounds around all the glades
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    clearings.forEach((c) => {
      minX = Math.min(minX, c.x - c.r); maxX = Math.max(maxX, c.x + c.r);
      minZ = Math.min(minZ, c.z - c.r); maxZ = Math.max(maxZ, c.z + c.r);
    });
    const pad = FOREST_BAND + 28;
    minX -= pad; maxX += pad; minZ -= pad; maxZ += pad;

    const types = ["cottage", "house", "townhouse", "apartment", "tower", "shop"];
    const placedBuildings = [];

    // try to drop one building at (x,z) facing `face`; returns true on success
    const placeOne = (x, z, face, type) => {
      if (Math.abs(x) > MAPW / 2 - 30 || Math.abs(z) > MAPD / 2 - 30) return false;
      if (inWaterArea(x, z)) return false;
      const b = makeBuilding(type);
      const r = b.r;
      for (let i = 0; i < clearings.length; i++) {
        const c = clearings[i];
        if (Math.hypot(c.x - x, c.z - z) < c.r + r + 2) return false;
      }
      if (distToTrails(x, z) < TRAIL_HALF + r + 1.5) return false;
      for (let i = 0; i < placedBuildings.length; i++) {
        const pb = placedBuildings[i];
        if (Math.hypot(pb.x - x, pb.z - z) < pb.r + r + 2.5) return false;
      }
      b.group.position.set(x, groundY(x, z), z);
      b.group.rotation.y = face;
      scene.add(b.group);
      buildings.push(b.group);
      addCollider(x, z, Math.min(b.bw, b.bd) / 2 + 0.5);
      placedBuildings.push({ x, z, r });
      return true;
    };

    // ── a PROPER COMMUNITY ringing each glade ──
    // Every hunt arrives in its own little named town: a ring of houses around
    // the glade, doors facing inward, with a "Welcome to ___" signpost at the
    // trail entrance. Buildings near the path or water are skipped by placeOne,
    // so the gap where the trail enters stays open naturally.
    clearings.forEach((c) => {
      const name = COMMUNITY_NAMES[c.theme];
      if (!name) return;
      const ringR = c.r + 10;
      const circ = 2 * Math.PI * ringR;
      const n = Math.max(7, Math.min(12, Math.floor(circ / 11)));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.14;
        const rr = ringR + Math.random() * 3;            // only push OUTWARD, never into the glade
        const x = c.x + Math.cos(a) * rr;
        const z = c.z + Math.sin(a) * rr;
        const face = Math.atan2(c.x - x, c.z - z);       // door faces the glade
        const type = types[(Math.random() * types.length) | 0];
        placeOne(x, z, face, type);
      }
      // find where a trail meets the glade and stand the sign just beside it
      let bestA = 0, bestD = Infinity;
      for (let i = 0; i < 72; i++) {
        const a = (i / 72) * Math.PI * 2;
        const d = distToTrails(c.x + Math.cos(a) * (c.r + 2), c.z + Math.sin(a) * (c.r + 2));
        if (d < bestD) { bestD = d; bestA = a; }
      }
      const sA = bestA + 0.3;                             // a step to the side of the path
      const sx = c.x + Math.cos(sA) * (c.r + 2.5);
      const sz = c.z + Math.sin(sA) * (c.r + 2.5);
      const faceOut = Math.atan2(sx - c.x, sz - c.z);     // board faces the incoming path
      makeCommunitySign(sx, sz, name, faceOut);
    });

    // ── a few standalone buildings dotted "here and there" ──
    let made = 0, t2 = 0;
    while (made < 8 && t2 < 300) {
      t2++;
      const x = minX + Math.random() * (maxX - minX);
      const z = minZ + Math.random() * (maxZ - minZ);
      if (inClearing(x, z, 12) || inWaterArea(x, z)) continue;
      if (distToTrails(x, z) < TRAIL_HALF + 7) continue;
      if (placedBuildings.some((pb) => Math.hypot(pb.x - x, pb.z - z) < pb.r + 20)) continue;
      const type = types[(Math.random() * types.length) | 0];
      if (placeOne(x, z, Math.random() * Math.PI * 2, type)) made++;
    }
  }

  /* ---------- footprints ---------- */
  function dropFoot(from, to) {
    const THREE = T();
    if (!foot.box) { foot.box = new THREE.Group(); scene.add(foot.box); }
    const dir = new THREE.Vector3().subVectors(to, from);
    const ang = Math.atan2(dir.x, dir.z);
    const perp = new THREE.Vector3(Math.cos(ang), 0, -Math.sin(ang)).multiplyScalar(0.35 * foot.side);
    foot.side *= -1;
    const mid = new THREE.Vector3().addVectors(from, to).multiplyScalar(0.5).add(perp);
    const fp = new THREE.Mesh(
      new THREE.CircleGeometry(0.22, 8),
      new THREE.MeshBasicMaterial({ color: 0x2c1a12, transparent: true, opacity: 0.5, depthWrite: false })
    );
    fp.rotation.x = -Math.PI / 2;
    fp.position.set(mid.x, groundY(mid.x, mid.z) + 0.16, mid.z);
    fp.userData.life = 1;          // fades out over time
    foot.box.add(fp);
    foot.items.push(fp);
    while (foot.items.length > 10) { const old = foot.items.shift(); foot.box.remove(old); }
  }

  /* ---------- proximity ---------- */
  function evalTarget() {
    if (!player) return;
    const p = player.position;
    let near = null, best = Infinity;
    spots.forEach((s) => {
      const d = Math.hypot(s.pos.x - p.x, s.pos.z - p.z);
      const isNear = d < NEAR;
      s.label.material.opacity = isNear ? 1 : 0;
      s.ring.material.emissiveIntensity = isNear ? 1.6 : 0.7;
      s.group.userData.near = isNear;
      if (isNear && d < best) { best = d; near = s; }
    });
    // pop open a dead-end gift box when she wanders up to it
    notes.forEach((gift) => {
      const d = Math.hypot(gift.pos.x - p.x, gift.pos.z - p.z);
      if (gift.state === "closed" && d < NEAR + 2.2) openGift(gift);
    });
    const cd = chest ? Math.hypot(chest.position.x - p.x, chest.position.z - p.z) : 999;
    const chestNear = cd < NEAR + 1;
    if (chest) chest.userData.near = chestNear;

    let t = null;
    if (chestNear && allFound) t = { type: "chest" };
    else if (near) t = { type: "spot", sec: near.sec };
    const changed = JSON.stringify(t) !== JSON.stringify(target);
    target = t;
    if (changed && opts && opts.onTarget) opts.onTarget(t);
  }

  /* ---------- animation loop ---------- */
  function tick() {
    raf = requestAnimationFrame(tick);
    update(clock.getDelta(), clock.elapsedTime);
    // refresh shadows every other frame — the sun follows the player so they do
    // need updating, but re-rendering the scene from the light every frame is a
    // big cost. Every 2nd frame halves it with no visible difference.
    shadowFrame ^= 1;
    renderer.shadowMap.needsUpdate = shadowFrame === 0;
    renderer.render(scene, camera);
  }

  function update(dt, t) {
    if (dt > 0.05) dt = 0.05;       // clamp big gaps (tab refocus) — no tunneling

    // birds
    birds.forEach((b) => {
      const u = b.userData;
      u.a += u.sp * dt;
      const x = u.cx + Math.cos(u.a) * u.r;
      const z = u.cz + Math.sin(u.a) * u.r;
      b.position.set(x, u.h + Math.sin(t * 1.5 + u.flap) * 0.6, z);
      b.rotation.y = -u.a + Math.PI / 2;
      const flap = Math.sin(t * 9 + u.flap) * 0.6;
      u.lw.rotation.x = flap; u.rw.rotation.x = flap;
    });

    // land animals wander, hop & trot
    if (animals.length) {
      const cx = camera ? camera.position.x : 0, cz = camera ? camera.position.z : 0;
      const ACULL2 = 150 * 150;
      // advance every deer-herd leader along its own looping path once a frame
      for (let h = 0; h < herds.length; h++) {
        const H = herds[h];
        if (H.path.length < 2) { H._lead = null; continue; }
        const P = H.path;
        let a0 = P[H.i], b0 = P[(H.i + 1) % P.length];
        let segLen = Math.hypot(b0.x - a0.x, b0.z - a0.z) || 1;
        H.f += (H.speed * dt) / segLen;
        let guard = 0;
        while (H.f >= 1 && guard < P.length) { H.f -= 1; H.i = (H.i + 1) % P.length; guard++; }
        const a1 = P[H.i], b1 = P[(H.i + 1) % P.length];
        const lx = a1.x + (b1.x - a1.x) * H.f;
        const lz = a1.z + (b1.z - a1.z) * H.f;
        const head = Math.atan2(b1.x - a1.x, b1.z - a1.z);
        H._lead = { lx, lz, head, cosH: Math.cos(head), sinH: Math.sin(head) };
      }
      for (let i = 0; i < animals.length; i++) {
        const a = animals[i];
        const dx = a.position.x - cx, dz = a.position.z - cz;
        a.visible = (dx * dx + dz * dz) < ACULL2;
        const u = a.userData;

        // ── herd deer: stay in formation and follow the leader along the path ──
        const lead = u.herd && u.h ? u.h._lead : null;
        if (lead) {
          const tx = lead.lx + u.ox * lead.cosH + u.oz * lead.sinH;
          const tz = lead.lz - u.ox * lead.sinH + u.oz * lead.cosH;
          const px0 = a.position.x, pz0 = a.position.z;
          const k = 1 - Math.exp(-u.follow * dt);          // smooth ease to its slot
          a.position.x += (tx - px0) * k;
          a.position.z += (tz - pz0) * k;
          const mvx = a.position.x - px0, mvz = a.position.z - pz0;
          const stepLen = Math.hypot(mvx, mvz);
          if (stepLen > 1e-4) {
            const want = Math.atan2(mvx, mvz);
            let d = want - a.rotation.y;
            while (d > Math.PI) d -= Math.PI * 2;
            while (d < -Math.PI) d += Math.PI * 2;
            a.rotation.y += d * Math.min(1, dt * 6);
          }
          const sc = u.scale || 1;
          u.gait += (stepLen / sc) * 3.0;
          const gy = groundY(a.position.x, a.position.z);
          const L = u.legs;
          const sw = Math.sin(u.gait) * 0.5;
          if (stepLen > 0.002) {
            a.position.y = gy + Math.abs(Math.sin(u.gait * 2)) * 0.03 * sc;
            if (L && L.length === 4) {
              L[0].rotation.x = sw; L[3].rotation.x = sw;
              L[1].rotation.x = -sw; L[2].rotation.x = -sw;
            }
          } else {
            a.position.y = gy;
            if (L) for (let q = 0; q < L.length; q++) L[q].rotation.x *= 0.82;
          }
          continue;
        }

        if (!a.visible) continue;                  // skip far-away critters
        // occasionally pause to graze, or pick a new heading
        u.t += dt;
        if (u.pause > 0) {
          u.pause -= dt;
        } else if (u.t > u.turnAt) {
          u.t = 0; u.turnAt = 1.5 + Math.random() * 3;
          if (Math.random() < 0.3) u.pause = 0.8 + Math.random() * 1.6;   // stop & nibble
          else u.dir += (Math.random() - 0.5) * 1.6;
        }
        const moving = u.pause <= 0;
        let stepLen = 0;
        if (moving) {
          const step = u.speed * dt;
          const nx = a.position.x + Math.sin(u.dir) * step;
          const nz = a.position.z + Math.cos(u.dir) * step;
          // turn back if straying too far from home
          if (Math.hypot(nx - u.hx, nz - u.hz) > u.range) {
            u.dir = Math.atan2(u.hx - a.position.x, u.hz - a.position.z); // head home
          } else {
            a.position.x = nx; a.position.z = nz;
            stepLen = step;
          }
          // smooth turn toward heading
          let d = u.dir - a.rotation.y;
          while (d > Math.PI) d -= Math.PI * 2;
          while (d < -Math.PI) d += Math.PI * 2;
          a.rotation.y += d * Math.min(1, dt * 6);
        }
        // advance the gait by the DISTANCE actually walked (scaled by leg length)
        // so the legs swing in step with motion — slow when ambling, still when
        // stopped — instead of a fixed, too-fast clock.
        const sc = u.scale || 1;
        u.gait += (stepLen / sc) * 3.0;
        const gy = groundY(a.position.x, a.position.z);
        if (u.kind === "rabbit") {
          const hop = stepLen > 0 ? Math.abs(Math.sin(u.gait)) : 0;
          a.position.y = gy + hop * 0.3 * sc;
        } else {
          const L = u.legs;
          const sw = Math.sin(u.gait) * 0.5;               // leg swing tied to stride
          if (stepLen > 0) {
            a.position.y = gy + Math.abs(Math.sin(u.gait * 2)) * 0.03 * sc;  // gentle body bob in step
            if (L && L.length === 4) {
              L[0].rotation.x = sw; L[3].rotation.x = sw;   // diagonal pairs
              L[1].rotation.x = -sw; L[2].rotation.x = -sw;
            }
          } else {
            a.position.y = gy;
            if (L) for (let k = 0; k < L.length; k++) L[k].rotation.x *= 0.82;  // settle to a stand
          }
        }
      }

      // ── proximity calls: the nearest animal "greets" you when you walk up to
      // it, then calls again now and then while you linger (one voice at a time
      // so a whole herd doesn't shout at once). ──
      if (player) {
        sfxTimer -= dt;
        const NEAR = 8;                          // how close before an animal calls
        const px = player.position.x, pz = player.position.z;
        let near = null, nd2 = NEAR * NEAR;
        for (let i = 0; i < animals.length; i++) {
          const ddx = animals[i].position.x - px, ddz = animals[i].position.z - pz;
          const d2 = ddx * ddx + ddz * ddz;
          if (d2 < nd2) { nd2 = d2; near = animals[i]; }
        }
        if (near && sfxTimer <= 0) {
          // louder the closer you are: full volume up close, fading to silence
          // at the edge of the trigger radius.
          const vol = Math.max(0.12, Math.min(1, 1 - Math.sqrt(nd2) / NEAR));
          animalSound(near.userData.kind, vol);
          sfxTimer = 2.6 + Math.random() * 2.4;  // pause before the next call
        }
      }
    }

    // ── ambient ocean waves: swell as you near the lake/ponds/shore, fade away
    // as you wander inland (volume scales with how far you are from the water) ──
    if (player) updateBeachAmbient(player.position.x, player.position.z);

    // tree sway (leaning harder while a wind gust blows through)
    const gust = wind ? wind.gust : 0;
    sways.forEach((s, i) => {
      const base = Math.sin(t * (1.1 + gust * 1.6) + i) * (0.03 + gust * 0.05);
      s.rotation.z = base + gust * 0.14;   // steady lean in the gust direction
    });

    // grass wind + bend-away-from-walker (uniforms feed the vertex shader)
    if (grassUniforms) {
      grassUniforms.uTime.value = t;
      if (player) grassUniforms.uPlayer.value.copy(player.position);
    }
    if (bushUniforms) bushUniforms.uTime.value = t;

    // stars twinkle: each glows in and out on its own random phase/speed
    if (stars && stars.visible && stars.userData.twinkle) {
      const tw = stars.userData.twinkle;
      const c = stars.geometry.attributes.color;
      for (let i = 0; i < tw.n; i++) {
        // brightness oscillates 0.35..1.0 (never fully off) at each star's rate
        const b = 0.675 + 0.325 * Math.sin(t * tw.speed[i] + tw.phase[i]);
        c.array[i * 3] = tw.tint[i * 3] * b;
        c.array[i * 3 + 1] = tw.tint[i * 3 + 1] * b;
        c.array[i * 3 + 2] = tw.tint[i * 3 + 2] * b;
      }
      c.needsUpdate = true;
    }

    // random rain / snow weather, cycled ~once a minute
    updateWeather(dt, t);

    // occasional wind gusts sweeping leaves toward the explorer
    updateWind(dt, t);

    // garden fountains: bob the central jet and arc spray droplets up & down,
    // with a gentle shimmer on the water pools.
    for (let i = 0; i < fountains.length; i++) {
      const F = fountains[i];
      F.jet.scale.y = 1 + Math.sin(t * 3.2) * 0.18;
      F.jet.position.y = F.jetBaseY + Math.sin(t * 3.2) * 0.12;
      for (const d of F.drops) {
        const u = d.userData;
        const ph = (t * u.sp + u.ph) % (Math.PI * 2);
        const rise = Math.sin(ph);                       // 0..1..0 arc
        const r = 0.2 + (1 - rise) * 1.1;                // spreads as it falls
        d.position.set(Math.cos(u.a) * r, 3.3 + rise * u.reach, Math.sin(u.a) * r);
        d.material.opacity = 0.35 + rise * 0.4;
      }
      const sh = 1 + Math.sin(t * 2.0) * 0.04;
      for (const p of F.pools) p.material.emissiveIntensity = 0.18 + 0.12 * (0.5 + 0.5 * Math.sin(t * 2.0));
      F.pools[0].scale.x = sh; F.pools[0].scale.z = sh;
    }

    // garden string lights chase/blink — a lit band travels in a fixed direction
    // (around the ring + outward along the maypole strings) for a festive effect.
    // Only animated at night when the bulbs are actually glowing.
    if (night && chaseBulbs.length) {
      const speed = 0.4;          // chase cycles per second
      const band = 0.3;           // fraction of the run lit at any moment
      for (let i = 0; i < chaseBulbs.length; i++) {
        const b = chaseBulbs[i];
        let f = b.phase - t * speed;
        f -= Math.floor(f);                              // 0..1 travelling
        const lit = f < band ? Math.sin((f / band) * Math.PI) : 0; // soft on/off
        b.mat.emissiveIntensity = b.dim + (b.base - b.dim) * lit;
      }
    }

    // balloons bob & drift
    balloons.forEach((b, i) => {
      const u = b.userData;
      const amp = u.amp !== undefined ? u.amp : 0.35;
      let y = u.base + Math.sin(t * 1.3 + u.ph) * amp;
      if (u.minY !== undefined && y < u.minY) y = u.minY; // never sink underground
      b.position.y = y;
      b.parent.rotation.z = Math.sin(t * 0.8 + i) * 0.04;
    });

    // dead-end gift boxes: idle bob, lid pop, note/bomb burst
    updateGifts(dt, t);

    // stars twinkle at night
    if (stars && stars.visible) {
      stars.material.opacity = 0.7 + Math.sin(t * 2.5) * 0.25;
      stars.rotation.y += dt * 0.01;
    }

    // name constellation: stars align to spell a name, rotating each minute
    updateNameConstellation(dt, t);

    // footprints fade out and retire quickly
    for (let i = foot.items.length - 1; i >= 0; i--) {
      const fp = foot.items[i];
      fp.userData.life -= dt * 0.5;   // ~2s lifetime
      if (fp.userData.life <= 0) {
        foot.box.remove(fp); foot.items.splice(i, 1);
      } else {
        fp.material.opacity = Math.min(0.5, fp.userData.life * 0.5);
      }
    }

    // gentle lake + pond shimmer + shore waves lapping in
    for (let i = 0; i < waterAnims.length; i++) {
      const w = waterAnims[i];
      w.mesh.position.y = w.base + Math.sin(t * 1.4 + w.ph) * 0.05;
      w.mesh.material.emissiveIntensity = 0.3 + Math.sin(t * 0.8 + w.ph) * 0.08;
      // a wave rolls toward shore: each foam ring swells outward then fades on
      // a ~2.5s loop (staggered between the two rings) so the edge looks like
      // it's gently lapping with little waves rolling in.
      const wave = (foam, off) => {
        if (!foam) return;
        const ph = (t * 0.4 + w.ph + off) % 1;       // 0→1 wave cycle
        const s = 0.94 + ph * 0.1;                   // expand toward the shore
        foam.scale.set(s, s, 1);
        foam.material.opacity = 0.7 * (1 - ph) * (1 - ph) + 0.08;
      };
      wave(w.foam, 0);
      wave(w.foam2, 0.5);
    }

    // outer ocean: foam rings roll IN toward the island shore (they shrink from
    // just offshore down to the waterline, then fade) so the coast is always
    // lapped by little incoming waves.
    if (oceanAnim) {
      const roll = (foam, off) => {
        if (!foam) return;
        const ph = (t * 0.35 + oceanAnim.ph + off) % 1;  // 0→1 wave cycle
        const s = 1.012 - ph * 0.012;                    // creep inward to shore
        foam.scale.set(s, s, 1);
        foam.material.opacity = 0.5 * (1 - ph) * (1 - ph) + 0.05;
      };
      roll(oceanAnim.foam, 0);
      roll(oceanAnim.foam2, 0.5);
    }

    // spot ring spin + bob
    spots.forEach((s) => {
      s.ring.rotation.z += dt * (s.group.userData.near ? 2.2 : 0.6);
      s.sign.position.y = 3.0 + Math.sin(t * 2 + s.pos.x) * 0.12;
    });
    if (chest) {
      chest.userData.glow.position.y = 3.4 + Math.sin(t * 2) * 0.15;
      chest.userData.glow.visible = allFound;
    }

    // player smooth move + walk animation
    if (player) {
      const u = player.userData;

      // ---- continuous locomotion from held keys (buttery smooth) ----
      const turn = (input.left ? 1 : 0) - (input.right ? 1 : 0);
      if (turn) u.faceTo += turn * TURN_RATE * dt;
      const fb = (input.fwd ? 1 : 0) - (input.back ? 1 : 0);
      if (fb) {
        const stepped = advanceGoal(fb * MOVE_RATE * dt);
        if (stepped) {
          u.moving = Math.max(u.moving, 0.1);
          // lay footprints at a fixed spacing instead of every frame
          footAcc += Math.abs(MOVE_RATE * dt);
          if (footAcc >= 1.3) {
            footAcc = 0;
            if (lastFoot) dropFoot(lastFoot, u.goal);
            lastFoot = u.goal.clone();
          }
        }
      } else {
        lastFoot = null; footAcc = 0;
      }

      // Frame-rate-INDEPENDENT smoothing (Bruno-Simon principle): an
      // exponential approach `1 - e^(-k·dt)` eases identically at 30 or 144 fps
      // and never overshoots, unlike a raw `dt · k` factor.
      const ease = 1 - Math.exp(-22 * dt);
      player.position.lerp(u.goal, ease);
      player.position.y = floorY(player.position.x, player.position.z);
      if (u.faceTo !== undefined) {
        let cur = player.rotation.y, d = u.faceTo - cur;
        while (d > Math.PI) d -= Math.PI * 2;
        while (d < -Math.PI) d += Math.PI * 2;
        player.rotation.y += d * ease;
      }
      if (u.moving > 0) {
        u.moving -= dt; u.walk += dt * 10;
        const sw = Math.sin(u.walk) * 0.5;
        if (u.la) u.la.rotation.x = sw;
        if (u.ra) u.ra.rotation.x = -sw;
        player.position.y += Math.abs(Math.sin(u.walk)) * 0.12;
      } else {
        if (u.la) u.la.rotation.x *= 0.8;
        if (u.ra) u.ra.rotation.x *= 0.8;
      }
      if (u.mixer) u.mixer.update(dt);   // play the model's own animation, if any

      // camera: first-person (user POV) or third-person (over-the-shoulder)
      const ang = player.rotation.y;
      if (view === "first") {
        const bob = u.moving > 0 ? Math.sin(u.walk) * 0.06 : 0;
        camera.position.set(
          player.position.x,
          player.position.y + EYE_H + bob,
          player.position.z
        );
        camera.lookAt(
          player.position.x + Math.sin(ang) * 8,
          player.position.y + EYE_H - 0.15,
          player.position.z + Math.cos(ang) * 8
        );
      } else {
        _camTarget.set(
          player.position.x - Math.sin(ang) * CAM_DIST,
          player.position.y + CAM_H,
          player.position.z - Math.cos(ang) * CAM_DIST
        );
        camera.position.lerp(_camTarget, 1 - Math.exp(-3.5 * dt));
        camera.lookAt(
          player.position.x + Math.sin(ang) * 5,
          player.position.y + 1.8,
          player.position.z + Math.cos(ang) * 5
        );
      }

      // keep the sun's shadow box centred on the player across the big map
      if (sun) {
        sun.position.set(player.position.x - 46, 64, player.position.z + 30);
        sun.target.position.set(player.position.x, 0, player.position.z);
        sun.target.updateMatrixWorld();
      }
      if (rim) rim.position.set(player.position.x + 24, 24, player.position.z - 24);

      // Distance-cull the scattered feature trees. Each baked ez-tree is a
      // full-detail ~8k-triangle mesh, so drawing all 75 every frame (regardless
      // of distance) costs ~600k triangles — the bulk of the frame. The fog
      // fully hides anything past ~165 units, so trees beyond TREE_CULL are
      // invisible anyway; skipping them slashes the per-frame triangle count
      // without any visible pop. (Replaces the old instanced-forest streaming.)
      if (heroTrees.length) {
        const cx = camera.position.x, cz = camera.position.z;
        const CULL2 = 150 * 150;
        for (let i = 0; i < heroTrees.length; i++) {
          const ht = heroTrees[i];
          const dx = ht.position.x - cx, dz = ht.position.z - cz;
          ht.visible = (dx * dx + dz * dz) < CULL2;
        }
      }
      // buildings: only draw the ones inside the fog. Cheap boxes, but this
      // keeps the whole village from piling up draw calls across the map.
      if (buildings.length) {
        const cx = camera.position.x, cz = camera.position.z;
        const BCULL2 = 175 * 175;
        for (let i = 0; i < buildings.length; i++) {
          const b = buildings[i];
          const dx = b.position.x - cx, dz = b.position.z - cz;
          b.visible = (dx * dx + dz * dz) < BCULL2;
        }
      }

      // DIRECTIONAL streaming: only draw trees the player is walking toward.
      // A small bubble around you stays lit (so turning never pops), the
      // facing direction streams in far, and the sides/back are trimmed
      // short — far fewer trees rendered per frame than an all-round disc.
      if (forestChunks.length) {
        const cx = camera.position.x, cz = camera.position.z;
        const fx = Math.sin(ang), fz = Math.cos(ang);   // view direction (xz)
        const NEAR2 = 30 * 30;        // always-visible bubble (smooth turning)
        const FWD2 = 100 * 100;       // long reach in the walking direction
        const SIDE2 = 46 * 46;        // short reach to the sides / behind
        for (let i = 0; i < forestChunks.length; i++) {
          const fc = forestChunks[i];
          const dx = fc.cx - cx, dz = fc.cz - cz;
          const d2 = dx * dx + dz * dz;
          if (d2 < NEAR2) { fc.mesh.visible = true; continue; }
          // how far ahead this chunk is, normalised 0..1 by its distance
          const dist = Math.sqrt(d2) || 1;
          const ahead = (dx * fx + dz * fz) / dist;       // 1 = dead ahead, <0 = behind
          if (ahead <= 0) { fc.mesh.visible = d2 < SIDE2; continue; }
          // blend the allowed radius² from SIDE2 (90°) up to FWD2 (straight on)
          const limit2 = SIDE2 + (FWD2 - SIDE2) * ahead * ahead;
          fc.mesh.visible = d2 < limit2;
        }
      }

      // play the concert when the explorer wanders near the stage
      if (concertPos) {
        const cd = Math.hypot(player.position.x - concertPos.x, player.position.z - concertPos.z);
        const near = cd < concertPos.r + 8;
        if (near !== concertOn) {
          concertOn = near;
          if (opts && opts.onZone) opts.onZone("concert", near);
        }
      }

      evalTarget();
    }
  }

  function resize() {
    if (!renderer) return;
    const el = renderer.domElement;
    const w = el.clientWidth, h = el.clientHeight;
    if (w === 0 || h === 0) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  }

  /* ---------- public ---------- */
  function build(o) {
    opts = o;
    const canvas = document.getElementById("map3d");
    if (!T()) {
      const ld = document.getElementById("mapLoading");
      if (ld) ld.textContent = "3D engine failed to load 😢";
      return;
    }
    try {
    if (!built) { setup(canvas); window.addEventListener("resize", resize); }

    // clear previous world (rebuild on replay)
    if (built) {
      while (scene.children.length) scene.remove(scene.children[0]);
      birds = []; sways = []; spots = []; water = null; foot = { box: null, items: [], side: 1 };
      ponds = []; waterAnims = []; oceanAnim = null;
      balloons = []; glowItems = []; nightLights = []; chaseBulbs = []; stars = null; moonMesh = null; weather = null; wind = null; night = false;
      colliders = []; clearings = []; trailSegs = []; concertPos = null; concertOn = false;
      notes = []; noteOrder = []; heroTrees = []; forestChunks = []; buildings = []; grassUniforms = null; bushUniforms = null;
      animals = []; herds = []; fountains = [];
      clearInput();
      // re-add lights
      setupLights();
    }

    // ---- lay out the themed glades and the lake ----
    const themes = ["balloon", "cottage", "lake", "concert", "garden", "campfire", "gifts"];
    const radius = { start: 17, balloon: 22, cottage: 24, lake: 27, concert: 24, garden: 22, campfire: 22, gifts: 22, treasure: 20 };
    const startW = toWorld(o.start);

    const spotW = o.spots.slice(0, o.sections.length).map((p) => toWorld(p));
    const chestW = toWorld(o.chest);

    // the lake lives in the "lake" glade — point the water there before terrain
    const lakeIdx = themes.indexOf("lake");
    LAKE = { x: spotW[lakeIdx].x, z: spotW[lakeIdx].z, r: 16 };
    BRIDGE_SPAN = LAKE.r * 2 + 4;

    clearings = [];
    clearings.push({ x: startW.x, z: startW.z, r: radius.start, theme: "start", idx: -1 });
    spotW.forEach((w, i) => {
      const theme = themes[i] || "garden";
      clearings.push({ x: w.x, z: w.z, r: radius[theme] || 22, theme, idx: i });
    });
    clearings.push({ x: chestW.x, z: chestW.z, r: radius.treasure, theme: "treasure", idx: -2 });
    clearings.forEach((c) => { c.baseY = rawHills(c.x, c.z); });

    placePonds();           // small ponds in the scenery (before terrain so basins line up)
    buildGround();
    buildBackgroundMountain();   // craggy stacked-rock mountain on the far horizon

    // ---- branching trail network through the forest ----
    const nodes = [startW, ...spotW, chestW];
    const edges = buildTrailGraph(nodes);
    buildTrailNetwork(nodes, edges);
    buildStars();
    buildNameConstellation();
    buildMoon();
    buildWeather();
    buildWind();

    const spotWorld = [];
    spots = o.sections.map((sec, i) => {
      const sp = makeSpot(sec, o.spots[i], i, o.isDone(sec.key));
      spotWorld.push({ x: sp.pos.x, z: sp.pos.z });
      return sp;
    });

    chest = makeChest(o.chest);
    scene.add(chest);

    // dress each glade in its own theme, then frame everything with forest
    clearings.forEach((c) => buildClearing(c));
    // Dense instanced forest disabled — it tanked walking performance. We now
    // scatter a light handful of real trees instead (see scatterSparseTrees).
    // plantForest();
    placeHeroTrees();
    scatterSparseTrees();
    scatterBuildings();
    scatterGroundCover();
    scatterPhotoBanners();      // big framed photo boards dotted around the glades

    for (let i = 0; i < 6; i++) { const b = makeBird(); birds.push(b); scene.add(b); }
    scatterAnimals();
    scatterFarm();
    makeGarden(clearings.find((c) => c.theme === "start"));

    player = makeExplorer();
    const w = toWorld(o.start);
    player.position.set(w.x, groundY(w.x, w.z), w.z);
    player.userData.goal = player.position.clone();
    player.userData.faceTo = Math.PI; // facing into the map
    player.rotation.y = Math.PI;
    scene.add(player);
    applyView();                    // hide the avatar in first-person POV

    allFound = o.sections.every((s) => o.isDone(s.key));

    camera.position.set(w.x, CAM_H, w.z + CAM_DIST);
    camera.lookAt(w.x, 2, w.z - 5);

    resize();
    const ld = document.getElementById("mapLoading");
    if (ld) ld.style.display = "none";

    if (!built) { built = true; tick(); }
    setTimeout(resize, 60);
    refreshTime();
    evalTarget();
    } catch (err) {
      // Something in the heavy world build threw (a missing GPU feature, out of
      // memory on a low-end device, etc). Don't leave her stuck on the spinner —
      // surface a clear message and log the real cause for debugging.
      console.error("[Map3D] world build failed:", err);
      const ld = document.getElementById("mapLoading");
      if (ld) {
        ld.style.display = "";
        ld.textContent = "This 3D world needs a newer browser 😢 — try Chrome.";
      }
    }
  }

  // lights helper used on rebuild
  function setupLights() {
    const THREE = T();
    hemi = new THREE.HemisphereLight(0xffd9ef, 0x3a1f3a, 0.95);
    scene.add(hemi);
    sun = new THREE.DirectionalLight(0xffe6c0, 1.15);
    sun.position.set(-46, 64, 30); sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const s = 60;
    sun.shadow.camera.left = -s; sun.shadow.camera.right = s;
    sun.shadow.camera.top = s; sun.shadow.camera.bottom = -s;
    sun.shadow.camera.near = 1; sun.shadow.camera.far = 220; sun.shadow.bias = -0.0004;
    scene.add(sun);
    scene.add(sun.target);          // shadows track the player (see update)
    rim = new THREE.PointLight(0xff8ac0, 0.5, 200);
    rim.position.set(30, 24, -30); scene.add(rim);
    // a cool moon light, dim by day — brightens at night
    moon = new THREE.DirectionalLight(0xaab8ff, 0.0);
    moon.position.set(40, 70, -40);
    scene.add(moon);
  }

  // in first-person the camera sits where the avatar's head would be, so hide
  // the explorer mesh; in third-person show it again
  function applyView() {
    if (player) player.visible = view !== "first";
  }
  function setView(mode) {
    view = mode === "third" ? "third" : "first";
    applyView();
    return view;
  }
  function toggleView() {
    return setView(view === "first" ? "third" : "first");
  }

  // held-key input for continuous, frame-rate-smooth locomotion
  function setInput(dir, on) {
    if (dir === "up") input.fwd = on;
    else if (dir === "down") input.back = on;
    else if (dir === "left") input.left = on;
    else if (dir === "right") input.right = on;
  }
  function clearInput() {
    input.fwd = input.back = input.left = input.right = false;
    footAcc = 0; lastFoot = null;
  }

  // advance the walk goal forward along the current heading by `dist`,
  // sliding along walls. Returns true if any ground was gained.
  function advanceGoal(dist) {
    if (!player) return false;
    const u = player.userData;
    const head = u.faceTo;
    const fx = Math.sin(head), fz = Math.cos(head);
    const bx = u.goal.x, bz = u.goal.z;
    let gx = bx + fx * dist, gz = bz + fz * dist;
    const lim = MAPW / 2 - 2;
    gx = Math.max(-lim, Math.min(lim, gx));
    gz = Math.max(-lim, Math.min(lim, gz));
    if (blocked(gx, gz)) {
      if (!blocked(gx, bz)) { gz = bz; }
      else if (!blocked(bx, gz)) { gx = bx; }
      else return false;            // fully blocked
    }
    u.goal.x = gx; u.goal.z = gz;
    return (gx !== bx || gz !== bz);
  }

  // d-pad taps still take a single discrete step / turn
  function move(dir) {
    if (!player) return;
    const u = player.userData;
    const TURN = Math.PI / 6;          // 30° per tap
    if (dir === "left") { u.faceTo += TURN; return; }
    if (dir === "right") { u.faceTo -= TURN; return; }
    const sign = dir === "up" ? 1 : -1;
    const from = u.goal.clone();
    if (advanceGoal(STEP * sign)) {
      u.moving = 0.5;
      dropFoot(from, u.goal);
      evalTarget();
    } else {
      u.moving = 0.18;
    }
  }

  function setFound(key) {
    const s = spots.find((x) => x.sec.key === key);
    if (s) { s.found = true; s.check.visible = true; s.badge.material.opacity = 0; }
    allFound = opts.sections.every((x) => opts.isDone(x.key));
    refreshTime();
    evalTarget();
  }

  return { build, move, setInput, clearInput, setFound, setView, toggleView, get view() { return view; }, get target() { return target; } };})();
