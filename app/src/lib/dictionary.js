// The pack is one UTF-8 buffer: sorted `form` lines, an empty line, then sorted
// `lemma` lines (see tools/dictionary/build.py). Lookups binary-search the raw
// bytes, so nothing is parsed at start-up and memory stays at the pack's size.

const encoder = new TextEncoder()
const decoder = new TextDecoder()
const NEWLINE = 10
const TAB = 9

const ARTICLES = { m: 'der', f: 'die', n: 'das', pl: 'die' }
const PREFIXES = [
  'auseinander', 'entgegen', 'gegenüber', 'zusammen', 'herunter', 'hinunter', 'herüber', 'hinüber',
  'zurecht', 'vorüber', 'herauf', 'heraus', 'herein', 'herum', 'hervor', 'hinauf', 'hinaus', 'hinein',
  'nieder', 'vorbei', 'voraus', 'vorwärts', 'weiter', 'wieder', 'zurück', 'empor', 'heran', 'herab', 'herbei',
  'hinab', 'hinzu', 'nach', 'fort', 'fest', 'auf', 'aus', 'bei', 'dar', 'ein', 'her', 'hin', 'los', 'mit',
  'vor', 'weg', 'ab', 'an', 'da', 'um', 'zu',
]

const upper = (w) => w[0].toUpperCase() + w.slice(1)
const isUpper = (w) => w[0] !== w[0].toLowerCase()
const unique = (list) => [...new Set(list)]

/** Pre-1996 and 19th-century spellings, common in public-domain books. */
export function modernSpellings(word) {
  const out = []
  const w = word.replace(/niß/g, 'nis').replace(/ß/g, 'ss')
  out.push(w)
  out.push(w.replace(/th(?=[aeiouäöü])/g, 't').replace(/Th(?=[aeiouäöü])/g, 'T'))
  out.push(w.replace(/gieb/g, 'gib').replace(/Gieb/g, 'Gib').replace(/(g|f|h)ieng/g, '$1ing'))
  out.push(word.replace(/ss/g, 'ß'))
  return unique(out).filter((v) => v !== word)
}

export class Dictionary {
  #bytes
  #split

  constructor(bytes) {
    this.#bytes = bytes
    let i = 0
    while (!(bytes[i] === NEWLINE && bytes[i + 1] === NEWLINE)) i++
    this.#split = i
  }

