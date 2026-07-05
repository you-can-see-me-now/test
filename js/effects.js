/* =========================================================
   EFFECTS — hearts, confetti, toast, sound, music
   ========================================================= */

const FX = {
  /* Spawn drifting hearts in the background */
  hearts() {
    const layer = document.getElementById("hearts");
    const glyphs = [
      "❤️", "💕", "💗", "💖", "💝", "💞",   // hearts
      "🌸", "🌺", "🌷", "🌹", "🌟", "✨",   // flowers & sparkles
      "🎁", "🎀", "🎈", "🎉", "🎊", "🥳",   // party & gifts
      "😊", "😍", "🥰", "😘", "😄", "🤗",   // smileys
      "🧁", "🍰", "🎂", "🍫", "🍓", "🦋",   // treats & butterfly
    ];
    const COUNT = 34;
    // Shuffle so each refresh feels different and types are mixed
    const pool = [...glyphs].sort(() => Math.random() - 0.5);
    for (let i = 0; i < COUNT; i++) {
      const s = document.createElement("span");
      s.textContent = pool[i % pool.length];
      s.style.setProperty("--x", Math.random() * 100 + "%");
      s.style.setProperty("--s", 14 + Math.random() * 26 + "px");
      s.style.setProperty("--d", 11 + Math.random() * 13 + "s");
      s.style.setProperty("--delay", Math.random() * 14 + "s");
      layer.appendChild(s);
    }
  },

  /* Confetti burst */
  confetti(opts = {}) {
    if (typeof confetti !== "function") return;
    const base = {
      particleCount: 90,
      spread: 75,
      origin: { y: 0.6 },
      colors: ["#ff6ea0", "#ffd76e", "#b79cff", "#ffffff", "#ff3d80"],
    };
    confetti({ ...base, ...opts });
  },

  /* Big celebration (used at unlock & final) */
  celebrate() {
    if (typeof confetti !== "function") return;
    const end = Date.now() + 1500;
    (function frame() {
      FX.confetti({ particleCount: 6, angle: 60, spread: 55, origin: { x: 0 } });
      FX.confetti({ particleCount: 6, angle: 120, spread: 55, origin: { x: 1 } });
      if (Date.now() < end) requestAnimationFrame(frame);
    })();
    FX.confetti({ particleCount: 160, spread: 100, origin: { y: 0.5 } });
  },

  /* A sustained confetti SHOWER raining from the top across the full width.
     Used when every hunt is finished — a big "you did it" celebration. */
  shower(seconds = 6) {
    if (typeof confetti !== "function") return;
    const colors = ["#ff6ea0", "#ffd76e", "#b79cff", "#8ef0e0", "#ffffff", "#ff3d80", "#67e8f9"];
    const end = Date.now() + seconds * 1000;
    (function rain() {
      // a wide curtain of confetti dropping from just above the top edge
      confetti({
        particleCount: 7,
        startVelocity: 0,
        ticks: 320,
        gravity: 0.7,
        spread: 360,
        origin: { x: Math.random(), y: -0.1 },
        colors,
        scalar: 1.1,
        shapes: ["circle", "square"],
      });
      if (Date.now() < end) requestAnimationFrame(rain);
    })();
    // a couple of celebratory cannon bursts to kick it off
    FX.confetti({ particleCount: 160, spread: 100, origin: { y: 0.5 } });
    setTimeout(() => {
      FX.confetti({ particleCount: 80, angle: 60, spread: 70, origin: { x: 0, y: 0.7 } });
      FX.confetti({ particleCount: 80, angle: 120, spread: 70, origin: { x: 1, y: 0.7 } });
    }, 250);
    FX.chime(784);
    setTimeout(() => FX.chime(988), 200);
  },

  /* Toast message */
  toast(msg, ms = 2600) {
    const t = document.getElementById("toast");
    t.textContent = msg;
    t.classList.add("show");
    clearTimeout(t._timer);
    t._timer = setTimeout(() => t.classList.remove("show"), ms);
  },

  /* Tiny synthesized chime (no audio file needed) */
  chime(freq = 660) {
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      const ctx = (FX._actx ||= new Ctx());
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = freq;
      g.gain.setValueAtTime(0.0001, ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.18, ctx.currentTime + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.4);
      o.connect(g).connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + 0.42);
    } catch (_) {}
  },
};

