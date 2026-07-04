/* =========================================================
   TREEGEN — uses the real @dgreenheck/ez-tree procedural tree
   library to generate a few beautiful tree variants, then
   "bakes" their geometry into plain arrays the main site can
   rebuild with its own Three.js r128 renderer.

   Why bake instead of scene.add(tree) directly?
   The main site runs Three.js r128 (global), while ez-tree needs
   Three >= 0.167 (loaded here via the import map). Mixing two
   renderer versions is unsafe, but raw geometry buffers
   (position / normal / uv / index) are just typed arrays and
   port cleanly between versions. So we keep ez-tree's gorgeous
   branch + leaf geometry and re-wrap it in r128 materials.

   Everything is wrapped in try/catch: if the CDN is unreachable
   or anything fails, window.TreeGen.baked stays empty and the
   main site silently falls back to its built-in forest.
   ========================================================= */

import * as THREE from "three";
import * as EZ from "@dgreenheck/ez-tree";

const TreeCtor = EZ.Tree || EZ.default || (EZ.default && EZ.default.Tree);

// public surface the rest of the app reads (always defined)
const TreeGen = {
  baked: [],          // [{ bark, leaf, leafTex, height, minY, kind, preset }]
  ready: false,
  error: null,
  _promise: null,
  prepare() {
    if (this._promise) return this._promise;
    this._promise = build().catch((e) => {
      TreeGen.error = String(e);
      console.warn("[TreeGen] tree generation skipped:", e);
    });
    return this._promise;
  },
};
window.TreeGen = TreeGen;

// copy a BufferGeometry attribute into a plain typed array
function attr(geo, name) {
  const a = geo.getAttribute(name);
  return a ? a.array : null;
}

// draw a loaded texture image to a canvas and return a data URL (or null)
function texToDataURL(map) {
  try {
    const img = map && map.image;
    if (!img || !img.width) return null;
    const c = document.createElement("canvas");
    c.width = img.width;
    c.height = img.height;
    const ctx = c.getContext("2d");
    ctx.drawImage(img, 0, 0);
    return c.toDataURL("image/png");
  } catch (_) {
    return null;
  }
}

// classify a mesh: leaves use alpha-tested / transparent material
function isLeafMesh(mesh) {
  const name = (mesh.name || "").toLowerCase();
  if (name.includes("le*") || name.includes("leaf")) return true;
  const m = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  return !!(m && (m.transparent || (m.alphaTest && m.alphaTest > 0)));
}

function dump(geo) {
  if (!geo.getAttribute("normal")) geo.computeVertexNormals();
  return {
    position: attr(geo, "position"),
    normal: attr(geo, "normal"),
    uv: attr(geo, "uv"),
    index: geo.index ? geo.index.array : null,
  };
}

async function bakeOne(preset, seed, kind) {
  const tree = new TreeCtor();
  try {
    // Load one of ez-tree's built-in presets (Pine / Oak / Aspen / Ash /
    // Bush ...) so the forest is full of genuinely different species.
    if (preset && typeof tree.loadPreset === "function") tree.loadPreset(preset);
    tree.options.seed = seed;
    // The forest is DENSE (thousands of trees), so trim each tree hard while
    // keeping its silhouette: cut radial sections + length segments (the big
    // vertex drivers) and thin the leaf billboards. Trees overlap in a dense
    // canopy, so fewer leaves per tree still reads as full foliage.
    const br = tree.options.branch;
    if (br) {
      if (br.sections) {
        const s = br.sections;
        Object.keys(s).forEach((k) => { s[k] = Math.max(3, Math.round(s[k] * 0.5)); });
      }
      if (br.segments) {
        const g = br.segments;
        Object.keys(g).forEach((k) => { g[k] = Math.max(3, Math.round(g[k] * 0.65)); });
      }
    }
    if (tree.options.leaves && typeof tree.options.leaves.count === "number") {
      tree.options.leaves.count = Math.max(1, Math.round(tree.options.leaves.count * 0.55));
    }
  } catch (_) {}
  tree.generate();

  // textures load asynchronously; give them a moment so we can bake them in
  await new Promise((r) => setTimeout(r, 60));

  let bark = null;
  let leaf = null;
  let leafTex = null;
  tree.traverse((o) => {
    if (!o.isMesh || !o.geometry) return;
    const g = dump(o.geometry);
    if (isLeafMesh(o)) {
      if (!leaf) leaf = g;
      const m = Array.isArray(o.material) ? o.material[0] : o.material;
      if (m && m.map && !leafTex) leafTex = texToDataURL(m.map);
    } else if (!bark) {
      bark = g;
    }
  });
  if (!bark) return null;

  // height + base offset so the main site can scale & ground it
  let minY = Infinity, maxY = -Infinity;
  const p = bark.position;
  for (let i = 1; i < p.length; i += 3) {
    if (p[i] < minY) minY = p[i];
    if (p[i] > maxY) maxY = p[i];
  }
  return {
    bark, leaf, leafTex,
    height: maxY - minY || 10,
    minY: isFinite(minY) ? minY : 0,
    kind, preset,
  };
}

async function build() {
  if (!TreeCtor) throw new Error("ez-tree Tree constructor not found");
  // A varied forest: several real ez-tree species as tall trees, plus a
  // couple of bush presets used as low underbrush filler.
  const variants = [
    { preset: "Pine Medium", seed: 1337, kind: "tree" },
    { preset: "Oak Medium", seed: 4242, kind: "tree" },
    { preset: "Aspen Medium", seed: 90210, kind: "tree" },
    { preset: "Ash Large", seed: 70705, kind: "tree" },
    { preset: "Bush 1", seed: 5151, kind: "bush" },
    { preset: "Bush 2", seed: 2626, kind: "bush" },
  ];
  for (const cfg of variants) {
    try {
      const v = await bakeOne(cfg.preset, cfg.seed, cfg.kind);
      if (v) TreeGen.baked.push(v);
    } catch (e) {
      console.warn("[TreeGen] variant failed", cfg.preset, e);
    }
  }
  TreeGen.ready = TreeGen.baked.length > 0;
  console.log(`[TreeGen] baked ${TreeGen.baked.length} variant(s):`,
    TreeGen.baked.map((v) => v.preset).join(", "));
}
