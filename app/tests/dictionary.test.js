import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'
import { Dictionary } from '../src/lib/dictionary.js'

const dict = new Dictionary(new Uint8Array(gunzipSync(readFileSync('public/dict/de-en.bin'))))
const first = (w, o) => dict.lookup(w, o).entries[0]
const parts = (w) => dict.lookup(w).parts?.map((p) => p.lemma)

describe('lookup', () => {
  it.each([
    ['ging', 'gehen', 'to go'], ['war', 'sein', 'to be'], ['Häuser', 'Haus', 'house'], ['Träumen', 'Traum', 'dream'],
    ['erwachte', 'erwachen', null], ['machte', 'machen', 'to make'], ['oder', 'oder', 'or'], ['im', 'im', 'in the (in + dem)'],
    ['schönsten', 'schön', null], ['aufgestanden', 'aufstehen', null],
  ])('%s -> %s', (word, lemma, sense) => {
    expect(first(word)?.lemma).toBe(lemma)
    if (sense) expect(first(word).meanings[0].senses[0]).toBe(sense)
  })

  it('gives gender and plural', () => {
    expect(first('Haus').meanings[0]).toMatchObject({ article: 'das', plural: 'Häuser' })
  })
  it('uses capitals to tell nouns from other words', () => {
    expect(first('Die', { sentenceStart: true }).lemma).toBe('die')
    expect(first('Morgen').meanings[0].article).toBe('der')
    expect(first('morgen').meanings[0].senses).toContain('tomorrow')
  })
  it('understands old spellings', () => {
    expect(dict.lookup('wußte')).toMatchObject({ spelling: 'wusste', entries: [{ lemma: 'wissen' }] })
    expect(first('Thür').lemma).toBe('Tür')
    expect(first('daß').lemma).toBe('daß')
  })
  it('takes apart words it does not know', () => {
    expect(parts('Zimmerherren')).toEqual(['Zimmer', 'Herr'])
    expect(parts('Wohnzimmertür')).toEqual(['Wohnzimmer', 'Tür'])
    expect(parts('hinauszuschaukeln')).toEqual(['hinaus', 'schaukeln'])
  })
  it('strips endings and soft hyphens', () => {
    expect(first('zappelnden').lemma).toBe('zappeln')
    expect(first('Un\u00ADge\u00ADzie\u00ADfer').lemma).toBe('Ungeziefer')
  })
  it('admits when it does not know', () => {
    for (const w of ['Samsa', 'Gregor', 'xqzt', 'a', '']) expect(dict.lookup(w).parts).toBeUndefined()
    expect(dict.lookup('xqzt').entries).toEqual([])
  })
  it('finds the first and last line of each block', () => {
    const raw = gunzipSync(readFileSync('public/dict/de-en.bin')).toString()
    const lemmas = raw.slice(raw.indexOf('\n\n') + 2).trimEnd().split('\n')
    for (const line of [lemmas[0], lemmas[1], lemmas.at(-1), lemmas.at(-2)]) {
      const word = line.split('\t')[0]
      expect(dict.lookup(word).entries.map((e) => e.lemma), word).toContain(word)
    }
  })
  it('answers in well under a millisecond', () => {
    const words = ['ging', 'Häuser', 'Wohnzimmertür', 'wußte', 'xqzt']
    const start = performance.now()
    for (let i = 0; i < 2000; i++) dict.lookup(words[i % 5])
    expect((performance.now() - start) / 2000).toBeLessThan(1)
  })
})