/* ---- Background music controller ---- */
const Music = {
  el: null,
  toggleBtn: null,
  init() {
    this.el = document.getElementById("bgm");
    this.toggleBtn = document.getElementById("musicToggle");
    this.toggleBtn.addEventListener("click", () => this.toggle());
  },
  play() {
    if (!this.el) return;
    this.el.volume = 0.4;
    this.el.play().then(() => {
      this.toggleBtn.classList.add("playing");
    }).catch(() => {
      /* No audio file yet — silently ignore */
    });
  },
  toggle() {
    if (!this.el) return;
    if (this.el.paused) {
      this.play();
    } else {
      this.el.pause();
      this.toggleBtn.classList.remove("playing");
    }
  },
  /* Gently fade the song out, then stop it (used when questions end). */
  stop() {
    if (!this.el || this.el.paused) return;
    const el = this.el;
    clearInterval(this._fade);
    this._fade = setInterval(() => {
      el.volume = Math.max(0, el.volume - 0.05);
      if (el.volume <= 0.001) {
        clearInterval(this._fade);
        el.pause();
        el.currentTime = 0;
        el.volume = 0.4;
        this.toggleBtn && this.toggleBtn.classList.remove("playing");
      }
    }, 60);
  },
};

/* =========================================================
   DOODLE — a little "poke-the-balloon" game on the countdown page.
   Balloons drift up; tap one to pop it (confetti + squeak + a silly
   message). Purely for fun while she waits. Runs only on countdown.
   ========================================================= */
const Doodle = {
  layer: null,
  _timer: null,
  _running: false,
  COLORS: ["#ff6ea0", "#ffd76e", "#b79cff", "#8ef0e0", "#ff9ff3", "#ff3d80"],
  MSGS: [
    "pop! 🎈", "boop 🫶", "hee hee 😆", "eee! ✨", "again! 🎉", "gotcha 😜",
    "so close 💕", "almost time ⏳", "you're cute 🥰", "wheee 🎊", "one more? 🎈",
  ],

  start() {
    this.layer = document.getElementById("balloonLayer");
    if (!this.layer || this._running) return;
    this._running = true;
    // spawn a balloon every so often (a few float at once)
    const spawn = () => {
      if (!this._running) return;
      this.spawn();
      this._timer = setTimeout(spawn, 1100 + Math.random() * 1400);
    };
    // a couple to begin with, then the steady trickle
    this.spawn(); setTimeout(() => this.spawn(), 500);
    this._timer = setTimeout(spawn, 1200);
  },

  stop() {
    this._running = false;
    clearTimeout(this._timer);
    if (this.layer) this.layer.innerHTML = "";
  },

  spawn() {
    if (!this.layer) return;
    const b = document.createElement("button");
    b.className = "balloon";
    b.type = "button";
    b.setAttribute("aria-label", "Pop the balloon");
    const color = this.COLORS[(Math.random() * this.COLORS.length) | 0];
    const size = 44 + Math.random() * 34;                 // px width
    const dur = 7 + Math.random() * 6;                    // seconds to float up
    b.style.setProperty("--c", color);
    b.style.setProperty("--x", (4 + Math.random() * 88) + "%");
    b.style.setProperty("--w", size + "px");
    b.style.setProperty("--dur", dur + "s");
    b.style.setProperty("--sway", (Math.random() * 2 - 1) * 40 + "px");
    const pop = (e) => { e.preventDefault(); e.stopPropagation(); this.pop(b); };
    b.addEventListener("click", pop);
    // remove when it finishes floating (un-popped)
    b.addEventListener("animationend", () => b.remove());
    this.layer.appendChild(b);
  },

  pop(b) {
    if (b.dataset.popped) return;
    b.dataset.popped = "1";
    // confetti burst at the balloon's position
    const r = b.getBoundingClientRect();
    if (typeof confetti === "function") {
      confetti({
        particleCount: 26, spread: 60, startVelocity: 22, scalar: 0.8,
        origin: { x: (r.left + r.width / 2) / window.innerWidth,
                  y: (r.top + r.height / 2) / window.innerHeight },
        colors: this.COLORS,
      });
    }
    FX.chime(520 + Math.random() * 400);   // silly squeak
    // a little message flutters out
    const msg = document.createElement("span");
    msg.className = "balloon-msg";
    msg.textContent = this.MSGS[(Math.random() * this.MSGS.length) | 0];
    msg.style.left = (r.left + r.width / 2) + "px";
    msg.style.top = (r.top) + "px";
    document.body.appendChild(msg);
    setTimeout(() => msg.remove(), 1200);
    b.classList.add("pop");
    setTimeout(() => b.remove(), 260);
  },
};