  /** The tab-separated values stored for `key`, or null. */
  #find(key, lo, hi) {
    const bytes = this.#bytes
    const target = encoder.encode(key)
    while (lo < hi) {
      let start = (lo + hi) >> 1
      while (start > lo && bytes[start - 1] !== NEWLINE) start--
      let i = 0
      while (i < target.length && bytes[start + i] === target[i]) i++
      const here = bytes[start + i]
      if (i === target.length && here === TAB) {
        const end = bytes.indexOf(NEWLINE, start)
        return decoder.decode(bytes.subarray(start + i + 1, end)).split('\t')
      }
      const targetIsAfter = i < target.length && here < target[i]
      if (targetIsAfter) lo = bytes.indexOf(NEWLINE, start) + 1
      else hi = start
    }
    return null
  }

  #entry(lemma, onlyKind) {
    const groups = this.#find(lemma, this.#split + 2, this.#bytes.length)
    if (!groups) return null
    const meanings = groups
      .map((g) => {
        const [kind, plural, senses] = g.split('|')
        return { kind, article: ARTICLES[kind] ?? '', plural, senses: senses.split(';') }
      })
      .filter((g) => !onlyKind || g.kind === onlyKind)
    return meanings.length ? { lemma, meanings } : null
  }

  /** Entries for exactly this spelling: the word itself, then its base forms. */
  #exact(word) {
    const bases = this.#find(word, 0, this.#split + 1) ?? []
    const own = this.#entry(word)
    const rest = bases.map((b) => this.#entry(...b.split('/')))
    return [own, ...rest].filter(Boolean)
  }

  #anyCase(word, sentenceStart) {
    if (word.length > 1 && word === word.toUpperCase()) word = upper(word.toLowerCase())
    const lower = word.toLowerCase()
    if (!isUpper(word)) {
      const found = this.#exact(word)
      return found.length ? found : this.#exact(upper(word))
    }
    const asNoun = this.#exact(word)
    // "Die" may open a sentence, but "das Gehen" in the middle is a noun.
    if (asNoun.length && !sentenceStart) return asNoun
    const asOther = this.#exact(lower)
    return asOther.length && sentenceStart ? [...asOther, ...asNoun] : [...asNoun, ...asOther]
  }

  /** Adjective endings and present participles: "zappelnden" -> "zappeln". */
  #stripped(word) {
    const stem = word.match(/^(.{3,}?)(?:en|em|er|es|e)$/)?.[1]
    // Some adjectives are listed with an ending: "letzten" -> "letzter".
    for (const w of unique([stem, stem && `${stem}er`, stem && `${stem}e`, word].filter(Boolean))) {
      const found = w === word ? [] : this.#anyCase(w, true)
      if (found.length) return found
      if (/[^aeiou]nd$/.test(w) || w.endsWith('end')) {
        const verb = this.#anyCase(w.slice(0, -1), true)
        if (verb.length) return verb
      }
    }
    return []
  }

  /** "dasaß" -> da + sitzen, "hinauszuschaukeln" -> hinaus + schaukeln. */
  #separable(word) {
    const lower = word.toLowerCase()
    for (const prefix of PREFIXES) {
      if (!lower.startsWith(prefix) || lower.length < prefix.length + 3) continue
      const rest = lower.slice(prefix.length)
      for (const form of [rest, rest.startsWith('zu') && rest.slice(2)]) {
        if (!form || form.length < 3) continue
        for (const { lemma, meanings } of this.#exact(form)) {
          const verb = meanings.filter((m) => m.kind === 'v')
          if (!verb.length) continue
          const whole = this.#entry(prefix + lemma)
          if (whole) return { entries: [whole] }
          return { entries: [], parts: [this.#entry(prefix) ?? { lemma: prefix, meanings: [] }, { lemma, meanings: verb }] }
        }
      }
    }
    return null
  }

  /** "Zimmerherren" -> Zimmer + Herr. */
  #compound(word) {
    if (!isUpper(word) || word.length < 7) return null
    const noun = (w) => this.#exact(upper(w)).find((e) => e.meanings.some((m) => m.article))
    let fallback = null
    for (let i = 3; i <= word.length - 3; i++) {
      const right = noun(word.slice(i))
      if (!right) continue
      const left = word.slice(0, i)
      for (const link of ['', 's', 'es', 'n', 'en', 'e']) {
        if (link && !left.endsWith(link)) continue
        const stem = left.slice(0, left.length - link.length)
        if (stem.length < 3) continue
        const first = noun(stem)
        if (first) return { entries: [], parts: [first, right] }
        const other = this.#exact(stem.toLowerCase())[0]
        if (other) fallback ??= { entries: [], parts: [other, right] }
      }
    }
    return fallback
  }

  #resolve(word, sentenceStart) {
    const entries = this.#anyCase(word, sentenceStart)
    if (entries.length) return { entries }
    const separable = this.#separable(word)
    if (separable?.entries.length) return separable
    const stripped = this.#stripped(word)
    if (stripped.length) return { entries: stripped }
    return separable ?? this.#compound(word)
  }

  /**
   * @returns {{ word: string, spelling?: string, entries: object[], parts?: object[] }}
   *   `spelling` is the modern form when the book uses an old one. `parts` is
   *   set when only the pieces of a longer word are known.
   */
  lookup(raw, { sentenceStart = false } = {}) {
    const word = raw.normalize('NFC').replace(/\u00AD/g, '')
    if (!word) return { word, entries: [] }
    for (const spelling of [word, ...modernSpellings(word)]) {
      const found = this.#resolve(spelling, sentenceStart)
      if (found) return { word, ...(spelling !== word && { spelling }), ...found }
    }
    // A hyphenated word: explain the pieces.
    if (word.includes('-')) {
      const parts = word.split('-').filter(Boolean).flatMap((p) => this.#anyCase(p, true).slice(0, 1))
      if (parts.length) return { word, entries: [], parts }
    }
    return { word, entries: [] }
  }
}

let loading
export function loadDictionary() {
  loading ??= (async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}dict/de-en.bin`)
    if (!res.ok) throw new Error(`The dictionary could not be loaded (${res.status}).`)
    const stream = res.body.pipeThrough(new DecompressionStream('gzip'))
    return new Dictionary(new Uint8Array(await new Response(stream).arrayBuffer()))
  })()
  loading.catch(() => (loading = undefined))
  return loading
}
