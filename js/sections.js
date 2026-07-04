/* =========================================================
   SECTIONS — each game/section renders into the modal body
   Each calls onComplete(key) when finished to unlock a piece.
   ========================================================= */

const Sections = {
  /* Registry shown on the hub. order matters */
  list: [
    { key: "roulette",   icon: "🎡", name: "Lucky Spin" },
    { key: "timeline",   icon: "📜", name: "Our Story" },
    { key: "gallery",    icon: "🖼️", name: "Memories" },
    { key: "wordsearch", icon: "🔤", name: "Word Hunt" },
    { key: "scratch",    icon: "🪙", name: "Scratch & Win" },
    { key: "letter",     icon: "✍️", name: "Love Letter" },
    { key: "memory",     icon: "🃏", name: "Memory Match" },
  ],

  body: null,
  onComplete: null,

  open(key, body, onComplete) {
    this.body = body;
    this.onComplete = () => onComplete(key);
    body.innerHTML = "";
    this[key]();
  },

  win(message) {
    const b = document.createElement("div");
    b.className = "win-banner";
    b.textContent = message || "Piece unlocked! 🎉";
    this.body.appendChild(b);
    FX.confetti();
    FX.chime(784);
    this.onComplete();
  },

  /* Cover a photo container with a scratch-off foil. A single small "peek"
     porthole shows a sliver of the photo so she can guess the moment, then
     she scratches the whole foil away to reveal the full picture. */
  _scratchCover(container) {
    if (!container || container.querySelector(".scratch-cover")) return;
    const canvas = document.createElement("canvas");
    canvas.className = "scratch-cover";
    // Cover the photo opaquely from the very first frame (before the 2D canvas
    // has painted) so the image can never flash through while scrolling. Once
    // the foil is painted we drop this so the peek porthole reveals the photo.
    canvas.style.background = "linear-gradient(135deg, #f7c9dd, #e6b3ff, #c9a2ef)";
    container.appendChild(canvas);
    const ctx = canvas.getContext("2d");
    let ready = false, done = false, drawing = false;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // one fixed peek porthole per cover (a sliver of the photo shows through)
    const peek = { x: 0.3 + Math.random() * 0.4, y: 0.3 + Math.random() * 0.4 };

    const paint = () => {
      const r = container.getBoundingClientRect();
      if (r.width < 8 || r.height < 8) return false;
      canvas.width = Math.round(r.width * dpr);
      canvas.height = Math.round(r.height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const w = r.width, h = r.height;
      // frosted foil
      const g = ctx.createLinearGradient(0, 0, w, h);
      g.addColorStop(0, "#f7c9dd");
      g.addColorStop(0.5, "#e6b3ff");
      g.addColorStop(1, "#c9a2ef");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
      // sheen streaks
      ctx.fillStyle = "rgba(255,255,255,0.16)";
      for (let s = -h; s < w; s += Math.max(26, w * 0.16)) {
        ctx.save();
        ctx.translate(s, 0);
        ctx.rotate(-0.5);
        ctx.fillRect(0, -h, Math.max(8, w * 0.04), h * 2.4);
        ctx.restore();
      }
      // hint text
      ctx.fillStyle = "rgba(70,20,60,0.7)";
      ctx.textAlign = "center";
      const fs = Math.max(13, Math.round(w * 0.1));
      ctx.font = `${fs}px system-ui, sans-serif`;
      ctx.fillText("❔", w / 2, h / 2 - fs * 0.15);
      ctx.font = `600 ${Math.round(fs * 0.42)}px Poppins, system-ui, sans-serif`;
      ctx.fillStyle = "rgba(70,20,60,0.62)";
      ctx.fillText("guess & scratch", w / 2, h / 2 + fs * 0.7);
      // cut ONE small round peek window so a little of the photo shows through
      const px = w * peek.x, py = h * peek.y;
      const pr = Math.max(14, Math.min(w, h) * 0.11);
      ctx.save();
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      // a dashed ring around the peek so it reads as an intentional "window"
      ctx.save();
      ctx.globalCompositeOperation = "source-over";
      ctx.strokeStyle = "rgba(255,255,255,0.85)";
      ctx.lineWidth = Math.max(2, w * 0.012);
      ctx.setLineDash([Math.max(4, pr * 0.4), Math.max(3, pr * 0.3)]);
      ctx.beginPath();
      ctx.arc(px, py, pr + ctx.lineWidth, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      ready = true;
      // foil is on the canvas now — drop the CSS fallback so the peek porthole
      // (a cleared hole in the canvas) shows the photo, not the gradient.
      canvas.style.background = "transparent";
      return true;
    };

    // retry until the container has been laid out
    let tries = 0;
    const tryPaint = () => {
      if (paint() || ++tries > 20) return;
      requestAnimationFrame(tryPaint);
    };
    requestAnimationFrame(tryPaint);

    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const erase = (e) => {
      if (!drawing || !ready) return;
      const { x, y } = pos(e);
      const rect = canvas.getBoundingClientRect();
      ctx.globalCompositeOperation = "destination-out";
      ctx.beginPath();
      ctx.arc(x, y, Math.max(16, rect.width * 0.13), 0, Math.PI * 2);
      ctx.fill();
    };
    const check = () => {
      if (done || !ready) return;
      const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let clear = 0, total = 0;
      for (let i = 3; i < data.length; i += 40) { total++; if (data[i] === 0) clear++; }
      // Reveal the WHOLE photo only after most of the foil is scratched away,
      // so she really has to uncover it — then the remaining foil fades off.
      if (clear / total > 0.6) {
        done = true;
        canvas.style.transition = "opacity 0.5s";
        canvas.style.opacity = "0";
        FX.chime(720);
        setTimeout(() => canvas.remove(), 520);
      }
    };
    const down = (e) => { drawing = true; canvas.setPointerCapture?.(e.pointerId); erase(e); check(); };
    const up = () => { if (drawing) { drawing = false; check(); } };
    canvas.addEventListener("pointerdown", (e) => { e.preventDefault(); down(e); });
    canvas.addEventListener("pointermove", (e) => { erase(e); check(); });
    canvas.addEventListener("pointerup", up);
    canvas.addEventListener("pointercancel", up);
    canvas.addEventListener("pointerleave", up);
  },

  /* ---------- ROULETTE ---------- */
  roulette() {
    const prizes = CONFIG.roulette;
    const n = prizes.length;
    const colors = ["#ff6ea0", "#ffd76e", "#b79cff", "#8ef0e0", "#ff3d80", "#f7b733", "#d7c5ff", "#ff9ebd"];
    const slice = 360 / n;
    const grad = prizes
      .map((_, i) => `${colors[i % colors.length]} ${i * slice}deg ${(i + 1) * slice}deg`)
      .join(", ");

    this.body.innerHTML = `
      <p class="subtitle">Spin the wheel to claim a real-life treat from me 💝</p>
      <div class="wheel-wrap">
        <div class="wheel-pointer"></div>
        <div class="wheel" id="wheel" style="background: conic-gradient(${grad});"></div>
      </div>
      <p class="wheel-result" id="wheelResult">Tap spin!</p>
      <div class="row"><button class="btn gold" id="spinBtn">🎯 Spin</button></div>
    `;

    const wheel = this.body.querySelector("#wheel");
    const result = this.body.querySelector("#wheelResult");
    const btn = this.body.querySelector("#spinBtn");
    let spun = false;
    let rotation = 0;                 // cumulative absolute angle (deg)

    // Drive the wheel with the Web Animations API instead of a CSS transition.
    // CSS transitions don't reliably re-fire on repeated clicks (the second
    // spin barely moved); a fresh animation from the current angle to the new
    // target plays every time, so every "Spin again" does a full 5+ turns.
    wheel.style.transition = "none";

    btn.addEventListener("click", () => {
      if (btn.disabled) return;
      btn.disabled = true;
      const idx = Math.floor(Math.random() * n);
      const turns = 5;
      // where the winning slice must land under the top pointer (0..360)
      const finalPos = 360 - (idx * slice + slice / 2);
      const currentMod = ((rotation % 360) + 360) % 360;
      let delta = finalPos - currentMod;
      if (delta < 0) delta += 360;     // always go forward

      const from = rotation;
      const target = rotation + turns * 360 + delta; // 5+ full turns each click
      rotation = target;
      // Cancel any leftover animation, then play a fresh one that HOLDS its
      // final frame (fill:forwards). This guarantees every click — first or
      // tenth — does a full visible spin and settles exactly on the prize.
      wheel.getAnimations().forEach((a) => a.cancel());
      const spin = wheel.animate(
        [{ transform: `rotate(${from}deg)` }, { transform: `rotate(${target}deg)` }],
        { duration: 4500, easing: "cubic-bezier(0.12,0.66,0.1,1)", fill: "forwards" }
      );
      spin.addEventListener("finish", () => {
        wheel.style.transform = `rotate(${target}deg)`; // bake the resting angle
        spin.cancel();                                  // release the hold
      });
      FX.chime(520);

      setTimeout(() => {
        result.textContent = `You won: ${prizes[idx]}`;
        if (!spun) {
          spun = true;
          this.win("Treat unlocked! I'll make it happen 💞");
        }
        btn.disabled = false;
        btn.textContent = "Spin again 🎯";
      }, 4600);
    });
  },

  /* ---------- TIMELINE ---------- */
  timeline() {
    const items = CONFIG.timeline;
    // Warm up (preload + decode) every photo BEFORE we render the timeline, so
    // the images are already in cache. Otherwise, as she scrolls, a photo can
    // finish loading and flash into view for a frame before its scratch cover
    // has painted — spoiling the reveal. A short cap keeps things snappy even
    // if a photo is slow.
    const srcs = items.map((it) => CONFIG.imgPath(it.img)).filter(Boolean);
    this.body.innerHTML = `
      <p class="subtitle">Gathering our memories… 🌿</p>
      <div class="tl-loading">📸 Loading our story…</div>`;
    this._warmup(srcs, 3000).then(() => this._renderTimeline(items));
  },

  // Preload a list of image URLs; resolves once all have loaded/decoded (or
  // errored), or after `capMs` so a slow photo never blocks the view.
  _warmup(srcs, capMs) {
    if (!srcs || !srcs.length) return Promise.resolve();
    const one = (src) =>
      new Promise((res) => {
        const im = new Image();
        const done = () => res();
        im.onload = () => { if (im.decode) im.decode().then(done, done); else done(); };
        im.onerror = done;
        im.src = src;
      });
    const all = Promise.all(srcs.map(one));
    if (!capMs) return all;
    return Promise.race([all, new Promise((res) => setTimeout(res, capMs))]);
  },

  _renderTimeline(items) {
    const rows = items
      .map((it, i) => {
        const side = i % 2 === 0 ? "left" : "right";
        const rot = (i % 2 === 0 ? -1 : 1) * (2 + (i % 3));
        const cap = it.cap || it.title;
        const src = CONFIG.imgPath(it.img);
        const photo = src
          ? `<img src="${src}" alt="${cap}" onerror="this.closest('.pol-img').classList.remove('has-img')" />`
          : "";
        return `
        <div class="tl-row ${side}" style="animation-delay:${i * 0.12}s">
          <div class="tl-photo">
            <div class="polaroid" style="--rot:${rot}deg">
              <span class="tape"></span>
              <div class="pol-img${src ? " has-img" : ""}">
                ${photo}<span class="emoji">${it.emoji || "📸"}</span>
              </div>
              <div class="pol-cap">${cap}</div>
            </div>
          </div>
          <div class="tl-node"><span class="dot"></span></div>
          <div class="tl-info">
            <div class="tl-title">${it.title}</div>
            <div class="tl-text">${it.text}</div>
          </div>
        </div>`;
      })
      .join("");
    this.body.innerHTML = `
      <p class="subtitle">A walk through our favourite moments 💫 — peek through each little window, guess the memory, then scratch it all off to reveal 🪙</p>
      <div class="timeline">${rows}</div>
      <div class="row mt"><button class="btn gold" id="tlDone">I loved reliving this ❤️</button></div>
    `;
    this.body.querySelector("#tlDone").addEventListener("click", () => this.win("Our story, unlocked 📖"));

    // Hide EVERY photo behind a scratch-off cover — a little peek window shows
    // through so she can guess, then she scratches the rest off to reveal it.
    this.body.querySelectorAll(".pol-img.has-img")
      .forEach((el) => this._scratchCover(el));
  },

  /* ---------- GALLERY (full-screen coverflow slideshow) ---------- */
  gallery() {
    const items = CONFIG.gallery;
    const slides = items
      .map(
        (g, i) => `
        <div class="gslide" data-i="${i}">
          <div class="gcard${CONFIG.imgPath(g.img) ? " has-img" : ""}">
            ${CONFIG.imgPath(g.img) ? `<img src="${CONFIG.imgPath(g.img)}" alt="${g.cap || "Memory"}" onerror="this.closest('.gcard').classList.remove('has-img')" />` : ""}
            <span class="emoji">${g.emoji || "📷"}</span>
            <span class="cap">${g.cap || ""}</span>
          </div>
        </div>`
      )
      .join("");
    this.body.innerHTML = `
      <p class="subtitle">A little slideshow of us — swipe through our memories 🎞️</p>
      <div class="gallery-stage">
        <button class="gnav prev" id="galPrev" aria-label="Previous">‹</button>
        <div class="gallery-track" id="galTrack">${slides}</div>
        <button class="gnav next" id="galNext" aria-label="Next">›</button>
      </div>
      <div class="gallery-dots" id="galDots"></div>
      <div class="row mt"><button class="btn gold" id="galDone">Beautiful memories 💕</button></div>
    `;

    const track = this.body.querySelector("#galTrack");
    const slideEls = [...track.querySelectorAll(".gslide")];
    const dotsWrap = this.body.querySelector("#galDots");
    const n = slideEls.length;
    let cur = 0;

    dotsWrap.innerHTML = slideEls
      .map((_, i) => `<button class="gdot" data-i="${i}" aria-label="Memory ${i + 1}"></button>`)
      .join("");
    const dots = [...dotsWrap.querySelectorAll(".gdot")];

    const render = () => {
      slideEls.forEach((el, i) => {
        let off = i - cur;
        if (off > n / 2) off -= n;            // wrap to shortest path
        if (off < -n / 2) off += n;
        const abs = Math.abs(off);
        const active = off === 0;
        el.classList.toggle("active", active);
        if (abs > 2) {
          el.style.opacity = "0";
          el.style.pointerEvents = "none";
          el.style.transform = `translate(-50%,-50%) translateX(${Math.sign(off) * 65}%) scale(0.55)`;
          el.style.zIndex = "0";
        } else {
          el.style.opacity = abs === 2 ? "0" : "1";
          el.style.pointerEvents = abs === 2 ? "none" : "";
          el.style.transform =
            `translate(-50%,-50%) translateX(${off * 44}%) rotateY(${off * -28}deg) scale(${1 - abs * 0.16})`;
          el.style.zIndex = String(10 - abs);
          el.style.filter = active ? "none" : "brightness(0.62)";
        }
      });
      dots.forEach((d, i) => d.classList.toggle("active", i === cur));
    };

    const go = (dir) => {
      cur = (cur + dir + n) % n;
      render();
      FX.chime(dir > 0 ? 660 : 560);
    };
    this.body.querySelector("#galPrev").addEventListener("click", () => go(-1));
    this.body.querySelector("#galNext").addEventListener("click", () => go(1));
    dots.forEach((d) =>
      d.addEventListener("click", () => {
        cur = +d.dataset.i;
        render();
        FX.chime(620);
      })
    );

    // open the lightbox for the centred card; tap a side card to bring it front
    const lb = document.getElementById("lightbox");
    slideEls.forEach((el) => {
      el.addEventListener("click", () => {
        const i = +el.dataset.i;
        if (i !== cur) {
          cur = i;
          render();
          FX.chime(620);
          return;
        }
        const g = items[i];
        const lbBig = document.getElementById("lbBig");
        const src = CONFIG.imgPath(g.img);
        if (src) {
          lbBig.innerHTML = `<img src="${src}" alt="${g.cap || "Memory"}" />`;
        } else {
          lbBig.textContent = g.emoji || "📷";
        }
        document.getElementById("lbCap").textContent = g.cap || "";
        lb.classList.add("open");
      });
    });
    lb.addEventListener("click", () => lb.classList.remove("open"));

    // drag / swipe across the stage
    const stage = this.body.querySelector(".gallery-stage");
    let downX = null;
    stage.addEventListener("pointerdown", (e) => { downX = e.clientX; });
    stage.addEventListener("pointerup", (e) => {
      if (downX === null) return;
      const dx = e.clientX - downX;
      downX = null;
      if (Math.abs(dx) > 40) go(dx < 0 ? 1 : -1);
    });

    render();
    this.body.querySelector("#galDone").addEventListener("click", () => this.win("Memories saved 🖼️"));
  },

  /* ---------- WORD SEARCH ---------- */
  wordsearch() {
    const words = CONFIG.wordSearch.map((w) => w.toUpperCase());
    const SIZE = Math.max(8, Math.min(12, Math.max(...words.map((w) => w.length)) + 2));
    const grid = WordSearchGen.build(words, SIZE);

    this.body.innerHTML = `
      <p class="subtitle">Find every hidden word — drag across the letters 🔎</p>
      <div class="ws-layout">
        <div class="ws-board">
          <div class="ws-grid" id="wsGrid" style="grid-template-columns:repeat(${SIZE},1fr); --ws-n:${SIZE}"></div>
        </div>
        <aside class="ws-panel">
          <div class="ws-panel-head">
            <span>Words to find</span>
            <span class="ws-count" id="wsCount">0 / ${words.length}</span>
          </div>
          <div class="ws-words" id="wsWords">${words.map((w) => `<span data-w="${w}"><i class="ws-tick">✓</i>${w}</span>`).join("")}</div>
        </aside>
      </div>
    `;

    const gridEl = this.body.querySelector("#wsGrid");
    grid.cells.forEach((ch, i) => {
      const d = document.createElement("div");
      d.className = "ws-cell";
      d.textContent = ch;
      d.dataset.i = i;
      gridEl.appendChild(d);
    });
    const countEl = this.body.querySelector("#wsCount");

    let selecting = false;
    let path = [];
    const found = new Set();
    const cellAt = (i) => gridEl.children[i];
    const clearSel = () => { path.forEach((i) => cellAt(i).classList.remove("sel")); path = []; };

    const idxFromPoint = (x, y) => {
      const el = document.elementFromPoint(x, y);
      if (el && el.classList.contains("ws-cell")) return +el.dataset.i;
      return -1;
    };

    const start = (i) => { if (i < 0) return; selecting = true; clearSel(); path = [i]; cellAt(i).classList.add("sel"); };
    const move = (i) => {
      if (!selecting || i < 0 || path.includes(i)) return;
      // only allow straight lines from origin
      const a = path[0], b = i, s = SIZE;
      const dr = Math.floor(b / s) - Math.floor(a / s);
      const dc = (b % s) - (a % s);
      if (!(dr === 0 || dc === 0 || Math.abs(dr) === Math.abs(dc))) return;
      // rebuild straight path
      clearSel();
      const stepR = Math.sign(dr), stepC = Math.sign(dc);
      const len = Math.max(Math.abs(dr), Math.abs(dc));
      path = [];
      for (let k = 0; k <= len; k++) {
        const r = Math.floor(a / s) + stepR * k;
        const c = (a % s) + stepC * k;
        const idx = r * s + c;
        path.push(idx);
        cellAt(idx).classList.add("sel");
      }
    };
    const end = () => {
      if (!selecting) return;
      selecting = false;
      const word = path.map((i) => cellAt(i).textContent).join("");
      const rev = word.split("").reverse().join("");
      const hit = words.find((w) => (w === word || w === rev) && !found.has(w));
      if (hit) {
        found.add(hit);
        path.forEach((i) => { cellAt(i).classList.remove("sel"); cellAt(i).classList.add("found"); });
        this.body.querySelector(`#wsWords span[data-w="${hit}"]`).classList.add("struck");
        if (countEl) countEl.textContent = `${found.size} / ${words.length}`;
        FX.chime(700);
        if (found.size === words.length) this._wordReveal();
      } else {
        clearSel();
      }
    };

    gridEl.addEventListener("mousedown", (e) => { e.preventDefault(); start(idxFromPoint(e.clientX, e.clientY)); });
    gridEl.addEventListener("mousemove", (e) => move(idxFromPoint(e.clientX, e.clientY)));
    window.addEventListener("mouseup", end);
    gridEl.addEventListener("touchstart", (e) => { const t = e.touches[0]; start(idxFromPoint(t.clientX, t.clientY)); }, { passive: true });
    gridEl.addEventListener("touchmove", (e) => { e.preventDefault(); const t = e.touches[0]; move(idxFromPoint(t.clientX, t.clientY)); }, { passive: false });
    gridEl.addEventListener("touchend", end);
  },

  /* The Word Hunt payoff: the words she uncovered assemble into a secret
     love-message card, then a button seals it and unlocks the hunt piece. */
  _wordReveal() {
    const r = CONFIG.wordSearchReward || {};
    // turn "{WORD}" tokens into highlighted gold chips
    const msg = (r.message || "You found every word 💞").replace(
      /\{([^}]+)\}/g,
      (_, w) => `<b class="wr-word">${w}</b>`
    );
    const overlay = document.createElement("div");
    overlay.className = "word-reveal";
    overlay.innerHTML = `
      <div class="wr-card">
        <div class="wr-icon">${r.icon || "💌"}</div>
        <h3 class="wr-title">${r.title || "You found the hidden message"}</h3>
        <p class="wr-message">${msg.replace(/\n/g, "<br>")}</p>
        ${r.note ? `<div class="wr-note"><span>🎟️</span>${r.note}</div>` : ""}
        <button class="btn gold wr-seal" id="wrSeal">Keep this forever 💝</button>
      </div>
    `;
    this.body.appendChild(overlay);
    FX.confetti();
    FX.chime(784);
    requestAnimationFrame(() => overlay.classList.add("show"));
    // stagger the word chips in
    const chips = overlay.querySelectorAll(".wr-word");
    chips.forEach((c, i) => { c.style.animationDelay = `${0.25 + i * 0.18}s`; });
    overlay.querySelector("#wrSeal").addEventListener("click", () => {
      FX.chime(880);
      this.onComplete();          // mark the hunt piece found + save
      // give a beat of feedback, then close the section back to the hub
      const btn = overlay.querySelector("#wrSeal");
      btn.disabled = true;
      btn.textContent = "Sealed 💝";
      overlay.classList.add("sealed");
      setTimeout(() => { if (typeof App !== "undefined") App.closeModal(); }, 700);
    });
  },

  /* ---------- SCRATCH CARD ---------- */
  scratch() {
    const p = CONFIG.scratch;
    this.body.innerHTML = `
      <p class="subtitle">Scratch the gold to reveal your prize 🪙</p>
      <div class="scratch-wrap">
        <div class="scratch-prize">
          <div style="font-size:3rem">${p.icon}</div>
          <div class="big">${p.title}</div>
          <div>${p.text}</div>
        </div>
        <canvas id="scratchCanvas"></canvas>
      </div>
      <p class="progress-text" id="scratchPct">Scratched: 0%</p>
    `;

    const canvas = this.body.querySelector("#scratchCanvas");
    const ctx = canvas.getContext("2d");
    const wrap = canvas.parentElement;

    const setup = () => {
      const r = wrap.getBoundingClientRect();
      canvas.width = r.width;
      canvas.height = r.height;
      const g = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
      g.addColorStop(0, "#caa94a");
      g.addColorStop(0.5, "#f7d774");
      g.addColorStop(1, "#b8902f");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.fillStyle = "rgba(255,255,255,0.55)";
      const fs = Math.max(20, Math.round(canvas.width * 0.05));
      ctx.font = `bold ${fs}px Poppins, sans-serif`;
      ctx.textAlign = "center";
      ctx.fillText("✶ SCRATCH HERE ✶", canvas.width / 2, canvas.height / 2);
      ctx.globalCompositeOperation = "destination-out";
    };
    setTimeout(setup, 30);

    let drawing = false, done = false;
    const pct = this.body.querySelector("#scratchPct");

    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      const t = e.touches ? e.touches[0] : e;
      return { x: t.clientX - r.left, y: t.clientY - r.top };
    };
    const scratch = (e) => {
      if (!drawing) return;
      const { x, y } = pos(e);
      ctx.beginPath();
      ctx.arc(x, y, Math.max(24, canvas.width * 0.045), 0, Math.PI * 2);
      ctx.fill();
    };
    const check = () => {
      if (done) return;
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
      let clear = 0;
      for (let i = 3; i < img.length; i += 40) if (img[i] === 0) clear++;
      const ratio = Math.round((clear / (img.length / 40)) * 100);
      pct.textContent = `Scratched: ${ratio}%`;
      if (ratio > 55) {
        done = true;
        canvas.style.transition = "opacity 0.6s";
        canvas.style.opacity = "0";
        this.win("Prize revealed 🎟️");
      }
    };

    const down = (e) => { drawing = true; scratch(e); };
    const up = () => { if (drawing) { drawing = false; check(); } };
    canvas.addEventListener("mousedown", down);
    canvas.addEventListener("mousemove", scratch);
    window.addEventListener("mouseup", up);
    canvas.addEventListener("touchstart", (e) => { e.preventDefault(); down(e); }, { passive: false });
    canvas.addEventListener("touchmove", (e) => { e.preventDefault(); scratch(e); }, { passive: false });
    canvas.addEventListener("touchend", up);
  },

  /* ---------- LOVE LETTER (unbox → unfold → handwritten) ---------- */
  letter() {
    this.body.innerHTML = `
      <div class="lv-stage" id="lvStage">
        <!-- Folded, ribbon-tied letter she taps to open -->
        <div class="lv-parcel" id="lvParcel" role="button" tabindex="0" aria-label="Open the letter">
          <div class="lv-fold">
            <div class="lv-wax">💛</div>
          </div>
          <div class="lv-ribbon lv-ribbon-v"></div>
          <div class="lv-ribbon lv-ribbon-h"></div>
          <div class="lv-knot"></div>
          <p class="lv-hint">Tap to untie the ribbon 🎀</p>
        </div>

        <!-- The opened letter on paper, handwritten -->
        <div class="lv-paper" id="lvPaper" aria-hidden="true">
          <div class="lv-paper-inner">
            <p class="lv-note" id="lvNote"></p>
          </div>
        </div>
      </div>
      <div class="row mt"><button class="btn gold hidden" id="letterDone">That's me, completely yours ❤️</button></div>
    `;

    const stage = this.body.querySelector("#lvStage");
    const parcel = this.body.querySelector("#lvParcel");
    const paper = this.body.querySelector("#lvPaper");
    const note = this.body.querySelector("#lvNote");
    const doneBtn = this.body.querySelector("#letterDone");
    const text = CONFIG.loveLetter;

    const typeOut = () => {
      let i = 0;
      note.innerHTML = '<span id="lvtxt"></span><span class="caret">&nbsp;</span>';
      const span = note.querySelector("#lvtxt");
      const tick = () => {
        if (i <= text.length) {
          span.textContent = text.slice(0, i);
          i++;
          setTimeout(tick, text[i - 1] === "\n" ? 130 : 34);
        } else {
          note.querySelector(".caret")?.remove();
          doneBtn.classList.remove("hidden");
        }
      };
      tick();
    };

    let opened = false;
    const open = () => {
      if (opened) return;
      opened = true;
      FX.chime(660);
      parcel.classList.add("untie");          // ribbon slides off
      setTimeout(() => {
        stage.classList.add("revealed");        // parcel fades, paper unfolds
        FX.chime(784);
        FX.hearts();
        paper.setAttribute("aria-hidden", "false");
        setTimeout(typeOut, 650);               // wait for unfold, then write
      }, 620);
    };

    parcel.addEventListener("click", open);
    parcel.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
    });

    doneBtn.addEventListener("click", () => this.win("Letter sealed with love 💌"));
  },

  /* ---------- MEMORY MATCH (2 players, turn-based) ---------- */
  memory() {
    const pairs = CONFIG.memory;
    const deck = [...pairs, ...pairs]
      .map((v) => ({ v, r: Math.random() }))
      .sort((a, b) => a.r - b.r)
      .map((o) => o.v);

    this.body.innerHTML = `
      <p class="subtitle">Two players — take turns! Find a pair and you go again. Most matches wins 🏆</p>
      <div class="mm-scores">
        <div class="mm-score p1 turn" id="mmP1">
          <span class="mm-score-name">Player 1</span>
          <span class="mm-score-num" id="mmS1">0</span>
        </div>
        <div class="mm-score p2" id="mmP2">
          <span class="mm-score-name">Player 2</span>
          <span class="mm-score-num" id="mmS2">0</span>
        </div>
      </div>
      <p class="mm-turn-text" id="mmTurn">Player 1's turn 🎯</p>
      <div class="mm-grid" id="mmGrid"></div>
    `;
    const gridEl = this.body.querySelector("#mmGrid");
    const turnEl = this.body.querySelector("#mmTurn");
    const p1El = this.body.querySelector("#mmP1");
    const p2El = this.body.querySelector("#mmP2");
    const s1El = this.body.querySelector("#mmS1");
    const s2El = this.body.querySelector("#mmS2");

    let first = null, lock = false, matched = 0;
    let player = 1;               // whose turn (1 or 2)
    const score = { 1: 0, 2: 0 };

    const paintTurn = () => {
      p1El.classList.toggle("turn", player === 1);
      p2El.classList.toggle("turn", player === 2);
      turnEl.textContent = `Player ${player}'s turn 🎯`;
    };

    const finish = () => {
      const a = score[1], b = score[2];
      let result;
      if (a === b) result = `It's a tie — ${a} each! 🤝💞`;
      else result = `Player ${a > b ? 1 : 2} wins ${Math.max(a, b)}–${Math.min(a, b)}! 🏆`;
      turnEl.textContent = result;

      // Big celebration
      FX.celebrate();
      FX.hearts();
      FX.chime(784);
      setTimeout(() => { FX.confetti({ particleCount: 140, spread: 100 }); FX.chime(988); }, 250);

      // Sweet reveal about her
      const rw = CONFIG.memoryReward || {};
      const card = document.createElement("div");
      card.className = "mm-reveal";
      card.innerHTML = `
        <div class="mm-reveal-icon">${rw.icon || "💞"}</div>
        <h3 class="mm-reveal-title">${rw.title || "You did it"}</h3>
        <p class="mm-reveal-result">${result}</p>
        <p class="mm-reveal-msg">${(rw.message || "").replace(/\n/g, "<br>")}</p>
      `;
      this.body.appendChild(card);
      requestAnimationFrame(() => card.classList.add("show"));
      card.scrollIntoView({ behavior: "smooth", block: "center" });

      this.onComplete();
    };

    deck.forEach((v) => {
      const card = document.createElement("div");
      card.className = "mm-card";
      card.dataset.v = v;
      card.innerHTML = `
        <div class="mm-inner">
          <div class="mm-face mm-front">❔</div>
          <div class="mm-face mm-back">${v}</div>
        </div>`;
      card.addEventListener("click", () => {
        if (lock || card.classList.contains("flip") || card.classList.contains("matched")) return;
        card.classList.add("flip");
        FX.chime(560);
        if (!first) { first = card; return; }
        if (first.dataset.v === card.dataset.v) {
          first.classList.add("matched"); card.classList.add("matched");
          first.classList.add(`by-p${player}`); card.classList.add(`by-p${player}`);
          const scoreEl = player === 1 ? p1El : p2El;
          scoreEl.classList.add("scored");
          setTimeout(() => scoreEl.classList.remove("scored"), 700);
          first = null; matched++;
          score[player]++;
          (player === 1 ? s1El : s2El).textContent = score[player];
          FX.chime(760);
          if (matched === pairs.length) { finish(); return; }
          // same player goes again on a match
        } else {
          lock = true;
          const a = first, b = card; first = null;
          setTimeout(() => {
            a.classList.remove("flip"); b.classList.remove("flip"); lock = false;
            player = player === 1 ? 2 : 1;   // wrong → hand over the turn
            paintTurn();
          }, 850);
        }
      });
      gridEl.appendChild(card);
    });

    paintTurn();
  },
};

