<script setup>
import { ref } from 'vue'

defineProps({ error: String })
const emit = defineEmits(['open', 'failed'])
const busy = ref(false)
const over = ref(false)

function pick(e) {
  const file = e.target.files?.[0]
  if (file) emit('open', file)
}
function drop(e) {
  over.value = false
  const file = e.dataTransfer.files?.[0]
  if (file) emit('open', file)
}
async function sample() {
  busy.value = true
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}books/die-verwandlung.epub`)
    if (!res.ok) throw new Error()
    emit('open', new File([await res.blob()], 'die-verwandlung.epub'))
  } catch {
    emit('failed', 'The sample book could not be loaded.')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <main class="home" :class="{ over }" @dragover.prevent="over = true" @dragleave="over = false" @drop.prevent="drop">
    <div class="inner">
      <p class="brand"><i class="mark" />glosso</p>
      <h1>Read German books.<br />Tap any word you don’t know.</h1>
      <p class="lead">Meanings appear straight away, even without a connection.</p>
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <div class="actions">
        <label class="button primary">
          Open an EPUB
          <input type="file" accept=".epub,application/epub+zip" @change="pick" />
        </label>
        <button class="button" :disabled="busy" @click="sample">Read Kafka’s Die Verwandlung</button>
      </div>
      <p class="fine">
        Dictionary: <a href="https://dict.tu-chemnitz.de/" target="_blank" rel="noreferrer">Ding, TU Chemnitz</a> (GPL)
      </p>
    </div>
  </main>
</template>
