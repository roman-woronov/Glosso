# Glosso reader (prototype)

Open a German EPUB, tap a word, and get its English meaning from a dictionary
that ships with the app. One Vue codebase runs as a website and, through Tauri,
as an Android app. The previous app in `frontend/` and `backend/` is untouched.

## Run

```bash
npm install
npm run dev          # http://localhost:5173
npm test             # dictionary tests
npm run build && node tests/e2e.mjs   # browser checks, needs Playwright
```

Android needs the Android SDK (platform 37), NDK, JDK 17+ and Rust, with
`ANDROID_HOME` and `NDK_HOME` set:

```bash
rustup target add aarch64-linux-android
npm run tauri android build -- --apk --target aarch64
```

The APK is unsigned; sign it with `apksigner` before installing. It has not been
tested on a real phone yet.

## How it works

- `src/lib/dictionary.js` searches the 21 MB dictionary buffer directly. It
  handles inflections, separable verbs, old spellings (*wußte*) and unknown
  compounds (*Zimmerherren* = Zimmer + Herr).
- `src/lib/wordAt.js` finds the word under a tap without changing the book's HTML.
- `src/components/ReaderScreen.vue` drives [foliate-js](https://github.com/johnfactotum/foliate-js),
  which is pinned to one commit because its API is not stable.
- The content security policy in `index.html` keeps scripts inside books from running.
- `../tools/dictionary/build.py` builds the dictionary; correct common words in
  `../tools/dictionary/overrides.tsv`.

## Not here yet

Saved books, reading position, the word bank and sentence translation. Verbs
split across a sentence (*stand … auf*) are looked up one piece at a time.

## Licences

The dictionary in `public/dict` is derived from [Ding](https://dict.tu-chemnitz.de/)
by Frank Richter, TU Chemnitz, under GPL-2.0-or-later (see `public/dict/LICENSE.txt`),
with base forms from [simplemma](https://github.com/adbar/simplemma) (MIT).
foliate-js is MIT. *Die Verwandlung* is in the public domain.
