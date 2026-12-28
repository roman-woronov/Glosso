<script setup>
import { computed } from 'vue'

const props = defineProps({ result: Object, rect: Object, loading: Boolean, error: String })
defineEmits(['close'])

const KINDS = {
  m: 'noun', f: 'noun', n: 'noun', pl: 'plural noun', v: 'verb', adj: 'adjective', adv: 'adverb', prep: 'preposition',
  conj: 'conjunction', pron: 'pronoun', art: 'article', num: 'number', interj: 'interjection', name: 'name',
}
const entries = computed(() => (props.result.entries.length ? props.result.entries : props.result.parts ?? []).slice(0, 3))
const sameWord = (a, b) => a.toLowerCase() === b.toLowerCase()
const isForm = computed(() => {
  const [first] = props.result.entries
  return first && !sameWord(first.lemma, props.result.spelling ?? props.result.word)
})

// Phones: a sheet on whichever edge is away from the word. Wider screens: a card beside it.
const wide = matchMedia('(min-width: 700px)')
const place = computed(() => {
  const r = props.rect
  const below = r.bottom < innerHeight * 0.55
  if (!wide.matches) return { class: below ? 'bottom' : 'top', style: {} }
  const left = Math.min(Math.max(16, r.left + r.width / 2 - 170), innerWidth - 356)
  return {
    class: 'card',
    style: { left: `${left}px`, ...(below ? { top: `${r.bottom + 10}px` } : { bottom: `${innerHeight - r.top + 10}px` }) },
  }
})
</script>

<template>
  <aside class="sheet" :class="place.class" :style="place.style" aria-live="polite">
    <button class="icon close" aria-label="Close" @click="$emit('close')">
      <svg viewBox="0 0 20 20"><path d="M5 5l10 10M15 5L5 15" /></svg>
    </button>

    <p v-if="error" class="error">{{ error }}</p>
    <template v-else-if="loading">
      <h2 lang="de">{{ result.word }}</h2>
      <p class="quiet">Opening the dictionary…</p>
    </template>
    <template v-else>
      <p v-if="isForm || result.spelling || result.parts" class="tapped">
        <span lang="de">{{ result.word }}</span>
        <template v-if="result.spelling">, today spelled <span lang="de">{{ result.spelling }}</span></template>
        <template v-if="isForm">, a form of</template>
        <template v-if="result.parts">, made up of</template>
      </p>

      <section v-for="entry in entries" :key="entry.lemma">
        <h2 lang="de">
          <span v-if="entry.meanings[0]?.article" class="article">{{ entry.meanings[0].article }}</span>
          {{ entry.lemma }}
        </h2>
        <div v-for="(m, i) in entry.meanings.slice(0, 2)" :key="i" class="meaning">
          <p class="senses">
            <strong>{{ m.senses[0] }}</strong><template v-if="m.senses.length > 1">, {{ m.senses.slice(1, 5).join(', ') }}</template>
          </p>
          <p v-if="KINDS[m.kind]" class="quiet">
            {{ KINDS[m.kind] }}<template v-if="m.plural">, plural <span lang="de">{{ m.plural }}</span></template>
          </p>
        </div>
      </section>

      <template v-if="!entries.length">
        <h2 lang="de">{{ result.word }}</h2>
        <p class="quiet">Not in the dictionary. It may be a name.</p>
      </template>
    </template>
  </aside>
</template>
