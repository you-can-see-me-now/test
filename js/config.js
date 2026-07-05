/* =========================================================
   CONFIG — Edit everything personal here. No other file needed.
   ========================================================= */

const CONFIG = {
  /* Her birthday, fixed to IST (India Standard Time, UTC+05:30) so the
     countdown hits zero at midnight IST no matter where it's viewed.
     Format: "YYYY-MM-DDTHH:MM:SS+05:30". */
  birthday: "2026-07-05T00:00:00+05:30",

  /* Set true while testing to skip the countdown wait. */
  devUnlock: false,

  /* Number of candles on the birthday cake she blows out (her age, or any
     number you like). Kept small so they fit nicely on screen. */
  candles: 5,

  /* Background music file in assets/audio/ (optional). */
  music: "assets/audio/song.mp3",

  /* ----- COUNTDOWN ENCOURAGEMENTS -----
     Sweet, encouraging lines that drift up the countdown page like lanterns.
     Edit / add / remove freely. Keep them short so they read as they float. */
  encouragements: [
    "You took control of your health 💪",
    "So proud of you 🌟",
    "Stronger every single day 💖",
    "Look how far you've come ✨",
    "Your discipline inspires me 🥰",
    "Healthy, happy, glowing 🌸",
    "You never gave up 👏",
    "My strong, beautiful girl 💗",
    "Every day you shine brighter ☀️",
    "You've got this — always 💫",
    "Nothing can stop you 🦋",
    "I'm so lucky it's you 💕",
  ],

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
      q: "What's the first thing you'll do when you land here with me?",
      options: ["Ask for food 🍔", "Check your phone 📱", "Hug me and never let go 🤗", "Complain about the flight 😮‍💨", "Look for the washroom 🚻", "Take a selfie 🤳"],
      correct: 2,
      runaway: true,
      hint: "The moment I've been waiting for through all this distance 🛬",
      memory: {
        img: "ourSong",
        emoji: "🤗",
        title: "The moment you land",
        text: "The instant you walk through those airport doors, I'm holding you and not letting go. No distance, no goodbyes — just you back in my arms where you belong. Come home to me soon, my love.",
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
    { img: "assets/images/timeline/t1.jpg",  emoji: "👶", title: "Once upon a you", text: "The tiniest you, already stealing every heart." },
    { img: "assets/images/timeline/t2.jpg",  emoji: "🧸", title: "Three and precious", text: "All giggles and wide-eyed wonder at three." },
    { img: "assets/images/timeline/t4.jpg",  emoji: "🌷", title: "Blooming years", text: "The teenage you, quietly finding her sparkle." },
    { img: "assets/images/timeline/t5.jpg",  emoji: "🎓", title: "College days", text: "Bright, curious and beautifully unstoppable." },
    { img: "assets/images/timeline/t6.jpg",  emoji: "🕊️", title: "Just you", text: "In your own little world, wonderfully at ease." },
    { img: "assets/images/timeline/t7.jpg",  emoji: "🎂", title: "Another year of you", text: "Celebrating a birthday, glowing as always." },
    { img: "assets/images/timeline/t8.jpeg", emoji: "🌼", title: "A gentle gaze", text: "Lost in thought, admiring the little things." },
    { img: "assets/images/timeline/t9.jpg",  emoji: "🥻", title: "Draped in grace", text: "Effortlessly elegant in your saree." },
    { img: "assets/images/timeline/t10.jpg", emoji: "🌿", title: "One with nature", text: "At peace, blending into the green around you." },
    { img: "assets/images/timeline/t11.jpg", emoji: "🧘‍♀️", title: "Perfectly still", text: "A playful moment of calm, serene and lovely." },
    { img: "assets/images/timeline/t12.jpg", emoji: "🪔", title: "Glow of the diya", text: "Cradling a little flame that lit up the whole frame." },
    { img: "assets/images/timeline/t13.jpg", emoji: "🥺", title: "The dramatic pout", text: "Pretending to cry — impossibly adorable." },
    { img: "assets/images/timeline/t14.jpg", emoji: "🤝", title: "Never letting go", text: "Your hand in mine, holding on for keeps." },
    { img: "assets/images/timeline/t15.jpg", emoji: "🛶", title: "Into the mangroves", text: "Drifting quietly by boat through the mangrove forest." },
    { img: "assets/images/timeline/t17.jpg", emoji: "🎉", title: "A celebration smile", text: "That radiant smile lighting up the whole party." },
    { img: "assets/images/timeline/t18.jpg", emoji: "💦", title: "Beside the falls", text: "Glowing against the rush of the waterfall." },
    { img: "assets/images/timeline/t20.jpg", emoji: "🚤", title: "Kerala backwaters", text: "Gliding gently through the calm Kerala waters." },
    { img: "assets/images/timeline/t21.jpg", emoji: "🌳", title: "Deep in Gavi", text: "Surrounded by the wild green of Gavi forest." },
    { img: "assets/images/timeline/t23.JPG", emoji: "🎈", title: "Your last birthday", text: "One more beautiful year, celebrated together." },
    { img: "assets/images/timeline/t24.jpg", emoji: "🎄", title: "Among the lights", text: "Sparkling softly in the Christmas glow." },
    { img: "assets/images/timeline/t25.jpg", emoji: "🐶", title: "You & Lolla", text: "With your dearest little companion by your side." },
    { img: "assets/images/timeline/t26.jpg", emoji: "😊", title: "That smile", text: "The smile I fell for, over and over again." },
  ],

  /* ----- GALLERY: photos -----
     `img` is a key from the `images` library above. If the key is empty
     OR the file fails to load, the emoji is shown instead. */
  gallery: [
    { img: "assets/images/story/s1.jpg", emoji: "👯", cap: "With her dearest college friend 💕" },
    { img: "assets/images/story/s2.jpg", emoji: "👪", cap: "Surrounded by family ❤️" },
    { img: "assets/images/story/s4.jpg", emoji: "🎈", cap: "Balloons, cake & her sister 🎉" },
    { img: "assets/images/story/s5.jpg", emoji: "🐟", cap: "Her favourite fish, shared with her sister 🥣" },
    { img: "assets/images/story/s6.jpg", emoji: "🌲", cap: "Our little road into the forest 🛣️" },
    { img: "assets/images/story/s7.jpg", emoji: "😊", cap: "A sweet smile with her little sister 💛" },
    { img: "assets/images/story/s10.jpg", emoji: "🧳", cap: "A little trip, just us 🗺️" },
    { img: "assets/images/story/s11.jpg", emoji: "🌧️", cap: "Face to face in the rain 💞" },
    { img: "assets/images/story/s12.jpg", emoji: "🛕", cap: "A quiet moment at the temple 🙏" },
    { img: "assets/images/story/s13.jpg", emoji: "👩‍👧", cap: "Her and her mother 💕" },
    { img: "assets/images/story/s14.jpg", emoji: "🌞", cap: "Our Pongal, warm and bright 🥛" },
    { img: "assets/images/story/s15.jpg", emoji: "✈️", cap: "Moments before take-off 🧭" },
    { img: "assets/images/story/s16.jpg", emoji: "🎄", cap: "Us, wrapped in Christmas lights ✨" },
  ],

  /* ----- PHOTO BANNERS: big framed boards hidden in the 3D forest -----
     One banner is placed in each hunt glade, a little away from the surprise
     and facing a random way — so she has to walk over and around it to see
     the photo. `img` is a direct path (or a key from the `images` library).
     `cap` is an optional caption plaque shown under the frame.
     Add / remove / reorder freely — extras are used if there are more glades
     than photos (the list simply repeats). Leave empty [] to turn banners off. */
  banners: [
    { img: "assets/images/story/s8.jpg", cap: "Cosy November 🍁" },
    { img: "assets/images/story/s9.jpg", cap: "Our little pair — girl & boy 🚗" },
    { img: "assets/images/story/s17.jpeg", cap: "Together with family 👪" },
    { img: "assets/images/timeline/t3.jpg", cap: "Falling for you 🧡" },
    { img: "assets/images/timeline/t19.jpg", cap: "Still choosing you 💞" },
    { img: "assets/images/timeline/t22.jpg", cap: "Right here, right now 💗" },
    { img: "assets/images/story/s3.jpg", cap: "With her oldest friend 🍽️" },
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

  /* ----- NIGHT SKY NAMES: stars align in the sky to spell each of these,
     rotating to the next one every minute ----- */
  skyNames: ["harshini", "love", "bubu"],

  /* ----- MEMORY MATCH: emoji pairs ----- */
  memory: ["❤️", "🌹", "🎁", "🥂", "💍", "🎂", "🌙", "🦋", "🍫", "🎈", "💌", "🌻", "💕", "🌸", "🍰", "✨", "🥰", "🎀", "💖", "🕊️"],

  /* ----- MEMORY MATCH: sweet reveal shown when every pair is found ----- */
  memoryReward: {
    icon: "💞",
    title: "Every memory leads back to you",
    message:
      "Just like these little pairs, my heart always finds its way back to you. 💕\n\n" +
      "You're the match to every part of me — my calm, my joy, my favourite person. " +
      "On your birthday and every day after, I'll keep choosing you. 🥰\n\n" +
      "Happy Birthday, my love. 🎂",
  },

  /* ----- FINAL REVEAL message ----- */
  finalMessage:
    "You've collected every piece of my heart. 💝\n\n" +
    "Right now there's an ocean between us — you in India, me here in the USA — " +
    "and still, you feel closer to me than anyone ever has.\n\n" +
    "In just a little while you'll be flying here, to me. And I've been counting " +
    "down to that far more than any birthday. 🛫💗\n\n" +
    "Marrying you was the best thing I ever did, and loving you is the best thing " +
    "I get to keep doing — every single day, for the rest of my life.\n\n" +
    "So come home to me soon, my wife. No more oceans, no more goodbyes at " +
    "airports — just you and me, together, for good. 💍\n\n" +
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
