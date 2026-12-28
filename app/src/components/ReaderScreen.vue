<script setup>
import { onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import 'foliate-js/view.js'
import WordSheet from './WordSheet.vue'
import { bookStyle } from '../lib/bookStyle.js'
import { loadDictionary } from '../lib/dictionary.js'
import { settings, THEMES } from '../lib/settings.js'
import { wordAt } from '../lib/wordAt.js'

const props = defineProps({ file: Object })
const emit = defineEmits(['close', 'failed'])

const host = ref(null)
const title = ref('')
const chapter = ref('')
const fraction = ref(0)
const toc = shallowRef([])
const panel = ref('') // '', 'contents' or 'text'
const tapped = shallowRef(null)
const ready = ref(false)
let view
let clearHighlight = () => {}
let tapCount = 0

const text = (x) => (typeof x === 'string' ? x : x ? Object.values(x)[0] : '')
const flatten = (items, depth = 0) =>
  (items ?? []).flatMap((i) => [{ label: i.label?.trim(), href: i.href, depth }, ...flatten(i.subitems, depth + 1)])

function dismiss() {
  tapCount++
  clearHighlight()
  tapped.value = null
}

function highlight(doc, range) {
  clearHighlight()
  const { CSS, Highlight } = doc.defaultView
  if (!CSS?.highlights || !Highlight) return // older browsers: the sheet still opens
  CSS.highlights.set('glosso-word', new Highlight(range))
  clearHighlight = () => CSS.highlights.delete('glosso-word')
}

/** A tap that hit no word: close what is open, or turn the page near an edge. */
function onEmptyTap(screenX) {
  if (tapped.value || panel.value) {
    panel.value = ''
    return dismiss()
  }
  const x = screenX / innerWidth
  if (x < 0.3) view?.goLeft()
  else if (x > 0.7) view?.goRight()
}

async function onTap(doc, e) {
  if (e.defaultPrevented || e.target.closest?.('a[href]')) return
  if (!doc.getSelection().isCollapsed) return
  const frame = doc.defaultView.frameElement.getBoundingClientRect()
  const hit = wordAt(doc, e.clientX, e.clientY)

  if (!hit) return onEmptyTap(frame.left + e.clientX)

  panel.value = ''
  highlight(doc, hit.range)
  const id = ++tapCount
  const { left, top, width, height } = hit.rect
  const rect = new DOMRect(frame.left + left, frame.top + top, width, height)
  const show = (extra) => {
    // Only the latest tap may fill the sheet.
    if (id === tapCount) tapped.value = { rect, result: { word: hit.word, entries: [] }, ...extra }
  }
  const slow = setTimeout(show, 80, { loading: true })
  try {
    const dictionary = await loadDictionary()
    show({ result: dictionary.lookup(hit.word, hit) })
  } catch (err) {
    show({ error: err.message })
  } finally {
    clearTimeout(slow)
  }
}

/**
 * foliate-js snaps to the nearest page whenever a finger lifts, which would undo
 * the page turn of an edge tap. Let it see swipes only.
 */
function hideTapsFromSwiping(target) {
  let moved = false
  target.addEventListener('touchstart', () => (moved = false), { capture: true, passive: true })
  target.addEventListener('touchmove', () => (moved = true), { capture: true, passive: true })
  target.addEventListener('touchend', (e) => moved || e.stopPropagation(), { capture: true })
}

function onKey(e) {
  if (e.target.closest?.('input')) return
  if (e.key === 'ArrowLeft') view?.goLeft()
  else if (e.key === 'ArrowRight' || e.key === ' ') view?.goRight()
  else if (e.key === 'Escape') {
    panel.value = ''
    dismiss()
  } else return
  e.preventDefault()
}

function goTo(href) {
  panel.value = ''
  view.goTo(href)
}

onMounted(async () => {
  addEventListener('keydown', onKey)
  view = document.createElement('foliate-view')
  host.value.append(view)
  hideTapsFromSwiping(host.value)
  view.addEventListener('load', ({ detail: { doc } }) => {
    clearHighlight = () => {}
    hideTapsFromSwiping(doc.defaultView)
    doc.addEventListener('click', (e) => onTap(doc, e))
    doc.addEventListener('keydown', onKey)
  })
  view.addEventListener('relocate', ({ detail }) => {
    if (Math.abs(detail.fraction - fraction.value) > 1e-6) dismiss()
    fraction.value = detail.fraction
    chapter.value = detail.tocItem?.label?.trim() ?? ''
  })
  try {
    await view.open(props.file)
    const { renderer, book } = view
    if (view.isFixedLayout) throw new Error('Books with a fixed page layout are not supported yet.')
    renderer.setAttribute('margin', '40px')
    renderer.setAttribute('gap', '8%')
    renderer.setAttribute('max-inline-size', '620px')
    renderer.setAttribute('animated', '')
    renderer.setStyles(bookStyle(settings))
    title.value = text(book.metadata?.title) || props.file.name
    toc.value = flatten(book.toc)
    await view.init({ showTextStart: true })
    ready.value = true
  } catch (err) {
    console.error(err)
    emit('failed', /fixed page/.test(err.message) ? err.message
      : 'This file could not be opened. Glosso reads EPUB books without copy protection.')
  }
})
onBeforeUnmount(() => {
  removeEventListener('keydown', onKey)
  view?.close()
  view?.remove()
})
watch(settings, () => {
  dismiss()
  view?.renderer?.setStyles(bookStyle(settings))
})
</script>

<template>
  <div class="reader">
    <header>
      <button class="icon" aria-label="Close book" @click="emit('close')">
        <svg viewBox="0 0 20 20"><path d="M12 4l-6 6 6 6" /></svg>
      </button>
      <p class="title">{{ title }}</p>
      <button class="icon" aria-label="Contents" :aria-expanded="panel === 'contents'" @click="panel = panel === 'contents' ? '' : 'contents'">
        <svg viewBox="0 0 20 20"><path d="M4 5h12M4 10h12M4 15h8" /></svg>
      </button>
      <button class="icon aa" aria-label="Text settings" :aria-expanded="panel === 'text'" @click="panel = panel === 'text' ? '' : 'text'">Aa</button>
    </header>

    <nav v-if="panel === 'contents'" class="panel" aria-label="Contents">
      <button v-for="(item, i) in toc" :key="i" :style="{ paddingLeft: `${16 + item.depth * 16}px` }" @click="goTo(item.href)">{{ item.label }}</button>
      <p v-if="!toc.length" class="quiet">This book has no table of contents.</p>
    </nav>
    <div v-if="panel === 'text'" class="panel text">
      <div class="row">
        <button class="button" aria-label="Smaller text" :disabled="settings.textSize <= 80" @click="settings.textSize -= 8">A−</button>
        <span>{{ settings.textSize }}%</span>
        <button class="button" aria-label="Larger text" :disabled="settings.textSize >= 200" @click="settings.textSize += 8">A+</button>
      </div>
      <div class="row">
        <button v-for="(t, key) in THEMES" :key="key" class="button swatch" :aria-pressed="settings.theme === key"
          :style="{ background: t.page, color: t.ink }" @click="settings.theme = key">{{ t.label }}</button>
      </div>
    </div>

    <!-- Taps inside the book arrive through its own document; this catches the outer margins. -->
    <div ref="host" class="page" :class="{ ready }" @click="onEmptyTap($event.clientX)" />

    <footer>
      <span class="chapter">{{ chapter }}</span>
      <input type="range" min="0" max="1" step="0.001" :value="fraction" aria-label="Position in book"
        @change="view.goToFraction(+$event.target.value)" />
      <span>{{ Math.round(fraction * 100) }}%</span>
    </footer>

    <WordSheet v-if="tapped" v-bind="tapped" @close="dismiss" />
  </div>
</template>
