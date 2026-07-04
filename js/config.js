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

  /* ----- TIMELINE: your milestones (photos from assets/images/timeline/) -----
     Shown in the same order as the renamed t1…t26 photo files.
     `img` is a direct path (or a key from the `images` library, or "" for emoji). */
  timeline: [
    { img: "assets/images/timeline/t1.jpg",  emoji: "💫", title: "Where it all began", text: "The very first chapter of us." },
    { img: "assets/images/timeline/t2.jpg",  emoji: "🍂", title: "Getting to know you", text: "Every day with you felt brand new." },
    { img: "assets/images/timeline/t3.jpg",  emoji: "🧡", title: "Falling for you", text: "Little moments, big feelings." },
    { img: "assets/images/timeline/t4.jpg",  emoji: "❄️", title: "Cosy together", text: "Making the cold feel warm." },
    { img: "assets/images/timeline/t5.jpg",  emoji: "☀️", title: "Sunny days", text: "Adventures in the summer light." },
    { img: "assets/images/timeline/t6.jpg",  emoji: "🍁", title: "Us, growing", text: "Season by season, closer." },
    { img: "assets/images/timeline/t7.jpg",  emoji: "💛", title: "Little joys", text: "Ordinary days made magic." },
    { img: "assets/images/timeline/t8.jpeg", emoji: "🏡", title: "Side by side", text: "Wherever you are is home." },
    { img: "assets/images/timeline/t9.jpg",  emoji: "🔥", title: "Warm evenings", text: "Cosy nights, warmer hearts." },
    { img: "assets/images/timeline/t10.jpg", emoji: "🥂", title: "Celebrations", text: "Toasting to us." },
    { img: "assets/images/timeline/t11.jpg", emoji: "🎁", title: "Together always", text: "Wrapping up another year of love." },
    { img: "assets/images/timeline/t12.jpg", emoji: "✨", title: "A fresh start", text: "New year, same beautiful you." },
    { img: "assets/images/timeline/t13.jpg", emoji: "🌸", title: "Spring with you", text: "Blooming right alongside us." },
    { img: "assets/images/timeline/t14.jpg", emoji: "🌇", title: "Golden hour", text: "You, glowing in the evening light." },
    { img: "assets/images/timeline/t15.jpg", emoji: "🌟", title: "Bright moments", text: "Every one better because of you." },
    { img: "assets/images/timeline/t17.jpg", emoji: "🎄", title: "Festive us", text: "Laughter and fairy lights." },
    { img: "assets/images/timeline/t18.jpg", emoji: "🎊", title: "Holiday moments", text: "Every holiday is better with you." },
    { img: "assets/images/timeline/t19.jpg", emoji: "💞", title: "Still choosing you", text: "Always, in every season." },
    { img: "assets/images/timeline/t20.jpg", emoji: "📖", title: "Making memories", text: "Still writing our story." },
    { img: "assets/images/timeline/t21.jpg", emoji: "😊", title: "These days", text: "More reasons to smile." },
    { img: "assets/images/timeline/t22.jpg", emoji: "💗", title: "Right now", text: "Loving you more each day." },
    { img: "assets/images/timeline/t23.JPG", emoji: "💕", title: "One to treasure", text: "One of the many moments I hold close." },
    { img: "assets/images/timeline/t24.jpg", emoji: "🌹", title: "My favourite view", text: "It's always you." },
    { img: "assets/images/timeline/t25.jpg", emoji: "🥰", title: "You and me", text: "My favourite place to be." },
    { img: "assets/images/timeline/t26.jpg", emoji: "♾️", title: "Timeless", text: "Timeless, like my love for you." },
  ],

  /* ----- GALLERY: photos -----
     `img` is a key from the `images` library above. If the key is empty
     OR the file fails to load, the emoji is shown instead. */
  gallery: [
    { img: "assets/images/story/IMG_20200318_182043.jpg", emoji: "💫", cap: "Early days" },
    { img: "assets/images/story/IMG_20200730_202002.jpg", emoji: "☀️", cap: "Summer smiles" },
    { img: "assets/images/story/IMG_20201017_143119.jpg", emoji: "🍂", cap: "Autumn together" },
    { img: "assets/images/story/IMG20210705002606.jpg", emoji: "🌙", cap: "Midnight moments" },
    { img: "assets/images/story/IMG20210722133030.jpg", emoji: "🌼", cap: "That day out" },
    { img: "assets/images/story/IMG20210722143811.jpg", emoji: "📸", cap: "More of that day" },
    { img: "assets/images/story/IMG20210929204738.jpg", emoji: "🌆", cap: "Evenings with you" },
    { img: "assets/images/story/IMG_20211105_163948.jpg", emoji: "🍁", cap: "Cosy November" },
    { img: "assets/images/story/IMG20211110182729.jpg", emoji: "🚶", cap: "Little adventures" },
    { img: "assets/images/story/IMG20211226095358.jpg", emoji: "🎄", cap: "Festive cheer" },
    { img: "assets/images/story/IMG_20230819_093811.jpg", emoji: "🌧️", cap: "Monsoon memories" },
    { img: "assets/images/story/20240114_092034.jpg", emoji: "🎉", cap: "New year, us" },
    { img: "assets/images/story/IMG_20240415_112856.jpg", emoji: "🌸", cap: "Spring vibes" },
    { img: "assets/images/story/20250114_104118.jpg", emoji: "💕", cap: "Still us" },
    { img: "assets/images/story/20250626_163857.jpg", emoji: "☀️", cap: "Summer love" },
    { img: "assets/images/story/20251231_230952.jpg", emoji: "🥂", cap: "Year's end together" },
    { img: "assets/images/story/IMG_8552.jpeg", emoji: "💗", cap: "Forever favourite" },
  ],

  /* ----- PHOTO BANNERS: big framed boards hidden in the 3D forest -----
     One banner is placed in each hunt glade, a little away from the surprise
     and facing a random way — so she has to walk over and around it to see
     the photo. `img` is a direct path (or a key from the `images` library).
     `cap` is an optional caption plaque shown under the frame.
     Add / remove / reorder freely — extras are used if there are more glades
     than photos (the list simply repeats). Leave empty [] to turn banners off. */
  banners: [
    { img: "assets/images/story/IMG_20200318_182043.jpg", cap: "Where it began 💫" },
    { img: "assets/images/story/IMG20210705002606.jpg", cap: "Us 🌙" },
    { img: "assets/images/story/IMG20210722143811.jpg", cap: "That day 📸" },
    { img: "assets/images/story/IMG20211226095358.jpg", cap: "Festive us 🎄" },
    { img: "assets/images/story/20240114_092034.jpg", cap: "New year, us 🎉" },
    { img: "assets/images/story/20250626_163857.jpg", cap: "Summer love ☀️" },
    { img: "assets/images/story/IMG_8552.jpeg", cap: "Forever favourite 💗" },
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
