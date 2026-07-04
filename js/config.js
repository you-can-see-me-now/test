/* =========================================================
   CONFIG — Edit everything personal here. No other file needed.
   ========================================================= */

const CONFIG = {
  /* Her birthday, fixed to IST (India Standard Time, UTC+05:30) so the
     countdown hits zero at midnight IST no matter where it's viewed.
     Format: "YYYY-MM-DDTHH:MM:SS+05:30". */
  birthday: "2026-07-05T00:00:00+05:30",

  /* Set true while testing to skip the countdown wait. */
  devUnlock: true,

  /* Number of candles on the birthday cake she blows out (her age, or any
     number you like). Kept small so they fit nicely on screen. */
  candles: 5,

  /* Background music file in assets/audio/ (optional). */
  music: "assets/audio/song.mp3",

  /* =========================================================
     IMAGE LIBRARY — the ONE place to set every photo path.
     1. Drop your photos in assets/images/
     2. Fill in the matching path below, e.g. "assets/images/beach.jpg"
     3. Leave a value as "" to fall back to that item's emoji.
     Every section (questions, gallery, timeline) just points at a key
     from this list by name, so you only ever edit paths in this block.
     ========================================================= */
  images: {
    // — Question flashbacks —
    metQuestion: "assets/images/question-1.jpg",   // "Where did we first meet?"
    ourSong:     "",   // "What's our song?"
    allOfYou:    "",   // "What do I love most about you?"

    // — Memories slideshow (gallery) —
    sunrise:     "",
    iceCream:    "",
    beach:       "",
    christmas:   "",
    celebrate:   "",
    family:      "",
    birthday:    "",
    proposal:    "",

    // — Our Story (timeline) —
    weMet:       "",
    firstTrip:   "",
    movingIn:    "",
    wedding:     "",
    today:       "",
  },

  /* 2–3 entry questions. correct = index of the right option.
     memory = a sweet flashback shown after she answers correctly.
     memory.img = a key from the `images` library above (or "" for emoji). */
  questions: [
    {
      q: "Where did we first meet?",
      options: ["At a coffee shop", "Right there at your home 🏡", "On a hiking trail", "At work"],
      correct: 1,
      hint: "Somewhere that would one day feel like home to me 🏡",
      memory: {
        img: "metQuestion",
        emoji: "🏡",
        title: "The day it all began",
        text: "Right there at your home, the moment I saw you I knew. I still remember your smile and the way my heart wouldn't settle.",
      },
    },
    {
      q: "What's *our* song?",
      options: ["Perfect — Ed Sheeran", "All of Me — John Legend", "Thinking Out Loud", "Your call ❤️"],
      correct: 0,
      hint: "The one we always hum together.",
      memory: {
        img: "ourSong",
        emoji: "🎵",
        title: "Our song",
        text: "Every time it plays, I'm back dancing with you in the kitchen at midnight. That's our forever sound.",
      },
    },
    {
      q: "What do I love most about you?",
      options: ["Your smile", "Your kindness", "Everything", "All of the above"],
      correct: 3,
      hint: "There's only one honest answer here 😉",
      memory: {
        img: "allOfYou",
        emoji: "💖",
        title: "All of you",
        text: "Your smile, your heart, your little quirks — there isn't a single piece of you I'd ever change.",
      },
    },
  ],

  /* ----- ROULETTE: prizes she can spin and win ----- */
  roulette: [
    "A romantic dinner 🍝",
    "Breakfast in bed 🥞",
    "A weekend getaway ✈️",
    "Movie night, your pick 🎬",
    "A full spa day 💆‍♀️",
    "A heartfelt love note 💌",
    "Dessert of your choice 🍰",
    "A wish I'll make true 🌟",
  ],

  /* ----- TIMELINE: your milestones -----
     `img` is a key from the `images` library above (or "" for the emoji). */
  timeline: [
    { date: "2019", img: "weMet",     emoji: "💫", title: "The night we met", text: "I knew you were special the moment you laughed." },
    { date: "2020", img: "firstTrip", emoji: "🧳", title: "Our first trip", text: "Getting lost together was the best part." },
    { date: "2021", img: "movingIn",  emoji: "🏡", title: "Moving in", text: "Home became wherever you are." },
    { date: "2022", img: "wedding",   emoji: "💍", title: "We said 'I do'", text: "The happiest day of my life." },
    { date: "Today", img: "today",    emoji: "🎂", title: "Another year of you", text: "And a thousand more to come." },
  ],

  /* ----- GALLERY: photos -----
     `img` is a key from the `images` library above. If the key is empty
     OR the file fails to load, the emoji is shown instead. */
  gallery: [
    { img: "sunrise",   emoji: "🌅", cap: "That sunrise we chased" },
    { img: "iceCream",  emoji: "🍦", cap: "Ice cream dates" },
    { img: "beach",     emoji: "🏖️", cap: "Beach days" },
    { img: "christmas", emoji: "🎄", cap: "Our first Christmas" },
    { img: "celebrate", emoji: "🥂", cap: "Celebrating us" },
    { img: "family",    emoji: "🐾", cap: "Our little family" },
    { img: "birthday",  emoji: "🎂", cap: "Birthdays together" },
    { img: "proposal",  emoji: "💍", cap: "The big yes" },
  ],

  /* ----- WORD SEARCH: meaningful words (UPPERCASE, no spaces) ----- */
  wordSearch: ["LOVE", "FOREVER", "ALWAYS", "HAPPY", "SOULMATE"],

  /* ----- WORD HUNT REWARD: the words assemble into a secret message ----- *
     Shown once every word is found. Wrap any of the hunt words in {WORD}
     and they'll be highlighted as the "found" gold words in the reveal. */
  wordSearchReward: {
    icon: "💌",
    title: "You found the hidden message",
    // Uses the found words (in {braces}) woven into a little promise.
    message:
      "My {LOVE} for you lasts {FOREVER}.\n" +
      "I'll {ALWAYS} be the reason you're {HAPPY},\n" +
      "because you are my {SOULMATE}. 💞",
    // A tangible keepsake line at the bottom of the card.
    note: "Redeem this for a whole day that's all about you 🎀",
  },

  /* ----- SCRATCH CARD: hidden reveal ----- */
  scratch: {
    icon: "🎟️",
    title: "One Magical Date Night",
    text: "Redeemable anytime — just say the word ❤️",
  },

  /* ----- LOVE LETTER: typed out letter ----- */
  loveLetter:
    "My dearest,\n\n" +
    "From the first day to this one, you've made every moment brighter. " +
    "Your laugh is my favourite sound, your happiness my favourite goal.\n\n" +
    "Thank you for being you — patient, kind, and endlessly wonderful. " +
    "On your birthday, I just want you to feel as loved as you make me feel every single day.\n\n" +
    "Happy Birthday, my love.\n— Always yours ❤️",

  /* ----- MEMORY MATCH: emoji pairs ----- */
  memory: ["❤️", "🌹", "🎁", "🥂", "💍", "🎂"],

  /* ----- FINAL REVEAL message ----- */
  finalMessage:
    "You've collected every piece of my heart. 💝\n\n" +
    "But the real surprise isn't on this screen — it's waiting for you. " +
    "Look in the place where we keep our happiest memories…\n\n" +
    "Happy Birthday, my love. Here's to forever. 🥂",

  /* Resolve an image key from the `images` library to its path.
     Returns "" when the key is empty or unknown, so callers fall back
     to the emoji. (Also passes through a raw path if one is given.) */
  imgPath(key) {
    if (!key) return "";
    if (this.images && key in this.images) return this.images[key];
    return key; // allow a direct "assets/images/..." path too
  },
};
