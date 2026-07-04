# Birthday Surprise Website 🎂❤️

A personal, interactive birthday surprise for my wife — a website that starts with a
countdown to her birthday, unlocks a series of fun games and memories, and ends with a
final heartfelt reveal.

> Built with plain **HTML, CSS, and JavaScript** — no framework, easy to host for free.

## Experience Flow

1. **Landing — Countdown** ⏳
   - Animated countdown (days : hours : minutes : seconds) to her birthday.
   - Locked feel: everything stays sealed until the countdown hits zero.
   - "Tap to begin" gate (also unlocks background music).
2. **Unlock** 🎉
   - Confetti + animation + music when the countdown finishes.
3. **Entry Questions** 💬
   - 2–3 personal/romantic questions to "enter" (with playful hints, never blocking).
4. **Guided Tour** 🗺️
   - Short intro, then a hub/map to navigate the sections.
5. **Sections (games & memories)** 🎮
6. **Final Reveal** 💝
   - Pieces collected from each section assemble into a final message/surprise.

```
Countdown  →  Unlock  →  Questions  →  Tour Hub  →  Sections  →  Final Reveal
```

## Sections (v1)

| # | Section | Idea |
|---|---------|------|
| 1 | 🎡 Roulette | Spin to reveal a surprise (date idea, compliment, gift). |
| 2 | 📜 Timeline | Relationship milestones with photos + dates, scroll-animated. |
| 3 | 🖼️ Gallery | Photo grid with lightbox + hidden captions/notes. |
| 4 | 🔤 Word Search | Hidden words = meaningful things (her name, places, pet). |
| 5 | 🪙 Scratch Card | Scratch to reveal a gift / message / promise. |
| 6 | ✍️ Love Letter | Typewriter-animated heartfelt message. |
| 7 | 🃏 Memory Match | Flip-card pairs game made from our photos. |

### Progress & Reward Loop
- Each completed section unlocks a "puzzle piece".
- Collect all 7 pieces → they assemble into the **final reveal**.
- A progress bar shows how far along she is.

## Final Reveal Ideas
- Pieces form a final photo or message.
- Big animated reveal: a love letter, a video, or the real gift/plan (trip, dinner, etc.).
- Confetti celebration.

## Key Details
- **Her birthday:** July 5 _(set exact year/time in `js/config.js`)_
- **Stack:** HTML + CSS + JavaScript (vanilla) with a romantic glassmorphism theme, gradients, floating hearts, confetti, and rich animations.
- **Hosting:** Free static hosting (e.g. Netlify, Vercel, or GitHub Pages) with a private link.

## Run It Locally

It's a static site, so just serve the folder:

```bash
# from the project folder
python3 -m http.server 5500
# then open http://localhost:5500
```

> Opening `index.html` directly also works, but a local server is recommended
> (needed for the audio file and consistent behaviour).

## Personalize Everything in One File

All the personal content lives in [js/config.js](js/config.js) — no need to touch any other file:

| Setting | What it controls |
|---------|------------------|
| `birthday` | Countdown target date/time (`YYYY-MM-DDTHH:MM:SS`). |
| `devUnlock` | Set `true` to skip the countdown while testing. **Keep `false` for the real thing.** |
| `music` | Background song path (drop an MP3 in `assets/audio/`). |
| `questions` | The 2–3 entry questions, options, correct answer, and hint. |
| `roulette` | Prizes she can win on the wheel. |
| `timeline` | Your relationship milestones. |
| `gallery` | Photos (emoji now — swap for real images later). |
| `wordSearch` | The hidden meaningful words. |
| `scratch` | The scratch-card reveal. |
| `loveLetter` | The typed-out love letter. |
| `memory` | Emoji pairs for the memory game. |
| `finalMessage` | The final reveal message. |

Progress is saved in the browser (`localStorage`), so she can close it and come back.

## Project Structure

```
.
├── index.html          # All screens (countdown → unlock → questions → hub → final)
├── css/
│   └── styles.css      # Theme, gradients, glassmorphism, animations
├── js/
│   ├── config.js       # ⭐ ALL personal content lives here
│   ├── effects.js      # Hearts, confetti, toast, sound, music
│   ├── sections.js     # The 7 game/section implementations
│   └── app.js          # Flow controller + progress tracking
├── assets/
│   ├── images/         # (optional) real photos
│   └── audio/          # song.mp3 (optional background music)
└── README.md
```

## Built — Status
- [x] Countdown landing page with animated flip digits
- [x] Unlock screen + confetti celebration
- [x] Entry questions with hints
- [x] Tour hub with progress bar & piece collection
- [x] Roulette (spinning wheel)
- [x] Timeline (animated milestones)
- [x] Gallery (with lightbox)
- [x] Word Search (drag to select, touch-friendly)
- [x] Scratch Card (canvas scratch-off)
- [x] Love Letter (typewriter)
- [x] Memory Match (flip-card pairs)
- [x] Final reveal with assembled pieces
- [ ] Add real photos, music, and personal messages (your part 💛)
- [ ] Deploy to a private link

## Personal Content Checklist
- [ ] Exact birthday date & time (year for July 5)
- [ ] Photos (gallery, timeline, memory match)
- [ ] Entry questions + answers + hints
- [ ] Timeline milestones (dates + captions)
- [ ] Roulette prizes / surprises
- [ ] Scratch card reveal
- [ ] Love letter text
- [ ] Background music track(s)
- [ ] Final reveal content (gift / message / video)