/* Simple word-search grid generator (horizontal, vertical, diagonal) */
const WordSearchGen = {
  build(words, size) {
    const grid = Array.from({ length: size * size }, () => "");
    const dirs = [
      [0, 1], [1, 0], [1, 1], [-1, 1],
    ];
    const at = (r, c) => r * size + c;
    const inb = (r, c) => r >= 0 && c >= 0 && r < size && c < size;

    const place = (word) => {
      for (let tries = 0; tries < 200; tries++) {
        const [dr, dc] = dirs[Math.floor(Math.random() * dirs.length)];
        const r0 = Math.floor(Math.random() * size);
        const c0 = Math.floor(Math.random() * size);
        let ok = true;
        for (let k = 0; k < word.length; k++) {
          const r = r0 + dr * k, c = c0 + dc * k;
          if (!inb(r, c)) { ok = false; break; }
          const cur = grid[at(r, c)];
          if (cur && cur !== word[k]) { ok = false; break; }
        }
        if (!ok) continue;
        for (let k = 0; k < word.length; k++) {
          const r = r0 + dr * k, c = c0 + dc * k;
          grid[at(r, c)] = word[k];
        }
        return true;
      }
      return false;
    };

    words.forEach((w) => place(w));
    const alpha = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
    for (let i = 0; i < grid.length; i++) {
      if (!grid[i]) grid[i] = alpha[Math.floor(Math.random() * 26)];
    }
    return { cells: grid, size };
  },
};