/* =========================================================
   WORD FLOAT — gentle encouraging lines that drift up the countdown
   page like paper lanterns. Purely decorative (non-interactive) so they
   never get in the way of the poppable balloons. Runs only on the
   countdown page; the lines come from CONFIG.encouragements.
   ========================================================= */
const WordFloat = {
  layer: null,
  _timer: null,
  _running: false,
  _bag: [],   // shuffled queue so every line shows before any repeats

  // draw the next line, reshuffling the bag once it's empty
  next() {
    const list = (typeof CONFIG !== "undefined" && Array.isArray(CONFIG.encouragements))
      ? CONFIG.encouragements : [];
    if (!list.length) return null;
    if (!this._bag.length) {
      this._bag = list.slice();
      for (let i = this._bag.length - 1; i > 0; i--) {
        const j = (Math.random() * (i + 1)) | 0;
        const t = this._bag[i]; this._bag[i] = this._bag[j]; this._bag[j] = t;
      }
    }
    return this._bag.pop();
  },

  start() {
    this.layer = document.getElementById("wordFloatLayer");
    if (!this.layer || this._running) return;
    if (!(typeof CONFIG !== "undefined" && Array.isArray(CONFIG.encouragements) && CONFIG.encouragements.length)) return;
    this._running = true;
    const spawn = () => {
      if (!this._running) return;
      this.spawn();
      this._timer = setTimeout(spawn, 2600 + Math.random() * 2600);
    };
    this.spawn();
    this._timer = setTimeout(spawn, 1800);
  },

  stop() {
    this._running = false;
    clearTimeout(this._timer);
    if (this.layer) this.layer.innerHTML = "";
    this._bag = [];
  },

  spawn() {
    if (!this.layer) return;
    const text = this.next();
    if (!text) return;
    const w = document.createElement("span");
    w.className = "float-word";
    w.textContent = text;
    const dur = 12 + Math.random() * 6;                 // seconds to drift up
    w.style.setProperty("--x", (8 + Math.random() * 78) + "%");
    w.style.setProperty("--dur", dur + "s");
    w.style.setProperty("--sway", (Math.random() * 2 - 1) * 34 + "px");
    w.style.setProperty("--tilt", (Math.random() * 6 - 3) + "deg");
    w.addEventListener("animationend", () => w.remove());
    this.layer.appendChild(w);
  },
};

/* =========================================================
   CAT — an impatient cake-cat mascot that idles in the corner of the
   countdown page, cycling through cute "still waiting" antics. Pet it
   (tap) for a happy purr. Runs only on the countdown page.
   ========================================================= */
const CatDoodle = {
  el: null,
  emoji: null,
  sign: null,
  _timer: null,
  _running: false,
  // cheeky things the sign flips through
  SIGNS: ["soon™", "1 more sleep!", "is it time yet?", "🎂?", "so excited!",
          "almost…", "patience 🐾", "any minute now"],
  // each antic = a css class on the cat for a moment + optional sign/emoji swap
  ANTICS: [
    { cls: "cat-tap",   ms: 1600 },   // taps the clock/foot
    { cls: "cat-peek",  ms: 1800, emoji: "🙀" }, // peeks, wide eyes
    { cls: "cat-nap",   ms: 2600, emoji: "😴" }, // naps
    { cls: "cat-wiggle",ms: 1400, emoji: "😸" }, // excited wiggle
    { cls: "cat-look",  ms: 1500 },   // glances at the timer
    { cls: "cat-pounce",ms: 1400, emoji: "😼" }, // bats at a balloon
  ],

  start() {
    this.el = document.getElementById("doodleCat");
    this.emoji = document.getElementById("catEmoji");
    this.sign = document.getElementById("catSign");
    if (!this.el || this._running) return;
    this._running = true;
    const pet = (e) => { e && e.preventDefault(); this.pet(); };
    this.el.addEventListener("click", pet);
    this.el.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") pet(e);
    });
    // kick off the idle loop after a short beat
    this._timer = setTimeout(() => this.next(), 900);
  },

  stop() {
    this._running = false;
    clearTimeout(this._timer);
  },

  next() {
    if (!this._running || !this.el) return;
    const a = this.ANTICS[(Math.random() * this.ANTICS.length) | 0];
    // clear any previous antic classes
    this.ANTICS.forEach((x) => this.el.classList.remove(x.cls));
    this.el.classList.add(a.cls);
    if (a.emoji && this.emoji) this.emoji.textContent = a.emoji;
    // sometimes flip the little sign
    if (this.sign && Math.random() < 0.6) {
      this.sign.textContent = this.SIGNS[(Math.random() * this.SIGNS.length) | 0];
      this.sign.classList.add("show");
      setTimeout(() => this.sign && this.sign.classList.remove("show"), Math.min(a.ms, 1600));
    }
    setTimeout(() => {
      if (!this.el) return;
      this.el.classList.remove(a.cls);
      if (this.emoji) this.emoji.textContent = "🐱";     // back to resting face
    }, a.ms);
    // schedule the next antic with a little idle gap
    this._timer = setTimeout(() => this.next(), a.ms + 700 + Math.random() * 1600);
  },

  pet() {
    if (!this.el) return;
    if (this.emoji) this.emoji.textContent = "😻";
    this.el.classList.remove("cat-happy"); void this.el.offsetWidth;
    this.el.classList.add("cat-happy");
    FX.chime(660 + Math.random() * 120);
    // a heart pops from the cat
    const r = this.el.getBoundingClientRect();
    const h = document.createElement("span");
    h.className = "cat-heart";
    h.textContent = "💛";
    h.style.left = (r.left + r.width / 2) + "px";
    h.style.top = (r.top) + "px";
    document.body.appendChild(h);
    setTimeout(() => h.remove(), 1000);
    setTimeout(() => { if (this.emoji) this.emoji.textContent = "🐱"; }, 900);
  },
};

