# Photos go here 📸

Drop your real photos in this folder, then point to them from the
**one** image library in `js/config.js`.

## How to add a photo

1. Copy an image into this folder, e.g. `assets/images/first-met.jpg`.
2. Open `js/config.js` and find the `images:` block near the top — this is
   the single place every photo path lives.
3. Set the matching key to your file path:

```js
images: {
  // — Question flashbacks —
  metQuestion: "assets/images/first-met.jpg",
  ourSong:     "",
  allOfYou:    "",

  // — Memories slideshow (gallery) —
  sunrise:     "assets/images/sunrise.jpg",
  beach:       "assets/images/beach.jpg",
  // ...

  // — Our Story (timeline) —
  weMet:       "assets/images/met.jpg",
  wedding:     "assets/images/wedding.jpg",
  // ...
},
```

That's it — the questions, gallery and timeline all reference these keys by
name, so you never edit paths anywhere else.

## Notes
- Each section item references a key (e.g. `img: "beach"`). If that key is
  empty **or** the file fails to load, the item's emoji is shown instead —
  so nothing ever breaks.
- You can also put a direct path on an item (e.g. `img: "assets/images/x.jpg"`)
  and it still works, but the `images` library keeps everything in one place.
- Recommended: photos around 1200px wide, JPG or PNG, under ~500 KB each for
  fast loading.
- File names are case-sensitive on most servers. Avoid spaces (use
  `our-trip.jpg`, not `our trip.jpg`).
