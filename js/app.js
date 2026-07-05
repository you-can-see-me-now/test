/* =========================================================
   APP — flow controller: countdown → unlock → questions →
   hub → sections → final. Progress saved in localStorage.
   ========================================================= */

const App = {
  done: new Set(),
  STORAGE: "birthday_progress_v1",

  init() {
    FX.hearts();
    Music.init();
    this.load();
    this.bind();
    this.startCountdown();
    this.startCountdownMusic();
    Doodle.start();
    CatDoodle.start();
    WordFloat.start();
    this.renderProgress();
  },

  /* Countdown-page playlist: song1 → song2 → repeat. Plays ONLY while the
     countdown is on screen; stopped the moment the surprise unlocks. Browsers
     block autoplay until a gesture, so we also start on the first tap/keypress. */
  startCountdownMusic() {
    // Only ever play on the live countdown page. If we've already unlocked
    // (birthday passed, or devUnlock) the countdown screen is skipped, so the
    // song must not start on the unlock / hub / any later page.
    if (this.unlocked) return;
    const el = document.getElementById("cdMusic");
    if (!el) return;
    this._cdMusicEl = el;
    const list = ["assets/audio/song1.mp3", "assets/audio/song2.mp3"];
    let i = 0;
    const load = () => { el.src = list[i] + "?v=160"; el.play().catch(() => {}); };
    el.volume = 0.5;
    el.addEventListener("ended", () => { i = (i + 1) % list.length; load(); });
    load();
    // Fallback: if autoplay was blocked, begin on the first user interaction.
    const kick = () => {
      if (this.unlocked) return;
      if (el.paused) el.play().catch(() => {});
    };
    const opts = { passive: true };
    document.addEventListener("pointerdown", kick, opts);
    document.addEventListener("keydown", kick);
    this._cdMusicKick = kick;
  },

  stopCountdownMusic() {
    const el = this._cdMusicEl;
    if (this._cdMusicKick) {
      document.removeEventListener("pointerdown", this._cdMusicKick);
      document.removeEventListener("keydown", this._cdMusicKick);
      this._cdMusicKick = null;
    }
    if (!el) return;
    clearInterval(this._cdMusicFade);
    this._cdMusicFade = setInterval(() => {
      el.volume = Math.max(0, el.volume - 0.05);
      if (el.volume <= 0.001) {
        clearInterval(this._cdMusicFade);
        el.pause();
      }
    }, 60);
  },

  /* ---- persistence ---- */
  load() {
    try {
      const raw = localStorage.getItem(this.STORAGE);
      if (raw) this.done = new Set(JSON.parse(raw));
    } catch (_) {}
  },
  save() {
    try { localStorage.setItem(this.STORAGE, JSON.stringify([...this.done])); } catch (_) {}
  },

  /* ---- screen switching ---- */
  show(id) {
    document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
    document.getElementById("screen-" + id).classList.add("active");
  },

  /* Enter browser fullscreen for an immersive, distraction-free view.
     Must be called from a user gesture; failures are ignored. */
  goFullscreen() {
    try {
      const el = document.documentElement;
      const req = el.requestFullscreen || el.webkitRequestFullscreen || el.msRequestFullscreen;
      if (req && !document.fullscreenElement && !document.webkitFullscreenElement) {
        const p = req.call(el);
        if (p && p.catch) p.catch(() => {});
      }
    } catch (_) {}
  },

  bind() {
    document.getElementById("beginBtn").addEventListener("click", () => {
      this.goFullscreen();
      Music.play();
      this.startQuestions();
    });
    document.getElementById("memNext").addEventListener("click", () => this.nextAfterMemory());
    document.getElementById("modalClose").addEventListener("click", () => this.closeModal());
    document.getElementById("modal").addEventListener("click", (e) => {
      if (e.target.id === "modal") this.closeModal();
    });
    document.getElementById("finalBtn").addEventListener("click", () => this.showFinal());
    document.getElementById("replayBtn").addEventListener("click", () => {
      this.done.clear(); this.save();
      this.show("hub");
      this.buildMap(); this.renderProgress();
    });
    document.getElementById("peekBtn").addEventListener("click", () => {
      if (this.unlocked) this.show("unlock");
      else FX.toast("Patience, my love — it's almost time 💝");
    });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") this.closeModal(); });
  },

  /* ---- 1. COUNTDOWN ---- */
  unlocked: false,
  startCountdown() {
    const target = new Date(CONFIG.birthday).getTime();
    const big = document.getElementById("cdBig");
    const unit = document.getElementById("cdUnit");
    const cdMini = document.getElementById("cdMini");
    const fmt = (n) => n.toLocaleString("en-US");
    const pad = (n) => String(n).padStart(2, "0");

    // Variations cycled through in the big display (fancy framings of the wait)
    const SEC = 1000, MIN = 60000, HOUR = 3600000, DAY = 86400000, WEEK = 604800000;
    const variations = [
      // ── the calendar ──
      { unit: "weeks remaining",         value: (d) => Math.floor(d / WEEK) },
      { unit: "days remaining",          value: (d) => Math.floor(d / DAY) },
      { unit: "sleeps to go 😴",         value: (d) => Math.ceil(d / DAY) },
      { unit: "sunrises away 🌅",        value: (d) => Math.ceil(d / DAY) },
      { unit: "moons until then 🌙",     value: (d) => Math.ceil(d / DAY) },
      // ── the hours ──
      { unit: "hours remaining",         value: (d) => Math.floor(d / HOUR) },
      { unit: "cups of coffee ☕",       value: (d) => Math.floor(d / DAY) * 2 },
      { unit: "kisses saved up 💋",      value: (d) => Math.floor(d / HOUR) },
      { unit: "hugs being saved 🤗",     value: (d) => Math.floor(d / HOUR) },
      // ── the minutes ──
      { unit: "minutes remaining",       value: (d) => Math.floor(d / MIN) },
      { unit: "songs we could play 🎵",  value: (d) => Math.floor(d / MIN / 3.5) },
      { unit: "dances to share 💃",      value: (d) => Math.floor(d / MIN / 3.5) },
      { unit: "butterflies fluttering 🦋", value: (d) => Math.floor(d / MIN) },
      { unit: "wishes loading ✨",        value: (d) => Math.floor(d / MIN) },
      // ── the seconds ──
      { unit: "seconds remaining",       value: (d) => Math.floor(d / SEC) },
      { unit: "heartbeats away 💓",      value: (d) => Math.floor((d / SEC) * 1.2) },
      { unit: "blinks till I see you 👁️", value: (d) => Math.floor(d / SEC / 4) },
      { unit: "breaths till then 🌬️",    value: (d) => Math.floor(d / SEC / 4) },
      { unit: "tick-tocks ⏰",           value: (d) => Math.floor(d / SEC) },
      { unit: "fireworks loading 🎆",    value: (d) => Math.floor(d / SEC) },
    ];
    let vIndex = 0;

    const showVariation = (diff) => {
      const v = variations[vIndex];
      const text = fmt(v.value(diff));
      big.textContent = text;
      unit.textContent = v.unit;
      // Scale font to viewport width so long numbers (e.g. 600,000) always fit.
      // ~0.62em per character; pick the largest size that fits the stage width.
      const chars = Math.max(text.length, 2);
      const vw = 0.92 * window.innerWidth; // stage max width
      const sizePx = Math.min(vw / (chars * 0.62), 0.92 * window.innerHeight * 0.30);
      big.style.setProperty("--cd-size", sizePx + "px");
      big.classList.remove("swap"); void big.offsetWidth; big.classList.add("swap");
      unit.classList.remove("swap"); void unit.offsetWidth; unit.classList.add("swap");
      vIndex = (vIndex + 1) % variations.length;
    };

    const updateMini = (diff) => {
      const d = Math.floor(diff / 86400000);
      const h = Math.floor((diff % 86400000) / 3600000);
      const m = Math.floor((diff % 3600000) / 60000);
      const s = Math.floor((diff % 60000) / 1000);
      // Only show units whose value is non-zero (zeros are dropped entirely).
      const segs = [];
      if (d > 0) segs.push(`<span><b>${pad(d)}</b>d</span>`);
      if (h > 0) segs.push(`<span><b>${pad(h)}</b>h</span>`);
      if (m > 0) segs.push(`<span><b>${pad(m)}</b>m</span>`);
      if (s > 0) segs.push(`<span><b>${pad(s)}</b>s</span>`);
      if (cdMini) cdMini.innerHTML = segs.join("<i>:</i>");
    };

    const ended = () => {
      clearInterval(this._cd);
      clearInterval(this._cdCycle);
      this.onUnlock();
    };

    const tick = () => {
      const diff = target - Date.now();
      if (diff <= 0 || CONFIG.devUnlock) { ended(); return; }
      updateMini(diff);
    };

    if (CONFIG.devUnlock) { ended(); return; }

    // Live ticker every second; big variation swaps every ~3.5s
    const firstDiff = target - Date.now();
    updateMini(firstDiff);
    showVariation(firstDiff);
    tick();
    this._cd = setInterval(tick, 1000);
    this._cdCycle = setInterval(() => {
      const diff = target - Date.now();
      if (diff <= 0) { ended(); return; }
      showVariation(diff);
    }, 3500);
  },

  onUnlock() {
    if (this.unlocked) return;
    this.unlocked = true;
    this.stopCountdownMusic();   // countdown page is done — stop its playlist
    Doodle.stop();              // and stop the balloon doodle
    CatDoodle.stop();          // and the cat mascot
    WordFloat.stop();          // and the drifting encouragements
    const peek = document.getElementById("peekBtn");
    peek.textContent = "🎉 Tap to open your surprise";
    peek.classList.remove("ghost");
    peek.classList.add("gold", "btn-pulse");
    this.show("unlock");
    // Birthday cake: she blows out the candles (mic, or tap a flame). The Happy
    // Birthday song starts once every candle is out (the cake-cutting moment).
    const begin = document.getElementById("beginBtn");
    if (begin) begin.hidden = true;
    Cake.init(() => {
      const sub = document.getElementById("unlockSub");
      if (sub) sub.textContent = "Your wish is set — let's begin our little adventure 💕";
      if (begin) { begin.hidden = false; begin.classList.add("fade-in"); }
    });
  },

  /* ---- 3. QUESTIONS ---- */
  qIndex: 0,
  startQuestions() {
    this.qIndex = 0;
    // begin generating the procedural trees in the background while she
    // answers — they'll be baked & ready by the time the hub builds.
    try { window.TreeGen && window.TreeGen.prepare(); } catch (_) {}
    this.show("questions");
    this.renderQuestion();
  },
  renderQuestion() {
    const qs = CONFIG.questions;
    const q = qs[this.qIndex];
    const dots = document.getElementById("qDots");
    dots.innerHTML = qs.map((_, i) => `<i class="${i <= this.qIndex ? "on" : ""}"></i>`).join("");
    document.getElementById("qText").textContent = q.q;
    document.getElementById("qHint").textContent = "";
    // make sure the memory overlay is hidden while a question is showing
    document.getElementById("qMemory").classList.remove("show");
    const wrap = document.getElementById("qAnswers");
    wrap.innerHTML = "";
    q.options.forEach((opt, i) => {
      const el = document.createElement("div");
      el.className = "answer-opt";
      el.textContent = opt;
      el.addEventListener("click", () => this.answer(el, i, q));
      // Playful "runaway" wrong answers — they dodge her finger/cursor across
      // the whole screen so the only one she can catch is the sweet (correct) one.
      if (q.runaway && i !== q.correct) {
        el.classList.add("runaway");
        const flee = (ev) => {
          if (ev) ev.preventDefault();
          const r = el.getBoundingClientRect();
          const w = r.width || 200, h = r.height || 54;
          const margin = 12;
          // pick a random spot anywhere in the viewport, kept fully on-screen
          const x = margin + Math.random() * Math.max(1, window.innerWidth - w - margin * 2);
          const y = margin + Math.random() * Math.max(1, window.innerHeight - h - margin * 2);
          const rot = (Math.random() * 26 - 13) | 0;
          el.style.position = "fixed";
          el.style.left = "0";
          el.style.top = "0";
          el.style.width = w + "px";
          el.style.margin = "0";
          el.style.transform = `translate(${x}px, ${y}px) rotate(${rot}deg)`;
          this.teaseQuestion();
        };
        el.addEventListener("pointerenter", flee);
        el.addEventListener("pointerdown", flee);
        el.addEventListener("touchstart", flee, { passive: false });
      }
      wrap.appendChild(el);
    });
  },

  // Cheeky one-liners shown when she tries to tap a runaway (wrong) answer.
  _teaseLines: [
    "Nice try 😏",
    "Nuh-uh, not that one 🙈",
    "Are you sure about that? 💭",
    "That's not my girl 🙃",
    "Catch me if you can 😜",
    "Wrong… but I still love you 💕",
    "Pick the one in the middle 👉💗",
  ],
  _teaseIdx: 0,
  teaseQuestion() {
    const now = Date.now();
    if (now - (this._teaseAt || 0) < 500) return; // throttle
    this._teaseAt = now;
    const line = this._teaseLines[this._teaseIdx % this._teaseLines.length];
    this._teaseIdx++;
    FX.toast(line);
  },
  answer(el, i, q) {
    if (el.classList.contains("locked")) return;
    if (i === q.correct) {
      el.classList.add("correct");
      FX.chime(740);
      FX.confetti({ particleCount: 50, origin: { y: 0.4 } });
      document.querySelectorAll(".answer-opt").forEach((a) => a.classList.add("locked"));
      setTimeout(() => this.showMemory(q), 600);
    } else {
      el.classList.add("wrong");
      document.getElementById("qHint").textContent = "💡 " + q.hint;
      FX.chime(300);
      setTimeout(() => el.classList.remove("wrong"), 500);
    }
  },

  showMemory(q) {
    const m = q.memory || {};
    document.getElementById("memEmoji").textContent = m.emoji || "💖";
    document.getElementById("memTitle").textContent = m.title || "A sweet memory";
    document.getElementById("memText").textContent = m.text || "";
    // photo: show real image if provided & it loads, else fall back to emoji
    const photo = document.getElementById("memPhoto");
    const img = document.getElementById("memImg");
    photo.classList.remove("has-img");
    const memSrc = CONFIG.imgPath(m.img);
    if (memSrc) {
      img.onload = () => photo.classList.add("has-img");
      img.onerror = () => photo.classList.remove("has-img");
      img.src = memSrc;
    } else {
      img.removeAttribute("src");
    }
    const isLast = this.qIndex >= CONFIG.questions.length - 1;
    const nextBtn = document.getElementById("memNext");
    nextBtn.textContent = isLast ? "Begin the surprise 💝" : "Next memory →";
    document.getElementById("qMemory").classList.add("show");
    // celebratory burst from both sides for the full-screen reveal
    FX.confetti({ particleCount: 60, spread: 80, origin: { y: 0.35 } });
    FX.chime(680);
  },

  nextAfterMemory() {
    document.getElementById("qMemory").classList.remove("show");
    this.qIndex++;
    if (this.qIndex < CONFIG.questions.length) this.renderQuestion();
    else this.enterHub();
  },

  enterHub() {
    // Questions are over — fade out / stop the Happy Birthday song.
    if (typeof Music !== "undefined") Music.stop();
    this.show("hub");
    this.buildMap();
    this.renderProgress();
    this.bindHunt();
    this.bindHubHead();
    FX.toast("Explore the map — find all the surprises 💕");
  },

  // The intro panel greets her, then tucks away so she can enjoy the world.
  // A little arrow at the top brings it back on demand.
  bindHubHead() {
    const head = document.getElementById("hubHead");
    const toggle = document.getElementById("hubToggle");
    if (!head || !toggle) return;

    const setState = (collapsed) => {
      head.classList.toggle("tucked", collapsed);
      toggle.classList.toggle("collapsed", collapsed);
      toggle.setAttribute("aria-expanded", String(!collapsed));
      toggle.setAttribute("aria-label", collapsed ? "Show hunt info" : "Hide hunt info");
    };

    // start open, then auto-tuck after a few seconds
    setState(false);
    clearTimeout(this._hubHeadTimer);
    this._hubHeadTimer = setTimeout(() => setState(true), 6000);

    if (!toggle._bound) {
      toggle._bound = true;
      toggle.addEventListener("click", () => {
        clearTimeout(this._hubHeadTimer);
        setState(!head.classList.contains("tucked"));
      });
    }
  },

  /* ---- 4. TREASURE-HUNT MAP ---- */
  // Spot positions as percent of the ground plane. Each is a themed glade
  // reached by forest trails: 0 balloons, 1 cottages, 2 lake, 3 concert,
  // 4 garden, 5 campfire, 6 gifts.
  SPOTS: [
    { x: 38, y: 74 }, { x: 62, y: 72 }, { x: 28, y: 60 }, { x: 72, y: 58 },
    { x: 46, y: 46 }, { x: 58, y: 40 }, { x: 30, y: 22 },
  ],
  CHEST: { x: 64, y: 24 },
  START: { x: 50, y: 86 },
  _target: null,

  buildMap() {
    Map3D.build({
      sections: Sections.list,
      isDone: (key) => this.done.has(key),
      spots: this.SPOTS,
      chest: this.CHEST,
      start: this.START,
      onTarget: (t) => this.setTarget(t),
      onZone: (name, near) => { if (name === "concert" && near) Music.play(); },
    });
  },

  setTarget(t) {
    this._target = t;
    const prompt = document.getElementById("mapPrompt");
    const act = document.querySelector(".dbtn.act");
    if (t && t.type === "chest") {
      prompt.textContent = "Press Enter to open your treasure 💝";
      prompt.classList.add("hot"); act.classList.add("hot");
    } else if (t && t.type === "spot") {
      const f = this.done.has(t.sec.key);
      prompt.textContent = `Press Enter to ${f ? "revisit" : "open"} “${t.sec.name}” ${t.sec.icon}`;
      prompt.classList.add("hot"); act.classList.add("hot");
    } else {
      prompt.textContent = "↑ ↓ walk · ← → turn to explore the map";
      prompt.classList.remove("hot"); act.classList.remove("hot");
    }
  },

  bindHunt() {
    if (this._huntBound) return;
    this._huntBound = true;
    const keys = {
      ArrowUp: "up", ArrowDown: "down", ArrowLeft: "left", ArrowRight: "right",
      Enter: "enter", " ": "enter",
    };
    document.addEventListener("keydown", (e) => {
      const onHub = document.getElementById("screen-hub").classList.contains("active");
      const modalOpen = document.getElementById("modal").classList.contains("open");
      if (!onHub || modalOpen) return;
      if (e.key === "v" || e.key === "V") { if (!e.repeat) { e.preventDefault(); this.toggleView(); } return; }
      const dir = keys[e.key];
      if (!dir) return;
      e.preventDefault();
      if (dir === "enter") { if (!e.repeat) this.tryOpen(); return; }
      Map3D.setInput(dir, true);          // hold to walk/turn — smooth & continuous
    });
    document.addEventListener("keyup", (e) => {
      const dir = keys[e.key];
      if (dir && dir !== "enter") Map3D.setInput(dir, false);
    });
    // never let the avatar "run away" if focus is lost mid-stride
    window.addEventListener("blur", () => Map3D.clearInput());
    document.addEventListener("visibilitychange", () => { if (document.hidden) Map3D.clearInput(); });

    this.bindDpad();
    const vt = document.getElementById("viewToggle");
    if (vt) vt.addEventListener("click", () => this.toggleView());
    this.bindTestMenu();
  },

  // Dev-only shortcut menu: jump straight into any section (timeline, gallery,
  // games…) without walking the trail. Only shown when CONFIG.devUnlock is on.
  bindTestMenu() {
    const btn = document.getElementById("testToggle");
    const menu = document.getElementById("testMenu");
    if (!btn || !menu) return;
    // when dev unlock is off (the real gift), keep the test tools fully hidden
    if (!CONFIG.devUnlock) {
      btn.classList.add("hidden");
      menu.classList.add("hidden");
      return;
    }
    btn.classList.remove("hidden");
    menu.innerHTML =
      `<div class="test-menu-title">Test a section</div>` +
      Sections.list
        .map((s) => `<button type="button" data-key="${s.key}">${s.icon}  ${s.name}</button>`)
        .join("") +
      `<button type="button" data-key="__final">🧰  Final / Treasure</button>`;
    const close = () => menu.classList.add("hidden");
    btn.addEventListener("click", (e) => {
      e.stopPropagation();
      menu.classList.toggle("hidden");
    });
    menu.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-key]");
      if (!b) return;
      close();
      const key = b.dataset.key;
      if (key === "__final") { this.showFinal(); return; }
      const sec = Sections.list.find((s) => s.key === key);
      if (sec) this.openSection(sec);
    });
    // click elsewhere closes the menu
    document.addEventListener("click", (e) => {
      if (!menu.classList.contains("hidden") && !menu.contains(e.target) && e.target !== btn) close();
    });
  },

  // The on-screen arrow pad is the ONLY way to move without a keyboard, so it
  // must show on ANY touch device — phones included (a Xiaomi/Redmi phone has
  // no keyboard, and there's no tap-to-move, so hiding it means she can't walk).
  // `?controls=1` forces the pad on, `?controls=0` forces it off (handy for
  // testing on any device, e.g. a Xiaomi Pad 7 or a laptop with a touchscreen).
  isTablet() {
    const q = new URLSearchParams(location.search).get("controls");
    if (q === "1" || q === "on" || q === "true") return true;
    if (q === "0" || q === "off" || q === "false") return false;
    const coarse = window.matchMedia && window.matchMedia("(pointer: coarse)").matches;
    const touch = coarse || "ontouchstart" in window || navigator.maxTouchPoints > 0;
    return !!touch;
  },

  // On-screen arrow pad (bottom-right) for tablets: hold ▲▼ to walk, ◀▶ to
  // turn (continuous), ⮐ to open the surprise you're standing on.
  bindDpad() {
    const dpad = document.getElementById("dpad");
    if (!dpad) return;
    const sync = () => dpad.classList.toggle("show", this.isTablet());
    sync();
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);

    dpad.querySelectorAll(".dbtn").forEach((b) => {
      const dir = b.dataset.dir;
      const down = (e) => {
        e.preventDefault();
        b.classList.add("pressed");
        if (dir === "enter") this.tryOpen();
        else Map3D.setInput(dir, true);   // hold to walk / turn
      };
      const up = (e) => {
        if (e) e.preventDefault();
        b.classList.remove("pressed");
        if (dir !== "enter") Map3D.setInput(dir, false);
      };
      b.addEventListener("pointerdown", down);
      b.addEventListener("pointerup", up);
      b.addEventListener("pointerleave", up);
      b.addEventListener("pointercancel", up);
    });
  },

  toggleView() {
    const mode = Map3D.toggleView();
    const vt = document.getElementById("viewToggle");
    if (vt) vt.textContent = mode === "first" ? "👁️ First-person" : "🎥 Third-person";
  },

  handleDir(dir) {
    if (dir === "enter") { this.tryOpen(); return; }
    Map3D.move(dir);
  },

  tryOpen() {
    Map3D.clearInput();
    const t = this._target;
    if (!t) { FX.toast("Walk closer to a glowing spot ✨"); return; }
    if (t.type === "chest") { this.showFinal(); return; }
    this.openSection(t.sec);
  },

  tryChest() {
    if (this.done.size >= Sections.list.length) this.showFinal();
    else FX.toast(`Find all ${Sections.list.length} surprises to open it 💝`);
  },

  renderProgress() {
    const total = Sections.list.length;
    const count = this.done.size;
    document.getElementById("hubTotal").textContent = total;
    document.getElementById("hubCount").textContent = count;
    document.getElementById("hubProgress").style.width = (count / total) * 100 + "%";
    const finalBtn = document.getElementById("finalBtn");
    finalBtn.classList.toggle("hidden", count < total);
  },

  /* ---- 5. SECTION MODAL ---- */
  openSection(sec) {
    document.getElementById("modalTitle").textContent = sec.icon + "  " + sec.name;
    const body = document.getElementById("modalBody");
    Sections.open(sec.key, body, (key) => this.completeSection(key));
    const modal = document.getElementById("modal");
    modal.dataset.section = sec.key;
    modal.classList.add("open");
  },
  completeSection(key) {
    if (!this.done.has(key)) {
      this.done.add(key);
      this.save();
      Map3D.setFound(key);
      this.renderProgress();
      // Don't shower while the section view is still open — queue it so it
      // rains over the hunt area once the player closes the modal.
      this._pendingShower = this.done.size === Sections.list.length ? 6 : 2.4;
    }
  },
  closeModal() {
    document.getElementById("modal").classList.remove("open");
    document.getElementById("lightbox").classList.remove("open");
    if (this._pendingShower) {
      const secs = this._pendingShower;
      this._pendingShower = 0;
      const finale = secs >= 6;
      // let the modal finish closing so the confetti shows over the 3D hub
      setTimeout(() => {
        FX.shower(secs);
        if (finale) setTimeout(() => FX.toast("All found! Walk to the treasure chest 🧰"), 600);
      }, 280);
    }
  },

  /* ---- 6. FINAL ---- */
  showFinal() {
    this.show("final");
    const pieces = document.getElementById("finalPieces");
    pieces.innerHTML = Sections.list.map((s) => `<i>${s.icon}</i>`).join("");
    const msg = document.getElementById("finalMsg");
    msg.textContent = "";
    // animate pieces in
    const items = [...pieces.children];
    items.forEach((el, i) => setTimeout(() => el.classList.add("on"), 250 + i * 250));
    setTimeout(() => {
      FX.celebrate();
      this.typeFinal(msg, CONFIG.finalMessage);
    }, 250 + items.length * 250 + 300);
  },
  typeFinal(el, text) {
    let i = 0;
    const tick = () => {
      if (i <= text.length) {
        el.textContent = text.slice(0, i);
        i++;
        setTimeout(tick, text[i - 1] === "\n" ? 90 : 26);
      }
    };
    tick();
  },
};

document.addEventListener("DOMContentLoaded", () => App.init());