/* =========================================================
   CAKE — a birthday cake whose candles she blows out using the
   real microphone (with a tap-the-flame fallback). Calls the
   supplied onComplete() once every candle is out.
   ========================================================= */
const Cake = {
  candles: [],
  lit: 0,
  done: false,
  _raf: null,
  _stream: null,
  _analyser: null,
  _freq: null,
  _lastOut: 0,
  _blowFrames: 0,
  _relightsLeft: 0,
  _pendingRelight: 0,
  _relightTimers: [],
  _onComplete: null,
  _safety: null,

  /* Build the candles and start listening. onComplete fires when all are out. */
  init(onComplete) {
    this._onComplete = onComplete;
    this.done = false;
    this._lastOut = 0;
    // trick candles: 2 or 3 of them will magically re-light after being blown
    this._relightsLeft = 2 + Math.round(Math.random());
    this._pendingRelight = 0;
    this._relightTimers.forEach((t) => clearTimeout(t));
    this._relightTimers = [];
    const wrap = document.getElementById("cakeCandles");
    const cake = document.getElementById("cake");
    if (!wrap) { if (onComplete) onComplete(); return; }

    const n = Math.max(1, Math.min(12, (CONFIG && CONFIG.candles) || 5));
    wrap.innerHTML = "";
    this.candles = [];
    for (let i = 0; i < n; i++) {
      const c = document.createElement("div");
      c.className = "candle";
      const flame = document.createElement("span");
      flame.className = "flame";
      c.appendChild(flame);
      // tap-a-flame fallback (always works, even if the mic is denied)
      c.addEventListener("click", () => this.blowOut());
      wrap.appendChild(c);
      this.candles.push(c);
    }
    this.lit = n;

    // Blow-detection starts only AFTER she taps the cake (a user gesture that
    // also lets the browser grant the mic). Until then: tap a flame works.
    if (cake) cake.addEventListener("click", () => this.startMic());
    const hint0 = document.getElementById("cakeHint");
    if (hint0) hint0.textContent = "👆 Tap the cake, then blow out your candles 🌬️";

    // safety net: never leave her stuck — reveal the way forward after a while
    clearTimeout(this._safety);
    this._safety = setTimeout(() => {
      const hint = document.getElementById("cakeHint");
      if (!this.done && hint && !this._analyser) hint.textContent = "Tap each flame to blow it out 🎂";
    }, 20000);
  },

  /* Ask for the microphone and watch the incoming sound for a "blow". */
  async startMic() {
    if (this._analyser || this.done) return;   // already listening / finished
    const hint = document.getElementById("cakeHint");
    try {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) throw 0;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      this._stream = stream;
      const Ctx = window.AudioContext || window.webkitAudioContext;
      const ctx = (FX._actx ||= new Ctx());
      if (ctx.state === "suspended") { try { await ctx.resume(); } catch (_) {} }
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 2048;
      analyser.smoothingTimeConstant = 0.6;
      src.connect(analyser);
      this._analyser = analyser;
      this._freq = new Uint8Array(analyser.frequencyBinCount);
      this._blowFrames = 0;
      if (hint) hint.textContent = "🎤 Take a DEEP breath… and blow hard! 🌬️";
      this._loop();
    } catch (_) {
      // mic unavailable or denied → tap-only mode
      if (hint) hint.textContent = "Tap each flame to blow it out 🎂";
    }
  },

  /* Per-frame: a real "blow" is a SUSTAINED, broadband breath — its energy is
     tilted toward the highs (unlike speech/music, which is low-heavy & tonal).
     Only a blow that holds for several frames extinguishes a candle. */
  _loop() {
    if (this.done || !this._analyser) return;
    const a = this._analyser, freq = this._freq;
    a.getByteFrequencyData(freq);

    const ctx = FX._actx;
    const binHz = (ctx ? ctx.sampleRate : 44100) / a.fftSize;
    const hi0 = Math.floor(2000 / binHz);                 // high band 2–7kHz (breath "wind")
    const hi1 = Math.min(freq.length - 1, Math.floor(7000 / binHz));

    let total = 0, high = 0;
    for (let i = 0; i < freq.length; i++) total += freq[i];
    for (let i = hi0; i <= hi1; i++) high += freq[i];
    const avg = total / freq.length;                      // overall loudness 0..255
    const highFrac = high / Math.max(1, total);           // share of energy in the highs

    // gentle live feedback: flames lean/grow with any sound
    const wind = 1 + Math.min(0.6, avg / 90);
    const cc = document.getElementById("cakeCandles");
    if (cc) cc.style.setProperty("--wind", wind.toFixed(2));

    // Blow test — kept forgiving so a real blow always registers. A breath is
    // either broadband/high-frequency (highFrac) OR just plain loud & sustained.
    // Talking sits low & quiet-ish, so a modest loudness floor still filters it.
    const isBlowFrame = (avg > 15 && highFrac > 0.26) || avg > 42;
    this._blowFrames = isBlowFrame ? this._blowFrames + 1 : 0;

    // hold it briefly (~65ms) so a stray sound doesn't count
    const now = performance.now();
    if (this._blowFrames >= 4 && this.lit > 0 && now - this._lastOut > 280) {
      this._lastOut = now;
      this.blowOut();
    }
    this._raf = requestAnimationFrame(() => this._loop());
  },

  /* Extinguish the next lit candle; celebrate when the last one goes out.
     Some candles are "trick candles" that magically re-light a moment later. */
  blowOut() {
    if (this.done) return;
    const c = this.candles.find((x) => !x.classList.contains("out"));
    if (!c) return;
    c.classList.add("out");
    FX.chime(660 + Math.random() * 80);

    // decide if this one is a trick candle that re-lights shortly after
    if (this._relightsLeft > 0 && Math.random() < 0.6) {
      this._relightsLeft--;
      this._pendingRelight++;
      const t = setTimeout(() => this.relight(c), 700 + Math.random() * 900);
      this._relightTimers.push(t);
    }

    this.lit = this.candles.filter((x) => !x.classList.contains("out")).length;
    if (this.lit === 0 && this._pendingRelight === 0) this.finish();
  },

  /* A trick candle springs back to life — blow again! */
  relight(c) {
    if (this.done) return;
    this._pendingRelight = Math.max(0, this._pendingRelight - 1);
    if (!c.classList.contains("out")) return;   // already re-lit some other way
    c.classList.remove("out");
    c.classList.add("relit");
    setTimeout(() => c.classList.remove("relit"), 700);
    FX.chime(392 + Math.random() * 40);          // cheeky low note
    this.lit = this.candles.filter((x) => !x.classList.contains("out")).length;
    const hint = document.getElementById("cakeHint");
    if (hint && !this.done) hint.textContent = "😜 A trick candle re-lit — blow again!";
  },

  finish() {
    if (this.done) return;
    this.done = true;
    cancelAnimationFrame(this._raf);
    clearTimeout(this._safety);
    this._relightTimers.forEach((t) => clearTimeout(t));
    this._relightTimers = [];
    this._pendingRelight = 0;
    this.stopMic();
    const cake = document.getElementById("cake");
    if (cake) { cake.classList.remove("blown"); void cake.offsetWidth; cake.classList.add("blown"); }
    const hint = document.getElementById("cakeHint");
    if (hint) hint.textContent = "🎂 Happy Birthday! Time to cut the cake 🔪✨";
    // Candles are out — start the Happy Birthday song for the cake cutting.
    if (typeof Music !== "undefined") Music.play();
    FX.celebrate();
    FX.chime(784);
    setTimeout(() => FX.chime(988), 180);
    setTimeout(() => FX.chime(1175), 360);
    if (this._onComplete) this._onComplete();
  },

  stopMic() {
    this._analyser = null;
    if (this._stream) {
      try { this._stream.getTracks().forEach((t) => t.stop()); } catch (_) {}
      this._stream = null;
    }
  },
};
